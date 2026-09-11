//! Carpeta de destino: la última elegida (si sigue existiendo) o Descargas, con un nombre amigable
//! ("Descargas", "Escritorio"...) para mostrar en vez de la ruta completa.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderInfo {
    path: String,
    /// Nombre corto: "Descargas", "Escritorio"... o el de la propia carpeta.
    label: String,
}

/// Describe `path` si es una carpeta existente; si no (primera vez, carpeta borrada, un USB que ya
/// no está...), la carpeta Descargas del usuario.
#[tauri::command]
pub fn folder_info(app: AppHandle, path: Option<PathBuf>) -> Result<FolderInfo, String> {
    let resolver = app.path();
    let path = path
        .filter(|path| path.is_dir())
        .or_else(|| resolver.download_dir().ok().filter(|dir| dir.is_dir()))
        .or_else(|| resolver.home_dir().ok())
        .ok_or_else(|| "No se encontró la carpeta Descargas".to_owned())?;
    // Carpetas conocidas de Windows (resueltas aunque estén redirigidas, p. ej. a OneDrive).
    let known = [
        (resolver.download_dir(), "Descargas"),
        (resolver.desktop_dir(), "Escritorio"),
        (resolver.document_dir(), "Documentos"),
        (resolver.audio_dir(), "Música"),
        (resolver.video_dir(), "Vídeos"),
        (resolver.picture_dir(), "Imágenes"),
    ]
    .into_iter()
    .filter_map(|(dir, label)| Some((dir.ok()?, label)));
    Ok(FolderInfo {
        label: label_for(&path, known),
        path: path.to_string_lossy().into_owned(),
    })
}

fn label_for(path: &Path, known: impl IntoIterator<Item = (PathBuf, &'static str)>) -> String {
    known
        .into_iter()
        .find(|(dir, _)| same_path(dir, path))
        .map(|(_, label)| label.to_owned())
        .or_else(|| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        })
        // La raíz de una unidad ("D:\") no tiene nombre de carpeta.
        .unwrap_or_else(|| path.to_string_lossy().into_owned())
}

/// Windows no distingue mayúsculas, y el diálogo puede devolver la ruta con o sin barra final.
fn same_path(a: &Path, b: &Path) -> bool {
    let normalize = |path: &Path| {
        path.to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_lowercase()
    };
    normalize(a) == normalize(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn known() -> Vec<(PathBuf, &'static str)> {
        vec![
            (PathBuf::from(r"C:\Users\Ana\Downloads"), "Descargas"),
            (
                PathBuf::from(r"C:\Users\Ana\OneDrive\Escritorio"),
                "Escritorio",
            ),
        ]
    }

    #[test]
    fn known_folders_get_their_windows_name() {
        assert_eq!(
            label_for(Path::new(r"C:\Users\Ana\Downloads"), known()),
            "Descargas"
        );
        assert_eq!(
            label_for(Path::new(r"c:\users\ana\downloads\"), known()),
            "Descargas"
        );
        assert_eq!(
            label_for(Path::new(r"C:\Users\Ana\OneDrive\Escritorio"), known()),
            "Escritorio"
        );
    }

    #[test]
    fn other_folders_show_their_own_name() {
        assert_eq!(
            label_for(Path::new(r"D:\Música de papá"), known()),
            "Música de papá"
        );
        assert_eq!(label_for(Path::new(r"E:\"), known()), r"E:\");
    }
}
