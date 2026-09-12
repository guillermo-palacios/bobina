import type { ReactNode } from "react";
import { InfoIcon } from "../../components/ui/icons";
import { parseLink } from "../../lib/links";
import type { FolderInfo, MediaFormat } from "./api";
import { DestinationRow } from "./DestinationRow";
import { FormatPicker } from "./FormatPicker";
import { LinkField } from "./LinkField";

type Props = {
  link: string;
  onLinkChange: (value: string) => void;
  /** Enlace copiado que se ofrece para no tener que pegarlo. */
  suggestion: string | null;
  onDismissSuggestion: () => void;
  folder: FolderInfo | null;
  onChooseFolder: () => void;
  onDownload: (format: MediaFormat) => void;
  /** Aviso breve sobre lo último que pasó (p. ej., una descarga cancelada). */
  notice: string | null;
  /** Contenido extra al final (las descargas recientes). */
  children?: ReactNode;
};

/** Pantalla principal: pegar el enlace, elegir el formato y (si hace falta) la carpeta. */
export function ComposeView({
  link,
  onLinkChange,
  suggestion,
  onDismissSuggestion,
  folder,
  onChooseFolder,
  onDownload,
  notice,
  children,
}: Props) {
  const ready = parseLink(link) !== null && folder !== null;

  return (
    <div className="flex flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight">
          Tus videos y canciones, <span className="text-gradient-brand">en un clic</span>
        </h1>
        <p className="text-zinc-400">Pega un enlace de YouTube y elige cómo quieres guardarlo.</p>
      </header>

      {notice && (
        <p role="status" className="animate-enter flex items-center gap-2 text-sm text-zinc-400">
          <InfoIcon className="size-4 shrink-0" />
          {notice}
        </p>
      )}

      <LinkField
        value={link}
        onChange={onLinkChange}
        suggestion={suggestion}
        onDismissSuggestion={onDismissSuggestion}
      />
      <FormatPicker disabled={!ready} onPick={onDownload} />
      <DestinationRow folder={folder} onChoose={onChooseFolder} />
      {children}
    </div>
  );
}
