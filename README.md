# Grabo

**Tus videos y canciones, en un clic.** App de escritorio para Windows 11 pensada para alguien sin
conocimientos técnicos: se pega el enlace de un video de YouTube y se elige **Descargar video
(MP4)** o **Descargar audio (MP3)**.

## Cómo funciona

- **Interfaz** (`src/`): React + TypeScript + Tailwind CSS 4, en modo oscuro, con barra de título
  propia y la tipografía Plus Jakarta Sans (incluida en la app, sin conexión).
- **Backend** (`src-tauri/src/`): Rust sobre Tauri 2. La interfaz le llama con comandos y recibe el
  progreso por eventos.
- **Motor**: `yt-dlp`, `ffmpeg`/`ffprobe` y `deno` (el runtime de JavaScript que yt-dlp necesita
  para YouTube). No van dentro del instalador: al arrancar, la app comprueba si están en
  `%APPDATA%\com.grabo.desktop\bin` y descarga de las releases oficiales de GitHub los que falten.
  Si alguno desaparece (p. ej., lo borra el antivirus), se reinstala solo.
- **Auto-actualización reactiva**: si una descarga falla, se ejecuta `yt-dlp -U` en silencio y se
  reintenta una vez. Solo si vuelve a fallar se muestra un mensaje, siempre en lenguaje sencillo.

### Backend (`src-tauri/src/`)

| Módulo | Qué hace |
|---|---|
| `engine.rs` | Comprobación e instalación del motor, con progreso |
| `ytdlp.rs` | Argumentos de yt-dlp, lectura del progreso (regex), datos del video, actualización y reintento |
| `download.rs` | Comandos `download_media` / `cancel_download` y eventos `download-progress` / `download-details` |
| `job.rs` | Job Object de Windows: cancelar o cerrar la app termina yt-dlp y todos sus subprocesos |
| `media.rs` | `open_media`: reproduce un archivo descargado (solo archivos multimedia) |
| `folders.rs` | Carpeta de destino con nombre amigable ("Descargas", "Escritorio"...) |
| `net.rs`, `archive.rs`, `process.rs`, `error.rs` | Descargas HTTP, zips, subprocesos sin consola y mensajes de error |

### Interfaz (`src/`)

Organizada por funcionalidades; cada una tiene sus llamadas al backend (`api.ts`), sus hooks y sus
componentes:

```
src/
├── App.tsx                 elige pantalla según el estado del motor
├── brand.ts                nombre de la app y prefijos de almacenamiento
├── styles/app.css          tokens de diseño (colores, tipografía, animaciones)
├── assets/logo.svg         la marca (también genera los iconos de la app)
├── components/
│   ├── ui/                 botones, barra de progreso, miniaturas, iconos
│   ├── layout/             marco de la ventana: barra de título y fondo de ambiente
│   └── brand/              logo
├── features/
│   ├── engine/             primera configuración del motor
│   ├── download/           formulario, progreso, éxito y error de una descarga
│   └── recent/             historial de descargas recientes
└── lib/                    utilidades puras (enlaces, formatos, almacenamiento) con sus tests
```

## Desarrollo

Requisitos: Node.js LTS, Rust (toolchain MSVC) y la carga "Desarrollo de escritorio con C++" de
Visual Studio.

```bash
npm install
npm run tauri dev
```

## Calidad

```bash
npm run check
```

Ejecuta el comprobador de tipos de TypeScript, ESLint (incluidas las reglas de los hooks de React) y
los tests de Vitest. El backend:

```bash
cd src-tauri
cargo test --lib
cargo clippy --all-targets
```

Los tests que descargan de internet (descarga real, yt-dlp desactualizado que se actualiza solo y
cancelación) están marcados como `#[ignore]` y usan los binarios ya instalados por la app:

```bash
cargo test --lib -- --ignored --test-threads=1
```

## Iconos

Salen de `src/assets/logo.svg`:

```bash
npx tauri icon src/assets/logo.svg
```

## Generar el instalador

```bash
npm run tauri build
```

Genera en `src-tauri/target/release/bundle/`:

- `nsis/Grabo_<versión>_x64-setup.exe` — **el recomendado**: se instala solo para el usuario, sin
  pedir permisos de administrador.
- `msi/Grabo_<versión>_x64_es-ES.msi` — instalación para todo el equipo (pide administrador).

El instalador no está firmado: la primera vez, Windows SmartScreen puede mostrar "Windows protegió
su PC". Se continúa con **Más información → Ejecutar de todas formas**.

## Dónde guarda las cosas en el PC

| Qué | Dónde |
|---|---|
| Motor (yt-dlp, ffmpeg, deno) | `%APPDATA%\com.grabo.desktop\bin` |
| Registro de errores | `%LOCALAPPDATA%\com.grabo.desktop\logs\Grabo.log` |
| Descargas a medias | `%LOCALAPPDATA%\com.grabo.desktop\partial` (se limpia sola) |
| Última carpeta elegida y descargas recientes | `localStorage` de la interfaz |

Si algo falla en otro PC, el archivo de registro cuenta qué ha pasado.

## Uso responsable

Grabo es una herramienta para uso personal. Descarga solo contenido propio, con licencia libre o para
el que tengas permiso: cada persona es responsable de respetar los derechos de autor y las condiciones
de servicio de YouTube. El proyecto no está afiliado a YouTube ni a Google.

## Licencia

El código de Grabo se publica con licencia [MIT](LICENSE). Los programas que descarga al arrancar
(`yt-dlp`, `ffmpeg` y `deno`) son proyectos independientes, cada uno con su propia licencia.
