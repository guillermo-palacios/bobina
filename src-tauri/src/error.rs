//! Errores de la app. El detalle técnico va al log; al usuario solo le llega `user_message`.

use std::io::ErrorKind;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("error de red: {0}")]
    Network(#[from] reqwest::Error),
    #[error("descarga incompleta: {received} de {expected} bytes")]
    Incomplete { expected: u64, received: u64 },
    #[error("error de disco: {0}")]
    Io(#[from] std::io::Error),
    #[error("zip dañado: {0}")]
    Archive(#[from] zip::result::ZipError),
    #[error("{name} no funciona: {detail}")]
    BrokenComponent { name: &'static str, detail: String },
    #[error("{0}")]
    Internal(String),
}

impl AppError {
    /// Fallos pasajeros (cortes de red, servidor saturado) en los que merece la pena reintentar.
    pub fn is_transient(&self) -> bool {
        match self {
            AppError::Network(err) => err
                .status()
                .is_none_or(|status| status.is_server_error() || status.as_u16() == 429),
            AppError::Incomplete { .. } => true,
            _ => false,
        }
    }

    /// Mensaje comprensible para alguien sin conocimientos técnicos.
    pub fn user_message(&self) -> String {
        let message = match self {
            AppError::Network(_) | AppError::Incomplete { .. } => {
                "No se pudo descargar desde internet. Comprueba que el ordenador está conectado y vuelve a intentarlo."
            }
            AppError::Io(err) if err.kind() == ErrorKind::StorageFull => {
                "No queda espacio libre en el disco. Libera espacio y vuelve a intentarlo."
            }
            AppError::Io(err) if err.kind() == ErrorKind::PermissionDenied => {
                "Windows no ha permitido guardar los archivos. Es posible que el antivirus los esté bloqueando."
            }
            AppError::Archive(_) => "La descarga llegó dañada. Vuelve a intentarlo.",
            AppError::BrokenComponent { .. } => {
                "Un componente descargado no funciona. Es posible que el antivirus lo haya bloqueado."
            }
            AppError::Io(_) | AppError::Internal(_) => {
                "Ha ocurrido un problema inesperado. Vuelve a intentarlo."
            }
        };
        message.to_owned()
    }
}
