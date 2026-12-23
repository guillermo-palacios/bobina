import type { Clip } from "../../lib/media";

/** Fragmento más corto que se puede elegir, en segundos. */
export const MIN_CLIP = 1;

/** Mueve un extremo sin cruzarlo con el otro ni salirse del vídeo. */
export function moveEdge(clip: Clip, edge: keyof Clip, seconds: number, duration: number): Clip {
  return edge === "start"
    ? { ...clip, start: Math.min(Math.max(0, seconds), clip.end - MIN_CLIP) }
    : { ...clip, end: Math.max(Math.min(duration, seconds), clip.start + MIN_CLIP) };
}

/** Un «fragmento» que abarca todo el vídeo no es un fragmento. */
export const orWhole = (clip: Clip, duration: number): Clip | null =>
  clip.start === 0 && clip.end === duration ? null : clip;
