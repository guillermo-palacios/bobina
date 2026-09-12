import { Button } from "../../components/ui/Button";
import { AlertIcon, RefreshIcon } from "../../components/ui/icons";
import type { Task } from "./useDownload";
import { VideoSummary } from "./VideoSummary";

type Props = {
  task: Extract<Task, { status: "failed" }>;
  onRetry: () => void;
  onBack: () => void;
};

/** La descarga no se pudo hacer (ni tras actualizar el motor): mensaje claro y qué hacer. */
export function FailureView({ task, onRetry, onBack }: Props) {
  return (
    <div className="flex flex-col items-center gap-7 text-center">
      <div className="relative grid size-24 place-items-center">
        <div className="absolute inset-0 rounded-full bg-amber-400/20 blur-2xl" />
        <div className="animate-pop relative grid size-24 place-items-center rounded-full border-2 border-amber-400/70 bg-amber-500/10">
          <AlertIcon className="size-11 text-amber-300" />
        </div>
      </div>

      <div className="space-y-3">
        <h1 className="text-3xl font-extrabold tracking-tight">No se ha podido descargar</h1>
        <p role="alert" className="mx-auto max-w-lg text-lg text-zinc-300">
          {task.message}
        </p>
      </div>

      {task.details && (
        <div className="w-full">
          <VideoSummary details={task.details} format={task.request.format} />
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="primary" size="lg" icon={<RefreshIcon className="size-5" />} onClick={onRetry}>
          Volver a intentar
        </Button>
        <Button size="lg" onClick={onBack}>
          Volver
        </Button>
      </div>
    </div>
  );
}
