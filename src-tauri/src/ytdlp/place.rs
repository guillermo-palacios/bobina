//! Mover el archivo terminado a la carpeta elegida, sin pisar nunca otro.

use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// Cuánto se espera a que otro programa suelte el archivo.
const PATIENCE: Duration = Duration::from_secs(5);

/// Mueve `file` a `dest_dir`. Si ya hay uno con ese nombre, lo llama «Título (2)», «Título (3)»...
/// `suffix` se añade al título (p. ej., « (fragmento)»).
pub fn place(file: &Path, dest_dir: &Path, suffix: &str) -> io::Result<PathBuf> {
    let stem = file
        .file_stem()
        .ok_or(io::ErrorKind::InvalidInput)?
        .to_string_lossy();
    let extension = file
        .extension()
        .map(|extension| format!(".{}", extension.to_string_lossy()))
        .unwrap_or_default();
    let mut target = dest_dir.join(format!("{stem}{suffix}{extension}"));
    let mut copy = 2;
    while target.exists() {
        target = dest_dir.join(format!("{stem}{suffix} ({copy}){extension}"));
        copy += 1;
    }
    move_file(file, &target)?;
    Ok(target)
}

fn move_file(from: &Path, to: &Path) -> io::Result<()> {
    match rename(from, to) {
        Err(err) if err.kind() == io::ErrorKind::CrossesDevices => {}
        result => return result,
    }
    // Otro disco o un USB: se copia con un nombre provisional, así nunca se ve un archivo a medias.
    let mut partial = to.as_os_str().to_owned();
    partial.push(".part");
    let partial = PathBuf::from(partial);
    let copied = std::fs::copy(from, &partial).and_then(|_| rename(&partial, to));
    if copied.is_err() {
        let _ = std::fs::remove_file(&partial);
    } else {
        let _ = std::fs::remove_file(from);
    }
    copied
}

/// El antivirus o OneDrive pueden tener abierto un archivo recién creado: se espera a que acaben.
fn rename(from: &Path, to: &Path) -> io::Result<()> {
    const SHARING_VIOLATION: i32 = 32;
    let deadline = Instant::now() + PATIENCE;
    loop {
        match std::fs::rename(from, to) {
            Err(err)
                if err.raw_os_error() == Some(SHARING_VIOLATION) && Instant::now() < deadline =>
            {
                std::thread::sleep(Duration::from_millis(100));
            }
            result => return result,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::os::windows::fs::OpenOptionsExt;

    #[test]
    fn waits_for_the_antivirus_to_let_go() {
        let root = std::env::temp_dir().join(format!("bobina-ocupado-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let (from, to) = (root.join("a.mp3"), root.join("b.mp3"));
        fs::write(&from, "a").unwrap();
        let busy = fs::File::options()
            .read(true)
            .share_mode(0)
            .open(&from)
            .unwrap();
        assert!(fs::rename(&from, &to).is_err());
        let scan = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(busy);
        });
        rename(&from, &to).unwrap();
        assert_eq!(fs::read_to_string(&to).unwrap(), "a");
        scan.join().unwrap();
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn never_overwrites_a_file_with_the_same_name() {
        let root = std::env::temp_dir().join(format!("bobina-place-{}", std::process::id()));
        let (from, dest) = (root.join("from"), root.join("dest"));
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&dest).unwrap();
        let file = from.join("Canción. Vol. 2.mp3");

        let mut names = Vec::new();
        for (content, suffix) in [("a", ""), ("b", ""), ("c", " (fragmento)"), ("d", "")] {
            fs::write(&file, content).unwrap();
            let placed = place(&file, &dest, suffix).unwrap();
            assert_eq!(fs::read_to_string(&placed).unwrap(), content);
            assert!(!file.exists());
            names.push(placed.file_name().unwrap().to_string_lossy().into_owned());
        }
        assert_eq!(
            names,
            [
                "Canción. Vol. 2.mp3",
                "Canción. Vol. 2 (2).mp3",
                "Canción. Vol. 2 (fragmento).mp3",
                "Canción. Vol. 2 (3).mp3",
            ]
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_missing_folder_is_an_error() {
        let file = std::env::temp_dir().join(format!("bobina-suelto-{}.mp3", std::process::id()));
        fs::write(&file, "a").unwrap();
        assert!(place(&file, Path::new(r"C:\no\existe\nunca"), "").is_err());
        fs::remove_file(&file).unwrap();
    }
}
