import { useCallback, useEffect, useState } from "react";
import { STORAGE_PREFIX } from "../../brand";
import { loadJson, saveJson } from "../../lib/storage";
import { addRecent, isRecentDownload, type RecentDownload } from "./recents";

const STORAGE_KEY = `${STORAGE_PREFIX}recientes`;

function loadRecents(): RecentDownload[] {
  const stored = loadJson(STORAGE_KEY);
  return Array.isArray(stored) ? stored.filter(isRecentDownload) : [];
}

/** Historial de descargas, guardado en este equipo. */
export function useRecentDownloads() {
  const [items, setItems] = useState(loadRecents);

  useEffect(() => saveJson(STORAGE_KEY, items), [items]);

  const add = useCallback((entry: Omit<RecentDownload, "id" | "savedAt">) => {
    const item: RecentDownload = { ...entry, id: crypto.randomUUID(), savedAt: Date.now() };
    setItems((list) => addRecent(list, item));
  }, []);

  const remove = useCallback((id: string) => {
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  return { items, add, remove };
}
