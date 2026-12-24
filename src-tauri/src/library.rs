//! Biblioteca: todo lo que se ha descargado, en un archivo JSON propio.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::link;
use crate::ytdlp::{Clip, MediaFormat, Quality, VideoInfo, CLIP_SUFFIX};

pub const CHANGED_EVENT: &str = "library-changed";

/// Lo que distingue a un archivo de otro: dos descargas con lo mismo darían dos copias iguales.
#[derive(Clone, Copy, Debug)]
pub struct Wanted<'a> {
    pub url: &'a str,
    pub format: MediaFormat,
    pub quality: Quality,
    pub clip: Option<Clip>,
}

/// Un archivo guardado. Se identifica por su ruta: no puede haber dos en el mismo sitio.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    path: PathBuf,
    title: String,
    format: MediaFormat,
    #[serde(default)]
    uploader: Option<String>,
    #[serde(default)]
    thumbnail: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    /// Milisegundos desde 1970.
    saved_at: u64,
    /// Página del vídeo, calidad y fragmento. Hasta la versión 2.1 no se anotaban.
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    quality: Option<Quality>,
    #[serde(default)]
    clip: Option<Clip>,
}

impl Entry {
    pub fn new(video: &VideoInfo, wanted: Wanted, path: PathBuf) -> Self {
        let now = SystemTime::now().duration_since(UNIX_EPOCH);
        Entry {
            path,
            title: video.title.clone(),
            format: wanted.format,
            uploader: video.uploader.clone(),
            thumbnail: video.thumbnail.clone(),
            duration: video.duration,
            saved_at: now.map_or(0, |elapsed| elapsed.as_millis() as u64),
            url: Some(wanted.url.to_owned()),
            quality: Some(wanted.quality),
            clip: wanted.clip,
        }
    }

    fn is(&self, wanted: &Wanted) -> bool {
        // De lo antiguo no consta la calidad: se supone la normal, que es la que viene puesta.
        let quality = self.quality.unwrap_or_default();
        self.format == wanted.format
            && quality.for_format(self.format) == wanted.quality.for_format(wanted.format)
            && self.clip == wanted.clip
            && self.is_from(wanted.url)
    }

    fn is_from(&self, url: &str) -> bool {
        match &self.url {
            Some(own) => {
                own == url
                    || link::youtube_id(own).is_some_and(|id| link::youtube_id(url) == Some(id))
            }
            // De un fragmento antiguo no se sabe qué trozo es.
            None if self.title.ends_with(CLIP_SUFFIX) => false,
            None => {
                let id = self.thumbnail.as_deref().and_then(link::thumbnail_id);
                id.is_some() && id == link::youtube_id(url)
            }
        }
    }
}

/// Una entrada tal y como la ve la interfaz.
#[derive(Debug, Serialize)]
pub struct Listed {
    #[serde(flatten)]
    entry: Entry,
    /// El archivo se ha movido o borrado desde que se descargó.
    missing: bool,
}

pub struct Library {
    file: PathBuf,
    /// De la más reciente a la más antigua.
    entries: Mutex<Vec<Entry>>,
}

impl Library {
    pub fn open(file: PathBuf) -> Self {
        let entries = read(&file).unwrap_or_else(|err| {
            log::error!("Biblioteca ilegible, se empieza otra: {err}");
            // Se aparta en vez de borrarla, por si se puede recuperar a mano.
            let _ = std::fs::rename(&file, file.with_extension("estropeada.json"));
            Vec::new()
        });
        Library {
            file,
            entries: Mutex::new(entries),
        }
    }

    pub fn add(&self, entry: Entry) {
        self.change(|entries| {
            entries.retain(|existing| existing.path != entry.path);
            entries.insert(0, entry);
        });
    }

    /// Dónde está lo que se pide, si ya se había guardado y el archivo sigue en su sitio.
    pub fn find(&self, wanted: &Wanted) -> Option<PathBuf> {
        let same: Vec<PathBuf> = {
            let entries = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
            let same = entries.iter().filter(|entry| entry.is(wanted));
            same.map(|entry| entry.path.clone()).collect()
        };
        same.into_iter().find(|path| path.is_file())
    }

    fn remove(&self, path: &Path) {
        self.change(|entries| entries.retain(|entry| entry.path != path));
    }

    /// Añade lo que no estuviera ya (descargas hechas con la versión anterior).
    fn import(&self, old: Vec<Entry>) {
        self.change(|entries| {
            for entry in old {
                if !entries.iter().any(|existing| existing.path == entry.path) {
                    entries.push(entry);
                }
            }
            entries.sort_by_key(|entry| std::cmp::Reverse(entry.saved_at));
        });
    }

    fn change(&self, change: impl FnOnce(&mut Vec<Entry>)) {
        let mut entries = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
        change(&mut entries);
        if let Err(err) = write(&self.file, &entries) {
            log::error!("No se pudo guardar la biblioteca: {err}");
        }
    }

    fn list(&self) -> Vec<Listed> {
        let entries = self
            .entries
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone();
        entries
            .into_iter()
            .map(|entry| Listed {
                missing: !entry.path.is_file(),
                entry,
            })
            .collect()
    }
}

fn read(file: &Path) -> io::Result<Vec<Entry>> {
    match std::fs::read(file) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(err) => Err(err),
    }
}

/// Escribe aparte y luego sustituye: un apagón a mitad no deja la biblioteca a medias.
fn write(file: &Path, entries: &[Entry]) -> io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let partial = file.with_extension("nueva.json");
    std::fs::write(&partial, serde_json::to_vec_pretty(entries)?)?;
    std::fs::rename(&partial, file)
}

#[tauri::command(async)]
pub fn library_list(library: State<'_, Library>) -> Vec<Listed> {
    library.list()
}

/// Quita una entrada de la lista. El archivo, si existe, no se toca.
#[tauri::command(async)]
pub fn library_remove(library: State<'_, Library>, path: PathBuf) {
    library.remove(&path);
}

#[tauri::command(async)]
pub fn library_import(library: State<'_, Library>, entries: Vec<Entry>) {
    library.import(entries);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(path: &Path, saved_at: u64) -> Entry {
        Entry {
            path: path.to_path_buf(),
            title: format!("Título {saved_at}"),
            format: MediaFormat::Audio,
            uploader: None,
            thumbnail: None,
            duration: Some(3.0),
            saved_at,
            url: None,
            quality: None,
            clip: None,
        }
    }

    const URL: &str = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
    const WANTED: Wanted = Wanted {
        url: URL,
        format: MediaFormat::Video,
        quality: Quality::Normal,
        clip: None,
    };

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("bobina-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            Folder(dir)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn remembers_what_was_saved_and_notices_missing_files() {
        let dir = Folder::new("biblioteca");
        let file = dir.0.join("datos").join("biblioteca.json");
        let (here, gone) = (dir.0.join("a.mp3"), dir.0.join("b.mp3"));
        std::fs::write(&here, "a").unwrap();

        let library = Library::open(file.clone());
        library.add(entry(&here, 1));
        library.add(entry(&gone, 2));
        library.add(entry(&here, 3)); // se descargó otra vez: no se repite

        let reopened = Library::open(file).list();
        let seen: Vec<_> = reopened
            .iter()
            .map(|item| (item.entry.saved_at, item.missing))
            .collect();
        assert_eq!(seen, [(3, false), (2, true)]);
    }

    #[test]
    fn finds_only_the_very_same_thing_and_only_if_it_is_still_there() {
        let dir = Folder::new("repetidos");
        let library = Library::open(dir.0.join("biblioteca.json"));
        let video: VideoInfo =
            serde_json::from_value(serde_json::json!({ "url": URL, "title": "Zoo" })).unwrap();
        let save = |name: &str, wanted: Wanted| {
            let path = dir.0.join(name);
            std::fs::write(&path, "a").unwrap();
            library.add(Entry::new(&video, wanted, path.clone()));
            path
        };
        let clip = |start, end| Wanted {
            clip: Some(Clip { start, end }),
            ..WANTED
        };
        let audio = Wanted {
            format: MediaFormat::Audio,
            ..WANTED
        };
        let small = Wanted {
            quality: Quality::Small,
            ..WANTED
        };

        assert_eq!(library.find(&WANTED), None);
        let whole = save("entero.mp4", WANTED);
        assert_eq!(library.find(&WANTED), Some(whole.clone()));
        let other_link = Wanted {
            url: "https://youtu.be/jNQXAC9IVRw?si=x",
            ..WANTED
        };
        assert_eq!(library.find(&other_link), Some(whole.clone()));
        let other_video = Wanted {
            url: "https://youtu.be/aqz-KE-bpKQ",
            ..WANTED
        };
        for different in [audio, small, clip(5, 10), other_video] {
            assert_eq!(library.find(&different), None);
        }

        let piece = save("trozo.mp4", clip(5, 10));
        assert_eq!(library.find(&clip(5, 10)), Some(piece));
        assert_eq!(library.find(&clip(5, 11)), None);

        let song = save(
            "audio.mp3",
            Wanted {
                quality: Quality::Max,
                ..audio
            },
        );
        assert_eq!(library.find(&audio), Some(song));

        // Borrado el archivo, se puede volver a descargar; si hay otra copia, vale esa.
        std::fs::remove_file(&whole).unwrap();
        assert_eq!(library.find(&WANTED), None);
        let copy = save("copia.mp4", WANTED);
        assert_eq!(library.find(&WANTED), Some(copy));
    }

    #[test]
    fn recognises_what_older_versions_saved() {
        let dir = Folder::new("antiguos");
        let path = dir.0.join("a.mp4");
        std::fs::write(&path, "a").unwrap();
        let find = |title: &str, wanted: &Wanted| {
            let saved = serde_json::json!([{
                "path": path, "title": title, "format": "video", "savedAt": 1,
                "thumbnail": "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
            }]);
            let file = dir.0.join("biblioteca.json");
            std::fs::write(&file, saved.to_string()).unwrap();
            Library::open(file).find(wanted)
        };
        assert_eq!(find("Zoo", &WANTED), Some(path.clone()));
        let max = Wanted {
            quality: Quality::Max,
            ..WANTED
        };
        assert_eq!(find("Zoo", &max), None);
        assert_eq!(find("Zoo (fragmento)", &WANTED), None);
    }

    #[test]
    fn importing_does_not_replace_what_is_already_there() {
        let dir = Folder::new("importar");
        let library = Library::open(dir.0.join("biblioteca.json"));
        library.add(entry(Path::new("a"), 20));
        library.import(vec![entry(Path::new("a"), 1), entry(Path::new("b"), 30)]);
        library.remove(Path::new("no existe"));
        let order: Vec<_> = library.list().iter().map(|i| i.entry.saved_at).collect();
        assert_eq!(order, [30, 20]);
    }

    #[test]
    fn a_damaged_file_is_set_aside() {
        let dir = Folder::new("estropeada");
        let file = dir.0.join("biblioteca.json");
        std::fs::write(&file, "{ esto no").unwrap();
        assert!(Library::open(file.clone()).list().is_empty());
        assert!(!file.exists());
        assert!(dir.0.join("biblioteca.estropeada.json").is_file());
    }
}
