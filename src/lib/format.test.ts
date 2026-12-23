import { describe, expect, it } from "vitest";
import { formatDuration, formatEta, formatMegabytes, formatPeriod, parseClock, plural, searchable } from "./format";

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

describe("relojes", () => {
  it("usan el formato de los reproductores", () => {
    expect(formatDuration(19)).toBe("0:19");
    expect(formatDuration(725)).toBe("12:05");
    expect(formatDuration(3_723)).toBe("1:02:03");
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
  });

  it("se pueden escribir a mano", () => {
    expect(parseClock("1:23")).toBe(83);
    expect(parseClock(" 1:02:03 ")).toBe(3_723);
    expect(parseClock("83")).toBe(83);
    expect(parseClock("1.23")).toBe(83);
    for (const text of ["", "hola", "1:2:3:4", "-5", "1:"]) expect(parseClock(text), text).toBeNull();
  });
});

describe("formatPeriod", () => {
  const now = new Date(2026, 11, 23, 9).getTime();
  const at = (...date: [number, number, number, number]) => formatPeriod(new Date(...date).getTime(), now);

  it("agrupa por días naturales, no por horas transcurridas", () => {
    expect(at(2026, 11, 23, 1)).toBe("Hoy");
    expect(at(2026, 11, 22, 23)).toBe("Ayer");
    expect(at(2026, 11, 18, 12)).toBe("Esta semana");
  });

  it("después, por meses", () => {
    expect(at(2026, 11, 2, 12)).toBe("Diciembre");
    expect(at(2026, 10, 30, 12)).toBe("Noviembre");
    expect(at(2025, 10, 30, 12)).toBe("Noviembre de 2025");
  });
});

describe("textos", () => {
  it("formatean cantidades y tamaños", () => {
    expect(formatMegabytes(146_800_640)).toBe("140 MB");
    expect(plural(1, "vídeo", "vídeos")).toBe("1 vídeo");
    expect(plural(3, "vídeo", "vídeos")).toBe("3 vídeos");
  });

  it("se buscan sin acentos ni mayúsculas", () => {
    expect(searchable("Canción de Otoño")).toBe("cancion de otono");
  });
});
