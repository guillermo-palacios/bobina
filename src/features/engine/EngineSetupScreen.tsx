import { APP_NAME } from "../../brand";
import { Logo } from "../../components/brand/Logo";
import { Button } from "../../components/ui/Button";
import { AlertIcon, RefreshIcon } from "../../components/ui/icons";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { formatMegabytes } from "../../lib/format";
import type { EngineStatus } from "./api";

type Props = {
  status: Extract<EngineStatus, { state: "installing" | "failed" }>;
  onRetry: () => void;
};

/** Primera ejecución: se descarga el motor antes de habilitar la app (o falló y se puede reintentar). */
export function EngineSetupScreen({ status, onRetry }: Props) {
  return (
    <div className="animate-enter flex flex-col items-center gap-9 text-center">
      <GlowingLogo />
      {status.state === "failed" ? <SetupFailed message={status.message} onRetry={onRetry} /> : <SetupProgress status={status} />}
    </div>
  );
}

function GlowingLogo() {
  return (
    <div className="relative">
      <div className="animate-glow absolute -inset-4 rounded-[2.5rem] bg-linear-to-br from-sky-500 to-violet-600 blur-2xl" />
      <Logo className="relative size-24 drop-shadow-2xl" />
    </div>
  );
}

function SetupProgress({ status }: { status: Extract<EngineStatus, { state: "installing" }> }) {
  const { phase, downloadedBytes, totalBytes } = status;
  const downloading = phase === "downloading";
  const percent = downloading && totalBytes ? (downloadedBytes / totalBytes) * 100 : null;

  let detail = "Preparando los últimos detalles...";
  if (downloading) {
    detail = totalBytes ? `${formatMegabytes(downloadedBytes)} de ${formatMegabytes(totalBytes)}` : "Conectando...";
  }

  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight">Preparando {APP_NAME}</h1>
        <p className="text-lg text-zinc-400">Configurando el motor por primera vez...</p>
      </div>
      <div className="w-full max-w-md space-y-3">
        <ProgressBar percent={percent} label="Configuración del motor" />
        <div className="flex justify-between text-sm text-zinc-400 tabular-nums">
          <span>{detail}</span>
          {percent !== null && <span>{Math.floor(percent)} %</span>}
        </div>
      </div>
      <p className="max-w-sm text-sm text-zinc-500">
        Solo ocurre esta vez. A partir de ahora, {APP_NAME} se abrirá al instante.
      </p>
    </>
  );
}

function SetupFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <div className="space-y-3">
        <h1 className="flex items-center justify-center gap-2 text-3xl font-extrabold tracking-tight">
          <AlertIcon className="size-8 text-amber-400" />
          No se pudo preparar {APP_NAME}
        </h1>
        <p className="mx-auto max-w-md text-lg text-zinc-400">{message}</p>
      </div>
      <Button variant="primary" size="lg" icon={<RefreshIcon className="size-5" />} onClick={onRetry}>
        Reintentar
      </Button>
    </>
  );
}
