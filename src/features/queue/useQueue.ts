import { useEffect, useMemo, useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { getQueue, onQueue, onQueueProgress } from "./api";
import { EMPTY_SNAPSHOT, newest, viewQueue, withProgress } from "./queue";

/** La cola de descargas, en vivo. */
export function useQueue() {
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);

  useEffect(() => {
    let active = true;
    // Suscribirse antes de pedir el estado actual para no perder ningún cambio entre medias.
    const subscriptions = Promise.all([
      onQueue((next) => setSnapshot((current) => newest(current, next))),
      onQueueProgress((progress) => setSnapshot((current) => withProgress(current, progress))),
    ]);
    subscriptions
      .then(getQueue)
      .then((next) => {
        if (active) setSnapshot((current) => newest(current, next));
      })
      .catch((err) => logError(`No se pudo leer la cola: ${err}`));
    return () => {
      active = false;
      void subscriptions.then((stops) => stops.forEach((stop) => stop()));
    };
  }, []);

  return useMemo(() => viewQueue(snapshot), [snapshot]);
}
