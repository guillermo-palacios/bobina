import type { MediaFormat } from "../download/api";

/** Un archivo descargado, tal y como se guarda en el historial. */
export type RecentDownload = {
  id: string;
  title: string;
  filePath: string;
  format: MediaFormat;
  thumbnail: string | null;
  /** Milisegundos desde 1970 (`Date.now()`). */
  savedAt: number;
};

export const RECENT_LIMIT = 8;

/** Comprueba lo leído de `localStorage`: puede venir dañado o de una versión anterior. */
export function isRecentDownload(value: unknown): value is RecentDownload {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.filePath === "string" &&
    (item.format === "video" || item.format === "audio") &&
    (item.thumbnail === null || typeof item.thumbnail === "string") &&
    typeof item.savedAt === "number"
  );
}

/** Añade al principio; si ese archivo ya estaba (se descargó otra vez), no se repite. */
export function addRecent(list: readonly RecentDownload[], item: RecentDownload, limit = RECENT_LIMIT) {
  return [item, ...list.filter((existing) => existing.filePath !== item.filePath)].slice(0, limit);
}
