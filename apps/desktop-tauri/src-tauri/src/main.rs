// PearOffice Tauri v2 native shell (Windows WebView2, zero Electron).
// Ensures the local offline loopback host is running cleanly and shuts it down on exit.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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

fn find_app_root() -> Option<PathBuf> {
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

fn find_node_exe(root: &PathBuf) -> PathBuf {
    let bundled = root.join("runtime").join("node.exe");
    if bundled.exists() {
        return bundled;
    }
    PathBuf::from("node")
}

fn ensure_local_host() -> Option<Child> {
    if port_ready() {
        return None;
    }
    let root = find_app_root()?;
    let node_bin = find_node_exe(&root);
    let mut cmd = Command::new(node_bin);
    cmd.arg(root.join("src").join("server").join("index.mjs"))
        .current_dir(&root);

    let bundled_x2t = root.join("vendor").join("converter").join("x2t.exe");
    if std::env::var_os("X2T_PATH").is_none() && bundled_x2t.exists() {
        cmd.env("X2T_PATH", bundled_x2t);
    }

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd.spawn().ok()?;

    let deadline = Instant::now() + Duration::from_secs(15);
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
