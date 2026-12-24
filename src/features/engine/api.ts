import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Estado del motor (yt-dlp + ffmpeg + deno). Refleja `EngineStatus` de `engine.rs`. */
export type EngineStatus =
  | { state: "checking" }
  | {
      state: "installing";
      phase: "downloading" | "preparing";
      firstTime: boolean;
      downloadedBytes: number;
      totalBytes: number | null;
    }
  | { state: "ready" }
  | { state: "failed"; message: string };

/** `revision` crece con cada cambio: permite quedarse siempre con el estado más reciente. */
export type EngineSnapshot = EngineStatus & { revision: number };

export const getEngineStatus = () => invoke<EngineSnapshot>("engine_status");

export const retryEngineSetup = () => invoke<void>("retry_engine_setup");

export const onEngineStatus = (handler: (snapshot: EngineSnapshot) => void): Promise<UnlistenFn> =>
  listen<EngineSnapshot>("engine-status", (event) => handler(event.payload));
