mod archive;
mod commands;
mod engine;
mod error;
mod folders;
mod job;
mod library;
mod link;
mod media;
mod migrate;
mod net;
mod process;
mod queue;
mod ytdlp;

use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_log::{RotationStrategy, TimezoneStrategy};

/// La persona quiere cerrar la ventana con descargas a medias: la interfaz le pregunta.
const CLOSE_REQUESTED_EVENT: &str = "close-requested";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrated = migrate::from_grabo();

    tauri::Builder::default()
        // Debe ser el primer plugin: si la app ya está abierta, se enfoca esa ventana en vez de abrir
        // otra (dos instancias descargarían el motor a la vez en la misma carpeta).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        // Registro en %LOCALAPPDATA%\com.bobina.desktop\logs para diagnosticar problemas en otro PC.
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
        .plugin(tauri_plugin_notification::init())
        .manage(queue::Downloads::default())
        .manage(commands::Probes::default())
        .setup(move |app| {
            for step in migrated {
                log::info!("{step}");
            }
            debug_assert_eq!(app.config().identifier, migrate::NEW_ID);
            let library = app.path().app_data_dir()?.join("biblioteca.json");
            app.manage(library::Library::open(library));
            engine::init(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<queue::Downloads>().is_busy() {
                    api.prevent_close();
                    let _ = window.emit(CLOSE_REQUESTED_EVENT, ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::probe_link,
            commands::cancel_probe,
            commands::quit,
            engine::engine_status,
            engine::retry_engine_setup,
            folders::folder_info,
            library::library_list,
            library::library_remove,
            library::library_import,
            media::open_media,
            queue::queue_snapshot,
            queue::enqueue,
            queue::cancel_item,
            queue::clear_waiting,
            queue::clear_finished,
            queue::retry_item,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
