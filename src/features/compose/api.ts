import { invoke } from "@tauri-apps/api/core";
import type { VideoInfo } from "../../lib/media";

/** Lo que hay en un enlace. Refleja `Found` de `ytdlp/probe.rs`. */
export type Found =
  | ({ kind: "video" } & VideoInfo)
  | { kind: "list"; title: string; uploader: string | null; videos: VideoInfo[] };

/** `null` si otra consulta la sustituyó o se canceló. */
export const probeLink = (url: string) => invoke<Found | null>("probe_link", { url });
export const cancelProbe = () => invoke<void>("cancel_probe");
