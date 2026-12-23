import type { LibraryEntry } from "./api";

/** Convierte las descargas recientes de Grabo; lo que esté dañado se descarta. */
export function oldRecents(stored: unknown): LibraryEntry[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((value: unknown) => {
    if (typeof value !== "object" || value === null) return [];
    const { title, filePath, format, thumbnail, savedAt } = value as Record<string, unknown>;
    const valid =
      typeof title === "string" &&
      typeof filePath === "string" &&
      (format === "video" || format === "audio") &&
      typeof savedAt === "number" &&
      Number.isSafeInteger(savedAt) &&
      savedAt >= 0;
    if (!valid) return [];
    return [
      { path: filePath, title, format, uploader: null, thumbnail: typeof thumbnail === "string" ? thumbnail : null, duration: null, savedAt },
    ];
  });
}
