import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { formatClock, parseClock } from "../../lib/format";
import type { Clip } from "../../lib/media";
import { moveEdge, orWhole } from "./clip";
import type { VideoStep } from "./useCompose";

type Props = { step: VideoStep; onDone: (clip: Clip | null) => void };

/** Elegir un trozo: arrastrando los extremos o escribiendo los minutos. */
export function TrimPanel({ step, onDone }: Props) {
  const duration = Math.floor(step.video.duration ?? 0);
  const [clip, setClip] = useState<Clip>(step.clip ?? { start: 0, end: duration });
  const move = (edge: keyof Clip) => (seconds: number) => setClip((current) => moveEdge(current, edge, seconds, duration));
  const left = `${(clip.start / duration) * 100}%`;
  const right = `${100 - (clip.end / duration) * 100}%`;

  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(orWhole(clip, duration));
      }}
    >
      <div className="row spread">
        <h1>Elige el fragmento</h1>
        <p>
          <span className="soft">Dura</span> <b>{formatClock(clip.end - clip.start)}</b>
        </p>
      </div>
      <div className="strip">
        <div className="frames" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <Thumbnail key={i} src={step.video.thumbnail} />
          ))}
        </div>
        <div className="cut" style={{ left: 0, width: left }} />
        <div className="cut" style={{ right: 0, width: right }} />
        <div className="kept" style={{ left, right }} />
        {(["start", "end"] as const).map((edge) => (
          <input
            key={edge}
            type="range"
            aria-label={edge === "start" ? "Principio" : "Final"}
            aria-valuetext={formatClock(clip[edge])}
            min={0}
            max={duration}
            value={clip[edge]}
            onChange={(event) => move(edge)(event.target.valueAsNumber)}
          />
        ))}
      </div>
      <div className="row spread">
        <ClockField label="Desde" seconds={clip.start} onChange={move("start")} />
        <ClockField label="Hasta" seconds={clip.end} onChange={move("end")} />
      </div>
      <div className="row">
        <Button type="submit" variant="solid">
          Usar este fragmento
        </Button>
        <Button variant="link" onClick={() => onDone(null)}>
          Guardarlo completo
        </Button>
      </div>
    </form>
  );
}

/** Un momento del vídeo que se puede escribir: `1:23`. Lo que no se entienda, se descarta. */
function ClockField({ label, seconds, onChange }: { label: string; seconds: number; onChange: (seconds: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const typed = draft === null ? null : parseClock(draft);
    if (typed !== null) onChange(typed);
    setDraft(null);
  };
  return (
    <label className="clock">
      <span className="soft">{label}</span>
      <input
        value={draft ?? formatClock(seconds)}
        inputMode="numeric"
        autoComplete="off"
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || draft === null) return;
          event.preventDefault(); // el primer Intro confirma el número; el siguiente, el fragmento
          commit();
        }}
      />
    </label>
  );
}
