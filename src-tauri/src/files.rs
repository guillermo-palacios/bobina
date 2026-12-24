//! Mover archivos y carpetas sin quedarse a medias.

use std::io::{self, ErrorKind};
use std::path::Path;
use std::time::Duration;
use std::{fs, thread};

/// Windows puede mantener bloqueado unos instantes un archivo recién creado (antivirus,
/// indexador), así que el renombrado se reintenta antes de darlo por fallido.
pub fn rename(from: &Path, to: &Path) -> io::Result<()> {
    let mut attempt = 1;
    loop {
        match fs::rename(from, to) {
            Err(err) if attempt < 10 && err.kind() != ErrorKind::NotFound => {
                thread::sleep(Duration::from_millis(300));
                attempt += 1;
            }
            result => return result,
        }
    }
}

/// Pone la carpeta `new` en el sitio de `current`. Si no se puede, `current` se queda como estaba.
pub fn replace_dir(new: &Path, current: &Path) -> io::Result<()> {
    let old = current.with_extension("anterior");
    let _ = fs::remove_dir_all(&old);
    let existed = current.exists();
    if existed {
        rename(current, &old)?;
    }
    if let Err(err) = rename(new, current) {
        if existed {
            let _ = fs::rename(&old, current);
        }
        return Err(err);
    }
    let _ = fs::remove_dir_all(&old);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_is_replaced_whole_or_not_at_all() {
        let root = std::env::temp_dir().join(format!("bobina-carpetas-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (new, current) = (root.join("nueva"), root.join("actual"));
        let content = || fs::read_to_string(current.join("a.txt")).unwrap();
        let prepare = |text: &str| {
            fs::create_dir_all(&new).unwrap();
            fs::write(new.join("a.txt"), text).unwrap();
        };

        prepare("uno");
        replace_dir(&new, &current).unwrap();
        assert_eq!(content(), "uno");

        prepare("dos");
        fs::write(current.join("sobra.txt"), "").unwrap();
        replace_dir(&new, &current).unwrap();
        assert_eq!(content(), "dos");
        assert!(!current.join("sobra.txt").exists());

        // Sin carpeta nueva que poner, la que había sigue en su sitio.
        assert!(replace_dir(&new, &current).is_err());
        assert_eq!(content(), "dos");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(&root).unwrap();
    }
}
