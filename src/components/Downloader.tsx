import { useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useDestination } from "../hooks/useDestination";
import { useDownload } from "../hooks/useDownload";
import type { MediaFormat } from "../lib/download";
import { ActionButton } from "./ActionButton";
import { FolderField } from "./FolderField";
import { DownloadIcon, MusicIcon, VideoIcon } from "./icons";
import { TaskPanel } from "./TaskPanel";
import { UrlField } from "./UrlField";

/** Pantalla principal: enlace, carpeta de destino, los dos botones y el progreso. */
export function Downloader() {
  const [url, setUrl] = useState("");
  const { folder, chooseFolder } = useDestination();
  const { task, start, cancel, dismiss } = useDownload();

  const busy = task.status === "running";
  const canDownload = !busy && folder !== null && url.trim() !== "";

  const changeUrl = (value: string) => {
    setUrl(value);
    dismiss();
  };

  const download = async (format: MediaFormat) => {
    if (!folder) return;
    // Tras una descarga correcta el campo queda vacío, listo para el siguiente enlace.
    if (await start(url, folder.path, format)) setUrl("");
  };

  const reveal = (filePath: string) => {
    revealItemInDir(filePath).catch((err) => logError(`No se pudo abrir la carpeta: ${err}`));
  };

  return (
    <main className="mx-auto flex min-h-full max-w-2xl flex-col gap-6 px-8 py-8">
      <header className="flex items-center gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-sky-600/15 text-sky-400">
          <DownloadIcon className="size-7" />
        </div>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Descargador de YouTube</h1>
          <p className="text-zinc-400">Pega el enlace de un video y elige qué quieres guardar.</p>
        </div>
      </header>

      <UrlField value={url} onChange={changeUrl} disabled={busy} />
      <FolderField folder={folder} onChoose={chooseFolder} disabled={busy} />

      <div className="grid grid-cols-2 gap-4">
        <ActionButton
          icon={<VideoIcon className="size-7" />}
          label="Descargar Video (MP4)"
          tone="sky"
          disabled={!canDownload}
          onClick={() => void download("video")}
        />
        <ActionButton
          icon={<MusicIcon className="size-7" />}
          label="Descargar Audio (MP3)"
          tone="violet"
          disabled={!canDownload}
          onClick={() => void download("audio")}
        />
      </div>

      <TaskPanel task={task} onCancel={cancel} onReveal={reveal} />
    </main>
  );
}
