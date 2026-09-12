import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type MediaFormat = "video" | "audio";

/** Fase de la descarga. Refleja `Stage` de `ytdlp.rs`. */
export type DownloadStage =
  | { stage: "starting" }
  | { stage: "downloading"; percent: number; etaSeconds: number | null }
  | { stage: "merging" }
  | { stage: "extractingAudio" }
  | { stage: "updating" };

/** Datos del video, que llegan justo antes de empezar a descargarlo. Refleja `VideoDetails`. */
export type VideoDetails = {
  title: string;
  thumbnail: string | null;
  /** Segundos. */
  duration: number | null;
  uploader: string | null;
};

/** Resultado de `download_media`. Refleja `Downloaded` de `download.rs`. */
export type DownloadResult = {
  filePath: string;
  details: VideoDetails | null;
};

/** Rechazo de `download_media`. Refleja `DownloadError` de `download.rs`. */
export type DownloadError = { kind: "cancelled" } | { kind: "failed"; message: string };

/** Carpeta de destino. Refleja `FolderInfo` de `folders.rs`. */
export type FolderInfo = {
  path: string;
  /** Nombre corto para mostrar: "Descargas", "Escritorio"... */
  label: string;
};

export const UNEXPECTED_ERROR = "Ha ocurrido un problema inesperado. Vuelve a intentarlo.";

/** Termina cuando el archivo está guardado; mientras, llegan el progreso y los datos del video. */
export const downloadMedia = (url: string, destDir: string, format: MediaFormat) =>
  invoke<DownloadResult>("download_media", { url, destDir, format });

export const cancelDownload = () => invoke<void>("cancel_download");

export const onDownloadProgress = (handler: (stage: DownloadStage) => void): Promise<UnlistenFn> =>
  listen<DownloadStage>("download-progress", (event) => handler(event.payload));

export const onDownloadDetails = (handler: (details: VideoDetails) => void): Promise<UnlistenFn> =>
  listen<VideoDetails>("download-details", (event) => handler(event.payload));

/** `download_media` rechaza con un `DownloadError`; un fallo del propio IPC llega como texto. */
export const isDownloadError = (err: unknown): err is DownloadError =>
  typeof err === "object" && err !== null && "kind" in err;

/** Describe `path`; si no existe (o es `null`), devuelve la carpeta Descargas. */
export const folderInfo = (path: string | null) => invoke<FolderInfo>("folder_info", { path });
