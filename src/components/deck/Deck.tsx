import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { info, warn } from "@tauri-apps/plugin-log";
import { cx } from "../../lib/cx";
import type { DeckMessage, DeckReply } from "./deck.worker";
import type { DeckTheme } from "./Deck3D";
import { screenRect } from "./layout";

type Props = {
  /** De 0 a 1: cuánta cinta ha pasado de una bobina a la otra. */
  progress: number;
  running: boolean;
  /** Se dibuja con menos cuadros porque el ordenador está ocupado. */
  light: boolean;
  theme: DeckTheme;
  /** Se oculta sin desmontarla: montar la escena cuesta más que dejarla esperando. */
  hidden: boolean;
  /** Lo que se ve en la pantalla. */
  children: ReactNode;
};

/** La página se puede usar desde el principio; las bobinas aparecen cuando están listas. */
export function Deck({ progress, running, light, theme, hidden, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Cada `generation` es un dibujo nuevo, al que hay que contárselo todo otra vez.
  const { ready, send, generation } = useDeckWorker(host);

  useLayoutEffect(() => {
    const container = host.current;
    if (!container) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (width && height) setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => send({ type: "size", ...size }), [send, generation, size]);
  useEffect(() => send({ type: "theme", theme }), [send, generation, theme]);
  useEffect(() => send({ type: "motion", motion: { progress, running, light } }), [send, generation, progress, running, light]);
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const environment = {
        visible: !hidden,
        focused: document.hasFocus(),
        reducedMotion: calm.matches,
        pixelRatio: devicePixelRatio,
      };
      send({ type: "environment", environment });
    };
    update();
    const events = ["focus", "blur", "resize"];
    for (const event of events) window.addEventListener(event, update);
    calm.addEventListener("change", update);
    return () => {
      for (const event of events) window.removeEventListener(event, update);
      calm.removeEventListener("change", update);
    };
  }, [send, generation, hidden]);

  return (
    <div ref={host} className={cx("deck", ready && "deck-ready")} hidden={hidden}>
      <div className="screen" style={size.width ? screenRect(size.width, size.height) : undefined}>
        {children}
      </div>
    </div>
  );
}

/** Pone el lienzo en la página y deja que lo dibuje otro hilo. Sin 3D, queda la chapa lisa. */
function useDeckWorker(host: RefObject<HTMLDivElement | null>) {
  const worker = useRef<Worker | null>(null);
  const send = useCallback((message: DeckMessage) => worker.current?.postMessage(message), []);
  const [ready, setReady] = useState(false);
  // Cambia si Windows reinicia la gráfica (al suspender, al actualizar su controlador...).
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const started = performance.now();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    host.current?.prepend(canvas);
    const drawing = new Worker(new URL("./deck.worker.ts", import.meta.url), { type: "module" });
    drawing.onmessage = ({ data }: MessageEvent<DeckReply>) => {
      if (data.type === "ready") {
        setReady(true);
        void info(`Pletina dibujada en ${Math.round(performance.now() - started)} ms`);
      } else if (data.type === "lost") {
        setGeneration((previous) => previous + 1);
        void warn("Windows ha reiniciado la gráfica: se vuelve a dibujar la pletina");
      } else {
        void warn(`Pletina sin 3D: ${data.reason}`);
      }
    };
    drawing.onerror = (event) => void warn(`Pletina sin 3D: ${event.message}`);
    const offscreen = canvas.transferControlToOffscreen();
    const start: DeckMessage = { type: "start", canvas: offscreen };
    drawing.postMessage(start, [offscreen]);
    worker.current = drawing;
    return () => {
      drawing.terminate();
      canvas.remove();
      setReady(false);
    };
  }, [generation, host]);

  return { ready, send, generation };
}
