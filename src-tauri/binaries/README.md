# Sidecar binaries

This directory holds the bundled Python sidecar executable that Tauri ships
inside the installer. It is produced by `scripts/setup-windows.ps1`, which runs
PyInstaller and copies the result here as:

```
mintforge-sidecar-x86_64-pc-windows-msvc.exe
```

Tauri's `externalBin` mechanism resolves `mintforge-sidecar` to that
target-triple-suffixed filename automatically.

The `.exe` itself is intentionally **not** committed (it is large and
machine-built) — see `.gitignore`. Run the setup script to generate it before
`npm run tauri build`.
