import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type MediaFormat = "video" | "audio";

/** Fase de la descarga. Refleja `Stage` de `ytdlp.rs`. */
export type DownloadStage =
  | { stage: "starting" }
  | { stage: "downloading"; percent: number }
  | { stage: "merging" }
  | { stage: "extractingAudio" }
  | { stage: "updating" };

/** Rechazo de `download_media`. Refleja `DownloadError` de `download.rs`. */
export type DownloadError = { kind: "cancelled" } | { kind: "failed"; message: string };

export const UNEXPECTED_ERROR = "Ha ocurrido un problema inesperado. Vuelve a intentarlo.";

/** Termina cuando el archivo está guardado; el progreso llega por `onDownloadProgress`. */
export const downloadMedia = (url: string, destDir: string, format: MediaFormat) =>
  invoke<{ filePath: string }>("download_media", { url, destDir, format });

export const cancelDownload = () => invoke<void>("cancel_download");

export const onDownloadProgress = (handler: (stage: DownloadStage) => void): Promise<UnlistenFn> =>
  listen<DownloadStage>("download-progress", (event) => handler(event.payload));

/** `download_media` rechaza con un `DownloadError`; un fallo del propio IPC llega como texto. */
export const isDownloadError = (err: unknown): err is DownloadError =>
  typeof err === "object" && err !== null && "kind" in err;
