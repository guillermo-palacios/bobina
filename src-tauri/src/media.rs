//! Abrir un archivo descargado con la aplicación predeterminada de Windows (el reproductor).

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

/// Solo archivos multimedia: así la interfaz no puede usar este comando para ejecutar programas.
const MEDIA_EXTENSIONS: [&str; 7] = ["mp4", "mp3", "m4a", "webm", "mkv", "opus", "ogg"];

/// Por qué no se pudo abrir. Llega a la interfaz como texto: `"notMedia"`, `"missing"`, `"failed"`.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum OpenError {
    NotMedia,
    /// El archivo se ha movido o borrado desde que se descargó.
    Missing,
    Failed,
}

/// Reproduce `path` con la aplicación asociada a su tipo de archivo.
#[tauri::command]
pub fn open_media(app: AppHandle, path: PathBuf) -> Result<(), OpenError> {
    if !is_media(&path) {
        return Err(OpenError::NotMedia);
    }
    if !path.is_file() {
        return Err(OpenError::Missing);
    }
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|err| {
            log::error!("No se pudo abrir {}: {err}", path.display());
            OpenError::Failed
        })
}

fn is_media(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            MEDIA_EXTENSIONS
                .iter()
                .any(|media| media.eq_ignore_ascii_case(extension))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_media_files_can_be_opened() {
        assert!(is_media(Path::new(
            r"C:\Users\Ana\Downloads\Me at the zoo.mp4"
        )));
        assert!(is_media(Path::new(r"C:\Música\canción.MP3")));
        assert!(!is_media(Path::new(r"C:\Windows\System32\cmd.exe")));
        assert!(!is_media(Path::new(r"C:\script.bat")));
        assert!(!is_media(Path::new(r"C:\sin-extension")));
    }

    #[test]
    fn errors_reach_the_interface_as_short_codes() {
        assert_eq!(serde_json::to_value(OpenError::Missing).unwrap(), "missing");
        assert_eq!(
            serde_json::to_value(OpenError::NotMedia).unwrap(),
            "notMedia"
        );
    }
}
