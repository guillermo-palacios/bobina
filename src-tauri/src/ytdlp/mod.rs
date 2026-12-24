//! Descargas con yt-dlp: consulta del enlace, descarga, recorte, actualización y reintento.
//!
//! Todo es bloqueante (subprocesos con `std::process::Command`), así que se llama desde un hilo
//! aparte. No depende de Tauri: quien llama decide qué hacer con cada [`Stage`].

mod args;
mod errors;
mod lookup;
mod output;
mod place;
mod probe;
mod run;
mod update;

use std::path::{Path, PathBuf};
use std::sync::{Arc, PoisonError, RwLock, TryLockError};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

pub use errors::{Failure, Problem, UserError};
pub use lookup::Lookup;
pub use output::Stage;
pub use probe::{Found, ProbeError, VideoInfo};
pub use run::Control;
pub use update::{is_update_due, mark_updated, update, Updated};

use output::OutputParser;

/// Pausa antes de repetir una descarga que se cortó por la conexión.
const NETWORK_PAUSE: Duration = Duration::from_secs(4);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaFormat {
    Video,
    Audio,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Quality {
    #[default]
    Normal,
    Max,
    Small,
}

impl Quality {
    /// En audio, «máxima» y «normal» dan el mismo archivo.
    pub fn for_format(self, format: MediaFormat) -> Self {
        match (format, self) {
            (MediaFormat::Audio, Quality::Max) => Quality::Normal,
            _ => self,
        }
    }
}

/// Lo que se añade al título de lo que no es un vídeo entero.
pub const CLIP_SUFFIX: &str = " (fragmento)";

/// Fragmento que se quiere guardar, en segundos desde el principio.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Clip {
    pub start: u32,
    pub end: u32,
}

impl Clip {
    pub fn seconds(self) -> u32 {
        self.end.saturating_sub(self.start)
    }
}

#[derive(Clone)]
pub struct Tools {
    pub yt_dlp: PathBuf,
    pub ffmpeg_dir: PathBuf,
    pub deno: PathBuf,
    /// Archivos intermedios: la carpeta de destino solo recibe el archivo terminado.
    pub temp_dir: PathBuf,
    /// Consultas ya hechas, a la espera de que se descargue su vídeo.
    pub info_dir: PathBuf,
}

#[derive(Clone, Debug)]
pub struct Request {
    pub url: String,
    pub dest_dir: PathBuf,
    pub format: MediaFormat,
    pub quality: Quality,
    pub clip: Option<Clip>,
}

/// Cómo se intenta una descarga. El segundo intento renuncia a lo que pudo hacer fallar el primero.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Plan {
    /// Bajar solo el fragmento; si no, se baja entero y se recorta en el equipo.
    direct_clip: bool,
    cover: bool,
}

impl Plan {
    const FIRST: Plan = Plan {
        direct_clip: true,
        cover: true,
    };
}

/// yt-dlp no se puede usar mientras se sustituye por su versión nueva: consultas y descargas lo
/// comparten, y la actualización espera a tenerlo en exclusiva.
#[derive(Clone, Default)]
pub struct ToolLock(Arc<RwLock<()>>);

impl ToolLock {
    pub fn shared<T>(&self, work: impl FnOnce() -> T) -> T {
        let _guard = self.0.read().unwrap_or_else(PoisonError::into_inner);
        work()
    }

    /// Sin ponerse a la cola: un escritor en espera dejaría bloqueadas las consultas nuevas hasta
    /// que terminara la descarga en curso.
    fn exclusive(&self, patience: Duration) -> Option<std::sync::RwLockWriteGuard<'_, ()>> {
        let deadline = Instant::now() + patience;
        loop {
            match self.0.try_write() {
                Ok(guard) => return Some(guard),
                Err(TryLockError::Poisoned(err)) => return Some(err.into_inner()),
                Err(TryLockError::WouldBlock) if Instant::now() >= deadline => return None,
                Err(TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(50)),
            }
        }
    }
}

/// Descarga y, si falla por algo que se puede arreglar, lo intenta una segunda vez.
///
/// Casi siempre que yt-dlp falla sin motivo aparente es porque YouTube ha cambiado algo y ya hay
/// una versión que lo resuelve: por eso se actualiza antes de repetir.
///
/// Con `lookup`, se aprovecha la consulta que ya se hizo de ese vídeo (o la que está en marcha).
pub fn download(
    tools: &Tools,
    lock: &ToolLock,
    request: &Request,
    lookup: Option<&Lookup>,
    control: &Control,
    report: &mut dyn FnMut(Stage),
) -> Result<PathBuf, Failure> {
    report(Stage::Starting);
    let info = match lookup {
        Some(lookup) => lookup.wait(control)?,
        None => None,
    };
    let info = info.as_ref().map(|info| info.path());
    let mut result = attempt(tools, lock, request, Plan::FIRST, info, control, report);
    if let (Err(failure), Some(_)) = (&result, info) {
        // Las direcciones de la consulta caducan, y dejan de valer si cambia la conexión.
        if !control.is_cancelled() && failure.problem().may_be_outdated() {
            log::warn!("La consulta guardada no ha servido: {failure}");
            result = attempt(tools, lock, request, Plan::FIRST, None, control, report);
        }
    }
    let first = match result {
        Err(first) if !control.is_cancelled() && !first.problem().is_final() => first,
        done => return done,
    };
    log::warn!("La descarga falló y se repite: {first}");

    let problem = first.problem();
    match problem {
        Problem::Network => control.wait(NETWORK_PAUSE)?,
        Problem::Finishing => {}
        _ => {
            report(Stage::Updating);
            match update(tools, lock, control) {
                Ok(Updated::Yes) => {}
                // Con la última versión, un vídeo que no está disponible seguirá sin estarlo.
                Ok(Updated::AlreadyLatest) if problem == Problem::Unavailable => return Err(first),
                Ok(Updated::AlreadyLatest) => {}
                Err(Failure::Cancelled) => return Err(Failure::Cancelled),
                Err(err) => log::warn!("No se pudo actualizar yt-dlp: {err}"),
            }
        }
    }
    let plan = Plan {
        direct_clip: false,
        cover: problem != Problem::Finishing,
    };
    attempt(tools, lock, request, plan, None, control, report)
}

fn attempt(
    tools: &Tools,
    lock: &ToolLock,
    request: &Request,
    plan: Plan,
    info: Option<&Path>,
    control: &Control,
    report: &mut dyn FnMut(Stage),
) -> Result<PathBuf, Failure> {
    report(Stage::Starting);
    // Restos de una descarga cancelada; si algo sigue bloqueado, yt-dlp lo sobrescribirá.
    let _ = std::fs::remove_dir_all(&tools.temp_dir);
    let _ = std::fs::create_dir_all(&tools.temp_dir);

    let output_dir = tools.temp_dir.join("listo");
    let result_file = tools.temp_dir.join("resultado.txt");
    let sizes_file = tools.temp_dir.join("tamanos.json");
    let files = args::Files {
        info,
        output_dir: &output_dir,
        partial_dir: &tools.temp_dir.join("parcial"),
        result: &result_file,
        sizes: &sizes_file,
    };
    let direct_clip = request.clip.filter(|_| plan.direct_clip);
    let mut parser = OutputParser::for_clip(direct_clip.map(Clip::seconds));
    let mut sizes_read = false;
    lock.shared(|| {
        run::run(
            &tools.yt_dlp,
            &args::download(tools, request, plan, &files),
            control,
            None,
            |_, line| {
                log_line(line);
                // Los tamaños se escriben justo antes de empezar a bajar el primer archivo.
                if !sizes_read && line.starts_with("[download] ") {
                    sizes_read = true;
                    parser.set_sizes(read_sizes(&sizes_file));
                }
                if let Some(stage) = parser.parse(line) {
                    report(stage);
                }
            },
        )
    })?;

    // Terminar con código 0 no basta: tiene que existir el archivo final.
    let mut file = read_result(&result_file)
        .ok_or_else(|| Failure::exit(Some(0), "yt-dlp terminó sin generar el archivo"))?;
    if let (Some(clip), None) = (request.clip, direct_clip) {
        file = cut(tools, &file, clip, request.format, control, report)?;
    }
    let suffix = if request.clip.is_some() {
        CLIP_SUFFIX
    } else {
        ""
    };
    place::place(&file, &request.dest_dir, suffix).map_err(Failure::Save)
}

/// Recorta en el equipo un archivo que se descargó entero.
fn cut(
    tools: &Tools,
    file: &Path,
    clip: Clip,
    format: MediaFormat,
    control: &Control,
    report: &mut dyn FnMut(Stage),
) -> Result<PathBuf, Failure> {
    report(Stage::Cutting);
    let dir = tools.temp_dir.join("recorte");
    std::fs::create_dir_all(&dir).map_err(Failure::Save)?;
    let output = dir.join(file.file_name().unwrap_or_default());
    run::run(
        &tools.ffmpeg_dir.join("ffmpeg.exe"),
        &args::cut(file, &output, clip, format),
        control,
        None,
        |_, line| log_line(line),
    )?;
    Ok(output)
}

/// El progreso llega muchas veces por segundo, y las direcciones de descarga llevan la IP del
/// usuario: ninguna de las dos cosas se guarda en el registro.
fn log_line(line: &str) {
    // ffmpeg describe cada pista con decenas de líneas sangradas o con la forma `[x @ 0000...]`.
    let ffmpeg_details = line.starts_with(char::is_whitespace) || line.contains(" @ 0");
    if !output::is_progress(line) && !ffmpeg_details && !line.contains("googlevideo.com") {
        log::info!("yt-dlp: {line}");
    }
}

fn read_result(result_file: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(result_file).ok()?;
    let line = text.lines().map(str::trim).rfind(|line| !line.is_empty())?;
    Some(PathBuf::from(line)).filter(|path| path.is_file())
}

/// Bytes de cada archivo que se va a descargar; vacío si yt-dlp no los sabe.
fn read_sizes(sizes_file: &Path) -> Vec<f64> {
    #[derive(Deserialize)]
    struct Size {
        filesize: Option<f64>,
        filesize_approx: Option<f64>,
    }
    std::fs::read_to_string(sizes_file)
        .ok()
        .and_then(|text| {
            let line = text.lines().last()?.to_owned();
            serde_json::from_str::<Vec<Size>>(&line).ok()
        })
        .unwrap_or_default()
        .into_iter()
        .map(|size| size.filesize.or(size.filesize_approx).unwrap_or(0.0))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_update_never_blocks_new_queries() {
        let lock = ToolLock::default();
        lock.shared(|| {
            assert!(lock.exclusive(Duration::from_millis(60)).is_none());
            // Otra consulta puede empezar aunque una actualización lo haya intentado.
            lock.shared(|| ());
        });
        assert!(lock.exclusive(Duration::ZERO).is_some());
    }
}

/// Descargas reales con los binarios que instala la app: `cargo test -- --ignored`.
#[cfg(test)]
mod real_tests {
    use super::*;
    use crate::process;
    use std::thread;

    const SHORT_VIDEO: &str = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
    const LONG_VIDEO: &str = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

    struct Bench {
        root: PathBuf,
        tools: Tools,
        lock: ToolLock,
    }

    impl Bench {
        /// Copia yt-dlp en una carpeta propia (la actualización lo modifica); lo demás se comparte.
        fn new(name: &str) -> Self {
            let data = PathBuf::from(std::env::var("APPDATA").unwrap());
            let bin = ["com.bobina.desktop", "com.grabo.desktop"]
                .map(|id| data.join(id).join("bin"))
                .into_iter()
                .find(|bin| bin.join("ffmpeg.exe").is_file())
                .expect("abre la app una vez para que instale el motor");
            // Un nombre con espacios, acentos y `%`, como puede tenerlos el de un usuario.
            let root =
                std::env::temp_dir().join(format!("bobina {name} ñ 100% {}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("out")).unwrap();
            let yt_dlp =
                std::env::var("BOBINA_YTDLP").map_or_else(|_| bin.join("yt-dlp"), PathBuf::from);
            copy_dir(&yt_dlp, &root.join("yt-dlp"));
            let tools = Tools {
                yt_dlp: root.join(r"yt-dlp\yt-dlp.exe"),
                ffmpeg_dir: bin.clone(),
                deno: bin.join("deno.exe"),
                temp_dir: root.join("temp"),
                info_dir: root.join("consultas"),
            };
            Bench {
                root,
                tools,
                lock: ToolLock::default(),
            }
        }

        fn request(&self, url: &str, format: MediaFormat, quality: Quality) -> Request {
            Request {
                url: url.into(),
                dest_dir: self.root.join("out"),
                format,
                quality,
                clip: None,
            }
        }

        fn download(&self, request: &Request) -> (PathBuf, Vec<Stage>) {
            self.download_after(None, request)
        }

        fn download_after(
            &self,
            lookup: Option<&Lookup>,
            request: &Request,
        ) -> (PathBuf, Vec<Stage>) {
            let mut stages = Vec::new();
            let path = download(
                &self.tools,
                &self.lock,
                request,
                lookup,
                &Control::default(),
                &mut |stage| stages.push(stage),
            )
            .unwrap();
            (path, stages)
        }

        /// `clave=valor` por línea, tal y como lo da ffprobe.
        fn inspect(&self, file: &Path) -> String {
            let args = [
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name,width,height,channels:format=duration:format_tags",
                "-of",
                "default=nw=1",
                file.to_str().unwrap(),
            ];
            let ffprobe = self.tools.ffmpeg_dir.join("ffprobe.exe");
            let output = process::run(&ffprobe, &args, Duration::from_secs(30)).unwrap();
            assert!(output.status.success(), "{}", output.stderr);
            output.stdout
        }
    }

    impl Drop for Bench {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn copy_dir(from: &Path, to: &Path) {
        std::fs::create_dir_all(to).unwrap();
        for entry in std::fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                copy_dir(&entry.path(), &target);
            } else {
                std::fs::copy(entry.path(), target).unwrap();
            }
        }
    }

    fn duration(inspected: &str) -> f64 {
        let line = inspected.lines().find(|line| line.starts_with("duration="));
        line.unwrap()["duration=".len()..].trim().parse().unwrap()
    }

    fn percents(stages: &[Stage]) -> Vec<f64> {
        let percent = |stage: &Stage| match stage {
            Stage::Downloading { percent, .. } => Some(*percent),
            _ => None,
        };
        stages.iter().filter_map(percent).collect()
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn video_is_h264_and_repeated_downloads_are_kept_apart() {
        let bench = Bench::new("video");
        let request = bench.request(SHORT_VIDEO, MediaFormat::Video, Quality::Normal);
        let (path, stages) = bench.download(&request);
        assert_eq!(path, bench.root.join(r"out\Me at the zoo.mp4"));
        let info = bench.inspect(&path);
        assert!(info.contains("codec_name=h264"), "{info}");
        assert!(info.contains("codec_name=aac"), "{info}");
        assert!(stages.contains(&Stage::Merging), "{stages:?}");
        let percents = percents(&stages);
        assert!(percents.is_sorted(), "retrocede: {percents:?}");
        assert_eq!(percents.last(), Some(&100.0));

        let (second, _) = bench.download(&request);
        assert_eq!(second, bench.root.join(r"out\Me at the zoo (2).mp4"));
        assert!(!bench
            .tools
            .temp_dir
            .join("listo")
            .join("Me at the zoo.mp4")
            .exists());
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn music_has_cover_title_and_artist_but_no_ads() {
        let bench = Bench::new("musica");
        let request = bench.request(SHORT_VIDEO, MediaFormat::Audio, Quality::Normal);
        let (path, stages) = bench.download(&request);
        assert_eq!(path.extension().unwrap(), "mp3");
        assert!(stages.contains(&Stage::Converting), "{stages:?}");
        let info = bench.inspect(&path);
        for expected in [
            "codec_name=mp3",
            "codec_name=mjpeg",
            "TAG:title=Me at the zoo",
            "TAG:artist=jawed",
        ] {
            assert!(info.contains(expected), "falta {expected}: {info}");
        }
        assert!(!info.contains("description"), "{info}");
        let side = |name: &str| {
            let line = info.lines().rfind(|line| line.starts_with(name));
            line.unwrap()[name.len()..].trim().to_owned()
        };
        assert_eq!(side("width="), side("height="), "carátula sin recortar");
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn clips_last_exactly_what_was_asked() {
        let bench = Bench::new("fragmento");
        for format in [MediaFormat::Video, MediaFormat::Audio] {
            let mut request = bench.request(SHORT_VIDEO, format, Quality::Normal);
            request.clip = Some(Clip { start: 5, end: 12 });
            let (path, stages) = bench.download(&request);
            let name = path.file_stem().unwrap().to_string_lossy().into_owned();
            assert_eq!(name, "Me at the zoo (fragmento)");
            let seconds = duration(&bench.inspect(&path));
            assert!((seconds - 7.0).abs() < 0.3, "{format:?}: {seconds} s");
            assert!(!stages.contains(&Stage::Updating), "{format:?}: {stages:?}");
        }
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn a_whole_download_can_be_cut_afterwards() {
        let bench = Bench::new("corte");
        let plan = Plan {
            direct_clip: false,
            ..Plan::FIRST
        };
        for format in [MediaFormat::Video, MediaFormat::Audio] {
            let mut request = bench.request(SHORT_VIDEO, format, Quality::Small);
            request.clip = Some(Clip { start: 5, end: 12 });
            let path = attempt(
                &bench.tools,
                &bench.lock,
                &request,
                plan,
                None,
                &Control::default(),
                &mut |_| {},
            )
            .unwrap();
            let seconds = duration(&bench.inspect(&path));
            assert!((seconds - 7.0).abs() < 0.3, "{format:?}: {seconds} s");
        }
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn probes_a_video_a_list_and_a_missing_video() {
        let bench = Bench::new("consulta");
        let ask = |url: &str| {
            let answer = probe::probe(&bench.tools, url, &Control::default())?;
            // Solo la consulta de un vídeo sirve para descargarlo.
            let is_video = matches!(answer.found, Found::Video(_));
            assert_eq!(answer.info.is_some(), is_video);
            Ok::<_, ProbeError>(answer.found)
        };
        thread::scope(|scope| {
            let video = scope.spawn(|| ask("https://youtu.be/jNQXAC9IVRw?si=x"));
            let list = scope.spawn(|| {
                ask("https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI")
            });
            let missing = scope.spawn(|| ask("https://www.youtube.com/watch?v=aaaaaaaaaaa"));
            match video.join().unwrap() {
                Ok(Found::Video(video)) => {
                    assert_eq!(video.url, SHORT_VIDEO);
                    assert_eq!(video.duration, Some(19.0));
                }
                other => panic!("{other:?}"),
            }
            match list.join().unwrap() {
                Ok(Found::List { videos, .. }) => assert!(videos.len() > 50),
                other => panic!("{other:?}"),
            }
            match missing.join().unwrap() {
                Err(ProbeError::Failed(failure)) => {
                    assert_eq!(failure.problem(), Problem::Unavailable);
                }
                other => panic!("{other:?}"),
            }
        });
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn an_outdated_yt_dlp_is_updated_and_the_download_repeated() {
        let bench = Bench::new("antiguo");
        // Versión anterior a `--js-runtimes`: el primer intento falla sí o sí.
        let old = "2025.10.22";
        let control = Control::default();
        update::install(&bench.tools, &bench.lock, &control, old).unwrap();
        assert_eq!(update::version(&bench.tools.yt_dlp).unwrap(), old);
        let request = bench.request(SHORT_VIDEO, MediaFormat::Video, Quality::Small);
        let (path, stages) = bench.download(&request);
        assert!(path.is_file());
        assert!(stages.contains(&Stage::Updating), "{stages:?}");
        assert_eq!(
            update(&bench.tools, &bench.lock, &control).unwrap(),
            Updated::AlreadyLatest
        );
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn an_outdated_yt_dlp_is_updated_when_a_link_cannot_be_read() {
        let bench = Bench::new("consulta antigua");
        let control = Control::default();
        update::install(&bench.tools, &bench.lock, &control, "2023.01.06").unwrap();
        let lookup = Lookup::new(SHORT_VIDEO);
        let outcome = lookup.run(&bench.tools, &bench.lock);
        assert!(outcome.is_ok(), "{outcome:?}");
        assert_ne!(update::version(&bench.tools.yt_dlp).unwrap(), "2023.01.06");
    }

    /// Lo que pasa en la app: se pega el enlace, y se pulsa Guardar antes de que haya respuesta.
    #[test]
    #[ignore = "descarga de internet"]
    fn a_download_takes_advantage_of_the_query() {
        let bench = Bench::new("aprovechar");
        let lookup = Lookup::new(SHORT_VIDEO);
        thread::scope(|scope| {
            scope.spawn(|| lookup.run(&bench.tools, &bench.lock));
            let request = bench.request(SHORT_VIDEO, MediaFormat::Video, Quality::Normal);
            let (path, stages) = bench.download_after(Some(&lookup), &request);
            assert_eq!(path.file_name().unwrap(), "Me at the zoo.mp4");
            assert!(bench.inspect(&path).contains("codec_name=h264"));
            assert!(percents(&stages).is_sorted(), "{stages:?}");
        });

        // La misma respuesta sirve para otro formato y para un fragmento.
        let mut request = bench.request(SHORT_VIDEO, MediaFormat::Audio, Quality::Normal);
        request.clip = Some(Clip { start: 5, end: 12 });
        let started = Instant::now();
        let (path, stages) = bench.download_after(Some(&lookup), &request);
        println!("fragmento con la consulta hecha: {:?}", started.elapsed());
        let info = bench.inspect(&path);
        assert!((duration(&info) - 7.0).abs() < 0.3, "{info}");
        assert!(info.contains("TAG:artist=jawed"), "{info}");
        assert!(!stages.contains(&Stage::Updating), "{stages:?}");
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn an_expired_query_does_not_spoil_the_download() {
        let bench = Bench::new("caducada");
        let lookup = Lookup::new(SHORT_VIDEO);
        lookup.run(&bench.tools, &bench.lock);
        let info = lookup.wait(&Control::default()).unwrap().unwrap();
        let json = std::fs::read_to_string(info.path()).unwrap();
        assert!(json.contains("&sig="), "han cambiado las direcciones");
        // Así responde YouTube cuando la dirección ha caducado o es de otra conexión.
        std::fs::write(info.path(), json.replace("&sig=", "&sig=no")).unwrap();
        let request = bench.request(SHORT_VIDEO, MediaFormat::Audio, Quality::Normal);
        let (path, stages) = bench.download_after(Some(&lookup), &request);
        assert!(path.is_file());
        assert!(!stages.contains(&Stage::Updating), "{stages:?}");
    }

    #[test]
    #[ignore = "descarga de internet"]
    fn cancelling_stops_at_once_and_leaves_nothing_behind() {
        let bench = Bench::new("cancelar");
        let request = bench.request(LONG_VIDEO, MediaFormat::Video, Quality::Normal);
        let control = Control::default();
        thread::scope(|scope| {
            let mut started = false;
            let (sender, downloading) = std::sync::mpsc::channel();
            let control = &control;
            let bench = &bench;
            let request = &request;
            let task = scope.spawn(move || {
                let mut report = |stage| {
                    if !started
                        && matches!(stage, Stage::Downloading { percent, .. } if percent > 0.0)
                    {
                        started = true;
                        let _ = sender.send(());
                    }
                };
                download(
                    &bench.tools,
                    &bench.lock,
                    request,
                    None,
                    control,
                    &mut report,
                )
            });
            downloading.recv_timeout(Duration::from_secs(60)).unwrap();
            let asked = std::time::Instant::now();
            control.cancel();
            assert!(matches!(task.join().unwrap(), Err(Failure::Cancelled)));
            assert!(asked.elapsed() < Duration::from_secs(3));
        });
        let left = std::fs::read_dir(bench.root.join("out")).unwrap().count();
        assert_eq!(left, 0);
    }
}
