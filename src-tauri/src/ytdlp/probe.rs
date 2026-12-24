//! Datos de un enlace antes de descargarlo: un vídeo, o todos los de una lista.

use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use super::errors::{Failure, Problem};
use super::lookup::{Answer, InfoFile, Outcome};
use super::run::{run, Control, Source};
use super::{args, Tools};
use crate::link;

/// Una lista más larga se corta aquí: nadie marca a mano más de quinientos vídeos.
const LIST_LIMIT: usize = 500;
const TIMEOUT: Duration = Duration::from_secs(75);

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
    pub url: String,
    pub title: String,
    #[serde(default)]
    pub uploader: Option<String>,
    #[serde(default)]
    pub thumbnail: Option<String>,
    /// En segundos.
    #[serde(default)]
    pub duration: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Found {
    Video(VideoInfo),
    List {
        title: String,
        uploader: Option<String>,
        videos: Vec<VideoInfo>,
    },
}

#[derive(Debug)]
pub enum ProbeError {
    Failed(Failure),
    Unsuitable(Problem),
}

impl From<Failure> for ProbeError {
    fn from(failure: Failure) -> Self {
        ProbeError::Failed(failure)
    }
}

/// Lo que interesa del JSON de yt-dlp (que trae cientos de campos).
#[derive(Debug, Deserialize)]
struct Raw {
    #[serde(rename = "_type", default)]
    kind: Option<String>,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    uploader: Option<String>,
    #[serde(default)]
    channel: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    thumbnail: Option<String>,
    #[serde(default)]
    live_status: Option<String>,
    /// En las entradas de una lista, el extractor va en `ie_key`.
    #[serde(default, alias = "ie_key")]
    extractor_key: Option<String>,
    #[serde(default)]
    webpage_url: Option<String>,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    entries: Option<Vec<Option<Raw>>>,
}

pub fn probe(tools: &Tools, url: &str, control: &Control) -> Outcome {
    let mut json = String::new();
    run(
        &tools.yt_dlp,
        &args::probe(tools, url, LIST_LIMIT),
        control,
        Some(TIMEOUT),
        |source, line| match source {
            Source::Stdout if line.starts_with('{') => json = line.to_owned(),
            _ => log::info!("yt-dlp: {line}"),
        },
    )?;
    let raw = parse(&json)?;
    let info = if raw.is_list() {
        None
    } else {
        InfoFile::save(&tools.info_dir, &json)
            .inspect_err(|err| log::warn!("No se pudo guardar la consulta: {err}"))
            .ok()
    };
    Ok(Answer {
        found: interpret(raw, url)?,
        info: info.map(Arc::new),
        at: Instant::now(),
    })
}

fn parse(json: &str) -> Result<Raw, Failure> {
    serde_json::from_str(json)
        .map_err(|err| Failure::exit(Some(0), format!("datos ilegibles: {err}")))
}

fn interpret(raw: Raw, asked_url: &str) -> Result<Found, ProbeError> {
    if !raw.is_list() {
        if let Some(problem) = unsuitable(&raw) {
            return Err(ProbeError::Unsuitable(problem));
        }
        return Ok(Found::Video(raw.into_video(asked_url)));
    }

    let title = raw.title.unwrap_or_else(|| "Lista sin título".to_owned());
    let uploader = raw.channel.or(raw.uploader);
    let entries: Vec<Raw> = raw
        .entries
        .unwrap_or_default()
        .into_iter()
        .flatten()
        .collect();
    // El enlace de un canal es una lista de listas (vídeos, Shorts, directos...).
    if entries.iter().any(Raw::is_list) {
        return Err(ProbeError::Unsuitable(Problem::Channel));
    }
    let mut videos: Vec<VideoInfo> = entries
        .into_iter()
        .filter(|entry| !is_hidden(entry) && unsuitable(entry).is_none())
        .map(|entry| entry.into_video(asked_url))
        .collect();
    match videos.len() {
        0 => Err(ProbeError::Unsuitable(Problem::EmptyList)),
        1 => Ok(Found::Video(videos.remove(0))),
        _ => Ok(Found::List {
            title,
            uploader,
            videos,
        }),
    }
}

/// Vídeos privados o borrados que siguen apareciendo en la lista.
fn is_hidden(entry: &Raw) -> bool {
    entry.duration.is_none()
        && entry
            .title
            .as_deref()
            .is_none_or(|title| title.starts_with('[') && title.ends_with(']'))
}

fn unsuitable(raw: &Raw) -> Option<Problem> {
    match raw.live_status.as_deref() {
        Some("is_live") => Some(Problem::Live),
        Some("is_upcoming") => Some(Problem::Upcoming),
        _ => None,
    }
}

impl Raw {
    fn is_list(&self) -> bool {
        self.kind.as_deref() == Some("playlist")
    }

    fn into_video(self, asked_url: &str) -> VideoInfo {
        let is_youtube = self.extractor_key.as_deref() == Some("Youtube");
        let youtube_id = self.id.as_deref().filter(|_| is_youtube);
        VideoInfo {
            url: youtube_id
                .map(link::watch_url)
                .or(self.webpage_url)
                .or(self.url)
                .unwrap_or_else(|| asked_url.to_owned()),
            thumbnail: youtube_id.map(link::thumbnail_url).or(self.thumbnail),
            title: self
                .title
                .filter(|title| !title.trim().is_empty())
                .unwrap_or_else(|| "Vídeo sin título".to_owned()),
            uploader: self.channel.or(self.uploader),
            duration: self.duration.filter(|duration| *duration > 0.0),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ASKED: &str = "https://youtu.be/jNQXAC9IVRw?si=abc";

    fn read(json: &str) -> Result<Found, ProbeError> {
        interpret(parse(json)?, ASKED)
    }

    #[test]
    fn a_video_gets_a_clean_address_and_a_light_thumbnail() {
        // Campos reales de `yt-dlp -J`, sin los que no se usan.
        let json = r#"{"_type":"video","id":"jNQXAC9IVRw","title":"Me at the zoo","uploader":"jawed","channel":"jawed",
            "duration":19,"thumbnail":"https://i.ytimg.com/vi/x/maxres.jpg","live_status":"not_live",
            "extractor_key":"Youtube","webpage_url":"https://www.youtube.com/watch?v=jNQXAC9IVRw","formats":[{}]}"#;
        assert_eq!(
            read(json).unwrap(),
            Found::Video(VideoInfo {
                url: "https://www.youtube.com/watch?v=jNQXAC9IVRw".into(),
                title: "Me at the zoo".into(),
                uploader: Some("jawed".into()),
                thumbnail: Some("https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg".into()),
                duration: Some(19.0),
            })
        );
    }

    #[test]
    fn a_list_skips_what_cannot_be_downloaded() {
        let json = r#"{"_type":"playlist","title":"Para el coche","channel":"Ana","entries":[
            {"_type":"url","ie_key":"Youtube","id":"a","url":"https://www.youtube.com/watch?v=a","title":"Una","duration":100},
            {"_type":"url","ie_key":"Youtube","id":"b","url":"https://www.youtube.com/watch?v=b","title":"[Private video]","duration":null},
            {"_type":"url","ie_key":"Youtube","id":"c","url":"https://www.youtube.com/watch?v=c","title":"En directo","live_status":"is_live"},
            null,
            {"_type":"url","ie_key":"Youtube","id":"d","url":"https://www.youtube.com/watch?v=d","title":"Dos","duration":null}]}"#;
        let Found::List { title, videos, .. } = read(json).unwrap() else {
            panic!("no es una lista");
        };
        assert_eq!(title, "Para el coche");
        let titles: Vec<_> = videos.iter().map(|video| video.title.as_str()).collect();
        assert_eq!(titles, ["Una", "Dos"]);
    }

    #[test]
    fn explains_what_is_not_a_video() {
        let problem = |json: &str| match read(json) {
            Err(ProbeError::Unsuitable(problem)) => problem,
            other => panic!("{other:?}"),
        };
        assert_eq!(
            problem(r#"{"_type":"playlist","title":"Canal","entries":[{"_type":"playlist"}]}"#),
            Problem::Channel
        );
        assert_eq!(
            problem(r#"{"_type":"playlist","title":"Vacía","entries":[]}"#),
            Problem::EmptyList
        );
        assert_eq!(
            problem(r#"{"_type":"video","title":"X","live_status":"is_live"}"#),
            Problem::Live
        );
    }

    #[test]
    fn a_list_with_one_video_is_just_a_video() {
        let json = r#"{"_type":"playlist","title":"L","entries":[{"id":"a","title":"Una","duration":1,"url":"https://x.com/a"}]}"#;
        assert!(matches!(read(json), Ok(Found::Video(_))));
    }
}
