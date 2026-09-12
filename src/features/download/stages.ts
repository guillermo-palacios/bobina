import { formatEta } from "../../lib/format";
import type { DownloadStage, MediaFormat } from "./api";

/** Pasos que se muestran encima del progreso; el último se alcanza al terminar. */
export const STEPS: Record<MediaFormat, readonly string[]> = {
  video: ["Conectar", "Descargar", "Unir", "Listo"],
  audio: ["Conectar", "Descargar", "Convertir", "Listo"],
};

export type StageView = {
  label: string;
  hint: string | null;
  /** `null` cuando no hay porcentaje (la barra se anima). */
  percent: number | null;
  /** Índice en `STEPS`. */
  step: number;
};

/** Qué mostrar en cada fase de la descarga. */
export function describeStage(stage: DownloadStage): StageView {
  switch (stage.stage) {
    case "starting":
      return { label: "Conectando con YouTube...", hint: "Buscando el video", percent: null, step: 0 };
    case "updating":
      return {
        label: "Actualizando motor para sortear bloqueos de YouTube...",
        hint: "Solo tarda unos segundos; después se reintenta sola",
        percent: null,
        step: 0,
      };
    case "downloading":
      return { label: "Descargando...", hint: formatEta(stage.etaSeconds), percent: stage.percent, step: 1 };
    case "merging":
      return { label: "Uniendo video y audio...", hint: "Ya casi está", percent: null, step: 2 };
    case "extractingAudio":
      return { label: "Procesando audio...", hint: "Convirtiendo a MP3", percent: null, step: 2 };
  }
}

export const FORMAT_LABEL: Record<MediaFormat, string> = { video: "MP4", audio: "MP3" };
