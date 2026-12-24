import { describe, expect, it } from "vitest";
import type { MediaFormat } from "../../lib/media";
import type { ItemState, QueueItem, QueueSnapshot } from "./api";
import { batchTitle, isBusy, newest, repeatedText, stagePercent, stageSummary, stageText, viewQueue, withProgress } from "./queue";

const item = (id: number, state: ItemState, format: MediaFormat = "video"): QueueItem => ({
  id,
  video: { url: `https://youtu.be/${id}`, title: `Vídeo ${id}`, uploader: null, thumbnail: null, duration: 10 },
  format,
  destDir: "C:\\",
  state,
});
const active: ItemState = { status: "active", progress: { stage: "starting" } };
const done: ItemState = { status: "done", path: "a.mp4", repeated: false };
const repeated: ItemState = { ...done, repeated: true };
const failed: ItemState = { status: "failed", error: { title: "Vídeo privado", message: "", retryable: false } };
const snapshot = (revision: number, ...items: QueueItem[]): QueueSnapshot => ({ revision, items });

describe("la cola", () => {
  it("ignora los avisos atrasados", () => {
    const latest = snapshot(5);
    expect(newest(latest, snapshot(4))).toBe(latest);
    expect(newest(latest, snapshot(6)).revision).toBe(6);
  });

  it("aplica el avance solo a la descarga en curso", () => {
    const before = snapshot(1, item(1, done), item(2, active));
    const progress = { stage: "downloading", percent: 40, etaSeconds: 9 } as const;
    expect(viewQueue(withProgress(before, { id: 2, progress })).active?.state.progress).toEqual(progress);
    expect(withProgress(before, { id: 1, progress })).toBe(before);
    expect(withProgress(before, { id: 7, progress })).toBe(before);
  });

  it("se reparte por estados", () => {
    const view = viewQueue(snapshot(1, item(1, done), item(2, active), item(3, { status: "waiting" })));
    expect([view.done.length, view.active?.id, view.waiting.length, view.failed.length]).toEqual([1, 2, 1, 0]);
    expect(isBusy(view)).toBe(true);
    expect(isBusy(viewQueue(snapshot(1, item(1, done), item(2, failed))))).toBe(false);
  });
});

describe("los textos", () => {
  it("cuentan por dónde va", () => {
    expect(stageText({ stage: "downloading", percent: 38.2, etaSeconds: 41 }, "video")).toBe("Quedan unos 45 segundos");
    expect(stageText({ stage: "downloading", percent: 38.2, etaSeconds: null }, "video")).toBe("Descargando");
    expect(stagePercent({ stage: "downloading", percent: 99.9, etaSeconds: 0 })).toBe(99);
    expect(stagePercent({ stage: "converting" })).toBe(100);
    expect(stageSummary({ stage: "downloading", percent: 38.2, etaSeconds: 9 }, "audio")).toBe("Descargando 38 %");
    expect(stageSummary({ stage: "converting" }, "audio")).toBe("Convirtiendo a MP3");
  });

  it("resumen una tanda", () => {
    const view = (...items: QueueItem[]) => viewQueue(snapshot(1, ...items));
    expect(batchTitle(view(item(1, done), item(2, done)))).toBe("2 vídeos guardados");
    expect(batchTitle(view(item(1, done, "audio"), item(2, done, "audio")))).toBe("2 audios guardados");
    expect(batchTitle(view(item(1, done, "audio"), item(2, done)))).toBe("2 archivos guardados");
    expect(batchTitle(view(item(1, done), item(2, failed), item(3, done)))).toBe("2 de 3 guardados");
  });

  it("dicen lo que ya se tenía", () => {
    const text = (...states: ItemState[]) => repeatedText(viewQueue(snapshot(1, ...states.map((state, id) => item(id, state)))).done);
    expect(text(done, done)).toBeNull();
    expect(text(done, repeated)).toBe("Uno ya lo tenías");
    expect(text(repeated, done, repeated)).toBe("2 ya los tenías");
    expect(text(repeated, repeated)).toBe("Ya los tenías: no se han vuelto a descargar");
  });
});
