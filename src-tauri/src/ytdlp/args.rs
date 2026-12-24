//! Argumentos con los que se llama a yt-dlp y a ffmpeg.

use std::ffi::OsString;
use std::path::Path;

use super::{Clip, MediaFormat, Plan, Quality, Request, Tools};

/// Recorta títulos larguísimos para no chocar con el límite de longitud de rutas de Windows.
const OUTPUT_TEMPLATE: &str = "%(title).150B.%(ext)s";
/// Tamaño de cada archivo que se va a bajar, para calcular bien el porcentaje.
const SIZES_TEMPLATE: &str = "video:%(requested_formats.:.{filesize,filesize_approx})j";
/// Carátula cuadrada, como la de cualquier disco: se recorta el centro de la miniatura.
const SQUARE_COVER: &str = r#"ThumbnailsConvertor+ffmpeg_o:-vf "crop=min(iw\,ih):min(iw\,ih)""#;

/// Preferencias de formato, de más a menos importante. `lang` elige el idioma original antes que
/// los doblajes automáticos, y `channels:2` evita el sonido 5.1, que muchos equipos no reproducen.
fn format_preferences(format: MediaFormat, quality: Quality) -> &'static str {
    match (format, quality) {
        // H.264 + AAC: lo reproduce cualquier tele, móvil u ordenador.
        (MediaFormat::Video, Quality::Normal) => {
            "vcodec:h264,lang,res:1080,fps:60,channels:2,acodec:aac"
        }
        (MediaFormat::Video, Quality::Small) => {
            "vcodec:h264,lang,res:480,fps:30,channels:2,acodec:aac"
        }
        // Manda la resolución; a igualdad, H.264 (por encima de 1080p, YouTube no lo ofrece).
        (MediaFormat::Video, Quality::Max) => {
            "lang,res:2160,fps:60,ext:mp4:m4a,proto,vcodec:h264,channels:2"
        }
        (MediaFormat::Audio, _) => "lang,channels:2",
    }
}

/// Opciones comunes a cualquier llamada.
fn common(tools: &Tools) -> Vec<OsString> {
    let mut args: Vec<OsString> = [
        "--ignore-config", // una configuración propia de yt-dlp no debe cambiar el comportamiento
        "--no-update",     // de mantenerlo al día se encarga la app
        "--color",
        "never",
        "--no-playlist", // el enlace de un vídeo dentro de una lista es solo ese vídeo
        "--socket-timeout",
        "20",
    ]
    .map(OsString::from)
    .into();
    args.extend([
        "--ffmpeg-location".into(),
        tools.ffmpeg_dir.clone().into_os_string(),
        "--js-runtimes".into(),
        prefixed("deno:", &tools.deno),
    ]);
    args
}

/// Consulta un enlace sin descargar nada. De las listas solo pide título, duración y miniatura.
pub fn probe(tools: &Tools, url: &str, list_limit: usize) -> Vec<OsString> {
    let mut args = common(tools);
    args.extend(
        ["-J", "--flat-playlist", "--playlist-end"]
            .map(OsString::from)
            .into_iter()
            .chain([list_limit.to_string().into(), "--".into(), url.into()]),
    );
    args
}

pub struct Files<'a> {
    /// La consulta que ya se hizo de este vídeo; sin ella, yt-dlp empieza preguntando a YouTube.
    pub info: Option<&'a Path>,
    /// Donde yt-dlp deja el archivo terminado (la app lo mueve después a su destino).
    pub output_dir: &'a Path,
    pub partial_dir: &'a Path,
    /// Donde escribe la ruta final del archivo.
    pub result: &'a Path,
    pub sizes: &'a Path,
}

pub fn download(tools: &Tools, request: &Request, plan: Plan, files: &Files) -> Vec<OsString> {
    let mut args = common(tools);
    let mut add = |values: &[&str]| args.extend(values.iter().map(OsString::from));

    // Una línea por avance, en vez de reescribir la misma; y la fecha de hoy, no la de publicación.
    add(&["--newline", "--no-mtime", "--playlist-items", "1"]);
    add(&["-S", format_preferences(request.format, request.quality)]);
    // Título y artista, sin la descripción (suele llevar publicidad y enlaces).
    add(&["--embed-metadata", "--no-embed-chapters"]);
    for field in ["description", "synopsis"] {
        add(&["--parse-metadata", &format!(":(?P<meta_{field}>)")]);
    }
    match request.format {
        MediaFormat::Video => add(&["-f", "bv+ba/b", "--merge-output-format", "mp4"]),
        MediaFormat::Audio => {
            let bitrate = if request.quality == Quality::Small {
                "128K"
            } else {
                "0"
            };
            add(&["-f", "ba/b", "-x", "--audio-format", "mp3"]);
            add(&["--audio-quality", bitrate]);
            if plan.cover {
                add(&["--embed-thumbnail", "--convert-thumbnails", "jpg"]);
                add(&["--ppa", SQUARE_COVER]);
            }
        }
    }
    if let (Some(clip), true) = (request.clip, plan.direct_clip) {
        // Baja solo el trozo. Hay que recodificarlo para que empiece justo donde se pidió.
        let encoding = match request.format {
            MediaFormat::Video => "ffmpeg_o:-preset veryfast -crf 19 -b:a 192k",
            MediaFormat::Audio => "ffmpeg_o:-b:a 256k",
        };
        let range = format!("*{}-{}", clip.start, clip.end);
        add(&["--download-sections", &range, "--force-keyframes-at-cuts"]);
        add(&["--downloader-args", encoding]);
    }

    args.extend([
        "-P".into(),
        prefixed("home:", files.output_dir),
        "-P".into(),
        prefixed("temp:", files.partial_dir),
        "-o".into(),
        OUTPUT_TEMPLATE.into(),
        // A diferencia de `--print`, no activa el modo silencioso (que ocultaría el progreso).
        "--print-to-file".into(),
        "after_move:filepath".into(),
        template_path(files.result),
        "--print-to-file".into(),
        SIZES_TEMPLATE.into(),
        template_path(files.sizes),
    ]);
    args.extend(match files.info {
        Some(info) => ["--load-info-json".into(), info.into()],
        // `--` impide que un enlace que empiece por `-` se interprete como una opción.
        None => ["--".into(), request.url.clone().into()],
    });
    args
}

/// Recorta en el equipo un archivo ya descargado.
pub fn cut(input: &Path, output: &Path, clip: Clip, format: MediaFormat) -> Vec<OsString> {
    let mut args: Vec<OsString> = ["-hide_banner", "-nostdin", "-y", "-ss"]
        .map(OsString::from)
        .into();
    args.extend([
        clip.start.to_string().into(),
        "-to".into(),
        clip.end.to_string().into(),
        "-i".into(),
        input.into(),
    ]);
    let encoding: &[&str] = match format {
        MediaFormat::Video => &[
            "-map",
            "0:v:0",
            "-map",
            "0:a:0?",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "19",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
        ],
        // El MP3 se corta sin recodificar, y conserva la carátula.
        MediaFormat::Audio => &["-map", "0", "-c", "copy"],
    };
    args.extend(encoding.iter().map(OsString::from));
    args.push(output.into());
    args
}

fn prefixed(prefix: &str, path: &Path) -> OsString {
    let mut value = OsString::from(prefix);
    value.push(path);
    value
}

/// El FILE de `--print-to-file` es a su vez una plantilla de salida: los `%` literales van escapados.
fn template_path(path: &Path) -> OsString {
    path.to_string_lossy().replace('%', "%%").into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tools() -> Tools {
        Tools {
            yt_dlp: PathBuf::from(r"C:\bin\yt-dlp.exe"),
            ffmpeg_dir: PathBuf::from(r"C:\bin"),
            deno: PathBuf::from(r"C:\bin\deno.exe"),
            temp_dir: PathBuf::from(r"C:\cache\100%"),
            info_dir: PathBuf::from(r"C:\cache\consultas"),
        }
    }

    fn args_for(format: MediaFormat, quality: Quality, clip: Option<Clip>, plan: Plan) -> String {
        args_with(None, format, quality, clip, plan)
    }

    fn args_with(
        info: Option<&Path>,
        format: MediaFormat,
        quality: Quality,
        clip: Option<Clip>,
        plan: Plan,
    ) -> String {
        let request = Request {
            url: "https://youtu.be/jNQXAC9IVRw".into(),
            dest_dir: PathBuf::from(r"C:\Users\Ana\Downloads"),
            format,
            quality,
            clip,
        };
        let files = Files {
            info,
            output_dir: Path::new(r"C:\cache\100%\out"),
            partial_dir: Path::new(r"C:\cache\100%\partial"),
            result: Path::new(r"C:\cache\100%\result.txt"),
            sizes: Path::new(r"C:\cache\100%\sizes.json"),
        };
        let args = download(&tools(), &request, plan, &files);
        let args: Vec<_> = args
            .into_iter()
            .map(|arg| arg.into_string().unwrap())
            .collect();
        args.join(" ")
    }

    const CLIP: Clip = Clip { start: 30, end: 95 };

    #[test]
    fn normal_video_is_compatible_with_everything() {
        let args = args_for(MediaFormat::Video, Quality::Normal, None, Plan::FIRST);
        assert!(args.contains("-S vcodec:h264,lang,res:1080"));
        assert!(args.contains("-f bv+ba/b --merge-output-format mp4"));
        assert!(!args.contains(" -x "));
        assert!(!args.contains("--download-sections"));
        // Va primero a la carpeta temporal, nunca directamente a la del usuario.
        assert!(args.contains(r"-P home:C:\cache\100%\out"));
        assert!(!args.contains("Downloads"));
        assert!(args.contains(r"after_move:filepath C:\cache\100%%\result.txt"));
        assert!(args.ends_with("-- https://youtu.be/jNQXAC9IVRw"));
    }

    #[test]
    fn a_previous_query_replaces_the_link() {
        let info = Path::new(r"C:\cache\consultas\1-0.json");
        let args = args_with(
            Some(info),
            MediaFormat::Audio,
            Quality::Normal,
            None,
            Plan::FIRST,
        );
        assert!(args.ends_with(r"--load-info-json C:\cache\consultas\1-0.json"));
        assert!(!args.contains("youtu.be"));
    }

    #[test]
    fn music_has_a_square_cover_unless_it_failed_before() {
        let args = args_for(MediaFormat::Audio, Quality::Normal, None, Plan::FIRST);
        assert!(args.contains("-x --audio-format mp3 --audio-quality 0"));
        assert!(args.contains(r"--embed-thumbnail"));
        assert!(args.contains(r#"-vf "crop=min(iw\,ih):min(iw\,ih)""#));
        let plan = Plan {
            cover: false,
            ..Plan::FIRST
        };
        let args = args_for(MediaFormat::Audio, Quality::Small, None, plan);
        assert!(args.contains("--audio-quality 128K"));
        assert!(!args.contains("--embed-thumbnail"));
    }

    #[test]
    fn a_clip_is_downloaded_directly_only_in_the_first_plan() {
        let direct = args_for(MediaFormat::Video, Quality::Normal, Some(CLIP), Plan::FIRST);
        assert!(direct.contains("--download-sections *30-95 --force-keyframes-at-cuts"));
        let plan = Plan {
            direct_clip: false,
            ..Plan::FIRST
        };
        let whole = args_for(MediaFormat::Video, Quality::Normal, Some(CLIP), plan);
        assert!(!whole.contains("--download-sections"));
    }

    #[test]
    fn cutting_music_does_not_recompress_it() {
        let cut = |format| {
            cut(Path::new("a"), Path::new("b"), CLIP, format)
                .into_iter()
                .map(|arg| arg.into_string().unwrap())
                .collect::<Vec<_>>()
                .join(" ")
        };
        assert!(cut(MediaFormat::Audio).ends_with("-ss 30 -to 95 -i a -map 0 -c copy b"));
        assert!(cut(MediaFormat::Video).contains("-c:v libx264"));
    }
}
