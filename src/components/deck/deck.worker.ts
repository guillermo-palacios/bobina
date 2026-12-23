/**
 * Dibuja la pletina fuera del hilo de la página. La primera vez, la tarjeta gráfica puede tardar
 * varios segundos en preparar los materiales: así, mientras tanto, la app se puede usar.
 */
import fontUrl from "@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2?url";
import { Deck3D, type DeckEnvironment, type DeckMotion, type DeckTheme } from "./Deck3D";
import { LETTERING_FONT } from "./textures";

/** De la página al dibujo. */
export type DeckMessage =
  | { type: "start"; canvas: OffscreenCanvas }
  | { type: "size"; width: number; height: number }
  | { type: "theme"; theme: DeckTheme }
  | { type: "motion"; motion: DeckMotion }
  | { type: "environment"; environment: DeckEnvironment };

/** Del dibujo a la página. */
export type DeckReply = { type: "ready" } | { type: "lost" } | { type: "failed"; reason: string };

const reply = (message: DeckReply) => self.postMessage(message);
let deck: Promise<Deck3D> | undefined;

async function start(canvas: OffscreenCanvas): Promise<Deck3D> {
  // La letra se graba en el metal, así que tiene que haberse cargado antes. Si falla, vale otra.
  const font = new FontFace(LETTERING_FONT, `url(${fontUrl})`, { weight: "100 900" });
  (self as unknown as { fonts: FontFaceSet }).fonts.add(font);
  await font.load().catch(() => undefined);
  canvas.addEventListener("webglcontextlost", () => reply({ type: "lost" }));
  return new Deck3D(canvas, () => reply({ type: "ready" }));
}

self.onmessage = ({ data }: MessageEvent<DeckMessage>) => {
  if (data.type === "start") {
    deck = start(data.canvas);
    deck.catch((err) => reply({ type: "failed", reason: String(err) }));
    return;
  }
  deck?.then(
    (scene) => {
      if (data.type === "size") scene.resize(data.width, data.height);
      else if (data.type === "theme") scene.setTheme(data.theme);
      else if (data.type === "motion") scene.setMotion(data.motion);
      else if (data.type === "environment") scene.setEnvironment(data.environment);
    },
    () => undefined,
  );
};
