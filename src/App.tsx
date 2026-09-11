import { Downloader } from "./components/Downloader";
import { EngineSetup } from "./components/EngineSetup";
import { useEngineStatus } from "./hooks/useEngineStatus";
import { retryEngineSetup } from "./lib/engine";

function App() {
  const engine = useEngineStatus();

  // En un arranque normal la comprobación dura milisegundos: no se muestra nada mientras tanto.
  if (!engine || engine.state === "checking") return null;

  // La interfaz de descarga solo se habilita con el motor listo.
  if (engine.state !== "ready") {
    return <EngineSetup status={engine} onRetry={() => void retryEngineSetup()} />;
  }

  return <Downloader />;
}

export default App;
