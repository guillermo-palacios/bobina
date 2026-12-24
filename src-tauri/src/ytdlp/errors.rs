//! Fallos de yt-dlp: cuáles merece la pena reintentar y cómo contárselos a cualquiera.

use std::{fmt, io};

use serde::Serialize;

/// Mensaje para la pantalla: un título de pocas palabras y qué puede hacer la persona.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserError {
    pub title: String,
    pub message: String,
    /// Volver a intentarlo puede funcionar (no lo hará, por ejemplo, con un vídeo privado).
    pub retryable: bool,
}

impl UserError {
    pub fn new(title: &str, message: &str, retryable: bool) -> Self {
        UserError {
            title: title.to_owned(),
            message: message.to_owned(),
            retryable,
        }
    }

    pub fn unexpected() -> Self {
        UserError::new(
            "Algo ha fallado",
            "Vuelve a intentarlo dentro de un momento.",
            true,
        )
    }
}

#[derive(Debug)]
pub enum Failure {
    Cancelled,
    /// El programa no se pudo ejecutar (p. ej., el antivirus lo ha borrado).
    Launch(io::Error),
    /// Terminó con error; `detail` son sus últimos mensajes.
    Exit {
        code: Option<i32>,
        detail: String,
    },
    /// No se pudo dejar el archivo terminado en la carpeta de destino.
    Save(io::Error),
    /// No es algo que se pueda descargar (p. ej., un directo).
    Unsuitable(Problem),
}

/// Causas que se distinguen en la interfaz o al decidir si se reintenta.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Problem {
    NotAVideo,
    Channel,
    EmptyList,
    Private,
    MembersOnly,
    AgeRestricted,
    Live,
    Upcoming,
    Unavailable,
    /// YouTube sospecha que no hay una persona detrás.
    Blocked,
    DiskFull,
    FolderDenied,
    Network,
    /// La descarga terminó, pero falló un retoque final (casi siempre, la carátula).
    Finishing,
    Engine,
    Unknown,
}

impl Failure {
    pub fn exit(code: Option<i32>, detail: impl Into<String>) -> Self {
        Failure::Exit {
            code,
            detail: detail.into(),
        }
    }

    pub fn problem(&self) -> Problem {
        match self {
            Failure::Cancelled => Problem::Unknown,
            Failure::Launch(_) => Problem::Engine,
            Failure::Exit { detail, .. } => classify(detail),
            Failure::Unsuitable(problem) => *problem,
            Failure::Save(err) => match err.kind() {
                io::ErrorKind::StorageFull => Problem::DiskFull,
                io::ErrorKind::PermissionDenied | io::ErrorKind::NotFound => Problem::FolderDenied,
                _ => Problem::Unknown,
            },
        }
    }

    pub fn user_error(&self) -> UserError {
        self.problem().user_error()
    }
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Failure::Cancelled => write!(f, "cancelada"),
            Failure::Launch(err) => write!(f, "no se pudo ejecutar: {err}"),
            Failure::Exit { code, detail } => write!(f, "terminó con código {code:?}: {detail}"),
            Failure::Save(err) => write!(f, "no se pudo guardar el archivo: {err}"),
            Failure::Unsuitable(problem) => write!(f, "no se puede descargar: {problem:?}"),
        }
    }
}

impl Problem {
    /// Reintentar no cambiaría nada: depende del vídeo o del ordenador, no de yt-dlp.
    pub fn is_final(self) -> bool {
        !matches!(
            self,
            Problem::Unavailable
                | Problem::Blocked
                | Problem::Network
                | Problem::Finishing
                | Problem::Unknown
        )
    }

    /// Puede que YouTube haya cambiado y una versión nueva de yt-dlp lo resuelva.
    pub fn may_be_outdated(self) -> bool {
        matches!(
            self,
            Problem::Unavailable | Problem::Blocked | Problem::Unknown
        )
    }

    pub fn user_error(self) -> UserError {
        let (title, message, retryable) = match self {
            Problem::NotAVideo => (
                "Ese enlace no es de un vídeo",
                "Abre el vídeo en YouTube, copia su enlace y pégalo aquí.",
                false,
            ),
            Problem::Channel => (
                "Ese enlace es de un canal",
                "Abre el vídeo o la lista que quieras guardar y copia su enlace.",
                false,
            ),
            Problem::EmptyList => (
                "La lista está vacía",
                "No tiene ningún vídeo que se pueda guardar.",
                false,
            ),
            Problem::Private => (
                "Vídeo privado",
                "Quien lo subió no permite verlo a nadie más, así que no se puede guardar.",
                false,
            ),
            Problem::MembersOnly => (
                "Solo para miembros",
                "Este vídeo es para quienes pagan la suscripción del canal, así que no se puede guardar.",
                false,
            ),
            Problem::AgeRestricted => (
                "Vídeo con restricción de edad",
                "YouTube pide iniciar sesión para verlo, así que no se puede guardar.",
                false,
            ),
            Problem::Live => (
                "Vídeo en directo",
                "Todavía se está emitiendo. Podrás guardarlo cuando termine.",
                true,
            ),
            Problem::Upcoming => (
                "Aún no se ha estrenado",
                "Podrás guardarlo cuando se publique.",
                true,
            ),
            Problem::Unavailable => (
                "Vídeo no disponible",
                "Puede que lo hayan borrado o que no se pueda ver en tu país.",
                false,
            ),
            Problem::Blocked => (
                "YouTube no responde",
                "Está limitando las descargas en este momento. Inténtalo dentro de un rato.",
                true,
            ),
            Problem::DiskFull => (
                "No queda espacio",
                "Libera espacio en el disco y vuelve a intentarlo.",
                true,
            ),
            Problem::FolderDenied => (
                "No se puede guardar ahí",
                "Windows no deja escribir en esa carpeta. Elige otra.",
                true,
            ),
            Problem::Network => (
                "Sin conexión",
                "Comprueba que el ordenador está conectado a internet.",
                true,
            ),
            Problem::Engine => (
                "Falta una pieza",
                "Bobina la está reponiendo. Vuelve a intentarlo en un momento.",
                true,
            ),
            Problem::Finishing | Problem::Unknown => return UserError::unexpected(),
        };
        UserError::new(title, message, retryable)
    }
}

/// Reconoce los errores más habituales de yt-dlp por el texto que escribe.
fn classify(detail: &str) -> Problem {
    let detail = detail.to_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|needle| detail.contains(needle));
    if has(&[
        "is not a valid url",
        "unsupported url",
        "incomplete youtube id",
    ]) {
        Problem::NotAVideo
    } else if has(&["members-only", "members only", "join this channel"]) {
        Problem::MembersOnly
    } else if has(&["private video", "video is private", "playlist is private"]) {
        Problem::Private
    } else if has(&["confirm your age", "age-restricted", "age restricted"]) {
        Problem::AgeRestricted
    } else if has(&["not a bot", "http error 429"]) {
        Problem::Blocked
    } else if has(&["premieres in", "live event will begin", "not yet started"]) {
        Problem::Upcoming
    } else if has(&["postprocessing:", "preprocessing:"]) {
        Problem::Finishing
    } else if has(&["no space left", "errno 28", "not enough space"]) {
        Problem::DiskFull
    } else if has(&["permission denied", "errno 13", "access is denied"]) {
        Problem::FolderDenied
    } else if has(&[
        "getaddrinfo",
        "timed out",
        "winerror 10",
        "network is unreachable",
        "connection",
    ]) {
        Problem::Network
    } else if has(&[
        "video unavailable",
        "video is unavailable",
        "has been removed",
        "not available",
        "does not exist",
    ]) {
        Problem::Unavailable
    } else {
        Problem::Unknown
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_real_yt_dlp_errors() {
        for (detail, expected) in [
            ("ERROR: [youtube] aaaaaaaaaaa: This video is unavailable", Problem::Unavailable),
            ("ERROR: [generic] 'hola que tal' is not a valid URL", Problem::NotAVideo),
            ("ERROR: [youtube] x: Private video. Sign in if you've been granted access", Problem::Private),
            ("ERROR: [youtube] x: Sign in to confirm your age", Problem::AgeRestricted),
            ("ERROR: [youtube] x: Sign in to confirm you're not a bot", Problem::Blocked),
            ("ERROR: [youtube] x: Join this channel to get access to members-only content", Problem::MembersOnly),
            ("ERROR: [youtube] x: Premieres in 3 hours", Problem::Upcoming),
            (
                "ERROR: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>",
                Problem::Network,
            ),
            ("ERROR: Postprocessing: Error opening output files: Filter not found", Problem::Finishing),
            ("ERROR: unable to write data: [Errno 28] No space left on device", Problem::DiskFull),
            ("ERROR: unexpected", Problem::Unknown),
        ] {
            assert_eq!(classify(detail), expected, "{detail}");
        }
    }

    #[test]
    fn only_recoverable_problems_are_retried() {
        assert!(Problem::Private.is_final());
        assert!(Problem::DiskFull.is_final());
        assert!(!Problem::Unknown.is_final());
        assert!(!Problem::Network.is_final());
    }
}
