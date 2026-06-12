# Building Mintforge

Mintforge is a Windows desktop app: a Tauri (Rust) shell hosting a React
frontend, which talks over HTTP to a bundled Python sidecar that runs Microsoft
TRELLIS 2 on your local NVIDIA GPU. This document covers building it from
source.

> **Platform:** Windows 10/11 x64. The sidecar requires an NVIDIA GPU with
> CUDA support for actual generation; the UI runs without one (with generation
> disabled).

---

## 1. Prerequisites

Install these once:

1. **Rust** — via [rustup](https://rustup.rs/). After install, confirm with
   `rustc --version` and `cargo --version`.
2. **Node.js LTS** (18 or 20) — from [nodejs.org](https://nodejs.org/).
   Confirm with `node --version` and `npm --version`.
3. **Visual Studio Build Tools** — the *"Desktop development with C++"*
   workload. This provides `link.exe` and the MSVC toolchain Tauri needs.
   ([Download](https://visualstudio.microsoft.com/visual-cpp-build-tools/))
4. **WebView2 Runtime** — preinstalled on current Windows 11; otherwise grab
   the Evergreen runtime from Microsoft.
5. **Python 3.10 or 3.11** — *not* 3.12. Some TRELLIS native dependencies do
   not yet publish wheels for 3.12. Confirm with `py -3.11 --version`.
6. **CUDA-capable NVIDIA driver** (for runtime) and, for building TRELLIS's
   native deps, the **CUDA Toolkit 12.1+**.
7. **Tauri CLI**:
   ```powershell
   cargo install tauri-cli --version "^1.5"
   ```

---

## 2. Install frontend dependencies

From the repo root:

```powershell
npm install
```

---

## 3. Build the Python sidecar

The sidecar is bundled into a single `.exe` and shipped inside the installer.
The setup script handles the venv, the CUDA PyTorch swap, TRELLIS, and the
PyInstaller bundle:

```powershell
.\scripts\setup-windows.ps1
```

This produces:

```
src-tauri\binaries\mintforge-sidecar-x86_64-pc-windows-msvc.exe
```

Read `python-sidecar\README.md` for what the script does and the
`TODO:VERIFY` markers around the TRELLIS API.

---

## 4. Development workflow

Two terminals.

**Terminal A — run the sidecar directly** (so you see its logs and can iterate
without re-bundling):

```powershell
cd python-sidecar
.\.venv\Scripts\Activate.ps1
python server.py
# serves http://127.0.0.1:8765
```

**Terminal B — run the app in dev mode** (hot-reloads the frontend):

```powershell
npm run tauri dev
```

In dev mode the Tauri shell will also try to spawn the bundled sidecar; if you
are already running one manually on port 8765 that's fine — the frontend simply
talks to whichever is listening. The in-app banner reports sidecar/GPU status.

> Frontend-only iteration (no Rust, no Python): `npm run dev` and open
> `http://localhost:1420` in a browser. The UI works fully; generation is
> disabled because the sidecar isn't reachable, and the procedural Tiger I
> preview stands in for generated meshes.

---

## 5. Production build

Make sure step 3 has produced the sidecar exe, then:

```powershell
npm run tauri build
```

Output installers land in:

```
src-tauri\target\release\bundle\msi\*.msi
src-tauri\target\release\bundle\nsis\*-setup.exe
```

---

## 6. Code signing

Not configured for v1 — the installers are unsigned, so Windows SmartScreen
will warn on first run ("More info" → "Run anyway"). To sign later, add a
`tauri.bundle.windows.certificateThumbprint` (and timestamp URL) in
`src-tauri/tauri.conf.json` and supply a code-signing certificate. See the
Tauri Windows code-signing guide.

---

## 7. Troubleshooting

**`link.exe` not found / linker errors.** The VS Build Tools C++ workload is
missing or not on PATH. Reinstall *"Desktop development with C++"* and open a
fresh terminal.

**`torch.cuda.is_available()` is False at runtime.** The CPU build of PyTorch
is installed, or the NVIDIA driver doesn't match the CUDA runtime. Re-run the
torch install step in `setup-windows.ps1` (it installs the `cu121` wheels), and
update your GPU driver.

**TRELLIS native deps fail to build** (spconv / flash-attn / nvdiffrast).
These need the CUDA Toolkit and a working MSVC compiler. Install the CUDA
Toolkit 12.1+, then follow the per-package notes in the
[TRELLIS](https://github.com/microsoft/TRELLIS.2) repo. The sidecar guards the
TRELLIS import so the app still launches if generation deps are incomplete —
you'll see a clear error only when you press *Generate*.

**Out-of-memory on a 16 GB GPU.** `microsoft/TRELLIS.2-4B` is a large model.
See the VRAM note in `python-sidecar/README.md` for fallback options (original
TRELLIS model, allocator hints, community FP16 forks).

**Sidecar exe is huge.** Bundling torch + CUDA libraries makes the one-file exe
large (often >2 GB). That's expected; it's why the exe is gitignored and built
locally rather than committed.
