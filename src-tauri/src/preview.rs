//! Título y canal de un vídeo de YouTube, al instante.
//!
//! La consulta completa tarda unos segundos. Mientras llega, la interfaz ya enseña el vídeo con lo
//! que responde el servicio que usan las webs para insertar vídeos.

use std::time::Duration;

use serde::Deserialize;

use crate::link;
use crate::ytdlp::VideoInfo;

const TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Deserialize)]
struct Card {
    title: String,
    #[serde(default)]
    author_name: Option<String>,
}

/// `None` si el enlace no es de un solo vídeo de YouTube o no hay respuesta: la consulta completa
/// dirá qué pasa.
pub async fn fetch(client: &reqwest::Client, url: &str) -> Option<VideoInfo> {
    let id = link::youtube_id(url)?;
    let address = format!(
        "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D{id}"
    );
    let request = client.get(address).timeout(TIMEOUT).send();
    let answer = request.await.ok()?.error_for_status().ok()?;
    read(id, &answer.text().await.ok()?)
}

fn read(id: &str, json: &str) -> Option<VideoInfo> {
    let card: Card = serde_json::from_str(json).ok()?;
    (!card.title.trim().is_empty()).then(|| VideoInfo {
        url: link::watch_url(id),
        title: card.title,
        uploader: card.author_name,
        thumbnail: Some(link::thumbnail_url(id)),
        duration: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_title_and_the_channel() {
        let json = r#"{"title":"Me at the zoo","author_name":"jawed","type":"video","width":200}"#;
        let video = read("jNQXAC9IVRw", json).unwrap();
        assert_eq!(video.title, "Me at the zoo");
        assert_eq!(video.uploader.as_deref(), Some("jawed"));
        assert_eq!(video.url, "https://www.youtube.com/watch?v=jNQXAC9IVRw");
        assert_eq!(video.duration, None);
        assert_eq!(read("jNQXAC9IVRw", "Not Found"), None);
        assert_eq!(read("jNQXAC9IVRw", r#"{"title":" "}"#), None);
    }
}
