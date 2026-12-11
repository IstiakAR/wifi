#![allow(unused)]
mod wifi;

use tauri::command;
use tauri::Manager;
use wifi::*;

#[command]
async fn scan_networks(rescan: Option<bool>) -> Result<String, String> {
    let rescan = rescan.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || scan_wifi_networks(rescan))
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn scan_networks_warm() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(scan_wifi_networks_warm)
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn scan_saved_networks() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(scan_known_networks)
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn active_wifi_connection() -> Option<String> {
    tauri::async_runtime::spawn_blocking(get_active_wifi_connection)
        .await
        .ok()
        .flatten()
}

#[command]
async fn wifi_is_on() -> bool {
    tauri::async_runtime::spawn_blocking(get_wifi_radio_state)
        .await
        .unwrap_or(false)
}

#[command]
async fn wifi_on() {
    let _ = tauri::async_runtime::spawn_blocking(turn_wifi_on).await;
}

#[command]
async fn wifi_off() {
    let _ = tauri::async_runtime::spawn_blocking(turn_wifi_off).await;
}

#[command]
async fn connect_known(ssid: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || connect_to_known_wifi(&ssid))
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn connect_new(ssid: String, password: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || connect_to_new_wifi(&ssid, password.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn disconnect_wifi(ssid: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || wifi::disconnect_wifi(&ssid))
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn forget_wifi(ssid: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || wifi::forget_wifi(&ssid))
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn get_password(ssid: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || get_wifi_password(&ssid))
        .await
        .ok()
        .flatten()
}

#[command]
async fn setup_boot_scan() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(wifi::setup_boot_scan)
        .await
        .map_err(|e| e.to_string())?
}

#[command]
async fn update_password(ssid: String, password: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || modify_wifi_password(&ssid, &password))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Ensure only one instance runs and bring the existing window forward.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .invoke_handler(tauri::generate_handler![
            scan_networks,
            scan_networks_warm,
            scan_saved_networks,
            active_wifi_connection,
            wifi_on,
            wifi_off,
            wifi_is_on,
            connect_known,
            connect_new,
            disconnect_wifi,
            forget_wifi,
            get_password,
            update_password,
            setup_boot_scan
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
