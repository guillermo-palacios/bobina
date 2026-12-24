//! Cola de descargas: se hacen de una en una y se pueden añadir más mientras tanto.
//!
//! [`Queue`] es la lista y sus reglas, sin hilos ni Tauri. [`Downloads`] la comparte con la
//! interfaz: cada cambio de la lista se envía entero ([`QUEUE_EVENT`]) con un número de revisión
//! creciente, y el avance de la descarga en curso, aparte ([`PROGRESS_EVENT`]).

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::Probes;
use crate::engine::{self, Engine};
use crate::library::{self, Library, Wanted};
use crate::ytdlp::{
    self, Clip, Control, Failure, Lookup, MediaFormat, Problem, Quality, Request, Stage, UserError,
    VideoInfo,
};

pub const QUEUE_EVENT: &str = "queue";
pub const PROGRESS_EVENT: &str = "queue-progress";

/// Intervalo mínimo entre dos avisos de porcentaje (yt-dlp informa muchas veces por segundo).
const PROGRESS_THROTTLE: Duration = Duration::from_millis(100);

/// Lo que la interfaz pide descargar.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewItem {
    pub video: VideoInfo,
    pub format: MediaFormat,
    #[serde(default)]
    pub quality: Quality,
    #[serde(default)]
    pub clip: Option<Clip>,
    #[serde(skip)]
    pub lookup: Option<Arc<Lookup>>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum ItemState {
    Waiting,
    Active {
        progress: Stage,
    },
    Done {
        path: PathBuf,
        /// Ya estaba en el ordenador: no se ha vuelto a descargar.
        repeated: bool,
    },
    Failed {
        error: UserError,
    },
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    id: u64,
    video: VideoInfo,
    format: MediaFormat,
    #[serde(skip)]
    quality: Quality,
    #[serde(skip)]
    clip: Option<Clip>,
    /// La consulta del vídeo, si ya se ha hecho o está en marcha.
    #[serde(skip)]
    lookup: Option<Arc<Lookup>>,
    dest_dir: PathBuf,
    state: ItemState,
}

impl Item {
    /// El vídeo tal y como queda guardado: de un fragmento, solo cuenta el fragmento.
    fn saved_as(&self) -> VideoInfo {
        let mut video = self.video.clone();
        // Si se guardó nada más pegar el enlace, la duración llegó después.
        if video.duration.is_none() {
            video.duration = self.lookup.as_ref().and_then(|lookup| lookup.duration());
        }
        if let Some(clip) = self.clip {
            video.title.push_str(ytdlp::CLIP_SUFFIX);
            video.duration = Some(f64::from(clip.seconds()));
        }
        video
    }

    fn wanted(&self) -> Wanted<'_> {
        Wanted {
            url: &self.video.url,
            format: self.format,
            quality: self.quality,
            clip: self.clip,
        }
    }

    fn is_finished(&self) -> bool {
        matches!(
            self.state,
            ItemState::Done { .. } | ItemState::Failed { .. }
        )
    }
}

#[derive(Default)]
pub struct Queue {
    revision: u64,
    last_id: u64,
    items: Vec<Item>,
}

#[derive(Clone, Debug, Serialize)]
pub struct QueueSnapshot {
    revision: u64,
    items: Vec<Item>,
}

impl Queue {
    fn snapshot(&self) -> QueueSnapshot {
        QueueSnapshot {
            revision: self.revision,
            items: self.items.clone(),
        }
    }

    /// Añade al final. Si lo anterior ya había terminado, empieza una tanda nueva.
    fn add(&mut self, new: Vec<NewItem>, dest_dir: &std::path::Path) {
        if !self.is_busy() {
            self.items.clear();
        }
        for item in new {
            self.last_id += 1;
            self.items.push(Item {
                id: self.last_id,
                video: item.video,
                format: item.format,
                quality: item.quality,
                clip: item.clip.filter(|clip| clip.seconds() > 0),
                lookup: item.lookup,
                dest_dir: dest_dir.to_path_buf(),
                state: ItemState::Waiting,
            });
        }
        self.revision += 1;
    }

    /// Queda algo descargándose o esperando.
    fn is_busy(&self) -> bool {
        self.items.iter().any(|item| !item.is_finished())
    }

    fn start_next(&mut self) -> Option<Item> {
        let next = self
            .items
            .iter_mut()
            .find(|item| item.state == ItemState::Waiting)?;
        next.state = ItemState::Active {
            progress: Stage::Starting,
        };
        self.revision += 1;
        Some(next.clone())
    }

    fn set_state(&mut self, id: u64, state: ItemState) {
        if let Some(item) = self.items.iter_mut().find(|item| item.id == id) {
            item.state = state;
            if item.is_finished() {
                item.lookup = None; // si se repite, se pregunta de nuevo
            }
            self.revision += 1;
        }
    }

    /// Mientras se descarga un vídeo, la consulta que conviene ir haciendo: la del siguiente.
    fn prepare_next(&mut self) -> Option<Arc<Lookup>> {
        let is_active = |item: &Item| matches!(item.state, ItemState::Active { .. });
        if !self.items.iter().any(is_active) {
            return None;
        }
        let next = self
            .items
            .iter_mut()
            .find(|item| item.state == ItemState::Waiting)?;
        if next.lookup.is_some() {
            return None;
        }
        let lookup = Arc::new(Lookup::new(&next.video.url));
        next.lookup = Some(lookup.clone());
        Some(lookup)
    }

    fn remove(&mut self, id: u64) {
        self.items.retain(|item| item.id != id);
        self.revision += 1;
    }

    fn clear_waiting(&mut self) {
        self.items.retain(|item| item.state != ItemState::Waiting);
        self.revision += 1;
    }

    fn clear_finished(&mut self) {
        self.items.retain(|item| !item.is_finished());
        self.revision += 1;
    }

    /// Vuelve a poner al final de la cola lo que falló.
    fn retry(&mut self, id: u64) {
        let failed = |item: &Item| item.id == id && matches!(item.state, ItemState::Failed { .. });
        if let Some(index) = self.items.iter().position(failed) {
            let mut item = self.items.remove(index);
            item.state = ItemState::Waiting;
            self.items.push(item);
            self.revision += 1;
        }
    }

    fn is_active(&self, id: u64) -> bool {
        self.items
            .iter()
            .any(|item| item.id == id && matches!(item.state, ItemState::Active { .. }))
    }
}

#[derive(Default)]
struct Shared {
    queue: Queue,
    /// Hay un hilo vaciando la cola.
    working: bool,
    /// Para detener la descarga en curso; cada una tiene el suyo.
    control: Arc<Control>,
}

#[derive(Default)]
pub struct Downloads(Mutex<Shared>);

impl Downloads {
    fn lock(&self) -> MutexGuard<'_, Shared> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn is_busy(&self) -> bool {
        self.lock().queue.is_busy()
    }

    /// Vacía la cola y detiene lo que esté en marcha (al cerrar la app).
    pub fn stop(&self) {
        let mut shared = self.lock();
        shared.queue.clear_waiting();
        shared.control.cancel();
    }

    /// Cambia la cola y se lo cuenta a la interfaz.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut Queue) -> T) -> T {
        let mut shared = self.lock();
        let result = change(&mut shared.queue);
        // Se envía sin soltar el cerrojo: así los avisos salen en el orden de los cambios.
        emit(app, QUEUE_EVENT, &shared.queue.snapshot());
        result
    }
}

fn emit(app: &AppHandle, event: &str, payload: &impl Serialize) {
    if let Err(err) = app.emit(event, payload) {
        log::warn!("No se pudo enviar «{event}» a la interfaz: {err}");
    }
}

#[tauri::command]
pub fn queue_snapshot(downloads: State<'_, Downloads>) -> QueueSnapshot {
    downloads.lock().queue.snapshot()
}

/// Pone vídeos en la cola, que empieza a vaciarse sola.
#[tauri::command]
pub fn enqueue(app: AppHandle, mut items: Vec<NewItem>, dest_dir: PathBuf) {
    log::info!("A la cola: {} para {}", items.len(), dest_dir.display());
    let probes = app.state::<Probes>();
    for item in &mut items {
        item.lookup = probes.claim(&item.video.url);
    }
    app.state::<Downloads>()
        .change(&app, |queue| queue.add(items, &dest_dir));
    work(&app);
    prepare_next(&app);
}

/// Quita un vídeo de la cola; si es el que se está descargando, detiene la descarga.
#[tauri::command]
pub fn cancel_item(app: AppHandle, id: u64) {
    let downloads = app.state::<Downloads>();
    {
        let shared = downloads.lock();
        if shared.queue.is_active(id) {
            // El hilo que descarga lo quitará de la lista en cuanto se detenga.
            shared.control.cancel();
            return;
        }
    }
    downloads.change(&app, |queue| queue.remove(id));
    prepare_next(&app);
}

#[tauri::command]
pub fn clear_waiting(app: AppHandle) {
    app.state::<Downloads>().change(&app, Queue::clear_waiting);
}

#[tauri::command]
pub fn clear_finished(app: AppHandle) {
    app.state::<Downloads>().change(&app, Queue::clear_finished);
}

#[tauri::command]
pub fn retry_item(app: AppHandle, id: u64) {
    app.state::<Downloads>()
        .change(&app, |queue| queue.retry(id));
    work(&app);
    prepare_next(&app);
}

/// Va haciendo la consulta del vídeo siguiente: cuando le toque, empezará a bajar enseguida.
fn prepare_next(app: &AppHandle) {
    if !app.state::<Engine>().is_usable() {
        return;
    }
    let Some(lookup) = app.state::<Downloads>().lock().queue.prepare_next() else {
        return;
    };
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let engine = app.state::<Engine>();
        // Si falla, la descarga lo intentará por su cuenta y explicará el motivo.
        if let Err(err) = &*lookup.run(engine.tools(), engine.lock()) {
            log::warn!("No se pudo adelantar la consulta siguiente: {err:?}");
        }
    });
}

/// Arranca el hilo que vacía la cola, si no hay ya uno.
fn work(app: &AppHandle) {
    let downloads = app.state::<Downloads>();
    if std::mem::replace(&mut downloads.lock().working, true) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let downloads = app.state::<Downloads>();
        loop {
            let (item, control) = {
                let mut shared = downloads.lock();
                let Some(item) = shared.queue.start_next() else {
                    shared.working = false;
                    break;
                };
                shared.control = Arc::default();
                emit(&app, QUEUE_EVENT, &shared.queue.snapshot());
                (item, shared.control.clone())
            };
            let library = app.state::<Library>();
            if let Some(path) = library.find(&item.wanted()) {
                log::info!("Ya estaba guardado: {}", path.display());
                let repeated = true;
                let done = ItemState::Done { path, repeated };
                downloads.change(&app, |queue| queue.set_state(item.id, done));
                continue;
            }
            prepare_next(&app);
            let result = process(&app, &item, &control);
            show_in_taskbar(&app, None);
            match result {
                Ok(path) => {
                    log::info!("Guardado: {}", path.display());
                    let saved = item.saved_as();
                    library.add(library::Entry::new(&saved, item.wanted(), path.clone()));
                    emit(&app, library::CHANGED_EVENT, &());
                    let repeated = false;
                    let done = ItemState::Done { path, repeated };
                    downloads.change(&app, |queue| queue.set_state(item.id, done));
                }
                Err(Failure::Cancelled) => {
                    log::info!("Descarga cancelada");
                    downloads.change(&app, |queue| queue.remove(item.id));
                }
                Err(failure) => {
                    log::error!("Descarga fallida de {}: {failure}", item.video.url);
                    if failure.problem() == Problem::Engine {
                        engine::repair(&app);
                    }
                    let failed = ItemState::Failed {
                        error: failure.user_error(),
                    };
                    downloads.change(&app, |queue| queue.set_state(item.id, failed));
                }
            }
        }
    });
}

fn process(app: &AppHandle, item: &Item, control: &Control) -> Result<PathBuf, Failure> {
    let not_found = || std::io::Error::from(std::io::ErrorKind::NotFound);
    let engine = app.state::<Engine>();
    // Falta algún componente (p. ej., lo ha borrado el antivirus).
    if !engine.is_usable() {
        return Err(Failure::Launch(not_found()));
    }
    if !item.dest_dir.is_dir() {
        return Err(Failure::Save(not_found()));
    }
    let request = Request {
        url: item.video.url.clone(),
        dest_dir: item.dest_dir.clone(),
        format: item.format,
        quality: item.quality,
        clip: item.clip,
    };
    log::info!("Descargando {request:?}");
    let mut reporter = Reporter::new(app, item.id);
    let tools = engine.tools();
    let lookup = item.lookup.as_deref();
    let result = ytdlp::download(
        tools,
        engine.lock(),
        &request,
        lookup,
        control,
        &mut |stage| {
            reporter.report(stage);
        },
    );
    let _ = std::fs::remove_dir_all(&tools.temp_dir);
    result
}

/// Cuenta el avance sin saturar a la interfaz: los cambios de fase siempre, y el porcentaje como
/// mucho cada [`PROGRESS_THROTTLE`] (salvo al llegar al final).
struct Reporter<'a> {
    app: &'a AppHandle,
    id: u64,
    last: Option<Stage>,
    last_sent: Instant,
}

#[derive(Serialize)]
struct Progress<'a> {
    id: u64,
    progress: &'a Stage,
}

impl<'a> Reporter<'a> {
    fn new(app: &'a AppHandle, id: u64) -> Self {
        Reporter {
            app,
            id,
            last: None,
            last_sent: Instant::now(),
        }
    }

    fn report(&mut self, stage: Stage) {
        let due = match (&self.last, &stage) {
            (Some(Stage::Downloading { .. }), Stage::Downloading { percent, .. }) => {
                *percent >= 100.0 || self.last_sent.elapsed() >= PROGRESS_THROTTLE
            }
            _ => true,
        };
        if !due || self.last.as_ref() == Some(&stage) {
            return;
        }
        // También se guarda en la cola, para que una interfaz recién cargada sepa por dónde va.
        {
            let downloads = self.app.state::<Downloads>();
            let mut shared = downloads.lock();
            if let Some(item) = shared
                .queue
                .items
                .iter_mut()
                .find(|item| item.id == self.id)
            {
                item.state = ItemState::Active {
                    progress: stage.clone(),
                };
            }
        }
        let progress = Progress {
            id: self.id,
            progress: &stage,
        };
        emit(self.app, PROGRESS_EVENT, &progress);
        show_in_taskbar(self.app, Some(&stage));
        self.last = Some(stage);
        self.last_sent = Instant::now();
    }
}

/// Progreso sobre el icono de la barra de tareas; `None` lo quita.
fn show_in_taskbar(app: &AppHandle, stage: Option<&Stage>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (status, progress) = match stage {
        None => (ProgressBarStatus::None, None),
        Some(Stage::Downloading { percent, .. }) => {
            (ProgressBarStatus::Normal, Some(*percent as u64))
        }
        Some(_) => (ProgressBarStatus::Indeterminate, None),
    };
    let _ = window.set_progress_bar(ProgressBarState {
        status: Some(status),
        progress,
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn new_item(title: &str) -> NewItem {
        serde_json::from_value(serde_json::json!({
            "video": { "url": format!("https://youtu.be/{title}"), "title": title },
            "format": "audio",
        }))
        .unwrap()
    }

    fn queue_with(titles: &[&str]) -> Queue {
        let mut queue = Queue::default();
        let items = titles.iter().map(|title| new_item(title)).collect();
        queue.add(items, Path::new(r"C:\Música"));
        queue
    }

    fn titles(queue: &Queue) -> Vec<&str> {
        queue
            .items
            .iter()
            .map(|item| item.video.title.as_str())
            .collect()
    }

    fn failed() -> ItemState {
        ItemState::Failed {
            error: UserError::unexpected(),
        }
    }

    fn done() -> ItemState {
        ItemState::Done {
            path: PathBuf::from("a.mp3"),
            repeated: false,
        }
    }

    #[test]
    fn downloads_in_order_and_one_at_a_time() {
        let mut queue = queue_with(&["a", "b"]);
        let first = queue.start_next().unwrap();
        assert_eq!(first.video.title, "a");
        queue.set_state(first.id, done());
        assert_eq!(queue.start_next().unwrap().video.title, "b");
        assert!(queue.start_next().is_none());
        assert!(queue.is_busy());
    }

    #[test]
    fn a_new_batch_forgets_the_finished_one_but_not_the_one_in_progress() {
        let mut queue = queue_with(&["a"]);
        let first = queue.start_next().unwrap();
        queue.add(vec![new_item("b")], Path::new("x"));
        assert_eq!(titles(&queue), ["a", "b"]);
        queue.set_state(first.id, done());
        let second = queue.start_next().unwrap();
        queue.set_state(second.id, failed());
        assert!(!queue.is_busy());
        queue.add(vec![new_item("c")], Path::new("x"));
        assert_eq!(titles(&queue), ["c"]);
    }

    #[test]
    fn failed_downloads_can_be_repeated_after_the_rest() {
        let mut queue = queue_with(&["a", "b"]);
        let first = queue.start_next().unwrap();
        queue.set_state(first.id, failed());
        queue.retry(first.id);
        assert_eq!(titles(&queue), ["b", "a"]);
        assert_eq!(queue.start_next().unwrap().video.title, "b");
        // Solo se repite lo que falló.
        queue.retry(first.id);
        assert_eq!(titles(&queue), ["b", "a"]);
    }

    #[test]
    fn only_the_next_video_is_prepared_and_only_during_a_download() {
        let mut queue = queue_with(&["a", "b", "c"]);
        assert!(queue.prepare_next().is_none());
        let first = queue.start_next().unwrap();
        assert!(queue.prepare_next().is_some());
        assert!(queue.prepare_next().is_none(), "ya está en marcha");
        assert!(queue.items[1].lookup.is_some());
        assert!(queue.items[2].lookup.is_none());
        // Al repetir algo que falló se pregunta de nuevo.
        queue.set_state(first.id, done());
        let second = queue.start_next().unwrap();
        queue.set_state(second.id, failed());
        queue.retry(second.id);
        assert!(queue.items.iter().all(|item| item.lookup.is_none()));
    }

    #[test]
    fn clearing_the_queue_keeps_the_download_in_progress() {
        let mut queue = queue_with(&["a", "b", "c"]);
        queue.start_next();
        queue.clear_waiting();
        assert_eq!(titles(&queue), ["a"]);
        queue.clear_finished();
        assert_eq!(titles(&queue), ["a"]);
    }

    #[test]
    fn every_change_raises_the_revision() {
        let mut queue = queue_with(&["a", "b"]);
        let mut last = queue.revision;
        let mut changed = |queue: &Queue| {
            assert!(queue.revision > last);
            last = queue.revision;
        };
        let id = queue.start_next().unwrap().id;
        changed(&queue);
        queue.set_state(id, failed());
        changed(&queue);
        queue.retry(id);
        changed(&queue);
        queue.remove(id);
        changed(&queue);
    }

    #[test]
    fn an_empty_clip_means_the_whole_video() {
        let mut item = new_item("a");
        item.clip = Some(Clip { start: 10, end: 10 });
        let mut queue = Queue::default();
        queue.add(vec![item], Path::new("x"));
        assert_eq!(queue.items[0].clip, None);
    }

    #[test]
    fn a_clip_is_remembered_as_such() {
        let mut queue = queue_with(&["a"]);
        assert_eq!(queue.items[0].saved_as(), queue.items[0].video);
        queue.items[0].clip = Some(Clip { start: 60, end: 70 });
        let saved = queue.items[0].saved_as();
        assert_eq!(
            (saved.title.as_str(), saved.duration),
            ("a (fragmento)", Some(10.0))
        );
    }

    #[test]
    fn reaches_the_interface_in_camel_case() {
        let mut queue = queue_with(&["a"]);
        queue.start_next();
        let json = serde_json::to_value(queue.snapshot()).unwrap();
        assert_eq!(json["items"][0]["state"]["status"], "active");
        assert_eq!(json["items"][0]["state"]["progress"]["stage"], "starting");
        assert_eq!(json["items"][0]["destDir"], r"C:\Música");
        assert_eq!(json["items"][0]["format"], "audio");
    }
}
