import { AppShell } from "./components/layout/AppShell";
import { DownloadScreen } from "./features/download/DownloadScreen";
import { retryEngineSetup } from "./features/engine/api";
import { EngineSetupScreen } from "./features/engine/EngineSetupScreen";
import { useEngineStatus } from "./features/engine/useEngineStatus";

function App() {
  const engine = useEngineStatus();

  let screen = null;
  // En un arranque normal la comprobación dura milisegundos: mientras, solo se ve el marco.
  if (engine && engine.state !== "checking") {
    // La pantalla de descarga solo se habilita con el motor listo.
    screen =
      engine.state === "ready" ? (
        <DownloadScreen />
      ) : (
        <EngineSetupScreen status={engine} onRetry={() => void retryEngineSetup()} />
      );
  }

  return <AppShell>{screen}</AppShell>;
}

export default App;
