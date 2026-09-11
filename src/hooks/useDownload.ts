import { useCallback, useEffect, useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import {
  cancelDownload,
  downloadMedia,
  isDownloadError,
  onDownloadProgress,
  UNEXPECTED_ERROR,
  type DownloadStage,
  type MediaFormat,
} from "../lib/download";

export type Task =
  | { status: "idle" }
  | { status: "running"; stage: DownloadStage; cancelling: boolean }
  | { status: "done"; filePath: string }
  | { status: "failed"; message: string }
  | { status: "cancelled" };

/** Estado de la descarga en curso (solo hay una a la vez) o el resultado de la última. */
export function useDownload() {
  const [task, setTask] = useState<Task>({ status: "idle" });

  useEffect(() => {
    // Un evento que llegue tarde (después del resultado) no debe volver a mostrar el progreso.
    const unlisten = onDownloadProgress((stage) =>
      setTask((current) => (current.status === "running" ? { ...current, stage } : current)),
    );
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  /** Devuelve `true` si el archivo quedó guardado. */
  const start = useCallback(async (url: string, destDir: string, format: MediaFormat) => {
    setTask({ status: "running", stage: { stage: "starting" }, cancelling: false });
    try {
      const { filePath } = await downloadMedia(url, destDir, format);
      setTask({ status: "done", filePath });
      return true;
    } catch (err) {
      if (!isDownloadError(err)) {
        void logError(`Error inesperado al descargar: ${err}`);
        setTask({ status: "failed", message: UNEXPECTED_ERROR });
      } else if (err.kind === "cancelled") {
        setTask({ status: "cancelled" });
      } else {
        setTask({ status: "failed", message: err.message });
      }
      return false;
    }
  }, []);

  const cancel = useCallback(() => {
    setTask((current) => (current.status === "running" ? { ...current, cancelling: true } : current));
    cancelDownload().catch((err) => logError(`No se pudo cancelar la descarga: ${err}`));
  }, []);

  /** Oculta el resultado de la descarga anterior (p. ej., al pegar un enlace nuevo). */
  const dismiss = useCallback(() => {
    setTask((current) =>
      current.status === "running" || current.status === "idle" ? current : { status: "idle" },
    );
  }, []);

  return { task, start, cancel, dismiss };
}
