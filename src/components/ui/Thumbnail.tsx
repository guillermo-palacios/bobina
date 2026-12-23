import { useState, type SyntheticEvent } from "react";
import { cx } from "../../lib/cx";
import type { MediaFormat } from "../../lib/media";
import { MISSING_THUMBNAIL_WIDTH, thumbnailSources } from "../../lib/thumbnails";
import { MusicIcon, VideoIcon } from "./icons";

type Props = {
  src: string | null;
  size?: "small" | "large";
  /** Decide el icono de repuesto si no hay imagen. */
  format?: MediaFormat;
  className?: string;
};

/** Miniatura; si no carga (sin internet, otra web...), una versión más pequeña o un icono. */
export function Thumbnail({ src, size = "small", format = "video", className }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const source = thumbnailSources(src, size).find((candidate) => !failed.includes(candidate));
  if (!source) {
    return <span className={cx("thumbnail thumbnail-empty", className)}>{format === "audio" ? <MusicIcon /> : <VideoIcon />}</span>;
  }
  const discard = () => setFailed((list) => [...list, source]);
  const check = (event: SyntheticEvent<HTMLImageElement>) => {
    if (event.currentTarget.naturalWidth === MISSING_THUMBNAIL_WIDTH) discard();
  };
  return (
    <img
      key={source}
      className={cx("thumbnail", className)}
      src={source}
      alt=""
      loading={size === "small" ? "lazy" : "eager"}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={discard}
      onLoad={check}
    />
  );
}
