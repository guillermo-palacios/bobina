//! Comandos sueltos de la interfaz: consultar un enlace y cerrar la app.

use std::sync::{Arc, Mutex, PoisonError};

use tauri::{AppHandle, Manager, State};

use crate::engine::{self, Engine};
use crate::link;
use crate::queue::Downloads;
use crate::ytdlp::{self, Control, Failure, Found, ProbeError, Problem, UserError};

/// La consulta en curso. Solo hay una: pegar otro enlace abandona la anterior.
#[derive(Default)]
pub struct Probes(Mutex<Arc<Control>>);

impl Probes {
    fn replace(&self) -> Arc<Control> {
        let mut current = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        current.cancel();
        *current = Arc::default();
        current.clone()
    }
}

/// Título, miniatura y duración de lo que hay en `url`. `None` si la consulta se abandonó.
#[tauri::command]
pub async fn probe_link(app: AppHandle, url: String) -> Result<Option<Found>, UserError> {
    let url = link::normalize(&url).ok_or_else(|| Problem::NotAVideo.user_error())?;
    if link::is_channel(&url) {
        return Err(Problem::Channel.user_error());
    }
    let control = app.state::<Probes>().replace();
    let task = tauri::async_runtime::spawn_blocking(move || {
        let engine = app.state::<Engine>();
        if !engine.is_usable() {
            engine::repair(&app);
            return Err(Problem::Engine.user_error());
        }
        log::info!("Consultando {url}");
        let result = engine
            .lock()
            .shared(|| ytdlp::probe(engine.tools(), &url, &control));
        match result {
            Ok(found) => Ok(Some(found)),
            Err(ProbeError::Failed(Failure::Cancelled)) => Ok(None),
            Err(ProbeError::Unsuitable(problem)) => Err(problem.user_error()),
            Err(ProbeError::Failed(failure)) => {
                log::error!("No se pudo consultar {url}: {failure}");
                Err(failure.user_error())
            }
        }
    });
    task.await.unwrap_or_else(|err| {
        log::error!("La consulta terminó de forma inesperada: {err}");
        Err(UserError::unexpected())
    })
}

/// Abandona la consulta en curso, si la hay.
#[tauri::command]
pub fn cancel_probe(probes: State<'_, Probes>) {
    probes.replace();
}

/// Cierra la app aunque haya descargas en marcha (la interfaz ya lo ha preguntado).
#[tauri::command]
pub fn quit(app: AppHandle) {
    app.state::<Downloads>().stop();
    app.exit(0);
}
