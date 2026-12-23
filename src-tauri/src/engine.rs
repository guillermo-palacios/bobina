//! Motor de descargas: `yt-dlp`, `ffmpeg`/`ffprobe` y `deno` en `%APPDATA%\<identifier>\bin`.
//!
//! No se empaquetan con la app. Al arrancar se comprueba si están y, si falta alguno, se descarga
//! desde las releases oficiales de GitHub antes de habilitar la interfaz. Cada componente se
//! descarga, se extrae y se valida (ejecutándolo) en una carpeta temporal, y solo entonces se
//! mueve a `bin`, con su ejecutable principal en último lugar: si ese ejecutable existe, el
//! componente está completo. Así una descarga cortada nunca deja un motor a medias.

use std::convert::Infallible;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::pin::pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use futures_util::future::{self, Either};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::AppError;
use crate::net::{self, DownloadProgress};
use crate::ytdlp::{self, Control, ToolLock, Tools};
use crate::{archive, process};

/// Evento con el que se notifica al frontend cada cambio de estado.
pub const STATUS_EVENT: &str = "engine-status";

const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
/// Generoso: la primera ejecución de un `.exe` recién descargado incluye el análisis del antivirus.
const VALIDATION_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Clone, Copy)]
enum Package {
    /// El ejecutable se descarga tal cual.
    Exe,
    /// Zip del que se extraen los archivos cuya ruta acepta el filtro.
    Zip(fn(&str) -> bool),
}

const YT_DLP_EXE: &str = "yt-dlp.exe";
const DENO_EXE: &str = "deno.exe";

struct Component {
    name: &'static str,
    url: &'static str,
    package: Package,
    /// Ejecutable principal: marca el componente como instalado y se usa para validarlo.
    exe: &'static str,
    version_arg: &'static str,
}

const COMPONENTS: &[Component] = &[
    Component {
        name: "yt-dlp",
        url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
        package: Package::Exe,
        exe: YT_DLP_EXE,
        version_arg: "--version",
    },
    // Builds de FFmpeg que mantiene el proyecto yt-dlp (con parches para él). La variante
    // "shared" pesa menos de la mitad que la estática: ejecutables pequeños + DLL compartidas.
    Component {
        name: "ffmpeg",
        url: "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl-shared.zip",
        package: Package::Zip(is_ffmpeg_file),
        exe: "ffmpeg.exe",
        version_arg: "-version",
    },
    // yt-dlp necesita un runtime de JavaScript para superar los retos de YouTube, y busca
    // `deno.exe` junto a `yt-dlp.exe`.
    Component {
        name: "deno",
        url: "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip",
        package: Package::Zip(is_deno_file),
        exe: DENO_EXE,
        version_arg: "--version",
    },
];

/// Del zip de FFmpeg solo interesan `ffmpeg.exe`, `ffprobe.exe` y las DLL de `bin/` que usan.
fn is_ffmpeg_file(path: &str) -> bool {
    let mut parts = path.rsplit('/');
    let (Some(file), Some(dir)) = (parts.next(), parts.next()) else {
        return false;
    };
    let file = file.to_ascii_lowercase();
    dir.eq_ignore_ascii_case("bin")
        && (file.ends_with(".dll") || file == "ffmpeg.exe" || file == "ffprobe.exe")
}

fn is_deno_file(path: &str) -> bool {
    archive::file_name(path).is_some_and(|name| name.eq_ignore_ascii_case(DENO_EXE))
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(
    tag = "state",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum EngineStatus {
    Checking,
    Installing {
        phase: InstallPhase,
        downloaded_bytes: u64,
        total_bytes: Option<u64>,
    },
    Ready,
    Failed {
        message: String,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum InstallPhase {
    Downloading,
    /// Extracción y validación, tras terminar las descargas.
    Preparing,
}

/// Estado más un contador creciente: el evento y la respuesta a `engine_status` pueden llegar al
/// frontend en cualquier orden, y así se queda siempre con el más reciente.
#[derive(Clone, Debug, Serialize)]
pub struct EngineSnapshot {
    revision: u64,
    #[serde(flatten)]
    status: EngineStatus,
}

pub struct Engine {
    bin_dir: PathBuf,
    tools: Tools,
    lock: ToolLock,
    client: reqwest::Client,
    snapshot: Mutex<EngineSnapshot>,
    /// Hay una instalación en curso (evita lanzar dos a la vez).
    busy: AtomicBool,
}

impl Engine {
    pub fn tools(&self) -> &Tools {
        &self.tools
    }

    pub fn lock(&self) -> &ToolLock {
        &self.lock
    }

    /// Instalado y sin ningún ejecutable desaparecido desde entonces (p. ej., por el antivirus).
    pub fn is_usable(&self) -> bool {
        self.snapshot().status == EngineStatus::Ready
            && COMPONENTS
                .iter()
                .all(|component| self.bin_dir.join(component.exe).is_file())
    }

    fn snapshot(&self) -> EngineSnapshot {
        self.snapshot
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn set_status(&self, app: &AppHandle, status: EngineStatus) {
        let snapshot = {
            let mut current = self.snapshot.lock().unwrap_or_else(PoisonError::into_inner);
            if current.status == status {
                return;
            }
            current.revision += 1;
            current.status = status;
            current.clone()
        };
        if let Err(err) = app.emit(STATUS_EVENT, &snapshot) {
            log::warn!("No se pudo notificar el estado del motor: {err}");
        }
    }
}

/// Registra el estado del motor y lanza en segundo plano la comprobación/instalación.
pub fn init(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let bin_dir = app.path().app_data_dir()?.join("bin");
    let tools = Tools {
        yt_dlp: bin_dir.join(YT_DLP_EXE),
        ffmpeg_dir: bin_dir.clone(),
        deno: bin_dir.join(DENO_EXE),
        temp_dir: app.path().app_cache_dir()?.join("partial"),
    };
    // Restos de una descarga que se cortó al apagar el ordenador.
    let _ = std::fs::remove_dir_all(&tools.temp_dir);
    app.manage(Engine {
        bin_dir,
        tools,
        lock: ToolLock::default(),
        client: net::client()?,
        snapshot: Mutex::new(EngineSnapshot {
            revision: 0,
            status: EngineStatus::Checking,
        }),
        busy: AtomicBool::new(false),
    });
    spawn_setup(app.clone());
    Ok(())
}

#[tauri::command]
pub fn engine_status(engine: State<'_, Engine>) -> EngineSnapshot {
    engine.snapshot()
}

#[tauri::command]
pub fn retry_engine_setup(app: AppHandle) {
    spawn_setup(app);
}

/// Vuelve a comprobar el motor y reinstala lo que falte (no hace nada si ya se está instalando).
pub fn repair(app: &AppHandle) {
    spawn_setup(app.clone());
}

fn spawn_setup(app: AppHandle) {
    if app.state::<Engine>().busy.swap(true, Ordering::AcqRel) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let engine = app.state::<Engine>();
        let status = match install_missing(&app, &engine).await {
            Ok(()) => {
                keep_updated(&engine);
                EngineStatus::Ready
            }
            Err(err) => {
                log::error!("No se pudo preparar el motor: {err}");
                EngineStatus::Failed {
                    message: err.user_message(),
                }
            }
        };
        engine.set_status(&app, status);
        engine.busy.store(false, Ordering::Release);
    });
}

/// Cada pocos días comprueba en segundo plano si hay una versión nueva de yt-dlp. Así los cambios de
/// YouTube casi nunca llegan a notarse. Si justo entonces se pega un enlace, la consulta espera a
/// que termine.
fn keep_updated(engine: &Engine) {
    if !ytdlp::is_update_due(&engine.tools.yt_dlp) {
        return;
    }
    let (tools, lock) = (engine.tools.clone(), engine.lock.clone());
    tauri::async_runtime::spawn_blocking(move || {
        match ytdlp::update(&tools, &lock, &Control::default()) {
            Ok(updated) => log::info!("Revisión de yt-dlp: {updated:?}"),
            Err(err) => log::warn!("No se pudo revisar yt-dlp: {err}"),
        }
    });
}

async fn install_missing(app: &AppHandle, engine: &Engine) -> Result<(), AppError> {
    let missing: Vec<&'static Component> = COMPONENTS
        .iter()
        .filter(|component| !engine.bin_dir.join(component.exe).is_file())
        .collect();
    if missing.is_empty() {
        log::info!("Motor listo en {}", engine.bin_dir.display());
        return Ok(());
    }
    let names: Vec<_> = missing.iter().map(|component| component.name).collect();
    log::info!(
        "Instalando en {}: {}",
        engine.bin_dir.display(),
        names.join(", ")
    );

    let staging = engine.bin_dir.join(".tmp");
    // Restos de una instalación interrumpida; si algo sigue bloqueado se sobrescribirá.
    let _ = tokio::fs::remove_dir_all(&staging).await;
    tokio::fs::create_dir_all(&staging).await?;

    let progress: Vec<DownloadProgress> = missing
        .iter()
        .map(|_| DownloadProgress::default())
        .collect();
    let installs = future::join_all(missing.iter().zip(&progress).map(|(component, progress)| {
        install_component(
            &engine.client,
            component,
            &engine.bin_dir,
            &staging,
            progress,
        )
    }));
    // El informe de progreso corre en la misma tarea y se descarta al terminar las instalaciones,
    // así nunca puede publicar un estado posterior al resultado final.
    let results = match future::select(
        pin!(installs),
        pin!(report_progress(app, engine, &progress)),
    )
    .await
    {
        Either::Left((results, _)) => results,
        Either::Right((never, _)) => match never {},
    };

    let _ = tokio::fs::remove_dir_all(&staging).await;
    results.into_iter().collect()
}

async fn report_progress(
    app: &AppHandle,
    engine: &Engine,
    progress: &[DownloadProgress],
) -> Infallible {
    loop {
        let phase = if progress.iter().all(DownloadProgress::is_finished) {
            InstallPhase::Preparing
        } else {
            InstallPhase::Downloading
        };
        engine.set_status(
            app,
            EngineStatus::Installing {
                phase,
                downloaded_bytes: progress.iter().map(DownloadProgress::downloaded).sum(),
                total_bytes: progress.iter().map(DownloadProgress::total).sum(),
            },
        );
        tokio::time::sleep(PROGRESS_INTERVAL).await;
    }
}

async fn install_component(
    client: &reqwest::Client,
    component: &'static Component,
    bin_dir: &Path,
    staging: &Path,
    progress: &DownloadProgress,
) -> Result<(), AppError> {
    let download = staging.join(format!("{}.download", component.name));
    net::download(client, component.url, &download, progress).await?;

    let unpack_dir = staging.join(component.name);
    let bin_dir = bin_dir.to_path_buf();
    blocking(move || {
        let files = unpack(component, &download, &unpack_dir)?;
        let version = validate(component, &unpack_dir.join(component.exe))?;
        for file in files
            .iter()
            .filter(|file| !file.eq_ignore_ascii_case(component.exe))
        {
            move_file(&unpack_dir.join(file), &bin_dir.join(file))?;
        }
        move_file(
            &unpack_dir.join(component.exe),
            &bin_dir.join(component.exe),
        )?;
        if component.exe == YT_DLP_EXE {
            ytdlp::mark_updated(&bin_dir.join(YT_DLP_EXE)); // recién bajado: es la última
        }
        log::info!("{} instalado: {version}", component.name);
        Ok(())
    })
    .await
}

/// Deja los archivos del componente en `dir` y devuelve sus nombres.
fn unpack(component: &Component, download: &Path, dir: &Path) -> Result<Vec<String>, AppError> {
    std::fs::create_dir_all(dir)?;
    match component.package {
        Package::Exe => {
            move_file(download, &dir.join(component.exe))?;
            Ok(vec![component.exe.to_owned()])
        }
        Package::Zip(select) => {
            let files = archive::extract(download, dir, select)?;
            let _ = std::fs::remove_file(download);
            if !files
                .iter()
                .any(|file| file.eq_ignore_ascii_case(component.exe))
            {
                return Err(AppError::BrokenComponent {
                    name: component.name,
                    detail: format!("el zip no contiene {}", component.exe),
                });
            }
            Ok(files)
        }
    }
}

/// Ejecuta el componente para confirmar que funciona; devuelve la primera línea de su versión.
fn validate(component: &Component, exe: &Path) -> Result<String, AppError> {
    let broken = |detail: String| AppError::BrokenComponent {
        name: component.name,
        detail,
    };
    let output = process::run(exe, &[component.version_arg], VALIDATION_TIMEOUT)
        .map_err(|err| broken(err.to_string()))?;
    if !output.status.success() {
        return Err(broken(format!(
            "{}: {}",
            output.status,
            output.stderr.trim()
        )));
    }
    Ok(output
        .stdout
        .lines()
        .next()
        .unwrap_or_default()
        .trim()
        .to_owned())
}

/// Windows puede mantener bloqueado unos instantes un archivo recién creado (antivirus,
/// indexador), así que el renombrado se reintenta antes de darlo por fallido.
fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut attempt = 1;
    loop {
        match std::fs::rename(from, to) {
            Err(err) if attempt < 10 && err.kind() != ErrorKind::NotFound => {
                std::thread::sleep(Duration::from_millis(300));
                attempt += 1;
            }
            result => return result,
        }
    }
}

async fn blocking<T, F>(task: F) -> Result<T, AppError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, AppError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ffmpeg_filter_keeps_only_needed_binaries() {
        let root = "ffmpeg-master-latest-win64-gpl-shared";
        assert!(is_ffmpeg_file(&format!("{root}/bin/ffmpeg.exe")));
        assert!(is_ffmpeg_file(&format!("{root}/bin/ffprobe.exe")));
        assert!(is_ffmpeg_file(&format!("{root}/bin/avcodec-62.dll")));
        assert!(!is_ffmpeg_file(&format!("{root}/bin/ffplay.exe")));
        assert!(!is_ffmpeg_file(&format!("{root}/lib/avcodec.lib")));
        assert!(!is_ffmpeg_file(&format!("{root}/doc/ffmpeg.html")));
        assert!(!is_ffmpeg_file("ffmpeg.exe"));
    }

    #[test]
    fn deno_filter_matches_only_the_executable() {
        assert!(is_deno_file("deno.exe"));
        assert!(is_deno_file("DENO.EXE"));
        assert!(!is_deno_file("deno.pdb"));
    }

    #[test]
    fn status_serializes_as_tagged_camel_case() {
        let snapshot = EngineSnapshot {
            revision: 3,
            status: EngineStatus::Installing {
                phase: InstallPhase::Downloading,
                downloaded_bytes: 10,
                total_bytes: None,
            },
        };
        assert_eq!(
            serde_json::to_value(&snapshot).unwrap(),
            serde_json::json!({
                "revision": 3,
                "state": "installing",
                "phase": "downloading",
                "downloadedBytes": 10,
                "totalBytes": null
            })
        );
    }
}
