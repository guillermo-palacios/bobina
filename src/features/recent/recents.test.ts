import { describe, expect, it } from "vitest";
import { addRecent, isRecentDownload, type RecentDownload } from "./recents";

const item = (id: string, filePath = `C:\\Descargas\\${id}.mp4`): RecentDownload => ({
  id,
  title: `Video ${id}`,
  filePath,
  format: "video",
  thumbnail: null,
  savedAt: 1_000,
});

describe("addRecent", () => {
  it("pone lo último primero", () => {
    expect(addRecent([item("a")], item("b")).map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("no repite un archivo descargado otra vez", () => {
    const again = item("nuevo", String.raw`C:\Descargas\a.mp4`);
    expect(addRecent([item("a"), item("b")], again).map((i) => i.id)).toEqual(["nuevo", "b"]);
  });

  it("respeta el límite", () => {
    const list = ["a", "b", "c"].map((id) => item(id));
    expect(addRecent(list, item("d"), 3).map((i) => i.id)).toEqual(["d", "a", "b"]);
  });
});

describe("isRecentDownload", () => {
  it("acepta entradas bien formadas", () => {
    expect(isRecentDownload(item("a"))).toBe(true);
    expect(isRecentDownload({ ...item("a"), thumbnail: "https://i.ytimg.com/vi/x/hq.jpg" })).toBe(true);
  });

  it("descarta datos dañados", () => {
    expect(isRecentDownload(null)).toBe(false);
    expect(isRecentDownload("texto")).toBe(false);
    expect(isRecentDownload({ ...item("a"), format: "gif" })).toBe(false);
    expect(isRecentDownload({ ...item("a"), savedAt: "ayer" })).toBe(false);
  });
});
