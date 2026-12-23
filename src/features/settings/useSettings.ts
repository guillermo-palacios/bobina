import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { DeckTheme } from "../../components/deck/Deck3D";
import { saveJson } from "../../lib/storage";
import { loadSettings, SETTINGS_KEY, type Settings } from "./settings";

const windowsIsDark = matchMedia("(prefers-color-scheme: dark)");
const watchWindows = (notify: () => void) => {
  windowsIsDark.addEventListener("change", notify);
  return () => windowsIsDark.removeEventListener("change", notify);
};

/** Preferencias, aplicadas a toda la página y recordadas en este equipo. */
export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  const systemDark = useSyncExternalStore(watchWindows, () => windowsIsDark.matches);
  const dark = settings.theme === "windows" ? systemDark : settings.theme === "dark";
  const theme: DeckTheme = dark ? "dark" : "light";

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--text-scale", String(settings.textScale));
  }, [theme, settings.textScale]);

  const change = useCallback((changes: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...changes };
      saveJson(SETTINGS_KEY, next);
      return next;
    });
  }, []);

  return { settings, theme, change };
}
