#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::PathBuf, process::Command, time::Duration};
use tauri::{Manager, Emitter, menu::{Menu, MenuItem}, tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState}};

fn config_dir() -> PathBuf {
    if let Some(p) = std::env::var_os("HOURGLASS_CONFIG") { return p.into(); }
    if cfg!(windows) { PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("Hourglass") }
    else { PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".config/hourglass") }
}
fn base() -> String { format!("http://127.0.0.1:{}", std::env::var("HOURGLASS_PORT").unwrap_or("8931".into())) }
fn show(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); let _ = w.emit("window-visible", true); }
}
fn command(program: &std::path::Path) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    cmd
}
#[derive(serde::Serialize)]
struct Connection { base: String, token: String }

// Only this command can read the token; it is never passed on the command line or persisted in JS.
#[tauri::command]
async fn connect(app: tauri::AppHandle) -> Result<Connection, String> {
    let client = reqwest::Client::builder().timeout(Duration::from_secs(2)).build().map_err(|e| e.to_string())?;
    let healthy = || async { client.get(format!("{}/health", base())).send().await.is_ok_and(|r| r.status().is_success()) };
    if !healthy().await {
        let root = std::env::var_os("HOURGLASS_ROOT").map(PathBuf::from).unwrap_or_else(|| {
            if cfg!(debug_assertions) { PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..") }
            else { app.path().resource_dir().unwrap_or_default() }
        });
        let script = root.join(if cfg!(windows) { "windows/sidecar/hourglassd.js" } else { "linux/sidecar/hourglassd.js" });
        let bundled_node = root.join(if cfg!(windows) { "node/node.exe" } else { "node/bin/node" });
        let node = if bundled_node.exists() { bundled_node } else { PathBuf::from("node") };
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        command(&node).arg(&script).env("HOURGLASS_DESKTOP_EXE", exe).current_dir(&root)
            .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null())
            .spawn().map_err(|e| format!("Could not start Hourglass service: {e}"))?;
        let mut ready = false;
        for _ in 0..60 { if healthy().await { ready = true; break; } tokio::time::sleep(Duration::from_millis(200)).await; }
        if !ready { return Err("The Hourglass service did not start. Check its log and Node runtime.".into()); }
    }
    let token = std::fs::read_to_string(config_dir().join("token")).map_err(|e| format!("Could not read service token: {e}"))?.trim().to_owned();
    let watch_token = token.clone();
    tauri::async_runtime::spawn(async move {
        let client = reqwest::Client::builder().timeout(Duration::from_secs(30)).build().unwrap();
        let mut since: Option<u64> = None;
        loop {
            let path = since.map(|s| format!("/api/window?since={s}")).unwrap_or("/api/window".into());
            let response = client.get(format!("{}{path}", base())).bearer_auth(&watch_token).send().await;
            if let Ok(r) = response { if let Ok(d) = r.json::<serde_json::Value>().await {
                if let Some(seq) = d["show_seq"].as_u64() { if since.is_some_and(|s| s != seq) { show(&app); } since = Some(seq); }
            } }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    });
    Ok(Connection { base: base(), token })
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .invoke_handler(tauri::generate_handler![connect])
        .setup(|app| {
            let open = MenuItem::with_id(app, "show", "Show Hourglass", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Hourglass", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            TrayIconBuilder::new().icon(app.default_window_icon().unwrap().clone()).tooltip("Hourglass")
                .menu(&menu).show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show(app),
                    "quit" => { let app = app.clone(); tauri::async_runtime::spawn(async move {
                        if let Ok(token) = std::fs::read_to_string(config_dir().join("token")) {
                            let _ = reqwest::Client::new().post(format!("{}/api/quit", base())).bearer_auth(token.trim()).send().await;
                        }
                        app.exit(0);
                    }); }, _ => {}
                })
                .on_tray_icon_event(|tray, e| { if matches!(e, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }) { show(tray.app_handle()); } })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|w, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => { api.prevent_close(); let _ = w.emit("window-visible", false); let _ = w.hide(); },
            tauri::WindowEvent::Focused(_) => { let visible = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false); let _ = w.emit("window-visible", visible); },
            _ => {}
        })
        .run(tauri::generate_context!()).expect("Hourglass could not start");
}
