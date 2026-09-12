//! Comandos de Tauri para descargar video (MP4) o audio (MP3). La lógica de yt-dlp está en
//! [`crate::ytdlp`]; aquí se valida la petición, se envían a la interfaz el progreso
//! ([`PROGRESS_EVENT`]) y los datos del video ([`DETAILS_EVENT`]), y se traduce el resultado.

use std::io::ErrorKind;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::engine::{self, Engine};
use crate::ytdlp::{
    self, Control, Failure, MediaFormat, Request, Stage, Tools, Update, VideoDetails,
};

pub const PROGRESS_EVENT: &str = "download-progress";
pub const DETAILS_EVENT: &str = "download-details";

/// Intervalo mínimo entre dos eventos de porcentaje (yt-dlp informa muchas veces por segundo).
const PROGRESS_THROTTLE: Duration = Duration::from_millis(100);

#[derive(Default)]
pub struct Downloads {
    busy: AtomicBool,
    control: Control,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Downloaded {
    file_path: String,
    details: Option<VideoDetails>,
}

#[derive(Debug, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum DownloadError {
    Cancelled,
    Failed { message: String },
}

fn failed(message: impl Into<String>) -> DownloadError {
    DownloadError::Failed {
        message: message.into(),
    }
}

/// Descarga `url` en `dest_dir`. Termina cuando el archivo está listo; el progreso llega por eventos.
#[tauri::command]
pub async fn download_media(
    app: AppHandle,
    url: String,
    dest_dir: PathBuf,
    format: MediaFormat,
) -> Result<Downloaded, DownloadError> {
    let url = normalize_url(&url).ok_or_else(|| {
        failed("Eso no parece un enlace de video. Copia la dirección del video y pégala aquí.")
    })?;
    if !dest_dir.is_dir() {
        return Err(failed(
            "La carpeta de destino no existe. Elige otra carpeta.",
        ));
    }

    let engine = app.state::<Engine>();
    if !engine.is_usable() {
        // Si falta algún componente (p. ej., lo ha borrado el antivirus), se reinstala: la
        // interfaz muestra la pantalla de configuración mientras tanto.
        engine::repair(&app);
        return Err(failed(
            "El programa está terminando de prepararse. Vuelve a intentarlo en un momento.",
        ));
    }
    let temp_dir = app
        .path()
        .app_cache_dir()
        .map_err(|err| {
            log::error!("Sin carpeta de caché: {err}");
            failed("Ha ocurrido un problema inesperado. Vuelve a intentarlo.")
        })?
        .join("partial");
    let tools = Tools {
        yt_dlp: engine.bin_dir().join(engine::YT_DLP_EXE),
        ffmpeg_dir: engine.bin_dir().to_path_buf(),
        deno: engine.bin_dir().join(engine::DENO_EXE),
        temp_dir,
    };

    let downloads = app.state::<Downloads>();
    if downloads.busy.swap(true, Ordering::AcqRel) {
        return Err(failed("Ya hay una descarga en marcha."));
    }
    downloads.control.reset();

    let request = Request {
        url,
        dest_dir,
        format,
    };
    log::info!(
        "Descarga ({format:?}) de {} en {}",
        request.url,
        request.dest_dir.display()
    );
    let task_app = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut reporter = Reporter::new(&task_app);
        let result = ytdlp::download_with_update(
            &tools,
            &request,
            &task_app.state::<Downloads>().control,
            &mut |update| reporter.report(update),
        );
        let _ = std::fs::remove_dir_all(&tools.temp_dir);
        result
    })
    .await;
    downloads.busy.store(false, Ordering::Release);

    match result {
        Ok(Ok(saved)) => {
            log::info!("Descarga terminada: {}", saved.path.display());
            Ok(Downloaded {
                file_path: saved.path.to_string_lossy().into_owned(),
                details: saved.details,
            })
        }
        Ok(Err(Failure::Cancelled)) => {
            log::info!("Descarga cancelada por el usuario");
            Err(DownloadError::Cancelled)
        }
        Ok(Err(failure)) => {
            log::error!("Descarga fallida: {failure}");
            if matches!(&failure, Failure::Launch(err) if err.kind() == ErrorKind::NotFound) {
                engine::repair(&app);
            }
            Err(failed(failure.user_message()))
        }
        Err(err) => {
            log::error!("La tarea de descarga terminó de forma inesperada: {err}");
            Err(failed(
                "Ha ocurrido un problema inesperado. Vuelve a intentarlo.",
            ))
        }
    }
}

/// Detiene la descarga en curso (con todos sus subprocesos). `download_media` termina entonces
/// con [`DownloadError::Cancelled`].
#[tauri::command]
pub fn cancel_download(downloads: State<'_, Downloads>) {
    downloads.control.cancel();
}

/// Envía el progreso a la interfaz sin saturarla: los datos del video y los cambios de fase
/// siempre, el porcentaje como mucho cada [`PROGRESS_THROTTLE`] (salvo al llegar al 100 %).
struct Reporter<'a> {
    app: &'a AppHandle,
    last: Option<Stage>,
    last_sent: Instant,
}

impl<'a> Reporter<'a> {
    fn new(app: &'a AppHandle) -> Self {
        Reporter {
            app,
            last: None,
            last_sent: Instant::now(),
        }
    }

    fn report(&mut self, update: Update) {
        match update {
            Update::Details(details) => self.emit(DETAILS_EVENT, &details),
            Update::Stage(stage) => self.report_stage(stage),
        }
    }

    fn report_stage(&mut self, stage: Stage) {
        let due = match (&self.last, &stage) {
            (
                Some(Stage::Downloading {
                    percent: previous, ..
                }),
                Stage::Downloading { percent, .. },
            ) => {
                percent != previous
                    && (*percent >= 100.0 || self.last_sent.elapsed() >= PROGRESS_THROTTLE)
            }
            (last, stage) => last.as_ref() != Some(stage),
        };
        if !due {
            return;
        }
        self.emit(PROGRESS_EVENT, &stage);
        self.last = Some(stage);
        self.last_sent = Instant::now();
    }

    fn emit(&self, event: &str, payload: &impl Serialize) {
        if let Err(err) = self.app.emit(event, payload) {
            log::warn!("No se pudo enviar «{event}» a la interfaz: {err}");
        }
    }
}

/// Acepta lo que un usuario suele pegar: espacios alrededor y enlaces sin `https://`.
fn normalize_url(input: &str) -> Option<String> {
    let url = input.trim();
    if url.is_empty() || url.chars().any(char::is_whitespace) {
        return None;
    }
    let url = if url.contains("://") {
        url.to_owned()
    } else {
        format!("https://{url}")
    };
    let lower = url.to_ascii_lowercase();
    let rest = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))?;
    let host = rest.split(['/', '?', '#']).next()?;
    // Un dominio tiene al menos un punto (descarta textos sueltos que no son enlaces).
    host.contains('.').then_some(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_url_accepts_what_users_paste() {
        assert_eq!(
            normalize_url("  https://www.youtube.com/watch?v=jNQXAC9IVRw \n").as_deref(),
            Some("https://www.youtube.com/watch?v=jNQXAC9IVRw")
        );
        assert_eq!(
            normalize_url("youtu.be/jNQXAC9IVRw").as_deref(),
            Some("https://youtu.be/jNQXAC9IVRw")
        );
        assert_eq!(
            normalize_url("HTTPS://YOUTUBE.COM/watch?v=x").as_deref(),
            Some("HTTPS://YOUTUBE.COM/watch?v=x")
        );
    }

    #[test]
    fn normalize_url_rejects_non_links() {
        for input in [
            "",
            "   ",
            "hola que tal",
            "hola",
            "ftp://example.com/x",
            "javascript:alert(1)",
            "https://localhost",
        ] {
            assert_eq!(normalize_url(input), None, "{input:?}");
        }
    }
}
