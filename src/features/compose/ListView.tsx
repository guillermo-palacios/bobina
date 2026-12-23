import { Button } from "../../components/ui/Button";
import { SaveButtons } from "../../components/ui/SaveButtons";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { formatDuration, plural } from "../../lib/format";
import type { MediaFormat } from "../../lib/media";
import type { ListStep } from "./useCompose";

type Props = {
  step: ListStep;
  onChange: (step: ListStep) => void;
  onSave: (format: MediaFormat) => void;
  onReset: () => void;
};

/** Una lista de reproducción: todo marcado, y se quita lo que no se quiera. */
export function ListView({ step, onChange, onSave, onReset }: Props) {
  const { title, uploader, videos, chosen } = step;
  const all = chosen.size === videos.length;
  const toggle = (index: number) => {
    const next = new Set(chosen);
    if (!next.delete(index)) next.add(index);
    onChange({ ...step, chosen: next });
  };

  return (
    <>
      <div className="page">
        <div className="row spread">
          <div>
            <h1 className="video-title">{title}</h1>
            <p className="soft">{[uploader, `Lista de ${plural(videos.length, "vídeo", "vídeos")}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="row">
            <Button variant="link" onClick={() => onChange({ ...step, chosen: new Set(all ? [] : videos.keys()) })}>
              {all ? "Desmarcar todos" : "Marcar todos"}
            </Button>
            <Button variant="link" onClick={onReset}>
              Cambiar enlace
            </Button>
          </div>
        </div>
        <ul className="rows">
          {videos.map((video, index) => (
            <li key={index}>
              <label>
                <input type="checkbox" checked={chosen.has(index)} onChange={() => toggle(index)} />
                <Thumbnail src={video.thumbnail} />
                <b className="one-line grow">{video.title}</b>
                <span className="soft">{formatDuration(video.duration)}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div className="page-actions">
        {chosen.size > 0 ? (
          <SaveButtons
            video={{ title: `Guardar ${plural(chosen.size, "vídeo", "vídeos")}`, detail: "En MP4" }}
            audio={{ title: `Guardar ${plural(chosen.size, "canción", "canciones")}`, detail: "En MP3" }}
            onSave={onSave}
          />
        ) : (
          <p className="soft">Marca al menos un vídeo para guardarlo.</p>
        )}
      </div>
    </>
  );
}
