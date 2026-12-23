import { useEffect, useRef, useState, type ReactNode } from "react";
import { warn } from "@tauri-apps/plugin-log";
import { cx } from "../../lib/cx";
import type { Deck3D, DeckTheme } from "./Deck3D";

type Props = {
  /** De 0 a 1: cuánta cinta ha pasado de una bobina a la otra. */
  progress: number;
  running: boolean;
  theme: DeckTheme;
  /** Se oculta sin desmontarla: montar la escena cuesta más que dejarla esperando. */
  hidden: boolean;
  /** Lo que se ve en la pantalla. */
  children: ReactNode;
};

/** `plain`: sin 3D (no hay gráfica o no puede con ello); la pantalla se ve igual, sobre la chapa lisa. */
type Mode = "loading" | "ready" | "plain";

/** La pletina, con su pantalla en el centro. */
export function Deck({ progress, running, theme, hidden, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const [deck, setDeck] = useState<Deck3D | null>(null);
  const [mode, setMode] = useState<Mode>("loading");
  // Cambia si Windows reinicia la gráfica (al suspender, al actualizar su controlador...).
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let scene: Deck3D | null = null;
    let alive = true;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.addEventListener("webglcontextlost", () => {
      if (alive) setGeneration((current) => current + 1);
    });
    container.prepend(canvas);
    const place = () => {
      if (!scene || !screen.current || !container.clientWidth) return;
      scene.resize(container.clientWidth, container.clientHeight);
      const rect = scene.screenRect();
      Object.assign(screen.current.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        clipPath: rect.clipPath,
      });
    };
    const observer = new ResizeObserver(place);

    // La letra se graba en el metal, así que tiene que haberse cargado antes.
    Promise.all([import("./Deck3D"), document.fonts.load("600 20px 'Hanken Grotesk Variable'")])
      .then(([module]) => {
        if (!alive) return;
        scene = new module.Deck3D(canvas);
        place();
        observer.observe(container);
        setDeck(scene);
        setMode("ready");
      })
      .catch((err) => {
        if (!alive) return;
        void warn(`Pletina sin 3D: ${err}`);
        screen.current?.removeAttribute("style");
        setMode("plain");
      });

    return () => {
      alive = false;
      observer.disconnect();
      scene?.dispose();
      canvas.remove();
      setDeck(null);
    };
  }, [generation]);

  useEffect(() => deck?.setTheme(theme), [deck, theme]);
  useEffect(() => deck?.setVisible(!hidden), [deck, hidden]);
  useEffect(() => deck?.setState({ progress, running }), [deck, progress, running]);

  return (
    <div ref={host} className={cx("deck", `deck-${mode}`)} hidden={hidden}>
      <div ref={screen} className="screen">
        {children}
      </div>
    </div>
  );
}
