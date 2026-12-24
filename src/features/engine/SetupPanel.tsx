import { Button } from "../../components/ui/Button";
import { ProgressScreen } from "../queue/DeckScreen";
import { formatMegabytes } from "../../lib/format";
import { retryEngineSetup, type EngineStatus } from "./api";

type Installing = Extract<EngineStatus, { state: "installing" }>;
export type SettingUp = Extract<EngineStatus, { state: "installing" | "failed" }>;

export const setupPercent = (status: Installing) =>
  status.phase === "preparing" ? 100 : status.totalBytes ? Math.floor((status.downloadedBytes / status.totalBytes) * 100) : null;

/** Primera vez: se descargan los componentes antes de poder usar la app. */
export function SetupPanel({ status }: { status: SettingUp }) {
  if (status.state === "failed") {
    return (
      <div className="panel" role="alert">
        <h1>No se ha podido preparar Bobina</h1>
        <p className="soft">{status.message}</p>
        <div>
          <Button variant="solid" onClick={() => void retryEngineSetup()}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }
  if (!status.firstTime) {
    return (
      <div className="panel">
        <h1>Poniendo Bobina al día</h1>
        <p className="soft prose">Se está descargando una pieza nueva. Es cosa de un momento.</p>
      </div>
    );
  }
  return (
    <div className="panel">
      <h1>Preparando Bobina por primera vez</h1>
      <p className="soft prose">
        Se están descargando los componentes que necesita para funcionar. Solo ocurre una vez: a partir de ahora se abrirá al momento.
      </p>
    </div>
  );
}

export function SetupScreen({ status }: { status: SettingUp }) {
  if (status.state === "failed") {
    return (
      <div className="layer layer-center">
        <p className="screen-title">En pausa</p>
        <p className="screen-text">Falta terminar la preparación</p>
      </div>
    );
  }
  let detail = "Últimos detalles";
  if (status.phase === "downloading") {
    detail = status.totalBytes ? `${formatMegabytes(status.downloadedBytes)} de ${formatMegabytes(status.totalBytes)}` : "Conectando";
  }
  return <ProgressScreen title="Descargando componentes" percent={setupPercent(status)} detail={detail} />;
}
