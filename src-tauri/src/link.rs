//! Limpieza y clasificación de lo que se pega en el campo del enlace.

/// Acepta lo que un usuario suele pegar: espacios alrededor y enlaces sin `https://`.
pub fn normalize(input: &str) -> Option<String> {
    let url = input.trim();
    if url.is_empty() || url.chars().any(char::is_whitespace) {
        return None;
    }
    let url = if url.contains("://") {
        url.to_owned()
    } else {
        format!("https://{url}")
    };
    // Un dominio tiene al menos un punto (descarta textos sueltos que no son enlaces).
    let (host, _) = split(&url)?;
    host.contains('.').then_some(url)
}

/// La página de un canal de YouTube: consultarla entera tardaría minutos y no es lo que se busca.
pub fn is_channel(url: &str) -> bool {
    let Some((host, path)) = split(url) else {
        return false;
    };
    let path = path.to_ascii_lowercase();
    let youtube = host == "youtube.com" || host.ends_with(".youtube.com");
    youtube
        && ["/@", "/channel/", "/c/", "/user/"]
            .iter()
            .any(|prefix| path.starts_with(prefix))
}

/// Identificador del vídeo, si es el enlace de un vídeo de YouTube (en cualquiera de sus formas).
pub fn youtube_id(url: &str) -> Option<&str> {
    let (host, path) = split(url)?;
    let first_segment = |rest: &'_ str| rest.find(['/', '?', '#', '&']).unwrap_or(rest.len());
    let id = if host == "youtu.be" {
        let rest = path.strip_prefix('/')?;
        &rest[..first_segment(rest)]
    } else if host == "youtube.com" || host.ends_with(".youtube.com") {
        if let Some(query) = path.strip_prefix("/watch?") {
            let query = query.split('#').next()?;
            query.split('&').find_map(|pair| pair.strip_prefix("v="))?
        } else {
            let rest = ["/shorts/", "/live/", "/embed/"]
                .iter()
                .find_map(|prefix| path.strip_prefix(prefix))?;
            &rest[..first_segment(rest)]
        }
    } else {
        return None;
    };
    let valid = id.len() == 11
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
    valid.then_some(id)
}

/// Dirección limpia: sin la lista ni los parámetros de seguimiento.
pub fn watch_url(id: &str) -> String {
    format!("https://www.youtube.com/watch?v={id}")
}

/// Existe para todos los vídeos y pesa poco; la interfaz pide otros tamaños si le hacen falta.
pub fn thumbnail_url(id: &str) -> String {
    format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg")
}

/// Identificador del vídeo del que es una miniatura de YouTube.
pub fn thumbnail_id(url: &str) -> Option<&str> {
    let (host, path) = split(url)?;
    let mut parts = path.strip_prefix('/')?.split('/');
    let is_thumbnail = host.ends_with(".ytimg.com") && parts.next()?.starts_with("vi");
    parts.next().filter(|id| is_thumbnail && id.len() == 11)
}

/// Dominio (en minúsculas) y ruta con su consulta.
fn split(url: &str) -> Option<(String, &str)> {
    let (scheme, rest) = url.split_once("://")?;
    if !scheme.eq_ignore_ascii_case("https") && !scheme.eq_ignore_ascii_case("http") {
        return None;
    }
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    Some((rest[..end].to_ascii_lowercase(), &rest[end..]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_what_users_paste() {
        for (input, expected) in [
            (
                "  https://www.youtube.com/watch?v=jNQXAC9IVRw \n",
                "https://www.youtube.com/watch?v=jNQXAC9IVRw",
            ),
            ("youtu.be/jNQXAC9IVRw", "https://youtu.be/jNQXAC9IVRw"),
            (
                "HTTPS://YOUTUBE.COM/watch?v=x",
                "HTTPS://YOUTUBE.COM/watch?v=x",
            ),
        ] {
            assert_eq!(normalize(input).as_deref(), Some(expected));
        }
    }

    #[test]
    fn rejects_non_links() {
        for input in [
            "",
            "   ",
            "hola que tal",
            "hola",
            "ftp://example.com/x",
            "javascript:alert(1)",
            "https://localhost",
        ] {
            assert_eq!(normalize(input), None, "{input:?}");
        }
    }

    #[test]
    fn a_thumbnail_tells_which_video_it_is() {
        assert_eq!(
            thumbnail_id(&thumbnail_url("jNQXAC9IVRw")),
            Some("jNQXAC9IVRw")
        );
        let webp = "https://i9.ytimg.com/vi_webp/jNQXAC9IVRw/maxresdefault.webp?v=1";
        assert_eq!(thumbnail_id(webp), Some("jNQXAC9IVRw"));
        assert_eq!(
            thumbnail_id("https://i.vimeocdn.com/video/12345678901/a"),
            None
        );
        assert_eq!(
            thumbnail_id("https://i.ytimg.com/an/jNQXAC9IVRw/a.jpg"),
            None
        );
    }

    #[test]
    fn finds_the_video_in_any_youtube_link() {
        for url in [
            "https://www.youtube.com/watch?v=jNQXAC9IVRw",
            "https://youtu.be/jNQXAC9IVRw?si=abc",
            "HTTPS://M.YouTube.com/watch?app=desktop&v=jNQXAC9IVRw&list=PL1#t=3",
            "https://music.youtube.com/watch?v=jNQXAC9IVRw&si=x",
            "https://www.youtube.com/shorts/jNQXAC9IVRw?feature=share",
            "https://www.youtube.com/live/jNQXAC9IVRw/",
        ] {
            assert_eq!(youtube_id(url), Some("jNQXAC9IVRw"), "{url}");
        }
        for url in [
            "https://www.youtube.com/playlist?list=PLFgquLnL59alCl",
            "https://www.youtube.com/@RumboSur",
            "https://www.youtube.com/watch?v=corto",
            "https://youtu.be/",
            "https://example.com/watch?v=jNQXAC9IVRw",
            "https://notyoutube.com/watch?v=jNQXAC9IVRw",
        ] {
            assert_eq!(youtube_id(url), None, "{url}");
        }
    }

    #[test]
    fn tells_channels_from_videos() {
        assert!(is_channel("https://www.youtube.com/@RumboSur"));
        assert!(is_channel("https://youtube.com/channel/UCabc/videos"));
        assert!(!is_channel("https://www.youtube.com/watch?v=x"));
        assert!(!is_channel("https://www.youtube.com/playlist?list=x"));
        assert!(!is_channel("https://www.tiktok.com/@alguien/video/1"));
    }
}
