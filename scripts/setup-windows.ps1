<#
.SYNOPSIS
    Build the Mintforge Python sidecar into a single bundled executable.

.DESCRIPTION
    Run from the repo root on Windows. This script:
      1. checks prerequisites (Python 3.10/3.11, git),
      2. creates a virtual environment in python-sidecar\.venv,
      3. installs requirements,
      4. swaps in the CUDA 12.1 PyTorch build (replacing any CPU torch),
      5. verifies torch.cuda.is_available(),
      6. installs TRELLIS from the Microsoft GitHub repo,
      7. PyInstaller-bundles the sidecar to a one-file exe,
      8. copies it to src-tauri\binaries\ with the target-triple name Tauri expects.

.NOTES
    TRELLIS has heavy native dependencies (spconv, flash-attn, nvdiffrast,
    diffoctreerast, etc.). Its own setup may require the CUDA toolkit and a
    working C++ compiler. If a dependency fails, follow the TRELLIS repo README
    for that specific package; this script stops on first error.
#>

$ErrorActionPreference = "Stop"

function Write-Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "  [ok] $msg" -ForegroundColor Green }
function Write-Warn2($msg) { Write-Host "  [warn] $msg" -ForegroundColor Yellow }

$RepoRoot   = Split-Path -Parent $PSScriptRoot
$SidecarDir = Join-Path $RepoRoot "python-sidecar"
$VenvDir    = Join-Path $SidecarDir ".venv"
$BinariesDir = Join-Path $RepoRoot "src-tauri\binaries"
$TargetExe  = Join-Path $BinariesDir "mintforge-sidecar-x86_64-pc-windows-msvc.exe"

# --- 1. Prerequisites -------------------------------------------------------
Write-Step "Checking prerequisites"

$python = $null
foreach ($cmd in @("python", "py -3.11", "py -3.10")) {
    try {
        $ver = & cmd /c "$cmd --version 2>&1"
        if ($ver -match "Python 3\.(10|11)\.") {
            $python = $cmd
            Write-Ok "Found $ver"
            break
        }
    } catch { }
}
if (-not $python) {
    throw "Python 3.10 or 3.11 is required (3.12 is not yet supported by some TRELLIS deps). Install from python.org and re-run."
}

try { git --version | Out-Null; Write-Ok "git present" }
catch { throw "git is required to install TRELLIS from GitHub." }

# --- 2. Virtual environment -------------------------------------------------
Write-Step "Creating virtual environment"
if (Test-Path $VenvDir) {
    Write-Warn2 "Existing .venv found — reusing it."
} else {
    & cmd /c "$python -m venv `"$VenvDir`""
    Write-Ok "venv created at $VenvDir"
}

$VenvPy  = Join-Path $VenvDir "Scripts\python.exe"
$VenvPip = Join-Path $VenvDir "Scripts\pip.exe"

& $VenvPy -m pip install --upgrade pip wheel setuptools
Write-Ok "pip toolchain upgraded"

# --- 3. Base requirements ---------------------------------------------------
Write-Step "Installing base requirements"
& $VenvPip install -r (Join-Path $SidecarDir "requirements.txt")
& $VenvPip install pyinstaller
Write-Ok "Base requirements + PyInstaller installed"

# --- 4. CUDA PyTorch --------------------------------------------------------
Write-Step "Installing CUDA 12.1 PyTorch (replacing any CPU build)"
# Remove any CPU torch that slipped in, then install the cu121 wheels.
& $VenvPip uninstall -y torch torchvision 2>$null
& $VenvPip install torch torchvision --index-url https://download.pytorch.org/whl/cu121
Write-Ok "CUDA PyTorch installed"

# --- 5. Verify CUDA ---------------------------------------------------------
Write-Step "Verifying GPU availability"
$cudaCheck = & $VenvPy -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none')"
Write-Host "  torch.cuda.is_available() -> $($cudaCheck[0])"
if ($cudaCheck[0] -ne "True") {
    Write-Warn2 "CUDA not available in this environment. The bundled exe will still build, but generation requires an NVIDIA GPU + matching driver at runtime."
} else {
    Write-Ok "GPU detected: $($cudaCheck[1])"
}

# --- 6. TRELLIS -------------------------------------------------------------
Write-Step "Installing TRELLIS from GitHub"
# TODO:VERIFY — repo + install steps. TRELLIS.2 lives at
#   https://github.com/microsoft/TRELLIS.2
# and the original at https://github.com/microsoft/TRELLIS . Both ship a
# setup.sh with flags for native deps. On Windows the simplest path is to pip
# install the package and then add native deps individually. Adjust as needed.
$TrellisDir = Join-Path $env:TEMP "TRELLIS_build"
if (-not (Test-Path $TrellisDir)) {
    git clone --depth 1 https://github.com/microsoft/TRELLIS.2 $TrellisDir
}
Push-Location $TrellisDir
try {
    & $VenvPip install -e .
    Write-Ok "TRELLIS installed (editable)"
} catch {
    Write-Warn2 "TRELLIS install hit an error — consult the TRELLIS repo README for native deps (spconv, flash-attn, nvdiffrast). Continuing to bundle; the runtime import is also guarded."
} finally {
    Pop-Location
}

# --- 7. PyInstaller bundle --------------------------------------------------
Write-Step "Bundling sidecar with PyInstaller"
Push-Location $SidecarDir
try {
    & $VenvPy -m PyInstaller `
        --onefile `
        --name mintforge-sidecar `
        --collect-all torch `
        --collect-all torchvision `
        --collect-all transformers `
        --collect-all trellis2 `
        --collect-all trellis `
        --hidden-import uvicorn.logging `
        --hidden-import uvicorn.protocols `
        server.py
    Write-Ok "PyInstaller build complete"
} finally {
    Pop-Location
}

# --- 8. Copy to Tauri binaries ---------------------------------------------
Write-Step "Placing exe for Tauri externalBin"
New-Item -ItemType Directory -Force -Path $BinariesDir | Out-Null
$BuiltExe = Join-Path $SidecarDir "dist\mintforge-sidecar.exe"
if (-not (Test-Path $BuiltExe)) {
    throw "Expected build output not found at $BuiltExe"
}
Copy-Item $BuiltExe $TargetExe -Force
Write-Ok "Copied to $TargetExe"

Write-Host "`nDone. Now run:  npm run tauri build" -ForegroundColor Green
