import { describe, expect, it } from "vitest";
import { oldRecents } from "./grabo";

const recent = { id: "1", title: "Me at the zoo", filePath: "C:\\a.mp4", format: "video", thumbnail: null, savedAt: 5 };

describe("las descargas de Grabo", () => {
  it("pasan a la biblioteca", () => {
    expect(oldRecents([recent])).toEqual([
      { path: "C:\\a.mp4", title: "Me at the zoo", format: "video", uploader: null, thumbnail: null, duration: null, savedAt: 5 },
    ]);
  });

  it("se descartan si están dañadas", () => {
    expect(oldRecents(undefined)).toEqual([]);
    expect(oldRecents([null, "x", { ...recent, format: "gif" }, { ...recent, savedAt: -1 }, { ...recent, savedAt: 1.5 }])).toEqual([]);
  });
});
