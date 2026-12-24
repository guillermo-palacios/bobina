import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error as logError } from "@tauri-apps/plugin-log";
import { Logo } from "../ui/icons";

const run = (action: Promise<void>) => void action.catch((err) => logError(`Acción de ventana fallida: ${err}`));

/** Barra de título propia: se arrastra y se maximiza con doble clic, como cualquier otra. */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const window = getCurrentWindow();
    const update = () => void window.isMaximized().then(setMaximized);
    update();
    const unlisten = window.onResized(update);
    return () => void unlisten.then((stop) => stop());
  }, []);

  return (
    <header className="title-bar" data-tauri-drag-region>
      <Logo className="title-logo" />
      <WindowButton label="Minimizar" path="M0 5.5h10" onClick={() => run(getCurrentWindow().minimize())} />
      <WindowButton
        label={maximized ? "Restaurar" : "Maximizar"}
        path={maximized ? "M2.5 2.5v-2h7v7h-2M.5 2.5h7v7h-7z" : "M.5.5h9v9h-9z"}
        onClick={() => run(getCurrentWindow().toggleMaximize())}
      />
      <WindowButton label="Cerrar" path="M0 0l10 10M10 0L0 10" onClick={() => run(getCurrentWindow().close())} />
    </header>
  );
}

function WindowButton({ label, path, onClick }: { label: string; path: string; onClick: () => void }) {
  return (
    <button type="button" className="window-button" aria-label={label} title={label} tabIndex={-1} onClick={onClick}>
      <svg viewBox="0 0 10 10" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}
