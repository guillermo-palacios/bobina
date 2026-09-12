import { Fragment } from "react";
import { CheckIcon } from "../../components/ui/icons";
import { cx } from "../../lib/cx";

type Props = {
  steps: readonly string[];
  /** Índice del paso en curso; los anteriores se muestran como hechos. */
  current: number;
};

/** Pasos de la descarga (Conectar → Descargar → Unir/Convertir → Listo). */
export function Stepper({ steps, current }: Props) {
  return (
    <ol className="flex items-center" aria-label="Pasos de la descarga">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <Fragment key={step}>
            <li className="flex shrink-0 items-center gap-2" aria-current={active ? "step" : undefined}>
              <span
                className={cx(
                  "grid size-7 place-items-center rounded-full text-xs font-bold transition-all duration-500",
                  done && "bg-linear-to-br from-sky-500 to-violet-600 text-white",
                  active && "bg-white text-ink-950 shadow-[0_0_0_4px_rgb(139_92_246/0.3)]",
                  !done && !active && "border border-white/15 text-zinc-500",
                )}
              >
                {done ? <CheckIcon className="size-4" /> : index + 1}
              </span>
              <span className={cx("text-sm font-medium", done || active ? "text-zinc-100" : "text-zinc-500")}>
                {step}
              </span>
            </li>
            {index < steps.length - 1 && (
              <li aria-hidden="true" className="mx-3 h-px flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cx(
                    "h-full bg-linear-to-r from-sky-500 to-violet-500 transition-[width] duration-700",
                    done ? "w-full" : "w-0",
                  )}
                />
              </li>
            )}
          </Fragment>
        );
      })}
    </ol>
  );
}
