import { describe, expect, it } from "vitest";
import { fileName, formatDuration, formatEta, formatMegabytes, formatRelativeTime } from "./format";

describe("formatEta", () => {
  it("habla como una persona", () => {
    expect(formatEta(3)).toBe("Ya casi está");
    expect(formatEta(12)).toBe("Quedan unos 15 segundos");
    expect(formatEta(70)).toBe("Queda un minuto");
    expect(formatEta(600)).toBe("Quedan unos 10 minutos");
    expect(formatEta(3_600)).toBe("Queda una hora");
    expect(formatEta(9_000)).toBe("Quedan unas 3 horas");
  });

  it("no inventa nada si no se sabe", () => {
    expect(formatEta(null)).toBeNull();
    expect(formatEta(undefined)).toBeNull();
    expect(formatEta(-1)).toBeNull();
  });
});

describe("formatDuration", () => {
  it("usa el formato de los reproductores", () => {
    expect(formatDuration(19)).toBe("0:19");
    expect(formatDuration(725)).toBe("12:05");
    expect(formatDuration(3_723)).toBe("1:02:03");
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-09-12T12:00:00Z").getTime();

  it("expresa cuándo pasó algo", () => {
    expect(formatRelativeTime(now - 20_000, now)).toBe("ahora mismo");
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe("hace 5 minutos");
    expect(formatRelativeTime(now - 2 * 3_600_000, now)).toBe("hace 2 horas");
    expect(formatRelativeTime(now - 24 * 3_600_000, now)).toBe("ayer");
  });
});

describe("formatMegabytes y fileName", () => {
  it("formatean tamaños y rutas", () => {
    expect(formatMegabytes(146_800_640)).toBe("140 MB");
    expect(fileName(String.raw`C:\Users\Ana\Downloads\Me at the zoo.mp4`)).toBe("Me at the zoo.mp4");
    expect(fileName("sin-carpeta.mp3")).toBe("sin-carpeta.mp3");
  });
});
