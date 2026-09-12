import { useState } from "react";
import { IconButton } from "../../components/ui/IconButton";
import { FolderIcon, PlayIcon } from "../../components/ui/icons";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { describeOpenError, isMissingFile, openMedia, revealInFolder } from "../../lib/files";
import { formatRelativeTime } from "../../lib/format";
import { FORMAT_LABEL } from "../download/stages";
import type { RecentDownload } from "./recents";

/** Cuántas se ven en la pantalla principal (el resto se conserva por si se borran estas). */
const VISIBLE = 3;

type Props = {
  items: readonly RecentDownload[];
  onRemove: (id: string) => void;
};

/** Últimas descargas, para volver a ellas sin buscar en las carpetas. */
export function RecentDownloads({ items, onRemove }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  if (items.length === 0) return null;

  // Si el archivo ya no existe, la entrada no sirve: se quita de la lista y se explica por qué.
  const forget = (item: RecentDownload) => {
    onRemove(item.id);
    setNotice(describeOpenError("missing"));
  };

  const play = (item: RecentDownload) => () => {
    setNotice(null);
    openMedia(item.filePath).catch((err) => (isMissingFile(err) ? forget(item) : setNotice(describeOpenError(err))));
  };

  // El Explorador solo falla al mostrar un archivo cuando este ya no existe.
  const reveal = (item: RecentDownload) => () => {
    setNotice(null);
    revealInFolder(item.filePath).catch(() => forget(item));
  };

  return (
    <section aria-labelledby="recent-title" className="space-y-3 pt-2">
      <h2 id="recent-title" className="px-1 text-xs font-bold tracking-[0.14em] text-zinc-500 uppercase">
        Descargas recientes
      </h2>
      {notice && (
        <p role="status" className="px-1 text-sm text-amber-300">
          {notice}
        </p>
      )}
      <ul className="space-y-2">
        {items.slice(0, VISIBLE).map((item) => (
          <li
            key={item.id}
            className="group flex items-center gap-3 rounded-2xl border border-transparent p-1.5 pr-2 transition-colors hover:border-white/[0.06] hover:bg-white/[0.03]"
          >
            <Thumbnail src={item.thumbnail} kind={item.format} className="w-20 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{item.title}</p>
              <p className="text-xs text-zinc-500">
                {FORMAT_LABEL[item.format]} · {formatRelativeTime(item.savedAt)}
              </p>
            </div>
            <IconButton label={`Reproducir «${item.title}»`} onClick={play(item)}>
              <PlayIcon className="size-4" />
            </IconButton>
            <IconButton label={`Mostrar «${item.title}» en su carpeta`} onClick={reveal(item)}>
              <FolderIcon className="size-4" />
            </IconButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
