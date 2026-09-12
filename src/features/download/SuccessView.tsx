import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { ArrowRightIcon, FolderIcon, PlayIcon } from "../../components/ui/icons";
import { describeOpenError, openMedia, revealInFolder } from "../../lib/files";
import { fileName } from "../../lib/format";
import type { Task } from "./useDownload";
import { VideoSummary } from "./VideoSummary";

type Props = {
  task: Extract<Task, { status: "done" }>;
  folderLabel: string | undefined;
  onNew: () => void;
};

/** Descarga terminada: celebración discreta y acceso directo al archivo. */
export function SuccessView({ task, folderLabel, onNew }: Props) {
  const { request, result } = task;
  const [problem, setProblem] = useState<string | null>(null);

  const attempt = (action: (path: string) => Promise<void>) => () => {
    setProblem(null);
    action(result.filePath).catch((err) => setProblem(describeOpenError(err)));
  };

  return (
    <div className="flex flex-col items-center gap-7 text-center">
      <SuccessBadge />
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight">¡Listo! Ya lo tienes</h1>
        <p className="text-zinc-400">
          Se ha guardado en <span className="font-semibold text-zinc-200">{folderLabel ?? "tu carpeta"}</span>.
        </p>
      </div>

      <div className="w-full">
        <VideoSummary details={result.details} format={request.format} fallbackTitle={fileName(result.filePath)} />
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="primary" size="lg" icon={<PlayIcon className="size-5" />} onClick={attempt(openMedia)}>
          {request.format === "audio" ? "Escuchar" : "Ver video"}
        </Button>
        <Button size="lg" icon={<FolderIcon className="size-5" />} onClick={attempt(revealInFolder)}>
          Mostrar en carpeta
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-amber-300">
          {problem}
        </p>
      )}

      <Button variant="ghost" onClick={onNew}>
        Descargar otro
        <ArrowRightIcon className="size-4" />
      </Button>
    </div>
  );
}

/** Marca de verificación que se dibuja sola, con un halo verde. */
function SuccessBadge() {
  return (
    <div className="relative grid size-24 place-items-center">
      <div className="absolute inset-0 rounded-full bg-emerald-400/25 blur-2xl" />
      <svg viewBox="0 0 52 52" className="animate-pop relative size-24" aria-hidden="true">
        <circle cx="26" cy="26" r="24" className="fill-emerald-500/15 stroke-emerald-400" strokeWidth="2" />
        <path
          d="M15.5 27l7 7 14-15"
          fill="none"
          className="animate-draw stroke-emerald-300"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1}
        />
      </svg>
    </div>
  );
}
