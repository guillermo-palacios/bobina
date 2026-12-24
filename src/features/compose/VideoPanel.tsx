import { Button } from "../../components/ui/Button";
import { ChevronIcon } from "../../components/ui/icons";
import { SaveButtons } from "../../components/ui/SaveButtons";
import { formatClock, formatDuration } from "../../lib/format";
import type { MediaFormat } from "../../lib/media";
import type { FolderInfo } from "../settings/useDestination";
import { QualityMenu } from "./QualityMenu";
import type { VideoStep } from "./useCompose";

type Props = {
  step: VideoStep;
  folder: FolderInfo | null;
  onChange: (step: VideoStep) => void;
  onChooseFolder: () => void;
  onSave: (format: MediaFormat) => void;
  onReset: () => void;
};

/** El vídeo encontrado: guardar es un clic; lo demás ya viene elegido. */
export function VideoPanel({ step, folder, onChange, onChooseFolder, onSave, onReset }: Props) {
  const { video, checking, quality, clip } = step;
  const about = [video.uploader, formatDuration(video.duration)].filter(Boolean).join(" · ");
  return (
    <div className="panel">
      <div className="row spread">
        <div>
          <h1 className="video-title">{video.title}</h1>
          {about && <p className="soft one-line">{about}</p>}
        </div>
        <Button variant="link" onClick={onReset}>
          Cambiar enlace
        </Button>
      </div>
      <SaveButtons
        autoFocus
        video={{ title: "Guardar vídeo", detail: "Imagen y sonido, en MP4" }}
        audio={{ title: "Guardar audio", detail: "Solo el sonido, en MP3" }}
        onSave={onSave}
      />
      <div className="options">
        <QualityMenu value={quality} onChange={(value) => onChange({ ...step, quality: value })} />
        {(checking || (video.duration !== null && video.duration >= 2)) && (
          <button type="button" className="option" disabled={checking} onClick={() => onChange({ ...step, trimming: true })}>
            <span className="soft">Fragmento</span> <b>{clip ? `${formatClock(clip.start)} – ${formatClock(clip.end)}` : "Completo"}</b>
            <ChevronIcon />
          </button>
        )}
        <button type="button" className="option" onClick={onChooseFolder} title={folder?.path}>
          <span className="soft">Carpeta</span> <b className="one-line">{folder?.label ?? "…"}</b>
          <ChevronIcon />
        </button>
      </div>
    </div>
  );
}
