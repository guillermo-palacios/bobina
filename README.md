# Convertidor — Descargador de YouTube

App de escritorio para Windows 11, pensada para alguien sin conocimientos técnicos: se pega el
enlace de un video, se elige la carpeta y se pulsa **Descargar Video (MP4)** o
**Descargar Audio (MP3)**.

## Cómo funciona

- **Interfaz** (`src/`): React + TypeScript + Tailwind, en modo oscuro.
- **Backend** (`src-tauri/src/`): Rust sobre Tauri 2. La interfaz le llama con comandos y recibe
  el progreso por eventos.
- **Motor**: `yt-dlp`, `ffmpeg`/`ffprobe` y `deno` (el runtime de JavaScript que yt-dlp necesita
  para YouTube). No van dentro del instalador: al arrancar, la app comprueba si están en
  `%APPDATA%\com.convertidor.desktop\bin` y descarga de las releases oficiales de GitHub los que
  falten. Si alguno desaparece (p. ej., lo borra el antivirus), se reinstala solo.
- **Auto-actualización reactiva**: si una descarga falla, se ejecuta `yt-dlp -U` en silencio y se
  reintenta una vez. Solo si vuelve a fallar se muestra un mensaje, siempre en lenguaje sencillo.

| Módulo | Qué hace |
|---|---|
| `engine.rs` | Comprobación e instalación del motor, con progreso |
| `ytdlp.rs` | Argumentos de yt-dlp, lectura del progreso (regex), actualización y reintento |
| `download.rs` | Comandos `download_media` / `cancel_download` y evento `download-progress` |
| `job.rs` | Job Object de Windows: cancelar o cerrar la app termina yt-dlp y todos sus subprocesos |
| `folders.rs` | Carpeta de destino con nombre amigable ("Descargas", "Escritorio"...) |
| `net.rs`, `archive.rs`, `process.rs`, `error.rs` | Descargas HTTP, zips, subprocesos sin consola y mensajes de error |

## Desarrollo

Requisitos: Node.js LTS, Rust (toolchain MSVC) y la carga "Desarrollo de escritorio con C++" de
Visual Studio.

```bash
npm install
npm run tauri dev
```

## Tests

```bash
cd src-tauri
cargo test --lib
```

Los tests que descargan de internet (descarga real, yt-dlp desactualizado que se actualiza solo y
cancelación) están marcados como `#[ignore]` y usan los binarios ya instalados por la app:

```bash
cargo test --lib -- --ignored --test-threads=1
```

## Generar el instalador

```bash
npm run tauri build
```

Genera en `src-tauri/target/release/bundle/`:

- `nsis/Convertidor_<versión>_x64-setup.exe` — **el recomendado**: se instala solo para el usuario,
  sin pedir permisos de administrador.
- `msi/Convertidor_<versión>_x64_es-ES.msi` — instalación para todo el equipo (pide administrador).

El instalador no está firmado: la primera vez, Windows SmartScreen puede mostrar
"Windows protegió su PC". Se continúa con **Más información → Ejecutar de todas formas**.

## Dónde guarda las cosas en el PC

| Qué | Dónde |
|---|---|
| Motor (yt-dlp, ffmpeg, deno) | `%APPDATA%\com.convertidor.desktop\bin` |
| Registro de errores | `%LOCALAPPDATA%\com.convertidor.desktop\logs\Convertidor.log` |
| Descargas a medias | `%LOCALAPPDATA%\com.convertidor.desktop\partial` (se limpia sola) |
| Última carpeta elegida | `localStorage` de la interfaz |

Si algo falla en otro PC, el archivo de registro cuenta qué ha pasado.
