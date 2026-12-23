import type { MediaFormat } from "../../lib/media";
import { MusicIcon, VideoIcon } from "./icons";

type Choice = { title: string; detail: string };
type Props = { video: Choice; audio: Choice; autoFocus?: boolean; onSave: (format: MediaFormat) => void };

/** Las dos teclas grandes: el paso que decide qué se guarda. */
export function SaveButtons({ video, audio, autoFocus, onSave }: Props) {
  return (
    <div className="save-buttons">
      <button type="button" className="save" autoFocus={autoFocus} onClick={() => onSave("video")}>
        <VideoIcon />
        <span>
          <b>{video.title}</b>
          <small>{video.detail}</small>
        </span>
      </button>
      <button type="button" className="save" onClick={() => onSave("audio")}>
        <MusicIcon />
        <span>
          <b>{audio.title}</b>
          <small>{audio.detail}</small>
        </span>
      </button>
    </div>
  );
}
