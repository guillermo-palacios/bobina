import type { ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error as logError } from "@tauri-apps/plugin-log";
import { APP_NAME } from "../../brand";
import { cx } from "../../lib/cx";
import { Logo } from "../brand/Logo";
import { MinusIcon, XIcon } from "../ui/icons";

/**
 * Barra de título propia (la ventana no usa la de Windows): integra la marca en el diseño oscuro.
 * Toda la barra sirve para arrastrar la ventana, como la de Windows.
 */
export function TitleBar() {
  const run = (action: () => Promise<void>) => () => {
    action().catch((err) => logError(`Acción de ventana fallida: ${err}`));
  };

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.06] bg-ink-950/40 pl-4 backdrop-blur-md"
    >
      <div className="pointer-events-none flex items-center gap-2.5">
        <Logo className="size-5" />
        <span className="text-sm font-bold tracking-tight">{APP_NAME}</span>
      </div>
      <div className="flex h-full">
        <WindowButton label="Minimizar" onClick={run(() => getCurrentWindow().minimize())}>
          <MinusIcon className="size-4" />
        </WindowButton>
        <WindowButton label="Cerrar" danger onClick={run(() => getCurrentWindow().close())}>
          <XIcon className="size-4" />
        </WindowButton>
      </div>
    </header>
  );
}

type WindowButtonProps = {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
};

/** Botones con el tamaño y los colores de los de Windows 11 (cerrar se pone rojo). */
function WindowButton({ label, danger = false, onClick, children }: WindowButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "grid h-full w-12 place-items-center text-zinc-400 transition-colors focus-visible:bg-white/10 focus-visible:outline-none",
        danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-white/10 hover:text-zinc-100",
      )}
    >
      {children}
    </button>
  );
}
