//! Mantener yt-dlp al día.
//!
//! Se usa la versión en carpeta y no la de un solo archivo, que se descomprime cada vez que se
//! ejecuta: arranca en 0,6 segundos en vez de 2. A cambio no sabe actualizarse sola.

use std::fs;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::pin;
use std::sync::{Mutex, TryLockError};
use std::time::{Duration, SystemTime};

use futures_util::future::{select, Either};

use super::errors::Failure;
use super::run::Control;
use super::{ToolLock, Tools};
use crate::error::AppError;
use crate::net::{self, DownloadProgress};
use crate::{archive, files, process};

const RELEASES: &str = "https://github.com/yt-dlp/yt-dlp/releases";
const PACKAGE: &str = "yt-dlp_win.zip";
/// Límite para todo lo que se pide por internet al actualizar.
const TIMEOUT: Duration = Duration::from_secs(180);
/// Generoso: la primera ejecución incluye el análisis del antivirus.
const VERSION_TIMEOUT: Duration = Duration::from_secs(60);
/// YouTube cambia a menudo, y yt-dlp publica arreglos con la misma frecuencia.
const UPDATE_EVERY: Duration = Duration::from_secs(3 * 24 * 60 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Updated {
    Yes,
    AlreadyLatest,
}

/// Instala la última versión de yt-dlp, si no la tiene ya. Mientras la baja, la que hay se puede
/// seguir usando.
pub fn update(tools: &Tools, lock: &ToolLock, control: &Control) -> Result<Updated, Failure> {
    let before = modified(&tools.yt_dlp);
    let _only_one = one_at_a_time(control)?;
    if modified(&tools.yt_dlp) != before {
        return Ok(Updated::Yes); // otra actualización terminó mientras se esperaba el turno
    }
    let latest = online(control, latest_version())?;
    if lock.shared(|| version(&tools.yt_dlp)).ok().as_ref() == Some(&latest) {
        mark_updated(&tools.yt_dlp);
        return Ok(Updated::AlreadyLatest);
    }
    install(tools, lock, control, &latest)?;
    log::info!("yt-dlp actualizado a {latest}");
    Ok(Updated::Yes)
}

fn one_at_a_time(control: &Control) -> Result<std::sync::MutexGuard<'static, ()>, Failure> {
    static UPDATING: Mutex<()> = Mutex::new(());
    loop {
        match UPDATING.try_lock() {
            Ok(guard) => return Ok(guard),
            Err(TryLockError::Poisoned(err)) => return Ok(err.into_inner()),
            Err(TryLockError::WouldBlock) => control.wait(Duration::from_millis(100))?,
        }
    }
}

/// Baja la versión `tag`, comprueba que funciona y la pone en el sitio de la actual.
pub(super) fn install(
    tools: &Tools,
    lock: &ToolLock,
    control: &Control,
    tag: &str,
) -> Result<(), Failure> {
    let folder = tools.yt_dlp.parent().unwrap_or(Path::new("."));
    let staging = folder.with_extension("nueva");
    let _ = fs::remove_dir_all(&staging);
    let result = (|| {
        fs::create_dir_all(&staging).map_err(Failure::Save)?;
        let package = staging.join(PACKAGE);
        let url = format!("{RELEASES}/download/{tag}/{PACKAGE}");
        online(control, async {
            let progress = DownloadProgress::default();
            net::download(&net::client()?, &url, &package, &progress).await
        })?;
        let new = staging.join("yt-dlp");
        archive::extract_all(&package, &new).map_err(|err| broken(&err))?;
        version(&new.join(tools.yt_dlp.file_name().unwrap_or_default()))?;

        // Una consulta en marcha termina enseguida; si no, se deja para otra ocasión.
        let _guard = lock
            .exclusive(Duration::from_secs(20))
            .ok_or_else(|| Failure::exit(None, "yt-dlp está en uso"))?;
        files::replace_dir(&new, folder).map_err(Failure::Save)?;
        mark_updated(&tools.yt_dlp);
        Ok(())
    })();
    let _ = fs::remove_dir_all(&staging);
    result
}

/// La dirección «latest» lleva a la de la última versión, cuyo nombre es el número de versión.
async fn latest_version() -> Result<String, AppError> {
    let response = net::client()?
        .head(format!("{RELEASES}/latest"))
        .send()
        .await?
        .error_for_status()?;
    let tag = response.url().path().rsplit('/').next().unwrap_or_default();
    if tag.starts_with(|first: char| first.is_ascii_digit()) {
        Ok(tag.to_owned())
    } else {
        Err(AppError::Internal(format!(
            "versión de yt-dlp desconocida: {}",
            response.url()
        )))
    }
}

pub(super) fn version(yt_dlp: &Path) -> Result<String, Failure> {
    let output = process::run(yt_dlp, &["--ignore-config", "--version"], VERSION_TIMEOUT)
        .map_err(Failure::Launch)?;
    if output.status.success() {
        Ok(output.stdout.trim().to_owned())
    } else {
        Err(Failure::exit(output.status.code(), output.stderr.trim()))
    }
}

/// Hace algo por internet desde este hilo, y lo deja si se cancela o tarda demasiado.
fn online<T>(
    control: &Control,
    work: impl Future<Output = Result<T, AppError>>,
) -> Result<T, Failure> {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(Failure::Launch)?;
    runtime.block_on(async {
        let cancelled = async {
            while !control.is_cancelled() {
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
        };
        match select(pin!(tokio::time::timeout(TIMEOUT, work)), pin!(cancelled)).await {
            Either::Left((Ok(result), _)) => result.map_err(|err| broken(&err)),
            Either::Left((Err(_), _)) => Err(Failure::exit(None, "timed out")),
            Either::Right(_) => Err(Failure::Cancelled),
        }
    })
}

fn broken(err: &AppError) -> Failure {
    Failure::exit(None, err.to_string())
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|data| data.modified()).ok()
}

/// Archivo vacío junto a yt-dlp: su fecha dice cuándo se comprobó por última vez.
fn update_mark(yt_dlp: &Path) -> PathBuf {
    yt_dlp.with_extension("revisado")
}

pub fn mark_updated(yt_dlp: &Path) {
    if let Err(err) = fs::write(update_mark(yt_dlp), "") {
        log::warn!("No se pudo anotar la revisión de yt-dlp: {err}");
    }
}

/// Hace días que no se comprueba si hay una versión nueva.
pub fn is_update_due(yt_dlp: &Path) -> bool {
    modified(&update_mark(yt_dlp)).is_none_or(|checked| {
        checked
            .elapsed()
            .is_ok_and(|elapsed| elapsed > UPDATE_EVERY)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yt_dlp_is_checked_once_every_few_days() {
        let exe = std::env::temp_dir().join(format!("bobina-revision-{}.exe", std::process::id()));
        assert!(is_update_due(&exe));
        mark_updated(&exe);
        assert!(!is_update_due(&exe));
        let mark = fs::File::options()
            .write(true)
            .open(update_mark(&exe))
            .unwrap();
        mark.set_modified(SystemTime::now() - UPDATE_EVERY * 2)
            .unwrap();
        assert!(is_update_due(&exe));
        fs::remove_file(update_mark(&exe)).unwrap();
    }

    #[test]
    fn cancelling_stops_waiting_for_the_internet() {
        let control = Control::default();
        control.cancel();
        let never = std::future::pending::<Result<(), AppError>>();
        assert!(matches!(online(&control, never), Err(Failure::Cancelled)));
    }
}
