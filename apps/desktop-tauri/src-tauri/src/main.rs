// PearOffice Tauri v2 native shell (Windows WebView2, zero Electron).
// Ensures the local offline loopback host is running cleanly and shuts it down on exit.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};

struct ServerGuard(Mutex<Option<Child>>);

impl Drop for ServerGuard {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.0.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

fn port_ready() -> bool {
    TcpStream::connect_timeout(
        &"127.0.0.1:4870".parse().unwrap(),
        Duration::from_millis(150),
    )
    .is_ok()
}

fn find_repo_root() -> Option<PathBuf> {
    let mut starts = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            starts.push(parent.to_path_buf());
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        starts.push(cwd);
    }
    for mut dir in starts {
        for _ in 0..8 {
            if dir.join("src").join("server").join("index.mjs").exists() {
                return Some(dir);
            }
            if !dir.pop() {
                break;
            }
        }
    }
    None
}

fn ensure_local_host() -> Option<Child> {
    if port_ready() {
        return None;
    }
    let root = find_repo_root()?;
    let child = Command::new("node")
        .arg("src/server/index.mjs")
        .current_dir(root)
        .spawn()
        .ok()?;

    let deadline = Instant::now() + Duration::from_secs(10);
    while Instant::now() < deadline {
        if port_ready() {
            break;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Some(child)
}

fn main() {
    let child = ensure_local_host();
    let guard = ServerGuard(Mutex::new(child));

    tauri::Builder::default()
        .manage(guard)
        .run(tauri::generate_context!())
        .expect("failed to run PearOffice Tauri shell");
}
