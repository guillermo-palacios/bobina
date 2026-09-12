import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../../lib/cx";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  /** Texto para lectores de pantalla y para el globo de ayuda. */
  label: string;
  children: ReactNode;
};

/** Botón solo con icono (borrar, reproducir, abrir carpeta...). */
export function IconButton({ label, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "grid size-9 shrink-0 place-items-center rounded-xl text-zinc-400 transition-colors",
        "hover:bg-white/10 hover:text-zinc-100",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
