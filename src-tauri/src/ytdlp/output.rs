//! Lectura del progreso que escriben yt-dlp y ffmpeg.

use std::sync::LazyLock;
use std::time::{Duration, Instant};

use regex::Regex;
use serde::Serialize;

/// `[download]  45.3% of 10.00MiB at 1.00MiB/s ETA 00:09` (el ETA puede faltar o ser `Unknown`)
static PERCENT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\[download\]\s+(\d{1,3}(?:\.\d+)?)%(?:.*\bETA\s+(\d+(?::\d{2})+))?").unwrap()
});
/// `[info] jNQXAC9IVRw: Downloading 1 format(s): 395+140` (vídeo y audio por separado: 2 partes)
static FORMATS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\[info\] .+: Downloading \d+ format\(s\): (\S+)").unwrap());
/// `frame=  917 fps= 20 ... time=00:00:15.40 bitrate=...` (ffmpeg, al recortar)
static FFMPEG_TIME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\btime=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)").unwrap());

/// Fase de la descarga, tal y como se muestra en la interfaz.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(
    tag = "stage",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Stage {
    /// Consultando el vídeo, antes de que empiece a llegar el archivo.
    Starting,
    /// Porcentaje global y segundos que faltan para terminar el archivo en curso.
    Downloading {
        percent: f64,
        eta_seconds: Option<u32>,
    },
    /// Uniendo la pista de vídeo y la de audio.
    Merging,
    /// Convirtiendo a MP3.
    Converting,
    /// Recortando en el equipo un archivo que se descargó entero.
    Cutting,
    /// La descarga falló y se está actualizando yt-dlp antes de reintentarla.
    Updating,
}

/// Es una línea de progreso (llegan muchas por segundo: no van al registro).
pub fn is_progress(line: &str) -> bool {
    PERCENT.is_match(line) || FFMPEG_TIME.is_match(line)
}

/// Convierte las líneas de yt-dlp en fases y porcentaje global.
#[derive(Default)]
pub struct OutputParser {
    /// Peso de cada archivo que se descarga (vídeo y audio suelen ir por separado).
    weights: Vec<f64>,
    /// Archivo que se está descargando, empezando en 1.
    part: usize,
    /// Duración del recorte: entonces descarga ffmpeg, y el progreso se mide en tiempo.
    clip_seconds: Option<f64>,
    /// Primer aviso de ffmpeg, que no dice cuánto falta: se calcula con el ritmo que lleva.
    clip_started: Option<Instant>,
}

impl OutputParser {
    pub fn for_clip(seconds: Option<u32>) -> Self {
        OutputParser {
            clip_seconds: seconds.map(|seconds| f64::from(seconds.max(1))),
            ..OutputParser::default()
        }
    }

    /// Tamaños reales de cada archivo, para que el porcentaje avance a ritmo constante.
    pub fn set_sizes(&mut self, sizes: Vec<f64>) {
        if sizes.len() == self.weights.len() && sizes.iter().all(|size| *size > 0.0) {
            self.weights = sizes;
        }
    }

    pub fn parse(&mut self, line: &str) -> Option<Stage> {
        if let Some(caps) = FORMATS.captures(line) {
            self.weights = vec![1.0; caps[1].split('+').count()];
            None
        } else if line.starts_with("[download] Destination:") {
            self.part += 1;
            Some(self.downloading(0.0, None))
        } else if let Some(caps) = PERCENT.captures(line) {
            let percent = caps[1].parse().ok()?;
            let eta = caps.get(2).and_then(|eta| parse_clock(eta.as_str()));
            Some(self.downloading(percent, eta))
        } else if let Some(seconds) = self.clip_seconds {
            let done = ffmpeg_seconds(line)? / seconds;
            let elapsed = self.clip_started.get_or_insert_with(Instant::now).elapsed();
            Some(self.downloading(done * 100.0, remaining(done, elapsed)))
        } else if line.starts_with("[Merger]") {
            Some(Stage::Merging)
        } else if line.starts_with("[ExtractAudio]") {
            Some(Stage::Converting)
        } else {
            None
        }
    }

    fn downloading(&self, part_percent: f64, eta_seconds: Option<u32>) -> Stage {
        let part_percent = part_percent.clamp(0.0, 100.0);
        // Al recortar, ffmpeg baja vídeo y audio a la vez: todo cuenta como un solo archivo.
        let percent = if self.clip_seconds.is_some() || self.weights.is_empty() {
            part_percent
        } else {
            let index = self.part.saturating_sub(1).min(self.weights.len() - 1);
            let before: f64 = self.weights[..index].iter().sum();
            let current = self.weights[index] * part_percent / 100.0;
            (before + current) / self.weights.iter().sum::<f64>() * 100.0
        };
        Stage::Downloading {
            percent: percent.clamp(0.0, 100.0),
            eta_seconds,
        }
    }
}

/// Segundos que faltan si se mantiene el ritmo; `None` mientras es pronto para saberlo.
fn remaining(done: f64, elapsed: Duration) -> Option<u32> {
    let reliable = elapsed >= Duration::from_secs(2) && (0.05..=1.0).contains(&done);
    reliable.then(|| (elapsed.as_secs_f64() * (1.0 - done) / done).ceil() as u32)
}

/// Segundos ya procesados según una línea de progreso de ffmpeg.
pub fn ffmpeg_seconds(line: &str) -> Option<f64> {
    let caps = FFMPEG_TIME.captures(line)?;
    let number = |index: usize| caps[index].parse::<f64>().ok();
    Some(number(1)? * 3600.0 + number(2)? * 60.0 + number(3)?)
}

/// `"00:12"` → 12, `"1:02:03"` → 3723.
fn parse_clock(clock: &str) -> Option<u32> {
    clock.split(':').try_fold(0u32, |total, part| {
        Some(total * 60 + part.parse::<u32>().ok()?)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn downloading(percent: f64, eta_seconds: Option<u32>) -> Stage {
        Stage::Downloading {
            percent,
            eta_seconds,
        }
    }

    // Líneas reales de yt-dlp 2026.08.19 (rutas acortadas).
    const VIDEO: [&str; 9] = [
        "[youtube] jNQXAC9IVRw: Downloading webpage",
        "[info] jNQXAC9IVRw: Downloading 1 format(s): 395+140",
        r"[download] Destination: C:\tmp\Me at the zoo.f395.mp4",
        "[download]  50.0% of  218.53KiB at  557.98KiB/s ETA 00:12",
        "[download] 100% of  218.53KiB in 00:00:00 at 2.35MiB/s",
        r"[download] Destination: C:\tmp\Me at the zoo.f140.m4a",
        "[download] 100% of  302.04KiB in 00:00:00 at 1.18MiB/s",
        r#"[Merger] Merging formats into "C:\tmp\Me at the zoo.mp4""#,
        r"Deleting original file C:\tmp\Me at the zoo.f140.m4a (pass -k to keep)",
    ];

    #[test]
    fn each_file_counts_the_same_without_sizes() {
        let mut parser = OutputParser::default();
        let stages: Vec<_> = VIDEO.iter().filter_map(|line| parser.parse(line)).collect();
        assert_eq!(
            stages,
            [
                downloading(0.0, None),
                downloading(25.0, Some(12)),
                downloading(50.0, None),
                downloading(50.0, None),
                downloading(100.0, None),
                Stage::Merging,
            ]
        );
    }

    #[test]
    fn sizes_make_the_percentage_advance_evenly() {
        let mut parser = OutputParser::default();
        parser.parse(VIDEO[1]);
        parser.set_sizes(vec![90.0, 10.0]);
        parser.parse(VIDEO[2]);
        assert_eq!(parser.parse(VIDEO[3]), Some(downloading(45.0, Some(12))));
        assert_eq!(parser.parse(VIDEO[5]), Some(downloading(90.0, None)));
        // Tamaños que no cuadran con los archivos anunciados: se ignoran.
        parser.set_sizes(vec![1.0]);
        assert_eq!(parser.weights, [90.0, 10.0]);
    }

    #[test]
    fn audio_progress_then_conversion() {
        let mut parser = OutputParser::default();
        let stages: Vec<_> = [
            "[info] jNQXAC9IVRw: Downloading 1 format(s): 251",
            r"[download] Destination: C:\tmp\Me at the zoo.webm",
            "[download]  45.3% of  246.27KiB at  Unknown B/s ETA Unknown",
            r"[ExtractAudio] Destination: C:\tmp\Me at the zoo.mp3",
        ]
        .iter()
        .filter_map(|line| parser.parse(line))
        .collect();
        assert_eq!(
            stages,
            [
                downloading(0.0, None),
                downloading(45.3, None),
                Stage::Converting
            ]
        );
    }

    #[test]
    fn a_clip_is_measured_in_time() {
        let mut parser = OutputParser::for_clip(Some(30));
        parser.parse("[info] x: Downloading 1 format(s): 299+140");
        parser.parse(r"[download] Destination: C:\tmp\v.mp4");
        let line = "frame=  917 fps= 20 q=31.0 size=    7680KiB time=00:00:15.00 bitrate=4084.7kbits/s speed=0.339x";
        assert_eq!(parser.parse(line), Some(downloading(50.0, None)));
        assert!(is_progress(line));
        // Sin recorte, esas líneas no significan nada.
        assert_eq!(OutputParser::default().parse(line), None);
    }

    #[test]
    fn estimates_the_time_left_from_the_pace() {
        let seconds = Duration::from_secs;
        assert_eq!(remaining(0.25, seconds(10)), Some(30));
        assert_eq!(remaining(1.0, seconds(10)), Some(0));
        assert_eq!(remaining(0.25, seconds(1)), None);
        assert_eq!(remaining(0.01, seconds(10)), None);
    }

    #[test]
    fn parses_clocks() {
        assert_eq!(parse_clock("00:12"), Some(12));
        assert_eq!(parse_clock("1:02:03"), Some(3723));
        assert_eq!(parse_clock("Unknown"), None);
        assert_eq!(ffmpeg_seconds("time=01:00:02.50 bitrate"), Some(3602.5));
        assert_eq!(ffmpeg_seconds("time=N/A bitrate"), None);
    }
}
