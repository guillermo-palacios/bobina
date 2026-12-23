/**
 * Geometría de la cinta, sin nada de dibujo. Medidas en centímetros, como las de una bobina de
 * magnetófono de verdad (10,5 pulgadas).
 */

export const REEL_RADIUS = 13.35;
/** Núcleo sobre el que se enrolla la cinta. */
export const HUB_RADIUS = 5.7;
/** Hasta dónde llega la cinta con la bobina llena. */
export const FULL_RADIUS = 12.35;

export const GUIDE_Y = -12.3;
export const GUIDE_RADIUS = 0.97;
/** La cinta desaparece dentro del bloque de cabezas a esta distancia del centro. */
export const HEAD_HALF_WIDTH = 7.75;

/** Vueltas que quedan siempre en cada bobina, para que ninguna se vea pelada. */
const SPARE_AREA = 0.6;

/**
 * Radio de la cinta enrollada en cada bobina. La cinta no se estira: lo que pierde una en
 * superficie lo gana la otra, y por eso al principio una cambia deprisa y la otra casi nada.
 */
export function woundRadii(progress: number): { supply: number; takeUp: number } {
  const hub = HUB_RADIUS ** 2;
  const area = FULL_RADIUS ** 2 - hub - SPARE_AREA;
  return {
    supply: Math.sqrt(hub + SPARE_AREA + (1 - progress) * area),
    takeUp: Math.sqrt(hub + SPARE_AREA + progress * area),
  };
}

export type Point = [x: number, y: number];
type Circle = { x: number; y: number; r: number };

/** Ángulo en el que toca a cada círculo la recta que pasa por debajo de los dos. */
export function lowerTangent(a: Circle, b: Circle): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const direction = Math.atan2(dy, dx);
  const spread = Math.acos((a.r - b.r) / Math.hypot(dx, dy));
  const [first, second] = [direction + spread, direction - spread];
  return Math.sin(first) < Math.sin(second) ? first : second;
}

/** Recorrido de la cinta a cada lado de las cabezas: de una bobina, por su rodillo, al bloque. */
export function tapePath(supply: Circle, takeUp: Circle, guideX: number): { left: Point[]; right: Point[] } {
  return { left: side(supply, -guideX, -1), right: side(takeUp, guideX, 1) };
}

function side(reel: Circle, guideX: number, sign: -1 | 1): Point[] {
  const guide = { x: guideX, y: GUIDE_Y, r: GUIDE_RADIUS };
  const angle = lowerTangent(reel, guide);
  const from = Math.atan2(Math.sin(angle), Math.cos(angle));
  const down = -Math.PI / 2;
  const points: Point[] = [[reel.x + reel.r * Math.cos(angle), reel.y + reel.r * Math.sin(angle)]];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = from + ((down - from) * i) / steps;
    points.push([guide.x + guide.r * Math.cos(a), guide.y + guide.r * Math.sin(a)]);
  }
  points.push([sign * HEAD_HALF_WIDTH, guide.y - guide.r]);
  return points;
}
