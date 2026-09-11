import { EngineSetup } from "./components/EngineSetup";
import { useEngineStatus } from "./hooks/useEngineStatus";
import { retryEngineSetup } from "./lib/engine";

function App() {
  const engine = useEngineStatus();

  // En un arranque normal la comprobación dura milisegundos: no se muestra nada mientras tanto.
  if (!engine || engine.state === "checking") return null;

  if (engine.state !== "ready") {
    return <EngineSetup status={engine} onRetry={() => void retryEngineSetup()} />;
  }

  // Provisional: la interfaz de descarga llega en el paso 4.
  return (
    <main className="flex h-full flex-col items-center justify-center gap-3 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Descargador de YouTube</h1>
      <p className="text-lg text-emerald-400">El motor está listo.</p>
    </main>
  );
}

export default App;
