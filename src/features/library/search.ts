import { formatPeriod, searchable } from "../../lib/format";
import type { MediaFormat } from "../../lib/media";
import type { ListedEntry } from "./api";

export type LibraryFilter = "all" | MediaFormat;
export type Group = { period: string; entries: ListedEntry[] };

/** Busca todas las palabras, en cualquier orden, en el título y en el canal. */
export function filterEntries(entries: ListedEntry[], query: string, filter: LibraryFilter): ListedEntry[] {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (filter !== "all" && entry.format !== filter) return false;
    const text = searchable(`${entry.title} ${entry.uploader ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}

/** Reparte la lista, que ya viene de más nuevo a más antiguo, en "Hoy", "Ayer"... */
export function groupByPeriod(entries: ListedEntry[], now = Date.now()): Group[] {
  const groups: Group[] = [];
  for (const entry of entries) {
    const period = formatPeriod(entry.savedAt, now);
    const last = groups.at(-1);
    if (last?.period === period) last.entries.push(entry);
    else groups.push({ period, entries: [entry] });
  }
  return groups;
}
