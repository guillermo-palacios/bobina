import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Clip, MediaFormat, Quality, UserError, VideoInfo } from "../../lib/media";

/** Fase de una descarga. Refleja `Stage` de `ytdlp/output.rs`. */
export type Stage =
  | { stage: "starting" }
  | { stage: "downloading"; percent: number; etaSeconds: number | null }
  | { stage: "merging" }
  | { stage: "converting" }
  | { stage: "cutting" }
  | { stage: "updating" };

export type ItemState =
  | { status: "waiting" }
  | { status: "active"; progress: Stage }
  /** `repeated`: ya estaba en el ordenador y no se ha vuelto a descargar. */
  | { status: "done"; path: string; repeated: boolean }
  | { status: "failed"; error: UserError };

export type QueueItem = {
  id: number;
  video: VideoInfo;
  format: MediaFormat;
  destDir: string;
  state: ItemState;
};

/** `revision` crece con cada cambio: permite quedarse siempre con el estado más reciente. */
export type QueueSnapshot = { revision: number; items: QueueItem[] };
export type QueueProgress = { id: number; progress: Stage };

export type NewItem = { video: VideoInfo; format: MediaFormat; quality: Quality; clip: Clip | null };

export const getQueue = () => invoke<QueueSnapshot>("queue_snapshot");
export const enqueue = (items: NewItem[], destDir: string) => invoke<void>("enqueue", { items, destDir });
export const cancelItem = (id: number) => invoke<void>("cancel_item", { id });
export const retryItem = (id: number) => invoke<void>("retry_item", { id });
export const clearWaiting = () => invoke<void>("clear_waiting");
export const clearFinished = () => invoke<void>("clear_finished");
/** Se está usando Bobina, y no otra ventana. `document.hasFocus()` no siempre acierta. */
export const isInFront = () => invoke<boolean>("is_in_front");
export const quit = () => invoke<void>("quit");

export const onQueue = (handler: (snapshot: QueueSnapshot) => void): Promise<UnlistenFn> =>
  listen<QueueSnapshot>("queue", (event) => handler(event.payload));

export const onQueueProgress = (handler: (progress: QueueProgress) => void): Promise<UnlistenFn> =>
  listen<QueueProgress>("queue-progress", (event) => handler(event.payload));

/** La persona ha querido cerrar la ventana con descargas a medias. */
export const onCloseRequested = (handler: () => void): Promise<UnlistenFn> => listen("close-requested", handler);
