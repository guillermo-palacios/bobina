//! Primer arranque de Bobina en un ordenador que ya tenía Grabo (la versión 0.2).
//!
//! Aprovecha el motor que ya estaba descargado (unos 290 MB) y las preferencias de la interfaz.
//! Grabo sigue funcionando: sus carpetas no se tocan.

use std::path::Path;
use std::{fs, io};

const OLD_ID: &str = "com.grabo.desktop";
pub const NEW_ID: &str = "com.bobina.desktop";
/// Donde WebView2 guarda el `localStorage` de la interfaz.
const WEB_STORAGE: &str = r"EBWebView\Default\Local Storage";

/// Debe llamarse antes de crear la ventana: después, WebView2 ya ha creado su propia carpeta.
/// Devuelve qué se ha hecho, para el registro (que en ese momento todavía no está en marcha).
pub fn from_grabo() -> Vec<String> {
    let mut done = Vec::new();
    for (variable, inner) in [("APPDATA", "bin"), ("LOCALAPPDATA", WEB_STORAGE)] {
        let Some(base) = std::env::var_os(variable) else {
            continue;
        };
        let base = Path::new(&base);
        let from = base.join(OLD_ID).join(inner);
        let to = base.join(NEW_ID).join(inner);
        match bring(&from, &to) {
            Ok(true) => done.push(format!("Recuperado de Grabo: {inner}")),
            Ok(false) => {}
            Err(err) => done.push(format!("No se pudo recuperar de Grabo {inner}: {err}")),
        }
    }
    done
}

/// Trae la carpeta `from` a `to`, si existe y `to` no. Se prepara aparte y se renombra al final:
/// nunca queda a medias.
fn bring(from: &Path, to: &Path) -> io::Result<bool> {
    if to.exists() || !from.is_dir() {
        return Ok(false);
    }
    let partial = to.with_extension("trayendo");
    let _ = fs::remove_dir_all(&partial);
    let result = copy_dir(from, &partial).and_then(|()| fs::rename(&partial, to));
    if result.is_err() {
        let _ = fs::remove_dir_all(&partial);
    }
    result.map(|()| true)
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        // Restos de una instalación a medias y cerrojos de una app abierta.
        if name == ".tmp" || name == "LOCK" {
            continue;
        }
        let (source, target) = (entry.path(), to.join(&name));
        if entry.file_type()?.is_dir() {
            copy_dir(&source, &target)?;
        } else if !is_program(&source) || fs::hard_link(&source, &target).is_err() {
            fs::copy(&source, &target)?;
        }
    }
    Ok(())
}

/// Los programas del motor se enlazan en vez de copiarse: es instantáneo y no ocupa el doble. Es
/// seguro porque nadie los modifica; al actualizarse, se sustituyen por otro archivo.
fn is_program(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension == "exe" || extension == "dll")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn brings_everything_once_and_leaves_the_original() {
        let root = std::env::temp_dir().join(format!("bobina-migrar-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (from, to) = (root.join("viejo/bin"), root.join("nuevo/bin"));
        fs::create_dir_all(from.join("dentro")).unwrap();
        fs::create_dir_all(from.join(".tmp")).unwrap();
        fs::write(from.join("yt-dlp.exe"), "motor").unwrap();
        fs::write(from.join("dentro/000003.log"), "datos").unwrap();

        assert!(bring(&from, &to).unwrap());
        assert_eq!(fs::read_to_string(to.join("yt-dlp.exe")).unwrap(), "motor");
        assert_eq!(
            fs::read_to_string(to.join("dentro/000003.log")).unwrap(),
            "datos"
        );
        assert!(!to.join(".tmp").exists());
        assert!(from.join("yt-dlp.exe").is_file());

        // Sustituir un programa (como hace una actualización) no afecta al original.
        fs::write(root.join("yt-dlp.new"), "motor nuevo").unwrap();
        fs::rename(root.join("yt-dlp.new"), to.join("yt-dlp.exe")).unwrap();
        assert_eq!(
            fs::read_to_string(from.join("yt-dlp.exe")).unwrap(),
            "motor"
        );

        // La segunda vez no hace nada, y sin versión anterior tampoco.
        assert!(!bring(&from, &to).unwrap());
        assert!(!bring(&root.join("no existe"), &root.join("otro")).unwrap());
        fs::remove_dir_all(&root).unwrap();
    }
}
