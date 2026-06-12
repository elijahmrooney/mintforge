"""TRELLIS 2 inference wrapper for Mintforge.

Wraps the Microsoft TRELLIS.2 image-to-3D pipeline with:
  - lazy singleton model loading (fp16, CUDA),
  - single-image and multi-image generation,
  - GLB postprocessing for 3D printing,
  - in-process job tracking with pipeline-stage states.

All inference is local. The pipeline is loaded once on first generation.

IMPORTANT — the import paths and pipeline API below are written against the
current microsoft/TRELLIS.2 repository. They are marked TODO:VERIFY because the
upstream API is young and may shift. Each assumption is annotated so you can
confirm against the repo you actually install.
"""

from __future__ import annotations

import os
import threading
import time
import traceback
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

# Recommended env hints from the TRELLIS.2 README (set before importing torch).
os.environ.setdefault("OPENCV_IO_ENABLE_OPENEXR", "1")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
os.environ.setdefault("SPCONV_ALGO", "native")
os.environ.setdefault("ATTN_BACKEND", "flash-attn")

from model_loader import HF_REPO_ID, models_dir, weights_present  # noqa: E402

# Pipeline-stage states surfaced to the frontend.
STATES = ("queued", "loading_model", "generating", "meshing", "texturing", "complete", "error")

# Where generated meshes are written.
def _output_dir() -> Path:
    d = models_dir().parent / "outputs"
    d.mkdir(parents=True, exist_ok=True)
    return d


@dataclass
class GenJob:
    id: str
    state: str = "queued"
    elapsed_seconds: float = 0.0
    error: Optional[str] = None
    glb_path: Optional[str] = None
    started_at: float = field(default_factory=time.time)


_jobs: Dict[str, GenJob] = {}
_jobs_lock = threading.Lock()


def get_job(job_id: str) -> Optional[GenJob]:
    with _jobs_lock:
        return _jobs.get(job_id)


# --- Lazy pipeline singleton ------------------------------------------------
_pipeline = None
_pipeline_lock = threading.Lock()


def _load_pipeline():
    """Load the TRELLIS.2 pipeline once, on CUDA in fp16."""
    global _pipeline
    if _pipeline is not None:
        return _pipeline
    with _pipeline_lock:
        if _pipeline is not None:
            return _pipeline

        import torch

        if not torch.cuda.is_available():
            raise RuntimeError("CUDA is not available — TRELLIS requires an NVIDIA GPU.")

        # TODO:VERIFY — import path for TRELLIS.2. The current repo exposes:
        #   from trellis2.pipelines import Trellis2ImageTo3DPipeline
        # The original TRELLIS used:
        #   from trellis.pipelines import TrellisImageTo3DPipeline
        try:
            from trellis2.pipelines import Trellis2ImageTo3DPipeline as Pipeline
        except ImportError:
            # Fall back to the original TRELLIS package name if TRELLIS.2 isn't
            # the installed variant.
            from trellis.pipelines import TrellisImageTo3DPipeline as Pipeline  # type: ignore

        # Prefer loading from the local cache if weights were pre-downloaded.
        local = models_dir() / HF_REPO_ID.replace("/", "__")
        source = str(local) if weights_present() else HF_REPO_ID

        pipe = Pipeline.from_pretrained(source)
        # fp16 + CUDA. .cuda() is the documented call; .half() reduces VRAM.
        pipe.cuda()
        try:
            pipe.half()  # TODO:VERIFY — some builds expose fp16 differently.
        except Exception:
            pass
        _pipeline = pipe
        return _pipeline


def _export_glb(outputs, out_path: Path):
    """Postprocess pipeline outputs into a print-oriented GLB.

    TODO:VERIFY — the export helper differs between TRELLIS variants:
      * TRELLIS.2 returns a mesh object supporting .simplify(n) and the repo
        provides watertight post-processing scripts; export may be via
        a mesh .export()/to_glb helper.
      * Original TRELLIS uses:
            from trellis.utils import postprocessing_utils
            glb = postprocessing_utils.to_glb(
                outputs['gaussian'][0], outputs['mesh'][0],
                simplify=0.95, texture_size=1024,
            )
            glb.export(path)
    The block below tries the original util first, then falls back to a direct
    mesh export. Confirm against your installed package.
    """
    # Path A: original TRELLIS postprocessing util (dict-style outputs).
    try:
        from trellis.utils import postprocessing_utils  # type: ignore

        glb = postprocessing_utils.to_glb(
            outputs["gaussian"][0],
            outputs["mesh"][0],
            simplify=0.95,
            texture_size=1024,
        )
        glb.export(str(out_path))
        return
    except Exception:
        pass

    # Path B: TRELLIS.2 mesh object with .simplify()/.export().
    try:
        mesh = outputs[0] if isinstance(outputs, (list, tuple)) else outputs
        if hasattr(mesh, "simplify"):
            mesh.simplify(16_777_216)  # nvdiffrast limit per the README
        if hasattr(mesh, "export"):
            mesh.export(str(out_path))
            return
        if hasattr(mesh, "to_glb"):
            mesh.to_glb(simplify=0.95, texture_size=1024).export(str(out_path))
            return
    except Exception as e:  # noqa: BLE001
        raise RuntimeError(f"GLB export failed (verify TRELLIS export API): {e}")

    raise RuntimeError("Could not export GLB — no known export path matched.")


def _run_pipeline(images: List["object"], prompt: str, seed: int):
    """Call the pipeline with one or many images."""
    pipe = _load_pipeline()
    # TODO:VERIFY — multi-image method name. Original TRELLIS exposes
    # pipe.run_multi_image(images); TRELLIS.2 may consolidate to pipe.run.
    if len(images) == 1:
        return pipe.run(images[0], seed=seed)
    if hasattr(pipe, "run_multi_image"):
        return pipe.run_multi_image(images, seed=seed)
    # Fallback: use the first (usually the 3/4 or front) view.
    return pipe.run(images[0], seed=seed)


def start_generation(image_paths: List[str], prompt: str, scale: str, seed: int = 1) -> GenJob:
    """Begin a generation job in the background; return the handle immediately."""
    job = GenJob(id=uuid.uuid4().hex)
    with _jobs_lock:
        _jobs[job.id] = job

    def _worker():
        from PIL import Image

        try:
            job.state = "loading_model"
            job.elapsed_seconds = time.time() - job.started_at
            _load_pipeline()

            images = [Image.open(p).convert("RGBA") for p in image_paths if p]
            if not images:
                raise RuntimeError("No reference images provided to generation.")

            job.state = "generating"
            job.elapsed_seconds = time.time() - job.started_at
            outputs = _run_pipeline(images, prompt, seed)

            job.state = "meshing"
            job.elapsed_seconds = time.time() - job.started_at
            out_path = _output_dir() / f"{job.id}.glb"

            job.state = "texturing"
            job.elapsed_seconds = time.time() - job.started_at
            _export_glb(outputs, out_path)

            job.glb_path = str(out_path)
            job.state = "complete"
            job.elapsed_seconds = time.time() - job.started_at
        except Exception as e:  # noqa: BLE001
            job.state = "error"
            job.error = f"{e}\n{traceback.format_exc()}"
            job.elapsed_seconds = time.time() - job.started_at

    threading.Thread(target=_worker, daemon=True).start()
    return job


def estimate_seconds() -> int:
    """Rough estimate for the RTX 5060 Ti class target (~7-10 min)."""
    return 540
