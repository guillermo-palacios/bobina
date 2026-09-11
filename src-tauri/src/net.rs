//! Descargas HTTP a disco con progreso observable y reintentos.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use futures_util::StreamExt;
use tokio::io::AsyncWriteExt;

use crate::error::AppError;

const ATTEMPTS: u32 = 3;

pub fn client() -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(concat!("Convertidor/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(20))
        // Sin límite total (con una conexión lenta una descarga grande tarda), pero sí si dejan de llegar datos.
        .read_timeout(Duration::from_secs(60))
        .build()
}

/// Progreso de una descarga, compartido con quien lo muestra.
#[derive(Default)]
pub struct DownloadProgress {
    downloaded: AtomicU64,
    /// 0 mientras el servidor no haya indicado el tamaño.
    total: AtomicU64,
    finished: AtomicBool,
}

impl DownloadProgress {
    pub fn downloaded(&self) -> u64 {
        self.downloaded.load(Ordering::Relaxed)
    }

    pub fn total(&self) -> Option<u64> {
        Some(self.total.load(Ordering::Relaxed)).filter(|&total| total > 0)
    }

    pub fn is_finished(&self) -> bool {
        self.finished.load(Ordering::Relaxed)
    }
}

/// Descarga `url` en `dest`, reintentando ante fallos pasajeros de red.
pub async fn download(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    progress: &DownloadProgress,
) -> Result<(), AppError> {
    let mut attempt = 1;
    loop {
        match try_download(client, url, dest, progress).await {
            Ok(()) => {
                progress.finished.store(true, Ordering::Relaxed);
                return Ok(());
            }
            Err(err) if attempt < ATTEMPTS && err.is_transient() => {
                log::warn!("Fallo descargando {url} (intento {attempt} de {ATTEMPTS}): {err}");
                tokio::time::sleep(Duration::from_secs(2 * u64::from(attempt))).await;
                attempt += 1;
            }
            Err(err) => return Err(err),
        }
    }
}

async fn try_download(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    progress: &DownloadProgress,
) -> Result<(), AppError> {
    progress.downloaded.store(0, Ordering::Relaxed);
    let response = client.get(url).send().await?.error_for_status()?;
    let expected = response.content_length();
    progress
        .total
        .store(expected.unwrap_or(0), Ordering::Relaxed);

    let mut file =
        tokio::io::BufWriter::with_capacity(1 << 20, tokio::fs::File::create(dest).await?);
    let mut received = 0u64;
    let mut body = response.bytes_stream();
    while let Some(chunk) = body.next().await {
        let chunk = chunk?;
        file.write_all(&chunk).await?;
        received += chunk.len() as u64;
        progress.downloaded.store(received, Ordering::Relaxed);
    }
    file.flush().await?;

    match expected {
        Some(expected) if received != expected => Err(AppError::Incomplete { expected, received }),
        _ => Ok(()),
    }
}
