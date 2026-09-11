import { useEffect, useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { getEngineStatus, onEngineStatus, type EngineSnapshot } from "../lib/engine";

/** Estado del motor en vivo; `null` hasta recibir el primer dato del backend. */
export function useEngineStatus(): EngineSnapshot | null {
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    // El evento y la respuesta de `engine_status` pueden llegar en cualquier orden: gana la revisión más alta.
    const accept = (next: EngineSnapshot) => {
      if (active) setSnapshot((prev) => (prev && prev.revision > next.revision ? prev : next));
    };

    // Suscribirse antes de pedir el estado actual para no perder ningún cambio entre medias.
    const unlisten = onEngineStatus(accept);
    unlisten
      .then(() => getEngineStatus())
      .then(accept)
      .catch((err) => logError(`No se pudo leer el estado del motor: ${err}`));

    return () => {
      active = false;
      void unlisten.then((stop) => stop());
    };
  }, []);

  return snapshot;
}
