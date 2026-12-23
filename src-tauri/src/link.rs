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
    let youtube = host == "youtube.com" || host.ends_with(".youtube.com");
    youtube
        && ["/@", "/channel/", "/c/", "/user/"]
            .iter()
            .any(|prefix| path.starts_with(prefix))
}

/// Dominio y ruta, en minúsculas.
fn split(url: &str) -> Option<(String, String)> {
    let lower = url.to_ascii_lowercase();
    let rest = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))?;
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    Some((rest[..end].to_owned(), rest[end..].to_owned()))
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
    fn tells_channels_from_videos() {
        assert!(is_channel("https://www.youtube.com/@RumboSur"));
        assert!(is_channel("https://youtube.com/channel/UCabc/videos"));
        assert!(!is_channel("https://www.youtube.com/watch?v=x"));
        assert!(!is_channel("https://www.youtube.com/playlist?list=x"));
        assert!(!is_channel("https://www.tiktok.com/@alguien/video/1"));
    }
}
