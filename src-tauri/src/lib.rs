mod archive;
mod download;
mod engine;
mod error;
mod folders;
mod job;
mod media;
mod net;
mod process;
mod ytdlp;

use tauri::Manager;
use tauri_plugin_log::{RotationStrategy, TimezoneStrategy};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Debe ser el primer plugin: si la app ya está abierta, se enfoca esa ventana en vez de abrir
        // otra (dos instancias descargarían el motor a la vez en la misma carpeta).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        // Log en %LOCALAPPDATA%\com.grabo.desktop\logs para diagnosticar problemas en otro PC.
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(RotationStrategy::KeepOne)
                .timezone_strategy(TimezoneStrategy::UseLocal)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(download::Downloads::default())
        .setup(|app| {
            engine::init(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine::engine_status,
            engine::retry_engine_setup,
            download::download_media,
            download::cancel_download,
            folders::folder_info,
            media::open_media
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
