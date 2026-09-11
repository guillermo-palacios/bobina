//! Ejecución de yt-dlp: argumentos, lectura del progreso en tiempo real y actualización reactiva.
//!
//! Todo es bloqueante (subprocesos con `std::process::Command`), así que se llama desde un hilo
//! aparte. No depende de Tauri: quien llama decide qué hacer con cada [`Stage`].

use std::collections::VecDeque;
use std::ffi::OsString;
use std::fmt;
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::job::Job;
use crate::process;

/// Mejor calidad disponible con audio, priorizando MP4 + M4A (se unen sin recodificar).
const VIDEO_FORMAT: &str = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best";
/// Recorta títulos larguísimos para no chocar con el límite de longitud de rutas de Windows.
const OUTPUT_TEMPLATE: &str = "%(title).150B.%(ext)s";
/// Archivo en el que yt-dlp escribe la ruta final del archivo descargado.
const RESULT_FILE: &str = "filepath.txt";
const UPDATE_TIMEOUT: Duration = Duration::from_secs(120);
/// Líneas finales de stderr que se guardan para explicar un fallo.
const STDERR_TAIL: usize = 20;

/// `[download]  45.3% of 10.00MiB at 1.00MiB/s ETA 00:09`
static PERCENT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\[download\]\s+(\d{1,3}(?:\.\d+)?)%").unwrap());
/// `[info] jNQXAC9IVRw: Downloading 1 format(s): 395+140` (video y audio por separado: 2 partes)
static FORMATS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\[info\] .+: Downloading \d+ format\(s\): (\S+)").unwrap());

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaFormat {
    Video,
    Audio,
}

/// Fase de la descarga, tal y como se muestra en la interfaz.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(
    tag = "stage",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Stage {
    /// Consultando el video, antes de que empiece a llegar el archivo.
    Starting,
    /// Porcentaje global (si hay video y audio por separado, cada uno es la mitad).
    Downloading { percent: f64 },
    /// Uniendo la pista de video y la de audio.
    Merging,
    /// Convirtiendo a MP3.
    ExtractingAudio,
    /// La descarga falló y se está actualizando yt-dlp antes de reintentarla.
    Updating,
}

pub struct Tools {
    pub yt_dlp: PathBuf,
    pub ffmpeg_dir: PathBuf,
    pub deno: PathBuf,
    /// Archivos intermedios: la carpeta de destino solo recibe el archivo terminado.
    pub temp_dir: PathBuf,
}

pub struct Request {
    pub url: String,
    pub dest_dir: PathBuf,
    pub format: MediaFormat,
}

/// Permite cancelar desde otro hilo el yt-dlp en marcha, con todos sus subprocesos.
#[derive(Default)]
pub struct Control {
    cancelled: AtomicBool,
    running: Mutex<Option<Arc<Job>>>,
}

impl Control {
    pub fn reset(&self) {
        self.cancelled.store(false, Ordering::Release);
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        if let Some(job) = self
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
        {
            job.terminate();
        }
    }

    fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Acquire)
    }

    fn set_running(&self, job: Option<Arc<Job>>) {
        *self.running.lock().unwrap_or_else(PoisonError::into_inner) = job;
    }
}

#[derive(Debug)]
pub enum Failure {
    Cancelled,
    /// yt-dlp no se pudo ejecutar (p. ej., el antivirus lo ha borrado).
    Launch(io::Error),
    /// yt-dlp terminó con error; `detail` son sus últimos mensajes de error.
    Exit {
        code: Option<i32>,
        detail: String,
    },
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Failure::Cancelled => write!(f, "cancelada"),
            Failure::Launch(err) => write!(f, "no se pudo ejecutar yt-dlp: {err}"),
            Failure::Exit { code, detail } => {
                write!(f, "yt-dlp terminó con código {code:?}: {detail}")
            }
        }
    }
}

impl Failure {
    /// Mensaje comprensible para alguien sin conocimientos técnicos.
    pub fn user_message(&self) -> String {
        let message = match self {
            Failure::Cancelled => "Descarga cancelada.",
            Failure::Launch(_) => {
                "No se pudo iniciar el motor de descargas. Cierra el programa y vuelve a abrirlo."
            }
            Failure::Exit { detail, .. } => explain(detail),
        };
        message.to_owned()
    }
}

/// Traduce los errores de yt-dlp más habituales a algo que se entienda.
fn explain(detail: &str) -> &'static str {
    let detail = detail.to_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|needle| detail.contains(needle));
    if has(&["is not a valid url", "unsupported url"]) {
        "Ese enlace no es de un video compatible. Copia la dirección del video desde YouTube y pégala de nuevo."
    } else if has(&["private video"]) {
        "Este video es privado y no se puede descargar."
    } else if has(&["confirm your age", "age-restricted", "age restricted"]) {
        "YouTube pide iniciar sesión para ver este video (tiene restricción de edad), así que no se puede descargar."
    } else if has(&["not a bot"]) {
        "YouTube está bloqueando las descargas en este momento. Inténtalo de nuevo dentro de un rato."
    } else if has(&[
        "video unavailable",
        "video is unavailable",
        "has been removed",
        "not available",
    ]) {
        "Este video no está disponible. Puede que lo hayan borrado o que no se pueda ver en tu país."
    } else if has(&["no space left", "errno 28"]) {
        "No queda espacio libre en el disco. Libera espacio y vuelve a intentarlo."
    } else if has(&["permission denied", "errno 13", "access is denied"]) {
        "No se puede guardar en esa carpeta. Elige otra carpeta de destino."
    } else if has(&[
        "unable to download",
        "getaddrinfo",
        "timed out",
        "connection",
        "network",
        "resolve",
    ]) {
        "No se pudo conectar con YouTube. Comprueba que el ordenador está conectado a internet."
    } else {
        "No se pudo descargar el video. Inténtalo de nuevo más tarde."
    }
}

/// Descarga y, si falla, actualiza yt-dlp (`-U`) en silencio y lo reintenta una vez: casi siempre
/// que yt-dlp falla es porque YouTube ha cambiado algo y ya hay una versión que lo resuelve.
pub fn download_with_update(
    tools: &Tools,
    request: &Request,
    control: &Control,
    report: &mut dyn FnMut(Stage),
) -> Result<PathBuf, Failure> {
    let first = match download(tools, request, control, report) {
        Err(Failure::Cancelled) => return Err(Failure::Cancelled),
        Err(first) => first,
        done => return done,
    };
    log::warn!("La descarga falló ({first}); se actualiza yt-dlp y se reintenta");

    report(Stage::Updating);
    match update(tools, control) {
        Ok(summary) => log::info!("Actualización de yt-dlp: {summary}"),
        Err(Failure::Cancelled) => return Err(Failure::Cancelled),
        // Aun sin actualizar se reintenta: el fallo pudo ser pasajero.
        Err(err) => log::warn!("No se pudo actualizar yt-dlp: {err}"),
    }
    download(tools, request, control, report)
}

fn download(
    tools: &Tools,
    request: &Request,
    control: &Control,
    report: &mut dyn FnMut(Stage),
) -> Result<PathBuf, Failure> {
    report(Stage::Starting);
    // Restos de una descarga cancelada; si algo sigue bloqueado, yt-dlp lo sobrescribirá.
    let _ = std::fs::remove_dir_all(&tools.temp_dir);
    let _ = std::fs::create_dir_all(&tools.temp_dir);

    let result_file = tools.temp_dir.join(RESULT_FILE);
    let mut parser = OutputParser::default();
    run(
        &tools.yt_dlp,
        &download_args(tools, request, &result_file),
        control,
        None,
        |line| {
            if let Some(stage) = parser.parse(line) {
                report(stage);
            }
        },
    )?;

    // Terminar con código 0 no basta: tiene que existir el archivo final.
    read_result_file(&result_file).ok_or_else(|| Failure::Exit {
        code: Some(0),
        detail: "yt-dlp terminó sin generar el archivo".to_owned(),
    })
}

fn update(tools: &Tools, control: &Control) -> Result<String, Failure> {
    let args = ["--ignore-config", "-U"].map(OsString::from);
    let mut last_line = String::new();
    run(
        &tools.yt_dlp,
        &args,
        control,
        Some(UPDATE_TIMEOUT),
        |line| {
            if !line.trim().is_empty() {
                last_line = line.to_owned();
            }
        },
    )?;
    Ok(last_line)
}

fn download_args(tools: &Tools, request: &Request, result_file: &Path) -> Vec<OsString> {
    let mut args: Vec<OsString> = [
        "--ignore-config", // una configuración de yt-dlp del usuario no debe cambiar el comportamiento
        "--newline",       // una línea por actualización de progreso, en vez de reescribir con \r
        "--color",
        "never",
        "--no-playlist", // un enlace de un video dentro de una lista descarga solo ese video
        // y el enlace de una lista entera descarga solo su primer video, no cientos
        "--playlist-items",
        "1",
    ]
    .map(OsString::from)
    .into();
    args.extend([
        "--ffmpeg-location".into(),
        tools.ffmpeg_dir.clone().into_os_string(),
        "--js-runtimes".into(),
        prefixed("deno:", &tools.deno),
        "-P".into(),
        prefixed("home:", &request.dest_dir),
        "-P".into(),
        prefixed("temp:", &tools.temp_dir),
        "-o".into(),
        OUTPUT_TEMPLATE.into(),
        // A diferencia de `--print`, no activa el modo silencioso (que ocultaría el progreso).
        "--print-to-file".into(),
        "after_move:filepath".into(),
        // FILE es a su vez una plantilla de salida: los `%` literales van escapados.
        result_file.to_string_lossy().replace('%', "%%").into(),
    ]);
    match request.format {
        MediaFormat::Video => {
            args.extend(["-f", VIDEO_FORMAT, "--merge-output-format", "mp4"].map(OsString::from));
        }
        MediaFormat::Audio => args.extend(
            [
                "-x",
                "--audio-format",
                "mp3",
                "--audio-quality",
                "0",
                "--embed-metadata",
            ]
            .map(OsString::from),
        ),
    }
    // `--` impide que una URL que empiece por `-` se interprete como una opción.
    args.extend(["--".into(), request.url.clone().into()]);
    args
}

fn prefixed(prefix: &str, path: &Path) -> OsString {
    let mut value = OsString::from(prefix);
    value.push(path);
    value
}

fn read_result_file(result_file: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(result_file).ok()?;
    let line = text.lines().map(str::trim).rfind(|line| !line.is_empty())?;
    Some(PathBuf::from(line)).filter(|path| path.is_file())
}

/// Convierte las líneas de yt-dlp en fases y porcentaje global.
#[derive(Default)]
struct OutputParser {
    /// Archivos que descargará (2 si video y audio van por separado).
    parts: usize,
    /// Archivo que se está descargando, empezando en 1.
    part: usize,
}

impl OutputParser {
    fn parse(&mut self, line: &str) -> Option<Stage> {
        if let Some(caps) = FORMATS.captures(line) {
            self.parts = caps[1].split('+').count();
            None
        } else if line.starts_with("[download] Destination:") {
            self.part += 1;
            Some(Stage::Downloading {
                percent: self.overall(0.0),
            })
        } else if let Some(caps) = PERCENT.captures(line) {
            let percent = caps[1].parse().ok()?;
            Some(Stage::Downloading {
                percent: self.overall(percent),
            })
        } else if line.starts_with("[Merger]") {
            Some(Stage::Merging)
        } else if line.starts_with("[ExtractAudio]") {
            Some(Stage::ExtractingAudio)
        } else {
            None
        }
    }

    fn overall(&self, part_percent: f64) -> f64 {
        let parts = self.parts.max(1) as f64;
        let completed = self.part.saturating_sub(1) as f64;
        ((completed + part_percent / 100.0) / parts * 100.0).clamp(0.0, 100.0)
    }
}

/// Ejecuta yt-dlp dentro de un [`Job`] (para poder cancelarlo con todos sus subprocesos) y pasa
/// cada línea de stdout a `on_line` en cuanto llega. Con `timeout`, lo termina si se pasa de tiempo.
fn run(
    exe: &Path,
    args: &[OsString],
    control: &Control,
    timeout: Option<Duration>,
    mut on_line: impl FnMut(&str),
) -> Result<(), Failure> {
    let job = Arc::new(Job::new().map_err(Failure::Launch)?);
    control.set_running(Some(job.clone()));
    let result = run_in_job(exe, args, control, &job, timeout, &mut on_line);
    control.set_running(None);
    result
}

fn run_in_job(
    exe: &Path,
    args: &[OsString],
    control: &Control,
    job: &Arc<Job>,
    timeout: Option<Duration>,
    on_line: &mut dyn FnMut(&str),
) -> Result<(), Failure> {
    let mut child = process::command(exe)
        .args(args)
        // Títulos con acentos, emojis... sin depender de la página de códigos de la consola.
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Failure::Launch)?;
    if let Err(err) = job.assign(&child) {
        log::warn!("No se pudo agrupar yt-dlp en un Job: {err}");
    }
    // Una cancelación que llegó mientras se lanzaba el proceso.
    if control.is_cancelled() {
        job.terminate();
    }

    let (finished, watchdog) = mpsc::channel::<()>();
    if let Some(timeout) = timeout {
        let job = job.clone();
        thread::spawn(move || {
            if watchdog.recv_timeout(timeout) == Err(RecvTimeoutError::Timeout) {
                log::warn!("yt-dlp superó {} s y se detiene", timeout.as_secs());
                job.terminate();
            }
        });
    }

    let stderr = child
        .stderr
        .take()
        .map(|pipe| thread::spawn(move || stderr_tail(pipe)));
    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).split(b'\n') {
            let Ok(line) = line else { break };
            let line = String::from_utf8_lossy(&line);
            let line = line.trim_end_matches('\r');
            if !PERCENT.is_match(line) {
                log::info!("yt-dlp: {line}");
            }
            on_line(line);
        }
    }
    let status = child.wait().map_err(Failure::Launch)?;
    drop(finished);
    let stderr = stderr
        .and_then(|reader| reader.join().ok())
        .unwrap_or_default();

    if control.is_cancelled() {
        return Err(Failure::Cancelled);
    }
    if !status.success() {
        return Err(Failure::Exit {
            code: status.code(),
            detail: stderr,
        });
    }
    Ok(())
}

/// Lee stderr entero (registrándolo) y devuelve los errores finales, o las últimas líneas si no hay.
fn stderr_tail(pipe: impl Read) -> String {
    let mut tail = VecDeque::with_capacity(STDERR_TAIL);
    for line in BufReader::new(pipe).split(b'\n') {
        let Ok(line) = line else { break };
        let line = String::from_utf8_lossy(&line).trim_end().to_owned();
        if line.is_empty() {
            continue;
        }
        log::warn!("yt-dlp: {line}");
        if tail.len() == STDERR_TAIL {
            tail.pop_front();
        }
        tail.push_back(line);
    }
    let errors: Vec<_> = tail
        .iter()
        .filter(|line| line.starts_with("ERROR:"))
        .cloned()
        .collect();
    if errors.is_empty() {
        Vec::from(tail)
    } else {
        errors
    }
    .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_all(lines: &[&str]) -> Vec<Stage> {
        let mut parser = OutputParser::default();
        lines.iter().filter_map(|line| parser.parse(line)).collect()
    }

    // Líneas reales de yt-dlp 2026.08.19 (rutas acortadas).
    #[test]
    fn video_progress_spans_both_parts_then_merges() {
        let stages = parse_all(&[
            "[youtube] jNQXAC9IVRw: Downloading webpage",
            "[info] jNQXAC9IVRw: Downloading 1 format(s): 395+140",
            r"[download] Destination: C:\tmp\Me at the zoo.f395.mp4",
            "[download]   0.5% of  218.53KiB at  557.98KiB/s ETA 00:00",
            "[download] 100% of  218.53KiB in 00:00:00 at 2.35MiB/s",
            r"[download] Destination: C:\tmp\Me at the zoo.f140.m4a",
            "[download]  50.0% of  302.04KiB at    1.18MiB/s ETA 00:00",
            "[download] 100% of  302.04KiB in 00:00:00 at 1.18MiB/s",
            r#"[Merger] Merging formats into "C:\tmp\Me at the zoo.mp4""#,
            r"Deleting original file C:\tmp\Me at the zoo.f140.m4a (pass -k to keep)",
        ]);
        let expected = [0.0, 0.25, 50.0, 50.0, 75.0, 100.0]
            .map(|percent| Stage::Downloading { percent })
            .into_iter()
            .chain([Stage::Merging]);
        assert_eq!(stages, expected.collect::<Vec<_>>());
    }

    #[test]
    fn audio_progress_then_extraction() {
        let stages = parse_all(&[
            "[info] jNQXAC9IVRw: Downloading 1 format(s): 251",
            r"[download] Destination: C:\tmp\Me at the zoo.webm",
            "[download]  45.3% of  246.27KiB at  Unknown B/s ETA Unknown",
            "[download] 100% of  246.27KiB in 00:00:00 at 1.15MiB/s",
            r"[ExtractAudio] Destination: C:\tmp\Me at the zoo.mp3",
            r#"[Metadata] Adding metadata to "C:\tmp\Me at the zoo.mp3""#,
        ]);
        assert_eq!(
            stages,
            [
                Stage::Downloading { percent: 0.0 },
                Stage::Downloading { percent: 45.3 },
                Stage::Downloading { percent: 100.0 },
                Stage::ExtractingAudio,
            ]
        );
    }

    #[test]
    fn already_downloaded_reports_nothing_to_parse() {
        let line = r"[download] C:\out\Me at the zoo.mp4 has already been downloaded";
        assert_eq!(parse_all(&[line]), []);
    }

    #[test]
    fn explains_real_yt_dlp_errors() {
        assert!(
            explain("ERROR: [youtube] aaaaaaaaaaa: This video is unavailable")
                .contains("no está disponible")
        );
        assert!(explain("ERROR: [generic] 'hola que tal' is not a valid URL").contains("enlace"));
        assert!(explain(
            "ERROR: [youtube] x: Private video. Sign in if you've been granted access"
        )
        .contains("privado"));
        assert!(explain("ERROR: [youtube] x: Sign in to confirm your age").contains("edad"));
        assert!(
            explain("ERROR: [youtube] x: Sign in to confirm you're not a bot")
                .contains("bloqueando")
        );
        assert!(explain(
            "ERROR: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>"
        )
        .contains("internet"));
        assert!(explain("ERROR: unexpected").contains("Inténtalo de nuevo"));
    }

    fn sample_tools() -> Tools {
        Tools {
            yt_dlp: PathBuf::from(r"C:\bin\yt-dlp.exe"),
            ffmpeg_dir: PathBuf::from(r"C:\bin"),
            deno: PathBuf::from(r"C:\bin\deno.exe"),
            temp_dir: PathBuf::from(r"C:\cache\partial"),
        }
    }

    fn args_for(format: MediaFormat) -> Vec<String> {
        let request = Request {
            url: "https://www.youtube.com/watch?v=jNQXAC9IVRw".into(),
            dest_dir: PathBuf::from(r"C:\Users\Ana\Downloads"),
            format,
        };
        download_args(
            &sample_tools(),
            &request,
            Path::new(r"C:\cache\100%\filepath.txt"),
        )
        .into_iter()
        .map(|arg| arg.into_string().unwrap())
        .collect()
    }

    #[test]
    fn video_args_use_requested_format_and_windows_paths() {
        let args = args_for(MediaFormat::Video).join(" ");
        assert!(args.contains("--no-playlist --playlist-items 1"));
        assert!(args.contains(
            "-f bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best --merge-output-format mp4"
        ));
        assert!(args.contains(r"-P home:C:\Users\Ana\Downloads -P temp:C:\cache\partial"));
        assert!(args.contains(r"--js-runtimes deno:C:\bin\deno.exe"));
        assert!(args.contains(r"after_move:filepath C:\cache\100%%\filepath.txt"));
        assert!(!args.contains(" -x "));
    }

    #[test]
    fn audio_args_extract_best_mp3() {
        let args = args_for(MediaFormat::Audio).join(" ");
        assert!(args.contains("-x --audio-format mp3 --audio-quality 0"));
        assert!(!args.contains("bestvideo"));
    }

    #[test]
    fn url_goes_last_after_double_dash() {
        let args = args_for(MediaFormat::Video);
        assert_eq!(
            &args[args.len() - 2..],
            ["--", "https://www.youtube.com/watch?v=jNQXAC9IVRw"]
        );
    }

    /// Descarga real con los binarios instalados por la app: `cargo test -- --ignored`.
    mod real {
        use super::*;

        /// Copia de las herramientas en una carpeta propia: `-U` puede modificar su yt-dlp.exe.
        fn isolated_tools(name: &str) -> (Tools, PathBuf) {
            let bin = PathBuf::from(std::env::var("APPDATA").unwrap())
                .join(r"com.convertidor.desktop\bin");
            let root =
                std::env::temp_dir().join(format!("convertidor-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("out")).unwrap();
            std::fs::copy(bin.join("yt-dlp.exe"), root.join("yt-dlp.exe")).unwrap();
            let tools = Tools {
                yt_dlp: root.join("yt-dlp.exe"),
                ffmpeg_dir: bin.clone(),
                deno: bin.join("deno.exe"),
                temp_dir: root.join("partial"),
            };
            (tools, root)
        }

        fn request(root: &Path, format: MediaFormat) -> Request {
            Request {
                url: "https://www.youtube.com/watch?v=jNQXAC9IVRw".into(),
                dest_dir: root.join("out"),
                format,
            }
        }

        #[test]
        #[ignore = "descarga de internet"]
        fn downloads_video_and_audio() {
            let (tools, root) = isolated_tools("real");
            for (format, extension) in [(MediaFormat::Video, "mp4"), (MediaFormat::Audio, "mp3")] {
                let mut stages = Vec::new();
                let path = download_with_update(
                    &tools,
                    &request(&root, format),
                    &Control::default(),
                    &mut |stage| stages.push(stage),
                )
                .unwrap();
                assert_eq!(path.extension().unwrap(), extension);
                assert_eq!(path.parent().unwrap(), root.join("out"));
                assert!(!stages.contains(&Stage::Updating), "{format:?}: {stages:?}");
                assert!(
                    stages.contains(&Stage::Downloading { percent: 100.0 }),
                    "{format:?}: {stages:?}"
                );
                let post = if format == MediaFormat::Video {
                    Stage::Merging
                } else {
                    Stage::ExtractingAudio
                };
                assert!(stages.contains(&post), "{format:?}: {stages:?}");
            }
            std::fs::remove_dir_all(&root).unwrap();
        }

        #[test]
        #[ignore = "descarga de internet"]
        fn outdated_yt_dlp_is_updated_and_the_download_retried() {
            let (tools, root) = isolated_tools("outdated");
            // Versión anterior a `--js-runtimes`: el primer intento falla sí o sí.
            let old = std::env::var("CONVERTIDOR_OLD_YTDLP")
                .unwrap_or_else(|_| "stable@2025.10.22".into());
            let downgrade = process::run(
                &tools.yt_dlp,
                &["--update-to", &old],
                Duration::from_secs(120),
            )
            .unwrap();
            assert!(downgrade.status.success(), "{}", downgrade.stderr);

            let mut stages = Vec::new();
            let path = download_with_update(
                &tools,
                &request(&root, MediaFormat::Video),
                &Control::default(),
                &mut |stage| stages.push(stage),
            )
            .unwrap();
            assert!(path.is_file());
            assert!(stages.contains(&Stage::Updating), "{stages:?}");
            let version =
                process::run(&tools.yt_dlp, &["--version"], Duration::from_secs(60)).unwrap();
            assert_ne!(version.stdout.trim(), old.trim_start_matches("stable@"));
            std::fs::remove_dir_all(&root).unwrap();
        }

        #[test]
        #[ignore = "descarga de internet"]
        fn cancel_stops_the_download_quickly() {
            let (tools, root) = isolated_tools("cancel");
            let control = Arc::new(Control::default());
            let canceller = {
                let control = control.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(2));
                    control.cancel();
                })
            };
            let started = std::time::Instant::now();
            // Un video largo para que la cancelación llegue a mitad de descarga.
            let request = Request {
                url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ".into(),
                ..request(&root, MediaFormat::Video)
            };
            let result = download_with_update(&tools, &request, &control, &mut |_| {});
            canceller.join().unwrap();
            assert!(matches!(result, Err(Failure::Cancelled)), "{result:?}");
            assert!(started.elapsed() < Duration::from_secs(15));
            let _ = std::fs::remove_dir_all(&root);
        }
    }
}
