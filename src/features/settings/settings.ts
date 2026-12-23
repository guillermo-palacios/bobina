import { STORAGE_PREFIX } from "../../brand";
import type { Quality } from "../../lib/media";
import { loadJson } from "../../lib/storage";

export type ThemeChoice = "windows" | "light" | "dark";

export type Settings = {
  textScale: 1 | 1.12 | 1.25;
  theme: ThemeChoice;
  quality: Quality;
  notify: boolean;
};

export const SETTINGS_KEY = `${STORAGE_PREFIX}ajustes`;

const DEFAULTS: Settings = { textScale: 1, theme: "windows", quality: "normal", notify: true };

const VALID: { [K in keyof Settings]: ReadonlyArray<Settings[K]> } = {
  textScale: [1, 1.12, 1.25],
  theme: ["windows", "light", "dark"],
  quality: ["normal", "max", "small"],
  notify: [true, false],
};

/** Lee lo guardado; lo que falte o no se entienda (otra versión, dañado) queda como venía de serie. */
export function parseSettings(stored: unknown): Settings {
  const saved = (typeof stored === "object" && stored !== null ? stored : {}) as Record<string, unknown>;
  const read = <K extends keyof Settings>(key: K): Settings[K] =>
    VALID[key].find((value) => value === saved[key]) ?? DEFAULTS[key];
  return { textScale: read("textScale"), theme: read("theme"), quality: read("quality"), notify: read("notify") };
}

export const loadSettings = () => parseSettings(loadJson(SETTINGS_KEY));
