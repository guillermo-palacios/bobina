/**
 * Dónde va cada cosa en la pletina según el tamaño de la ventana. Es cálculo puro: lo usan la escena
 * 3D, que se dibuja en otro hilo, y la página, que coloca encima de la pantalla su texto.
 */
import { REEL_RADIUS, type Point } from "./tape";

/** Alto de escena que se ve, en centímetros, sea cual sea el tamaño de la ventana. */
export const VIEW_HEIGHT = 32.6;
/** La cámara mira desde un poco más abajo, inclinada estos radianes. */
export const VIEW_TILT = 0.36;
export const VIEW_ANGLE = 6;
export const VIEW_CENTER_Y = -0.2;
export const SCREEN = { maxWidth: 44, height: 17.6, y: 5.2, z: 0.34 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Medidas en centímetros. `aspect` es el ancho entre el alto. */
export function deckLayout(aspect: number) {
  const viewWidth = VIEW_HEIGHT * aspect;
  // En ventanas estrechas las bobinas encogen para dejar sitio a la pantalla.
  const reelScale = clamp(0.76 + (aspect - 2.5) * 1.15, 0.76, 1);
  const radius = REEL_RADIUS * reelScale;
  const reelX = Math.max(viewWidth / 2 - radius - 1.55, radius + 8.15);
  return {
    viewWidth,
    reelScale,
    reelX,
    reelY: 1.5 + (1 - reelScale) * 9,
    guideX: Math.max(Math.min(reelX - radius + 0.9, 16), 10.4),
    screenWidth: Math.min(2 * (reelX - radius) - 3.2, SCREEN.maxWidth),
  };
}

export const cameraDistance = () => VIEW_HEIGHT / 2 / Math.tan((VIEW_ANGLE * Math.PI) / 360);

/** Punto de la escena en píxeles, tal y como lo ve la cámara. */
export function project([x, y, z]: [number, number, number], width: number, height: number): Point {
  const [sin, cos] = [Math.sin(VIEW_TILT), Math.cos(VIEW_TILT)];
  const up = y - VIEW_CENTER_Y;
  const depth = cameraDistance() + up * sin - z * cos;
  // Píxeles por centímetro a esa distancia.
  const scale = (height / VIEW_HEIGHT) * (cameraDistance() / depth);
  return [width / 2 + x * scale, height / 2 - (up * cos + z * sin) * scale];
}

export type ScreenRect = { left: number; top: number; width: number; height: number; clipPath: string };

/** Rectángulo que ocupa la pantalla en la página, recortado con su misma perspectiva y esquinas. */
export function screenRect(width: number, height: number): ScreenRect {
  const radius = 0.65;
  const steps = 8;
  const halfWidth = (deckLayout(width / height).screenWidth - 0.5) / 2 - radius;
  const halfHeight = (SCREEN.height - 0.5) / 2 - radius;
  const outline: Point[] = [];
  for (const [corner, sx, sy] of [[0, 1, 1], [1, -1, 1], [2, -1, -1], [3, 1, -1]]) {
    for (let i = 0; i <= steps; i++) {
      const angle = ((corner + i / steps) * Math.PI) / 2;
      const x = sx * halfWidth + radius * Math.cos(angle);
      const y = SCREEN.y + sy * halfHeight + radius * Math.sin(angle);
      outline.push(project([x, y, SCREEN.z], width, height));
    }
  }
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const points = outline.map(([x, y]) => `${(x - left).toFixed(2)}px ${(y - top).toFixed(2)}px`);
  return {
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
    clipPath: `polygon(${points.join()})`,
  };
}
