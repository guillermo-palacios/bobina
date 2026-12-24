import { invoke } from "@tauri-apps/api/core";
import type { VideoInfo } from "../../lib/media";

/** Lo que hay en un enlace. Refleja `Found` de `ytdlp/probe.rs`. */
export type Found =
  | ({ kind: "video" } & VideoInfo)
  | { kind: "list"; title: string; uploader: string | null; videos: VideoInfo[] };

/** Título y canal al instante; `null` si no es un solo vídeo de YouTube o no se ha podido saber. */
export const previewLink = (url: string) => invoke<VideoInfo | null>("preview_link", { url });
/** Todo lo que hay en el enlace, en unos segundos. `null` si otra consulta la sustituyó o se canceló. */
export const probeLink = (url: string) => invoke<Found | null>("probe_link", { url });
export const cancelProbe = () => invoke<void>("cancel_probe");
