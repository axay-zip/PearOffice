// PearOffice Tauri v2 native shell (Windows WebView2, zero Electron).
// Spawns an isolated local loopback host on a free port with a one-time shutdown
// token, navigates the main window to it, and shuts down cleanly so temp files are removed.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::Manager;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct ServerState {
    child: Option<Child>,
    port: u16,
    token: String,
}

struct ServerGuard(Mutex<ServerState>);

impl Drop for ServerGuard {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.0.lock() {
            // Request graceful shutdown so the server cleans up its temp document folders.
            if guard.port > 0 && !guard.token.is_empty() {
                let addr = format!("127.0.0.1:{}", guard.port);
                if let Ok(mut stream) =
                    TcpStream::connect_timeout(&addr.parse().unwrap(), Duration::from_millis(500))
                {
                    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
                    let req = format!(
                        "POST /__shutdown HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-PearOffice-Token: {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                        guard.port, guard.token
                    );
                    let _ = stream.write_all(req.as_bytes());
                    let _ = stream.flush();
                }
            }
            if let Some(mut child) = guard.child.take() {
                for _ in 0..20 {
                    if let Ok(Some(_)) = child.try_wait() {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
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

fn make_token() -> String {
    let mut bytes = [0u8; 32];
    #[cfg(target_os = "windows")]
    {
        #[link(name = "bcrypt")]
        extern "system" {
            fn BCryptGenRandom(
                alg: *mut core::ffi::c_void,
                buf: *mut u8,
                len: u32,
                flags: u32,
            ) -> i32;
        }
        // BCRYPT_USE_SYSTEM_PREFERRED_RNG = 0x0000_0002
        let status = unsafe { BCryptGenRandom(core::ptr::null_mut(), bytes.as_mut_ptr(), 32, 2) };
        if status == 0 {
            return bytes.iter().map(|b| format!("{b:02x}")).collect();
        }
    }
    // Fallback mixes PID, stack address, and high-resolution timestamp.
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{:x}-{:x}-{:p}", std::process::id(), nanos, &bytes)
}

fn start_local_host() -> ServerState {
    let token = make_token();
    let Some(root) = find_app_root() else {
        return ServerState {
            child: None,
            port: 0,
            token,
        };
    };

    let node_bin = find_node_exe(&root);
    let mut cmd = Command::new(node_bin);
    cmd.arg(root.join("src").join("server").join("index.mjs"))
        .current_dir(&root)
        .env("PORT", "0")
        .env("PEAROFFICE_SHUTDOWN_TOKEN", &token)
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    let bundled_x2t = root.join("vendor").join("converter").join("x2t.exe");
    if std::env::var_os("X2T_PATH").is_none() && bundled_x2t.exists() {
        cmd.env("X2T_PATH", bundled_x2t);
    }

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let Ok(mut child) = cmd.spawn() else {
        return ServerState {
            child: None,
            port: 0,
            token,
        };
    };

    let mut port = 0u16;
    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        for line in reader.lines().flatten() {
            if let Some(rest) = line.strip_prefix("Ready at http://127.0.0.1:") {
                if let Some(port_str) = rest.split_whitespace().next() {
                    if let Ok(parsed) = port_str.parse::<u16>() {
                        port = parsed;
                        break;
                    }
                }
            }
        }
    }

    ServerState {
        child: Some(child),
        port,
        token,
    }
}

fn main() {
    let state = start_local_host();
    let url_str = if state.port > 0 {
        format!("http://127.0.0.1:{}", state.port)
    } else {
        // Fail closed: never trust whatever unknown process happens to listen on port 4870.
        "data:text/html;charset=utf-8,<html><body style='font-family:Segoe UI,sans-serif;padding:48px;color:%231d1d1f'><h2>PearOffice could not start its local server</h2><p>Please check that the installation is complete and try again.</p></body></html>".to_string()
    };
    let guard = ServerGuard(Mutex::new(state));

    tauri::Builder::default()
        .manage(guard)
        .setup(move |app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(url) = url_str.parse() {
                    let _ = window.navigate(url);
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run PearOffice Tauri shell");
}
