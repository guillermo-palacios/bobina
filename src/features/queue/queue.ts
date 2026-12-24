import { formatEta } from "../../lib/format";
import type { MediaFormat, UserError } from "../../lib/media";
import type { QueueItem, QueueProgress, QueueSnapshot, Stage } from "./api";

export type ActiveItem = QueueItem & { state: { status: "active"; progress: Stage } };
export type DoneItem = QueueItem & { state: { status: "done"; path: string; repeated: boolean } };
export type FailedItem = QueueItem & { state: { status: "failed"; error: UserError } };

/** La cola, repartida por estados. */
export type QueueView = {
  active: ActiveItem | null;
  waiting: QueueItem[];
  done: DoneItem[];
  failed: FailedItem[];
  total: number;
};

export const EMPTY_SNAPSHOT: QueueSnapshot = { revision: -1, items: [] };

/** El evento y la respuesta a `queue_snapshot` llegan en cualquier orden: gana el más reciente. */
export const newest = (current: QueueSnapshot, next: QueueSnapshot) =>
  next.revision >= current.revision ? next : current;

/** Lleva el avance a la descarga en curso; si ya terminó, el aviso llega tarde y no cuenta. */
export function withProgress(snapshot: QueueSnapshot, { id, progress }: QueueProgress): QueueSnapshot {
  const index = snapshot.items.findIndex((item) => item.id === id && item.state.status === "active");
  if (index < 0) return snapshot;
  const items = snapshot.items.with(index, { ...snapshot.items[index], state: { status: "active", progress } });
  return { ...snapshot, items };
}

export function viewQueue({ items }: QueueSnapshot): QueueView {
  const withStatus = <T extends QueueItem>(status: T["state"]["status"]) =>
    items.filter((item): item is T => item.state.status === status);
  return {
    active: withStatus<ActiveItem>("active")[0] ?? null,
    waiting: withStatus("waiting"),
    done: withStatus<DoneItem>("done"),
    failed: withStatus<FailedItem>("failed"),
    total: items.length,
  };
}

export const isBusy = (queue: QueueView) => queue.active !== null || queue.waiting.length > 0;

/** Porcentaje entero. Los retoques finales llegan con el archivo ya descargado. */
export function stagePercent(stage: Stage): number {
  switch (stage.stage) {
    case "starting":
    case "updating":
      return 0;
    case "downloading":
      return Math.floor(stage.percent);
    default:
      return 100;
  }
}

/** Qué está pasando, en pocas palabras. */
export function stageText(stage: Stage, format: MediaFormat): string {
  switch (stage.stage) {
    case "starting":
      return "Preparando la descarga";
    case "downloading":
      if (stage.percent >= 100) return format === "audio" ? "Preparando el audio" : "Terminando";
      return formatEta(stage.etaSeconds) ?? "Descargando";
    case "merging":
      return "Uniendo imagen y sonido";
    case "converting":
      return "Convirtiendo a MP3";
    case "cutting":
      return "Recortando el fragmento";
    case "updating":
      return "Poniéndose al día con YouTube";
  }
}

/** Lo mismo en una línea, para cuando la pantalla enseña otra cosa. */
export const stageSummary = (stage: Stage, format: MediaFormat) =>
  stage.stage === "downloading" && stage.percent < 100 ? `Descargando ${stagePercent(stage)} %` : stageText(stage, format);

export const doneText = (item: DoneItem) => (item.state.repeated ? "Ya lo tenías" : "Guardado");

/** Qué parte de una tanda no ha hecho falta descargar. */
export function repeatedText(done: DoneItem[]): string | null {
  const repeated = done.filter((item) => item.state.repeated).length;
  if (repeated === 0) return null;
  if (repeated === done.length) return "Ya los tenías: no se han vuelto a descargar";
  return repeated === 1 ? "Uno ya lo tenías" : `${repeated} ya los tenías`;
}

/** "5 de 6 guardados", "3 audios guardados"... */
export function batchTitle({ done, failed }: Pick<QueueView, "done" | "failed">): string {
  const total = done.length + failed.length;
  if (failed.length > 0) return `${done.length} de ${total} guardados`;
  if (done.every((item) => item.format === "audio")) return `${total} audios guardados`;
  return `${total} ${done.every((item) => item.format === "video") ? "vídeos" : "archivos"} guardados`;
}
