import { useState, type ReactNode } from "react";
import { fileName } from "../../lib/format";
import { RecentDownloads } from "../recent/RecentDownloads";
import { useRecentDownloads } from "../recent/useRecentDownloads";
import { ComposeView } from "./ComposeView";
import { FailureView } from "./FailureView";
import { ProgressView } from "./ProgressView";
import { SuccessView } from "./SuccessView";
import { useClipboardLink } from "./useClipboardLink";
import { useDestination } from "./useDestination";
import { useDownload, type DownloadRequest } from "./useDownload";

/** Flujo completo de una descarga: formulario → progreso → resultado. */
export function DownloadScreen() {
  const [link, setLink] = useState("");
  const { folder, chooseFolder } = useDestination();
  const recents = useRecentDownloads();
  const { task, start, cancel, reset } = useDownload({
    onSaved: (request, result) => {
      setLink("");
      recents.add({
        title: result.details?.title || fileName(result.filePath),
        filePath: result.filePath,
        format: request.format,
        thumbnail: result.details?.thumbnail ?? null,
      });
    },
  });

  const composing = task.status === "idle" || task.status === "cancelled";
  // Aquí y no en el campo del enlace: este componente no se desmonta entre descargas.
  const clipboard = useClipboardLink(composing && link.trim() === "");

  const download = (request: DownloadRequest) => {
    if (!folder) return;
    clipboard.dismiss(request.url); // ya usado: no volver a ofrecerlo al terminar
    void start(request, folder.path);
  };

  const changeLink = (value: string) => {
    setLink(value);
    // Al empezar con otro enlace, el aviso de la descarga cancelada ya no viene a cuento.
    if (task.status === "cancelled") reset();
  };

  let view: ReactNode;
  switch (task.status) {
    case "running":
      view = <ProgressView task={task} onCancel={cancel} />;
      break;
    case "done":
      view = <SuccessView task={task} folderLabel={folder?.label} onNew={reset} />;
      break;
    case "failed":
      view = <FailureView task={task} onRetry={() => download(task.request)} onBack={reset} />;
      break;
    default:
      view = (
        <ComposeView
          link={link}
          onLinkChange={changeLink}
          suggestion={clipboard.suggestion}
          onDismissSuggestion={() => clipboard.dismiss()}
          folder={folder}
          onChooseFolder={() => void chooseFolder()}
          onDownload={(format) => download({ url: link, format })}
          notice={task.status === "cancelled" ? "Has cancelado la descarga." : null}
        >
          <RecentDownloads items={recents.items} onRemove={recents.remove} />
        </ComposeView>
      );
  }

  // Cada pantalla entra con una animación; el formulario es la misma pantalla con o sin aviso.
  const screen = composing ? "compose" : task.status;
  return (
    <div key={screen} className="animate-enter">
      {view}
    </div>
  );
}
