import type { ReactNode } from "react";
import type { DownloadStage } from "../lib/download";
import type { Task } from "../hooks/useDownload";
import { AlertIcon, CheckIcon } from "./icons";
import { ProgressBar } from "./ProgressBar";

type Props = {
  task: Task;
  onCancel: () => void;
  onReveal: (filePath: string) => void;
};

/** Progreso de la descarga en curso (solo mientras hay una) o el resultado de la última. */
export function TaskPanel({ task, onCancel, onReveal }: Props) {
  switch (task.status) {
    case "idle":
      return null;

    case "running": {
      const { text, percent } = describe(task.stage);
      return (
        <Panel>
          <div className="w-full space-y-3">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-lg font-medium">{text}</p>
              {percent !== null && (
                <span className="text-lg text-zinc-400 tabular-nums">{Math.floor(percent)} %</span>
              )}
            </div>
            <ProgressBar percent={percent} />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCancel}
                disabled={task.cancelling}
                className="rounded px-1 text-zinc-400 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-sky-400 enabled:hover:text-zinc-100 disabled:no-underline"
              >
                {task.cancelling ? "Cancelando..." : "Cancelar"}
              </button>
            </div>
          </div>
        </Panel>
      );
    }

    case "done":
      return (
        <Panel>
          <CheckIcon className="size-8 shrink-0 text-emerald-400" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-medium text-emerald-300">¡Listo! Ya está guardado.</p>
            <p className="truncate text-zinc-400" title={task.filePath}>
              {fileName(task.filePath)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onReveal(task.filePath)}
            className="shrink-0 rounded-lg bg-zinc-800 px-4 py-2 font-medium text-zinc-100 transition-colors hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            Abrir carpeta
          </button>
        </Panel>
      );

    case "failed":
      return (
        <Panel>
          <AlertIcon className="size-8 shrink-0 text-amber-400" />
          <p className="text-lg text-amber-200">{task.message}</p>
        </Panel>
      );

    case "cancelled":
      return (
        <Panel>
          <p className="text-lg text-zinc-400">Descarga cancelada.</p>
        </Panel>
      );
  }
}

function describe(stage: DownloadStage): { text: string; percent: number | null } {
  switch (stage.stage) {
    case "starting":
      return { text: "Conectando con YouTube...", percent: null };
    case "downloading":
      return { text: "Descargando...", percent: stage.percent };
    case "merging":
      return { text: "Uniendo video y audio...", percent: null };
    case "extractingAudio":
      return { text: "Procesando audio...", percent: null };
    case "updating":
      return { text: "Actualizando motor para sortear bloqueos de YouTube...", percent: null };
  }
}

const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

function Panel({ children }: { children: ReactNode }) {
  return (
    <section
      aria-live="polite"
      className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5"
    >
      {children}
    </section>
  );
}
