import { Thumbnail } from "../../components/ui/Thumbnail";
import { formatDuration } from "../../lib/format";
import type { MediaFormat, VideoDetails } from "./api";
import { FORMAT_LABEL } from "./stages";

type Props = {
  details: VideoDetails | null;
  format: MediaFormat;
  /** Título si no llegaron los datos del video (p. ej., el nombre del archivo). */
  fallbackTitle?: string;
};

/** Tarjeta con la miniatura y el título: confirma de un vistazo que es el video correcto. */
export function VideoSummary({ details, format, fallbackTitle }: Props) {
  const title = details?.title || fallbackTitle;
  const meta = [details?.uploader, formatDuration(details?.duration), FORMAT_LABEL[format]]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="glass flex items-center gap-5 rounded-3xl p-3 pr-5 text-left">
      <Thumbnail src={details?.thumbnail} kind={format} loading={!title} className="w-40 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1.5">
        {title ? (
          <>
            <p className="line-clamp-2 text-lg leading-snug font-semibold">{title}</p>
            <p className="truncate text-sm text-zinc-400">{meta}</p>
          </>
        ) : (
          <div aria-label="Buscando el video" className="space-y-2.5">
            <div className="h-4 w-4/5 animate-pulse rounded-full bg-white/10" />
            <div className="h-4 w-1/2 animate-pulse rounded-full bg-white/10" />
            <p className="pt-0.5 text-sm text-zinc-500">Buscando el video...</p>
          </div>
        )}
      </div>
    </div>
  );
}
