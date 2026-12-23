import { useCallback, useEffect, useRef, useState } from "react";
import { check as checkForUpdate, type Update } from "@tauri-apps/plugin-updater";
import { warn } from "@tauri-apps/plugin-log";

export type UpdateState =
  | { step: "unknown" }
  | { step: "checking" }
  | { step: "latest" }
  | { step: "available"; version: string }
  | { step: "installing"; version: string; percent: number | null }
  | { step: "failed"; message: string };

/**
 * Versiones nuevas de Bobina: se miran al abrir y se instalan solo si la persona quiere. Instalar
 * cierra la app, así que nunca se hace con descargas en marcha (`busy`).
 */
export function useUpdate(busy: boolean) {
  const [update, setUpdate] = useState<UpdateState>({ step: "unknown" });
  const found = useRef<Update | null>(null);
  const downloaded = useRef(false);
  const isBusy = useRef(busy);
  useEffect(() => {
    isBusy.current = busy;
  }, [busy]);

  const settle = useCallback((next: Update | null) => {
    found.current = next;
    downloaded.current = false;
    setUpdate(next ? { step: "available", version: next.version } : { step: "latest" });
  }, []);

  const check = useCallback(async () => {
    setUpdate({ step: "checking" });
    try {
      settle(await checkForUpdate());
    } catch (err) {
      void warn(`No se pudo buscar una versión nueva: ${err}`);
      setUpdate({ step: "failed", message: "No se ha podido comprobar. Prueba más tarde." });
    }
  }, [settle]);

  const install = useCallback(async () => {
    const next = found.current;
    if (!next || isBusy.current) return;
    const { version } = next;
    let total = 0;
    let received = 0;
    setUpdate({ step: "installing", version, percent: null });
    try {
      if (!downloaded.current) {
        await next.download((event) => {
          if (event.event === "Started") total = event.data.contentLength ?? 0;
          if (event.event !== "Progress") return;
          received += event.data.chunkLength;
          if (total) setUpdate({ step: "installing", version, percent: Math.floor((received / total) * 100) });
        });
        downloaded.current = true;
      }
      // Entretanto ha podido empezar una descarga: se deja para cuando acabe.
      if (isBusy.current) return setUpdate({ step: "available", version });
      // El instalador cierra la app y la vuelve a abrir ya actualizada.
      await next.install();
    } catch (err) {
      void warn(`No se pudo instalar la versión ${version}: ${err}`);
      setUpdate({ step: "failed", message: "No se ha podido actualizar. Prueba más tarde." });
    }
  }, []);

  useEffect(() => {
    // En desarrollo no hay nada que actualizar.
    if (import.meta.env.DEV) return;
    // Al abrir, un fallo (sin internet, por ejemplo) no le importa a nadie: solo se anota.
    checkForUpdate().then(settle, (err) => warn(`No se pudo buscar una versión nueva: ${err}`));
  }, [settle]);

  return { update, check, install };
}

export function installingText(percent: number | null): string {
  return percent === null ? "Descargando la versión nueva" : `Descargando la versión nueva: ${percent} %`;
}
