import { Button } from "../../components/ui/Button";
import { SparklesIcon } from "../../components/ui/icons";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { describeStage, STEPS } from "./stages";
import { Stepper } from "./Stepper";
import type { Task } from "./useDownload";
import { VideoSummary } from "./VideoSummary";

type Props = {
  task: Extract<Task, { status: "running" }>;
  onCancel: () => void;
};

/** Descarga en curso: qué se descarga, en qué paso va, cuánto falta y la opción de cancelar. */
export function ProgressView({ task, onCancel }: Props) {
  const { request, stage, details, cancelling } = task;
  const view = describeStage(stage);

  return (
    <div className="flex flex-col gap-5">
      <VideoSummary details={details} format={request.format} />

      <section aria-live="polite" className="glass space-y-6 rounded-3xl p-6">
        <Stepper steps={STEPS[request.format]} current={view.step} />
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-2 text-lg font-semibold">
              {stage.stage === "updating" && <SparklesIcon className="size-5 shrink-0 text-violet-300" />}
              {view.label}
            </p>
            {/* Espacio reservado aunque no haya pista, para que nada salte */}
            <p className="min-h-5 text-sm text-zinc-400">{view.hint}</p>
          </div>
          {view.percent !== null && (
            <p className="text-gradient-brand shrink-0 text-5xl leading-none font-extrabold tabular-nums">
              {Math.floor(view.percent)}
              <span className="text-2xl font-bold">%</span>
            </p>
          )}
        </div>
        <ProgressBar percent={view.percent} label={view.label} />
      </section>

      <div className="flex justify-center">
        <Button variant="ghost" onClick={onCancel} disabled={cancelling}>
          {cancelling ? "Cancelando..." : "Cancelar descarga"}
        </Button>
      </div>
    </div>
  );
}
