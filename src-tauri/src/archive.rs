//! Extracción selectiva de archivos de un `.zip`.

use std::fs::File;
use std::io::{self, BufReader, BufWriter, Write};
use std::path::Path;

use crate::error::AppError;

/// Extrae en `dest`, sin subcarpetas, los archivos del zip cuya ruta acepta `select`.
/// Devuelve los nombres de los archivos extraídos.
pub fn extract(
    zip_path: &Path,
    dest: &Path,
    select: fn(&str) -> bool,
) -> Result<Vec<String>, AppError> {
    let mut archive = zip::ZipArchive::new(BufReader::new(File::open(zip_path)?))?;
    let mut extracted = Vec::new();
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        if !entry.is_file() || !select(entry.name()) {
            continue;
        }
        // Solo se conserva el nombre del archivo, así ninguna entrada puede escribir fuera de `dest`.
        let Some(name) = file_name(entry.name()).map(str::to_owned) else {
            continue;
        };
        let mut out = BufWriter::new(File::create(dest.join(&name))?);
        // La lectura completa de la entrada verifica su CRC: un zip corrupto falla aquí.
        io::copy(&mut entry, &mut out)?;
        out.flush()?;
        extracted.push(name);
    }
    Ok(extracted)
}

/// Extrae en `dest` el zip entero, con sus carpetas.
pub fn extract_all(zip_path: &Path, dest: &Path) -> Result<(), AppError> {
    std::fs::create_dir_all(dest)?;
    // No escribe fuera de `dest` aunque una entrada lleve `..`, y comprueba el CRC de cada archivo.
    zip::ZipArchive::new(BufReader::new(File::open(zip_path)?))?.extract(dest)?;
    Ok(())
}

/// Último segmento de una ruta dentro de un zip, si es un nombre de archivo válido.
pub fn file_name(path: &str) -> Option<&str> {
    let name = path.rsplit(['/', '\\']).next()?;
    let valid = !name.is_empty() && name != "." && name != ".." && !name.contains(':');
    valid.then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::write::SimpleFileOptions;

    #[test]
    fn file_name_takes_last_segment_and_rejects_unsafe_names() {
        assert_eq!(file_name("root/bin/ffmpeg.exe"), Some("ffmpeg.exe"));
        assert_eq!(file_name("root\\bin\\ffmpeg.exe"), Some("ffmpeg.exe"));
        assert_eq!(file_name("deno.exe"), Some("deno.exe"));
        assert_eq!(file_name("root/bin/"), None);
        assert_eq!(file_name("root/.."), None);
        assert_eq!(file_name("C:evil.exe"), None);
    }

    #[test]
    fn extracts_only_selected_files_flat_into_dest() {
        let dir = std::env::temp_dir().join(format!("bobina-zip-{}", std::process::id()));
        let dest = dir.join("out");
        std::fs::create_dir_all(&dest).unwrap();
        let zip_path = dir.join("test.zip");

        let mut writer = zip::ZipWriter::new(File::create(&zip_path).unwrap());
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        for (name, content) in [
            ("root/bin/keep.exe", "exe"),
            ("root/bin/skip.txt", "txt"),
            ("root/bin/../../escape.exe", "escape"),
        ] {
            writer.start_file(name, options).unwrap();
            writer.write_all(content.as_bytes()).unwrap();
        }
        writer.finish().unwrap();

        let mut files = extract(&zip_path, &dest, |path| path.ends_with(".exe")).unwrap();
        files.sort();
        assert_eq!(files, ["escape.exe", "keep.exe"]);
        assert_eq!(
            std::fs::read_to_string(dest.join("keep.exe")).unwrap(),
            "exe"
        );
        // La entrada con `..` acaba dentro de `dest`, no fuera.
        assert!(dest.join("escape.exe").is_file());
        assert!(!dir.join("escape.exe").exists());

        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn extracts_everything_keeping_the_folders() {
        let dir = std::env::temp_dir().join(format!("bobina-zip-todo-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let zip_path = dir.join("test.zip");
        let mut writer = zip::ZipWriter::new(File::create(&zip_path).unwrap());
        for name in ["yt-dlp.exe", "_internal/lib/a.pyd"] {
            writer
                .start_file(name, SimpleFileOptions::default())
                .unwrap();
            writer.write_all(name.as_bytes()).unwrap();
        }
        writer.finish().unwrap();

        let dest = dir.join("dentro/yt-dlp");
        extract_all(&zip_path, &dest).unwrap();
        assert!(dest.join("yt-dlp.exe").is_file());
        assert!(dest.join("_internal/lib/a.pyd").is_file());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
