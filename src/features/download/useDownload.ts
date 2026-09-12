import { useCallback, useEffect, useRef, useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import {
  cancelDownload,
  downloadMedia,
  isDownloadError,
  onDownloadDetails,
  onDownloadProgress,
  UNEXPECTED_ERROR,
  type DownloadResult,
  type DownloadStage,
  type MediaFormat,
  type VideoDetails,
} from "./api";

export type DownloadRequest = { url: string; format: MediaFormat };

type RunningTask = {
  status: "running";
  request: DownloadRequest;
  stage: DownloadStage;
  details: VideoDetails | null;
  cancelling: boolean;
};

export type Task =
  | { status: "idle" }
  | RunningTask
  | { status: "done"; request: DownloadRequest; result: DownloadResult }
  | { status: "failed"; request: DownloadRequest; message: string; details: VideoDetails | null }
  | { status: "cancelled"; request: DownloadRequest };

type Options = {
  /** Se llama una vez por cada archivo guardado. */
  onSaved?: (request: DownloadRequest, result: DownloadResult) => void;
};

/** La descarga en curso (solo hay una a la vez) o el resultado de la última. */
export function useDownload({ onSaved }: Options = {}) {
  const [task, setTask] = useState<Task>({ status: "idle" });
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  });

  useEffect(() => {
    // Un evento que llegue tarde (tras el resultado) no debe volver a mostrar el progreso.
    const whileRunning = (update: (task: RunningTask) => RunningTask) =>
      setTask((current) => (current.status === "running" ? update(current) : current));
    const subscriptions = [
      onDownloadProgress((stage) => whileRunning((task) => ({ ...task, stage }))),
      onDownloadDetails((details) => whileRunning((task) => ({ ...task, details }))),
    ];
    return () => {
      for (const subscription of subscriptions) void subscription.then((stop) => stop());
    };
  }, []);

  const start = useCallback(async (request: DownloadRequest, destDir: string) => {
    setTask({ status: "running", request, stage: { stage: "starting" }, details: null, cancelling: false });
    try {
      const result = await downloadMedia(request.url, destDir, request.format);
      setTask({ status: "done", request, result });
      onSavedRef.current?.(request, result);
    } catch (err) {
      if (isDownloadError(err) && err.kind === "cancelled") {
        setTask({ status: "cancelled", request });
        return;
      }
      if (!isDownloadError(err)) void logError(`Error inesperado al descargar: ${err}`);
      const message = isDownloadError(err) && err.kind === "failed" ? err.message : UNEXPECTED_ERROR;
      setTask((current) => ({
        status: "failed",
        request,
        message,
        details: current.status === "running" ? current.details : null,
      }));
    }
  }, []);

  const cancel = useCallback(() => {
    setTask((current) => (current.status === "running" ? { ...current, cancelling: true } : current));
    cancelDownload().catch((err) => logError(`No se pudo cancelar la descarga: ${err}`));
  }, []);

  /** Vuelve a la pantalla inicial (salvo en mitad de una descarga). */
  const reset = useCallback(() => {
    setTask((current) => (current.status === "running" ? current : { status: "idle" }));
  }, []);

  return { task, start, cancel, reset };
}
