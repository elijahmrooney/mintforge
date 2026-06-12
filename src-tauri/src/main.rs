// Mintforge — Tauri shell.
//
// Responsibilities:
//   * spawn the bundled Python sidecar (mintforge-sidecar) on startup,
//   * forward its stdout/stderr to the Rust console AND emit `sidecar-log`
//     events to the frontend,
//   * expose a `get_app_data_dir` command for the model cache path.
//
// The sidecar binds to 127.0.0.1:8765; the frontend talks to it over HTTP.

#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

use tauri::api::process::{Command, CommandEvent};
use tauri::Manager;

#[derive(Clone, serde::Serialize)]
struct LogPayload {
    line: String,
    stream: String, // "stdout" | "stderr" | "system"
}

#[tauri::command]
fn get_app_data_dir(app: tauri::AppHandle) -> Result<String, String> {
    app.path_resolver()
        .app_local_data_dir()
        .map(|p| p.join("models").to_string_lossy().into_owned())
        .ok_or_else(|| "Could not resolve app local data dir".into())
}

fn spawn_sidecar(app: &tauri::AppHandle) {
    let handle = app.clone();

    // Resolve the bundled sidecar binary by its base name; Tauri appends the
    // platform target triple automatically.
    let command = match Command::new_sidecar("mintforge-sidecar") {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[mintforge] failed to locate sidecar: {e}");
            let _ = app.emit_all(
                "sidecar-log",
                LogPayload {
                    line: format!("Failed to locate sidecar binary: {e}"),
                    stream: "system".into(),
                },
            );
            return;
        }
    };

    let (mut rx, _child) = match command.spawn() {
        Ok(pair) => pair,
        Err(e) => {
            eprintln!("[mintforge] failed to spawn sidecar: {e}");
            let _ = app.emit_all(
                "sidecar-log",
                LogPayload {
                    line: format!("Failed to spawn sidecar: {e}"),
                    stream: "system".into(),
                },
            );
            return;
        }
    };

    println!("[mintforge] sidecar spawned");

    // Pump the sidecar's output to console + frontend on a background task.
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    println!("[sidecar] {line}");
                    let _ = handle.emit_all(
                        "sidecar-log",
                        LogPayload { line, stream: "stdout".into() },
                    );
                }
                CommandEvent::Stderr(line) => {
                    eprintln!("[sidecar:err] {line}");
                    let _ = handle.emit_all(
                        "sidecar-log",
                        LogPayload { line, stream: "stderr".into() },
                    );
                }
                CommandEvent::Terminated(payload) => {
                    let msg = format!("sidecar terminated: code={:?}", payload.code);
                    eprintln!("[mintforge] {msg}");
                    let _ = handle.emit_all(
                        "sidecar-log",
                        LogPayload { line: msg, stream: "system".into() },
                    );
                }
                CommandEvent::Error(err) => {
                    eprintln!("[mintforge] sidecar error: {err}");
                    let _ = handle.emit_all(
                        "sidecar-log",
                        LogPayload { line: err, stream: "system".into() },
                    );
                }
                _ => {}
            }
        }
    });
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_app_data_dir])
        .setup(|app| {
            spawn_sidecar(&app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Mintforge");
}
