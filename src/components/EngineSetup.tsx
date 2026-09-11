import type { ReactNode } from "react";
import type { EngineStatus } from "../lib/engine";
import { ProgressBar } from "./ProgressBar";

type Props = {
  status: Extract<EngineStatus, { state: "installing" | "failed" }>;
  onRetry: () => void;
};

const toMb = (bytes: number) => Math.round(bytes / (1024 * 1024));

/** Pantalla de la primera ejecución, mientras se descarga el motor (o si ha fallado). */
export function EngineSetup({ status, onRetry }: Props) {
  if (status.state === "failed") {
    return (
      <Screen>
        <h1 className="text-2xl font-semibold">No se pudo preparar el programa</h1>
        <p className="max-w-md text-center text-lg text-zinc-400">{status.message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl bg-sky-600 px-8 py-3 text-lg font-medium text-white transition-colors hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          Reintentar
        </button>
      </Screen>
    );
  }

  const { phase, downloadedBytes, totalBytes } = status;
  const downloading = phase === "downloading";
  const percent = downloading && totalBytes ? (downloadedBytes / totalBytes) * 100 : null;

  let detail = "Preparando los últimos detalles...";
  if (downloading) {
    detail = totalBytes ? `${toMb(downloadedBytes)} MB de ${toMb(totalBytes)} MB` : "Conectando...";
  }

  return (
    <Screen>
      <h1 className="text-2xl font-semibold">Configurando el motor por primera vez...</h1>
      <p className="text-lg text-zinc-400">Solo ocurre una vez. Puede tardar unos minutos.</p>
      <div className="w-full max-w-md space-y-3 pt-2">
        <ProgressBar percent={percent} />
        <p className="text-center text-zinc-400 tabular-nums">{detail}</p>
      </div>
    </Screen>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return <main className="flex h-full flex-col items-center justify-center gap-4 p-10">{children}</main>;
}
