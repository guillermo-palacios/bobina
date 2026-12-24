<img src="src-tauri/icons/128x128.png" alt="" width="72" />

# Bobina

**Guarda vídeos y música de YouTube en tu ordenador.** Una aplicación de escritorio para Windows
11 pensada para cualquiera: se pega el enlace, se pulsa **Guardar vídeo** o **Guardar audio** y ya
está. Sin anuncios, sin cuentas y sin nada que configurar.

![Bobina descargando un vídeo](docs/descargando.png)

## Qué hace

- **Vídeo en MP4 y audio en MP3**, con su carátula, título y artista. Los vídeos se guardan en un
  formato (H.264) que también leen las teles y los equipos con años.
- **Rápida**: el vídeo aparece nada más pegar el enlace, y se puede guardar sin esperar a nada más.
- **Cola y listas de reproducción**: se pueden ir añadiendo enlaces mientras otro se descarga, y de una
  lista se eligen los vídeos que interesan.
- **Calidad a elegir**: normal, máxima (hasta 4K) u ocupa poco.
- **Solo un fragmento**: se marca dónde empieza y dónde acaba, y se guarda solo eso.
- **Biblioteca** con todo lo guardado y un buscador.
- **Sin copias repetidas**: si ya tienes ese vídeo con la misma calidad y el mismo fragmento, te lo enseña
  en vez de descargarlo otra vez.
- **Claro u oscuro** según Windows, tres tamaños de texto y manejo completo con el teclado.
- **Se mantiene al día sola**: avisa cuando hay una versión nueva y se instala con un botón.

![Biblioteca de Bobina en modo oscuro](docs/biblioteca.png)

## Instalarla

1. Descarga `Bobina_…_x64-setup.exe` de la [última versión](https://github.com/guillermo-palacios/bobina/releases/latest).
2. Ábrelo. No pide permisos de administrador.
3. Si Windows avisa de que «protegió su PC», pulsa **Más información** y **Ejecutar de todas formas**:
   sale porque el instalador no lleva un certificado de pago.

La primera vez, Bobina descarga los programas que necesita (unos 290 MB). Si tenías **Grabo**, el
nombre que tuvo la primera versión, los aprovecha, igual que tus descargas recientes; después puedes
desinstalar Grabo desde Windows.

## Uso responsable

Bobina es una herramienta para uso personal. Descarga solo contenido propio, con licencia libre o para
el que tengas permiso: cada persona es responsable de respetar los derechos de autor y las condiciones
de servicio de YouTube. El proyecto no está afiliado a YouTube ni a Google.

---

## Cómo está hecha

- **Interfaz** (`src/`): React y TypeScript con CSS propio. La pletina es una escena 3D con three.js
  que se dibuja en otro hilo, para que la ventana responda desde el primer momento, y solo cuando algo
  se mueve. Sin aceleración gráfica, la app funciona igual sin ella.
- **Motor** (`src-tauri/src/`): Rust sobre Tauri 2. La interfaz le llama con comandos y recibe los
  cambios por eventos.
- **Programas externos**: `yt-dlp`, `ffmpeg` y `deno` (que yt-dlp necesita para YouTube). No van en el
  instalador: se descargan de sus páginas oficiales de GitHub, y si alguno desaparece se repone solo.
  `yt-dlp` se actualiza cada pocos días y también cuando algo falla por estar anticuado.

### Por qué no hace esperar

Preguntar a YouTube por un vídeo tarda unos cinco segundos, y después obliga a esperar otros tres antes
de empezar a bajar. Para que casi no se note:

- El título y la portada llegan al instante de un servicio más ligero (`preview.rs`), y la pregunta
  completa sigue por detrás.
- La descarga aprovecha esa respuesta en vez de preguntar otra vez (`ytdlp/lookup.rs`).
- Mientras baja un vídeo de la cola, se va preguntando por el siguiente.
- `yt-dlp` se usa en su versión en carpeta: la de un solo archivo se descomprime cada vez que arranca.
- Mientras el ordenador consulta o convierte, la pletina se dibuja con la mitad de cuadros: en un portátil,
  la gráfica y el procesador se reparten la misma potencia.

### Motor

| Módulo | Qué hace |
|---|---|
| `queue.rs` | La cola: añadir, cancelar, reintentar y quitar; una descarga cada vez |
| `ytdlp/args.rs` | Opciones de yt-dlp: calidades, carátula y fragmentos |
| `preview.rs` | Título y portada de un vídeo, al instante |
| `ytdlp/probe.rs` | Todos los datos de un enlace antes de descargarlo |
| `ytdlp/lookup.rs` | Comparte esa consulta entre la pantalla y la descarga |
| `ytdlp/update.rs` | Pone al día yt-dlp |
| `ytdlp/run.rs`, `output.rs` | Ejecución de yt-dlp y lectura de su progreso |
| `ytdlp/errors.rs` | Qué ha fallado, si merece la pena reintentar y cómo contarlo |
| `ytdlp/place.rs` | Lleva lo terminado a su carpeta sin pisar nada: «Título (2)» |
| `library.rs` | La biblioteca, en un archivo JSON |
| `engine.rs` | Instala los programas externos y repone los que falten |
| `migrate.rs` | Primer arranque: trae lo que había en Grabo |
| `job.rs` | Al cancelar o cerrar, termina yt-dlp y todos sus subprocesos |

### Interfaz

```
src/
├── App.tsx                 reúne las pantallas
├── brand.ts                nombre de la app
├── styles/app.css          colores, letra y medidas, en claro y oscuro
├── components/
│   ├── deck/               la pletina: escena, colocación y cálculo de la cinta
│   ├── layout/             lateral y botones de la ventana
│   └── ui/                 botones, iconos y miniaturas
├── features/
│   ├── compose/            del enlace a la descarga: vídeo, lista, calidad y fragmento
│   ├── queue/              lo que se ve en la pletina mientras descarga
│   ├── library/            biblioteca y buscador
│   ├── settings/           ajustes
│   ├── update/             versiones nuevas de Bobina
│   └── engine/             primera configuración
└── lib/                    utilidades
```

## Desarrollo

Hacen falta Node.js, Rust (MSVC) y la carga «Desarrollo para el escritorio con C++» de Visual Studio.

```bash
npm install
npm run tauri dev
```

Comprobaciones:

```bash
npm run check                          # tipos, ESLint y Vitest
cd src-tauri
cargo test --lib
cargo clippy --all-targets
cargo test --lib -- --ignored          # descargas reales; necesita Bobina ya configurada
```

## Publicar una versión

1. Sube la versión en `package.json` y `src-tauri/Cargo.toml`.
2. Crea la etiqueta: `git tag v2.1.1 && git push origin v2.1.1`.
3. GitHub genera el instalador firmado y deja la Release **en borrador**. Al publicarla, las apps
   instaladas avisan de que hay una versión nueva.

La firma usa la clave privada guardada como secreto `TAURI_SIGNING_PRIVATE_KEY` del repositorio. Quien
la mantenga debe conservar una copia: sin ella, las apps instaladas no aceptan más actualizaciones.

## Dónde guarda las cosas

| Qué | Dónde |
|---|---|
| Programas externos y biblioteca | `%APPDATA%\com.bobina.desktop` |
| Registro de errores | `%LOCALAPPDATA%\com.bobina.desktop\logs\Bobina.log` |
| Descargas a medias y consultas | `partial` y `consultas`, en `%LOCALAPPDATA%\com.bobina.desktop` (se limpian solas) |

## Licencia

El código se publica con licencia [MIT](LICENSE). `yt-dlp`, `ffmpeg` y `deno` son proyectos
independientes, cada uno con su propia licencia, y la letra Hanken Grotesk usa la SIL Open Font License.
