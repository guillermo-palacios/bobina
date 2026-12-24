//! Comandos sueltos de la interfaz: consultar un enlace, saber si se la está mirando y cerrar la app.

use std::sync::{Arc, Mutex, PoisonError};

use tauri::{AppHandle, Manager, State, WebviewWindow};
use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

use crate::engine::{self, Engine};
use crate::queue::Downloads;
use crate::ytdlp::{Failure, Found, Lookup, ProbeError, Problem, UserError, VideoInfo};
use crate::{link, preview};

/// La última consulta. Solo hay una: pegar otro enlace abandona la anterior.
#[derive(Default)]
pub struct Probes(Mutex<Option<Arc<Lookup>>>);

impl Probes {
    fn replace(&self, next: Option<Arc<Lookup>>) {
        let mut current = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(previous) = std::mem::replace(&mut *current, next) {
            previous.abandon();
        }
    }

    /// La consulta de ese vídeo, terminada o en marcha, para aprovecharla al descargarlo.
    pub fn claim(&self, video_url: &str) -> Option<Arc<Lookup>> {
        let current = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let lookup = current.as_ref().filter(|it| it.is_about(video_url))?;
        lookup.keep();
        Some(lookup.clone())
    }
}

/// Título, canal y miniatura al instante, mientras llega la respuesta de [`probe_link`]. `None` si
/// el enlace no es de un solo vídeo de YouTube o no se ha podido saber.
#[tauri::command]
pub async fn preview_link(app: AppHandle, url: String) -> Option<VideoInfo> {
    let url = link::normalize(&url)?;
    preview::fetch(app.state::<Engine>().client(), &url).await
}

/// Todo lo que hay en `url`: un vídeo, o los de una lista. `None` si la consulta se abandonó.
#[tauri::command]
pub async fn probe_link(app: AppHandle, url: String) -> Result<Option<Found>, UserError> {
    let url = link::normalize(&url).ok_or_else(|| Problem::NotAVideo.user_error())?;
    if link::is_channel(&url) {
        return Err(Problem::Channel.user_error());
    }
    if !app.state::<Engine>().is_usable() {
        engine::repair(&app);
        return Err(Problem::Engine.user_error());
    }
    log::info!("Consultando {url}");
    let lookup = Arc::new(Lookup::new(&url));
    app.state::<Probes>().replace(Some(lookup.clone()));
    let task = tauri::async_runtime::spawn_blocking(move || {
        let engine = app.state::<Engine>();
        lookup.run(engine.tools(), engine.lock())
    });
    let outcome = task.await.map_err(|err| {
        log::error!("La consulta terminó de forma inesperada: {err}");
        UserError::unexpected()
    })?;
    match &*outcome {
        Ok(answer) => Ok(Some(answer.found.clone())),
        Err(ProbeError::Failed(Failure::Cancelled)) => Ok(None),
        Err(ProbeError::Unsuitable(problem)) => Err(problem.user_error()),
        Err(ProbeError::Failed(failure)) => {
            log::error!("No se pudo consultar {url}: {failure}");
            Err(failure.user_error())
        }
    }
}

/// Abandona la consulta en curso, si la hay.
#[tauri::command]
pub fn cancel_probe(probes: State<'_, Probes>) {
    probes.replace(None);
}

/// Si la ventana de Bobina es la que se está usando. La página no lo sabe bien: WebView2 puede decir
/// que tiene el foco con otra ventana delante.
#[tauri::command]
pub fn is_in_front(window: WebviewWindow) -> bool {
    // SAFETY: solo pregunta a Windows; no recibe ni conserva punteros.
    let front = unsafe { GetForegroundWindow() };
    window.hwnd().is_ok_and(|own| own.0 == front)
}

/// Cierra la app aunque haya descargas en marcha (la interfaz ya lo ha preguntado).
#[tauri::command]
pub fn quit(app: AppHandle) {
    app.state::<Downloads>().stop();
    app.exit(0);
}
