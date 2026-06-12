"""Mintforge Python sidecar — FastAPI service on 127.0.0.1:8765.

Exposes the local TRELLIS 2 GPU inference pipeline to the Tauri/React frontend.
Everything runs locally; there are no outbound inference calls. The sidecar is
spawned by the Tauri shell (or run manually during development).

Routes:
    GET  /health
    GET  /weights/status
    POST /weights/download           -> { id }
    GET  /weights/download/{id}
    POST /generate (multipart)       -> { job_id, estimated_seconds }
    GET  /generate/{id}
    GET  /mesh/{id}.glb
    POST /edit/add-part              (v1 stub)
    POST /slice                      (v1 stub)
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

import model_loader
import trellis_runner

app = FastAPI(title="Mintforge Sidecar", version="0.1.0")

# The Tauri webview origin is tauri://localhost (Windows) / http://localhost.
# Allow localhost origins so the frontend can call us during dev and in prod.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # local-only service; bound to 127.0.0.1
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Health -----------------------------------------------------------------
@app.get("/health")
def health():
    cuda_available = False
    gpu_name = None
    vram_gb = None
    try:
        import torch

        cuda_available = torch.cuda.is_available()
        if cuda_available:
            gpu_name = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            vram_gb = round(props.total_memory / 1024**3, 1)
    except Exception:
        # torch may not be importable in a minimal/dev environment.
        pass

    return {
        "status": "ok",
        "cuda_available": cuda_available,
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
        "model_loaded": trellis_runner._pipeline is not None,
        "weights_present": model_loader.weights_present(),
    }


# --- Weights ----------------------------------------------------------------
@app.get("/weights/status")
def weights_status():
    return {
        "present": model_loader.weights_present(),
        "repo_id": model_loader.HF_REPO_ID,
        "models_dir": str(model_loader.models_dir()),
        "expected_bytes": model_loader.EXPECTED_BYTES,
    }


@app.post("/weights/download")
def weights_download():
    job = model_loader.start_download()
    return {"id": job.id, "state": job.state}


@app.get("/weights/download/{job_id}")
def weights_download_progress(job_id: str):
    job = model_loader.get_download_job(job_id)
    if not job:
        raise HTTPException(404, "Unknown download job")
    return {
        "id": job.id,
        "state": job.state,
        "bytes_done": job.bytes_done,
        "bytes_total": job.bytes_total,
        "progress": round(job.progress, 4),
        "error": job.error,
    }


# --- Generation -------------------------------------------------------------
@app.post("/generate")
async def generate(
    prompt: str = Form(""),
    scale: str = Form(""),
    front: Optional[UploadFile] = File(None),
    side: Optional[UploadFile] = File(None),
    top: Optional[UploadFile] = File(None),
    quarter: Optional[UploadFile] = File(None),
):
    # Persist uploaded reference images to a temp dir for the worker thread.
    tmp = Path(tempfile.mkdtemp(prefix="mintforge_gen_"))
    paths = []
    for name, up in (("front", front), ("side", side), ("top", top), ("quarter", quarter)):
        if up is not None:
            dest = tmp / f"{name}_{up.filename or name}.png"
            dest.write_bytes(await up.read())
            paths.append(str(dest))

    if not paths:
        # Text-only generation isn't supported by an image-to-3D model; the UI
        # should keep a reference filled, but guard here regardless.
        raise HTTPException(400, "At least one reference image is required.")

    job = trellis_runner.start_generation(paths, prompt=prompt, scale=scale)
    return {"job_id": job.id, "estimated_seconds": trellis_runner.estimate_seconds()}


@app.get("/generate/{job_id}")
def generation_status(job_id: str):
    job = trellis_runner.get_job(job_id)
    if not job:
        raise HTTPException(404, "Unknown generation job")
    return {
        "job_id": job.id,
        "state": job.state,
        "elapsed_seconds": round(job.elapsed_seconds, 1),
        "error": job.error,
        "has_mesh": job.glb_path is not None,
    }


@app.get("/mesh/{job_id}.glb")
def get_mesh(job_id: str):
    job = trellis_runner.get_job(job_id)
    if not job or not job.glb_path or not os.path.exists(job.glb_path):
        raise HTTPException(404, "Mesh not ready")
    return FileResponse(job.glb_path, media_type="model/gltf-binary", filename=f"{job_id}.glb")


# --- Editing (v1 stub) ------------------------------------------------------
class AddPartReq(BaseModel):
    source_job: str
    part_id: str


@app.post("/edit/add-part")
def add_part(req: AddPartReq):
    # v1: a real implementation would boolean-union a bundled GLB part onto the
    # source mesh (e.g. with trimesh / pymeshlab) and write a new GLB. For now
    # we acknowledge the request so the frontend flow is exercised end to end.
    job = trellis_runner.get_job(req.source_job)
    if not job:
        # Don't hard-fail — the procedural preview adds the part client-side.
        return JSONResponse(
            {"ok": True, "applied": False, "note": "No source mesh; preview-only add."}
        )
    # TODO: boolean-merge req.part_id onto job.glb_path and return new mesh id.
    return {"ok": True, "applied": False, "note": "Boolean part merge not yet implemented (v1)."}


# --- Slicing (v1 stub) ------------------------------------------------------
class SliceReq(BaseModel):
    source_job: str
    printer: str
    scale: str
    resin: str


# Map printer id -> native slice format.
PRINTER_FORMAT = {
    "saturn4-ultra-16k": "ctb",
    "saturn4-ultra": "ctb",
    "mars5-ultra": "ctb",
    "jupiter": "ctb",
    "photon-m7-pro": "pwma",
    "photon-m5s": "pwms",
    "sonic-mighty-8k": "pm8",
    "halot-mage-pro": "cxdlpv4",
    "custom": "stl",
}


@app.post("/slice")
def slice_model(req: SliceReq):
    fmt = PRINTER_FORMAT.get(req.printer, "stl")
    # v1: a real implementation shells out to:
    #   prusa-slicer-console --export-sla --load <profile> -o out.sl1 <mesh.stl>
    # then converts to the printer-native format via:
    #   UVtools.Cmd convert out.sl1 out.<fmt>
    # Returning the planned format lets the UI complete the flow.
    return {
        "ok": True,
        "format": fmt,
        "note": "Slicing pipeline not yet implemented (v1). "
        "Wire up prusa-slicer-console + UVtools.Cmd here.",
    }


if __name__ == "__main__":
    import uvicorn

    # Bind to loopback only — this service must never be exposed off-machine.
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="info")
