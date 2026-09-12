import { useState } from "react";
import { cx } from "../../lib/cx";
import { MusicIcon, VideoIcon } from "./icons";

type Props = {
  src: string | null | undefined;
  /** Decide el icono de repuesto si no hay imagen. */
  kind: "video" | "audio";
  /** Mientras se buscan los datos del video. */
  loading?: boolean;
  className?: string;
};

/** Miniatura 16:9; si falta o no carga (sin internet, otra web...), un repuesto con la marca. */
export function Thumbnail({ src, kind, loading = false, className }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;
  const FallbackIcon = kind === "audio" ? MusicIcon : VideoIcon;

  return (
    <div className={cx("relative aspect-video overflow-hidden rounded-xl bg-ink-800", className)}>
      {showImage ? (
        <img
          src={src ?? undefined}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src ?? null)}
          className="size-full object-cover"
        />
      ) : (
        <div
          className={cx(
            "grid size-full place-items-center bg-linear-to-br from-sky-500/25 to-violet-600/25",
            loading && "animate-pulse",
          )}
        >
          <FallbackIcon className="size-1/3 text-white/50" />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-white/10 ring-inset" />
    </div>
  );
}
