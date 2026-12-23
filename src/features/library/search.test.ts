import { describe, expect, it } from "vitest";
import type { ListedEntry } from "./api";
import { filterEntries, groupByPeriod } from "./search";

const now = new Date(2026, 11, 23, 12).getTime();
const entry = (title: string, format: "video" | "audio", daysAgo: number, uploader: string | null = null): ListedEntry => ({
  path: title,
  title,
  format,
  uploader,
  thumbnail: null,
  duration: null,
  savedAt: now - daysAgo * 86_400_000,
  missing: false,
});
const entries = [
  entry("Canción de otoño", "audio", 0, "Rumbo Sur"),
  entry("Arroz con verduras", "video", 0),
  entry("Piano para leer", "audio", 3),
];
const titles = (list: ListedEntry[]) => list.map((item) => item.title);

describe("la biblioteca", () => {
  it("se busca sin acentos, por palabras sueltas y también por canal", () => {
    expect(titles(filterEntries(entries, "otono cancion", "all"))).toEqual(["Canción de otoño"]);
    expect(titles(filterEntries(entries, "rumbo", "all"))).toEqual(["Canción de otoño"]);
    expect(filterEntries(entries, "nada", "all")).toEqual([]);
  });

  it("se filtra por tipo", () => {
    expect(titles(filterEntries(entries, "", "audio"))).toEqual(["Canción de otoño", "Piano para leer"]);
  });

  it("se agrupa por fechas", () => {
    expect(groupByPeriod(entries, now).map((group) => [group.period, group.entries.length])).toEqual([
      ["Hoy", 2],
      ["Esta semana", 1],
    ]);
  });
});
