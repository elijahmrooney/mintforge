"""Model weight management for the Mintforge sidecar.

Handles locating the model cache under %LOCALAPPDATA%\\Mintforge\\models, checking
whether weights are present, and downloading them from Hugging Face with a
background thread that reports progress by polling on-disk size.

No cloud inference is ever used — these weights run entirely on the local GPU.
"""

from __future__ import annotations

import os
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Optional

# TODO:VERIFY — repo id for TRELLIS.2. The current Microsoft repo publishes
# weights at "microsoft/TRELLIS.2-4B" (4B params, larger than the ~10GB the
# original TRELLIS-image-large needed). If you target the smaller original
# model instead, set this to "microsoft/TRELLIS-image-large".
HF_REPO_ID = os.environ.get("MINTFORGE_HF_REPO", "microsoft/TRELLIS.2-4B")

# Rough expected on-disk size in bytes, used only to estimate a progress
# percentage while downloading. Adjust if you switch model repos.
EXPECTED_BYTES = int(os.environ.get("MINTFORGE_EXPECTED_BYTES", str(11 * 1024**3)))


def models_dir() -> Path:
    """Return the model cache directory, creating it if needed.

    On Windows this is %LOCALAPPDATA%\\Mintforge\\models. On other platforms
    (useful for dev/testing) it falls back to ~/.mintforge/models.
    """
    base = os.environ.get("LOCALAPPDATA")
    if base:
        root = Path(base) / "Mintforge" / "models"
    else:
        root = Path.home() / ".mintforge" / "models"
    root.mkdir(parents=True, exist_ok=True)
    return root


def _repo_dir() -> Path:
    safe = HF_REPO_ID.replace("/", "__")
    return models_dir() / safe


def weights_present() -> bool:
    """Heuristic check: weights are considered present if the repo dir exists
    and contains at least one model file over a small size threshold."""
    d = _repo_dir()
    if not d.is_dir():
        return False
    for p in d.rglob("*"):
        if p.is_file() and p.suffix in (".safetensors", ".bin", ".ckpt", ".pt"):
            try:
                if p.stat().st_size > 50 * 1024**2:  # >50MB
                    return True
            except OSError:
                continue
    return False


def _dir_size(path: Path) -> int:
    total = 0
    if not path.exists():
        return 0
    for p in path.rglob("*"):
        try:
            if p.is_file():
                total += p.stat().st_size
        except OSError:
            continue
    return total


@dataclass
class DownloadJob:
    id: str
    state: str = "queued"  # queued | downloading | complete | error
    bytes_done: int = 0
    bytes_total: int = EXPECTED_BYTES
    error: Optional[str] = None
    started_at: float = field(default_factory=time.time)

    @property
    def progress(self) -> float:
        if self.bytes_total <= 0:
            return 0.0
        return min(1.0, self.bytes_done / self.bytes_total)


# Module-level registry of download jobs (single-process sidecar).
_jobs: Dict[str, DownloadJob] = {}
_jobs_lock = threading.Lock()


def get_download_job(job_id: str) -> Optional[DownloadJob]:
    with _jobs_lock:
        return _jobs.get(job_id)


def start_download() -> DownloadJob:
    """Kick off a background download and return its job handle immediately."""
    job = DownloadJob(id=uuid.uuid4().hex)
    with _jobs_lock:
        _jobs[job.id] = job

    target = _repo_dir()
    target.mkdir(parents=True, exist_ok=True)

    def _progress_poller(stop_evt: threading.Event):
        # Poll disk size while the download runs so the UI gets a live %.
        while not stop_evt.is_set():
            job.bytes_done = _dir_size(target)
            time.sleep(1.0)
        job.bytes_done = _dir_size(target)

    def _worker():
        stop_evt = threading.Event()
        poller = threading.Thread(target=_progress_poller, args=(stop_evt,), daemon=True)
        try:
            job.state = "downloading"
            poller.start()
            # huggingface_hub handles resume automatically with the cache.
            from huggingface_hub import snapshot_download

            snapshot_download(
                repo_id=HF_REPO_ID,
                local_dir=str(target),
                local_dir_use_symlinks=False,
                resume_download=True,
            )
            job.state = "complete"
            job.bytes_done = _dir_size(target)
        except Exception as e:  # noqa: BLE001 — surface any failure to the UI
            job.state = "error"
            job.error = str(e)
        finally:
            stop_evt.set()

    threading.Thread(target=_worker, daemon=True).start()
    return job
