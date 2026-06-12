# Mintforge Python sidecar

Local GPU inference service for Mintforge. Wraps Microsoft **TRELLIS 2**
(image-to-3D) behind a small FastAPI server on `127.0.0.1:8765`. The Tauri
shell spawns this as a bundled executable; during development you run it
manually.

Everything is local — no cloud APIs, no per-generation cost. After the model
weights are downloaded once (~11 GB to `%LOCALAPPDATA%\Mintforge\models`), the
service works fully offline.

## Files

| File | Purpose |
| --- | --- |
| `server.py` | FastAPI routes (health, weights, generate, mesh, edit, slice). |
| `trellis_runner.py` | Pipeline wrapper: lazy fp16/CUDA load, job tracking, GLB export. |
| `model_loader.py` | Weight download with live progress + `%LOCALAPPDATA%` paths. |
| `requirements.txt` | Python deps (torch + TRELLIS installed separately — see below). |

## Run in development

```powershell
# From the repo root, with Python 3.10 or 3.11 (NOT 3.12 — some TRELLIS
# dependencies don't yet ship wheels for 3.12).
cd python-sidecar
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Install the CUDA build of PyTorch (do not use the default CPU wheel):
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121

# Install TRELLIS from Microsoft's repo (follow its own setup for spconv,
# flash-attn, nvdiffrast, etc.):
#   git clone https://github.com/microsoft/TRELLIS.2
#   cd TRELLIS.2 && ./setup.sh ...   (see that repo's README)

python server.py
```

Then in another terminal run the frontend (`npm run tauri dev` from the root).

## TODO:VERIFY markers

The TRELLIS API is young. Search `TODO:VERIFY` in `trellis_runner.py` and
`model_loader.py` for the exact assumptions that should be confirmed against
the version you install:

- the import path (`trellis2.pipelines.Trellis2ImageTo3DPipeline` vs the
  original `trellis.pipelines.TrellisImageTo3DPipeline`),
- the Hugging Face repo id (`microsoft/TRELLIS.2-4B`),
- the multi-image entry point (`run_multi_image`),
- the GLB export helper (`postprocessing_utils.to_glb` vs a mesh `.export()`),
- fp16 enabling.

## VRAM note

The spec targets ~10 GB at Q8 on an RTX 5060 Ti (16 GB). The current
`microsoft/TRELLIS.2-4B` model is a 4-billion-parameter network and is heavier
than the original `TRELLIS-image-large`. If you hit out-of-memory on a 16 GB
card, options are: use the original TRELLIS model, enable the
`PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True` hint (already set), or apply
the FP16/quantization approaches from community forks. This is called out
honestly in the root README's "what's tested vs not" section.
