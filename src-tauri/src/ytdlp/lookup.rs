//! La consulta de un vídeo, compartida entre la ficha que se enseña y la descarga.
//!
//! Preguntar a YouTube tarda unos segundos, y además obliga a esperar otros tres antes de empezar a
//! bajar. Guardando la respuesta, la descarga no repite la pregunta y casi siempre la espera ya ha
//! pasado mientras la persona leía el título.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, PoisonError};
use std::time::{Duration, Instant};

use super::errors::{Failure, Problem};
use super::probe::{probe, Found, ProbeError};
use super::run::Control;
use super::{update, ToolLock, Tools, Updated};
use crate::link;

/// Las direcciones que da YouTube caducan a las seis horas.
const FRESH: Duration = Duration::from_secs(4 * 60 * 60);

/// Respuesta completa de yt-dlp, guardada para la descarga. Se borra sola al dejar de usarse.
#[derive(Debug)]
pub struct InfoFile(PathBuf);

impl InfoFile {
    pub fn save(dir: &Path, json: &str) -> std::io::Result<Self> {
        static LAST: AtomicU64 = AtomicU64::new(0);
        std::fs::create_dir_all(dir)?;
        let number = LAST.fetch_add(1, Ordering::Relaxed);
        let file = InfoFile(dir.join(format!("{}-{number}.json", std::process::id())));
        std::fs::write(&file.0, json)?;
        Ok(file)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for InfoFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[derive(Debug)]
pub struct Answer {
    pub found: Found,
    /// Solo si el enlace era de un vídeo: de una lista no se pide lo necesario para descargar.
    pub info: Option<Arc<InfoFile>>,
    pub at: Instant,
}

pub type Outcome = Result<Answer, ProbeError>;

#[derive(Debug, Default)]
pub struct Lookup {
    url: String,
    control: Control,
    /// Una descarga cuenta con ella: ya no se abandona aunque se pegue otro enlace.
    needed: AtomicBool,
    outcome: Mutex<Option<Arc<Outcome>>>,
    finished: Condvar,
}

impl Lookup {
    pub fn new(url: impl Into<String>) -> Self {
        Lookup {
            url: url.into(),
            ..Lookup::default()
        }
    }

    /// Hace la consulta en este hilo y avisa a quien la estuviera esperando.
    pub fn run(&self, tools: &Tools, lock: &ToolLock) -> Arc<Outcome> {
        let outcome = Arc::new(self.ask(tools, lock));
        self.finish(outcome.clone());
        outcome
    }

    /// Si falla sin motivo aparente, puede que YouTube haya cambiado algo: se actualiza yt-dlp y,
    /// si había una versión nueva, se pregunta otra vez.
    fn ask(&self, tools: &Tools, lock: &ToolLock) -> Outcome {
        let ask = || lock.shared(|| probe(tools, &self.url, &self.control));
        let first = ask();
        match &first {
            Err(ProbeError::Failed(failure))
                if !self.control.is_cancelled() && failure.problem().may_be_outdated() =>
            {
                log::warn!("No se pudo consultar {}: {failure}", self.url);
                match update(tools, lock, &self.control) {
                    Ok(Updated::Yes) => ask(),
                    Ok(Updated::AlreadyLatest) => first,
                    Err(err) => {
                        log::warn!("No se pudo actualizar yt-dlp: {err}");
                        first
                    }
                }
            }
            _ => first,
        }
    }

    fn finish(&self, outcome: Arc<Outcome>) {
        *self.outcome.lock().unwrap_or_else(PoisonError::into_inner) = Some(outcome);
        self.finished.notify_all();
    }

    fn outcome(&self) -> Option<Arc<Outcome>> {
        self.outcome
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Es la consulta del vídeo que está en `video_url`.
    pub fn is_about(&self, video_url: &str) -> bool {
        if let Some(id) = link::youtube_id(&self.url) {
            return link::youtube_id(video_url) == Some(id);
        }
        matches!(
            self.outcome().as_deref(),
            Some(Ok(Answer { found: Found::Video(video), .. })) if video.url == video_url
        )
    }

    /// Lo que dura el vídeo, si ya se sabe.
    pub fn duration(&self) -> Option<f64> {
        match self.outcome()?.as_ref() {
            Ok(Answer {
                found: Found::Video(video),
                ..
            }) => video.duration,
            _ => None,
        }
    }

    pub fn keep(&self) {
        self.needed.store(true, Ordering::Release);
    }

    pub fn abandon(&self) {
        if !self.needed.load(Ordering::Acquire) {
            self.control.cancel();
        }
    }

    /// Espera la respuesta (salvo que se cancele la descarga) y da el archivo con el que descargar.
    /// `None` si no sirve: entonces hay que preguntar de nuevo.
    pub fn wait(&self, control: &Control) -> Result<Option<Arc<InfoFile>>, Failure> {
        let mut outcome = self.outcome.lock().unwrap_or_else(PoisonError::into_inner);
        let outcome = loop {
            control.check()?;
            if let Some(outcome) = outcome.as_ref() {
                break outcome.clone();
            }
            outcome = self
                .finished
                .wait_timeout(outcome, Duration::from_millis(100))
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        };
        match &*outcome {
            Ok(answer) if answer.at.elapsed() < FRESH => Ok(answer.info.clone()),
            Err(ProbeError::Unsuitable(problem @ (Problem::Live | Problem::Upcoming))) => {
                Err(Failure::Unsuitable(*problem))
            }
            _ => Ok(None),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ytdlp::VideoInfo;
    use std::thread;

    fn dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("bobina-consulta-{name}-{}", std::process::id()))
    }

    fn answer(dir: &Path, at: Instant) -> Arc<Outcome> {
        Arc::new(Ok(Answer {
            found: Found::Video(VideoInfo {
                url: "https://vimeo.com/1".into(),
                title: "Uno".into(),
                uploader: None,
                thumbnail: None,
                duration: Some(60.0),
            }),
            info: Some(Arc::new(InfoFile::save(dir, "{}").unwrap())),
            at,
        }))
    }

    #[test]
    fn a_download_waits_for_the_answer_and_the_file_disappears_after_use() {
        let dir = dir("espera");
        let lookup = Lookup::new("https://vimeo.com/1");
        thread::scope(|scope| {
            let waiting = scope.spawn(|| lookup.wait(&Control::default()));
            thread::sleep(Duration::from_millis(30));
            lookup.finish(answer(&dir, Instant::now()));
            let info = waiting.join().unwrap().unwrap().unwrap();
            assert!(info.path().is_file());
            assert_eq!(lookup.duration(), Some(60.0));
        });
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        drop(lookup);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn old_or_failed_answers_are_not_reused() {
        let dir = dir("caducada");
        let wait = |outcome| {
            let lookup = Lookup::new("https://vimeo.com/1");
            lookup.finish(outcome);
            lookup.wait(&Control::default())
        };
        if let Some(long_ago) = Instant::now().checked_sub(FRESH * 2) {
            assert!(wait(answer(&dir, long_ago)).unwrap().is_none());
        }
        let failed = ProbeError::Failed(Failure::exit(Some(1), "roto"));
        assert!(wait(Arc::new(Err(failed))).unwrap().is_none());
        // Un directo no se puede descargar: se descargaría sin fin.
        let live = wait(Arc::new(Err(ProbeError::Unsuitable(Problem::Live))));
        assert_eq!(live.unwrap_err().problem(), Problem::Live);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancelling_the_download_stops_waiting() {
        let control = Control::default();
        control.cancel();
        let result = Lookup::new("https://vimeo.com/1").wait(&control);
        assert!(matches!(result, Err(Failure::Cancelled)));
    }

    #[test]
    fn a_lookup_is_only_abandoned_if_nobody_needs_it() {
        let lookup = Lookup::new("https://youtu.be/jNQXAC9IVRw?si=x");
        assert!(lookup.is_about("https://www.youtube.com/watch?v=jNQXAC9IVRw"));
        assert!(!lookup.is_about("https://www.youtube.com/watch?v=aqz-KE-bpKQ"));
        lookup.keep();
        lookup.abandon();
        assert!(!lookup.control.is_cancelled());
        let lookup = Lookup::new("https://vimeo.com/1");
        assert!(!lookup.is_about("https://vimeo.com/1"));
        lookup.abandon();
        assert!(lookup.control.is_cancelled());
    }
}
