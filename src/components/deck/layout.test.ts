import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aimCamera } from "./camera";
import { deckLayout, project, screenRect, SCREEN, SCREEN_RATIO } from "./layout";
import { REEL_RADIUS } from "./tape";

const SIZES = [
  [972, 356], // ventana normal
  [628, 250], // ventana mínima
  [1828, 540], // maximizada
];

describe("la colocación de la pletina", () => {
  it("proyecta igual que la cámara de la escena", () => {
    for (const [width, height] of SIZES) {
      const camera = new PerspectiveCamera();
      aimCamera(camera, width / height);
      for (const point of [[0, 0, 0], [12, 5, SCREEN.z], [-20, -9, 2]] as Array<[number, number, number]>) {
        const seen = new Vector3(...point).project(camera);
        const [x, y] = project(point, width, height);
        expect(x).toBeCloseTo(((seen.x + 1) / 2) * width, 3);
        expect(y).toBeCloseTo(((1 - seen.y) / 2) * height, 3);
      }
    }
  });

  it("la pantalla cabe entre las bobinas en cualquier ventana", () => {
    for (const [width, height] of SIZES) {
      const { reelX, reelScale, screenWidth } = deckLayout(width / height);
      expect(screenWidth / 2).toBeLessThan(reelX - REEL_RADIUS * reelScale);
      const rect = screenRect(width, height);
      expect(rect.width).toBeGreaterThan(230);
      expect(rect.left + rect.width / 2).toBeCloseTo(width / 2, 3);
      expect(rect.top).toBeGreaterThan(0);
    }
  });

  it("la pantalla tiene las proporciones de una portada, para no recortarla", () => {
    for (const [width, height] of SIZES) {
      const rect = screenRect(width, height);
      // Como mucho, un par de píxeles de diferencia.
      expect(Math.abs(rect.width - rect.height * SCREEN_RATIO)).toBeLessThan(2);
    }
  });
});
