import { describe, expect, it } from "vitest";
import { describeStage, STEPS } from "./stages";

describe("describeStage", () => {
  it("usa los textos acordados para cada fase", () => {
    expect(describeStage({ stage: "downloading", percent: 40, etaSeconds: 12 }).label).toBe("Descargando...");
    expect(describeStage({ stage: "extractingAudio" }).label).toBe("Procesando audio...");
    expect(describeStage({ stage: "updating" }).label).toBe(
      "Actualizando motor para sortear bloqueos de YouTube...",
    );
  });

  it("solo hay porcentaje mientras se descarga", () => {
    const downloading = describeStage({ stage: "downloading", percent: 40, etaSeconds: 12 });
    expect(downloading.percent).toBe(40);
    expect(downloading.hint).toBe("Quedan unos 15 segundos");
    expect(describeStage({ stage: "merging" }).percent).toBeNull();
    expect(describeStage({ stage: "starting" }).percent).toBeNull();
  });

  it("avanza por los pasos en orden", () => {
    const steps = [
      describeStage({ stage: "starting" }).step,
      describeStage({ stage: "downloading", percent: 10, etaSeconds: null }).step,
      describeStage({ stage: "merging" }).step,
    ];
    expect(steps).toEqual([0, 1, 2]);
    expect(STEPS.video).toHaveLength(4);
    expect(STEPS.audio[2]).toBe("Convertir");
  });
});
