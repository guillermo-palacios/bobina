import type { ReactNode } from "react";
import { CloseIcon, PlayIcon } from "../../components/ui/icons";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { useFileActions } from "../../lib/useFileActions";
import type { VideoInfo } from "../../lib/media";
import { cancelItem, clearFinished, retryItem } from "./api";
import { batchTitle, doneText, repeatedText, stagePercent, stageSummary, stageText, type ActiveItem, type DoneItem, type FailedItem, type QueueView } from "./queue";

/** Lo que se ve en la pantalla de la pletina cuando manda la cola. */
export function QueueScreen({ queue, folder, onOpenLibrary }: { queue: QueueView; folder: string; onOpenLibrary: () => void }) {
  const { active, waiting, done, failed } = queue;
  if (active) return <ActiveScreen item={active} />;
  if (waiting.length > 0) return <ProgressScreen title={waiting[0].video.title} percent={0} detail="Preparando la descarga" />;
  if (done.length + failed.length > 1) return <BatchScreen queue={queue} onOpenLibrary={onOpenLibrary} />;
  if (failed.length > 0) return <FailedScreen item={failed[0]} />;
  if (done.length > 0) return <DoneScreen item={done[0]} folder={folder} />;
  return (
    <div className="layer layer-center">
      <p className="screen-title">Preparada</p>
      <p className="screen-text">Lo que descargues se verá aquí</p>
    </div>
  );
}

function ActiveScreen({ item }: { item: ActiveItem }) {
  const { progress } = item.state;
  return (
    <ProgressScreen
      image={<Backdrop video={item.video} />}
      title={item.video.title}
      percent={stagePercent(progress)}
      detail={stageText(progress, item.format)}
      action={
        <button type="button" className="screen-button" aria-label="Cancelar" title="Cancelar" onClick={() => void cancelItem(item.id)}>
          <CloseIcon className="narrow-only" />
          <span className="wide-only">Cancelar</span>
        </button>
      }
    />
  );
}

type ProgressProps = { image?: ReactNode; title: string; percent: number | null; detail: string; action?: ReactNode };

export function ProgressScreen({ image, title, percent, detail, action }: ProgressProps) {
  return (
    <>
      {image}
      <div className="layer">
        <p className="screen-title">{title}</p>
        <div>
          <div className="screen-row">
            <p className="screen-number">
              {percent !== null && (
                <>
                  {percent}
                  <small>%</small>
                </>
              )}
            </p>
            <p className="screen-text screen-detail">{detail}</p>
            {action}
          </div>
          <ProgressLine percent={percent} />
        </div>
      </div>
    </>
  );
}

/** Sin `percent`, la línea va y viene: se está trabajando, pero no se sabe cuánto falta. */
export function ProgressLine({ percent }: { percent: number | null }) {
  return (
    <div
      className={percent === null ? "line line-busy" : "line"}
      role="progressbar"
      aria-label="Progreso"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
    >
      <i style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }} />
    </div>
  );
}

function DoneScreen({ item, folder }: { item: DoneItem; folder: string }) {
  const { problem, open, reveal } = useFileActions(item.state.path);
  return (
    <>
      <Backdrop video={item.video} />
      <div className="layer">
        <p className="screen-title">
          {!problem && <span className="narrow-only">{doneText(item)} · </span>}
          {item.video.title}
        </p>
        <div className="screen-row" role="status">
          <p className={problem ? "screen-text screen-detail" : "screen-result one-line wide-only"}>
            {problem ?? doneText(item)}
          </p>
          <div className="screen-actions">
            <button type="button" className="screen-button screen-button-main" onClick={open}>
              <PlayIcon />
              {item.format === "video" ? "Ver" : "Escuchar"}
            </button>
            <button type="button" className="screen-button" title={`Abrir ${folder}`} onClick={reveal}>
              Carpeta
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function FailedScreen({ item }: { item: FailedItem }) {
  const { error } = item.state;
  return (
    <div className="layer">
      <div role="alert">
        <p className="screen-result">{error.title}</p>
        <p className="screen-text screen-message">{error.message}</p>
      </div>
      <div className="screen-actions">
        {error.retryable && (
          <button type="button" className="screen-button screen-button-main" onClick={() => void retryItem(item.id)}>
            Reintentar
          </button>
        )}
        <button type="button" className={error.retryable ? "screen-button" : "screen-button screen-button-main"} onClick={() => void clearFinished()}>
          {error.retryable ? "Dejarlo" : "Entendido"}
        </button>
      </div>
    </div>
  );
}

function BatchScreen({ queue, onOpenLibrary }: { queue: QueueView; onOpenLibrary: () => void }) {
  const { done, failed } = queue;
  const retryable = failed.filter((item) => item.state.error.retryable);
  const [problem] = failed;
  const repeated = repeatedText(done);
  return (
    <>
      {done.length > 0 && <Backdrop video={done[0].video} />}
      <div className="layer">
        <div role="status">
          <p className="screen-result">{batchTitle(queue)}</p>
          {problem && (
            <p className="screen-text screen-message">
              {problem.state.error.title}: {problem.video.title}
              {failed.length > 1 && ` y ${failed.length - 1} más`}
            </p>
          )}
          {!problem && repeated && <p className="screen-text screen-message">{repeated}</p>}
        </div>
        <div className="screen-actions">
          {retryable.length > 0 && (
            <button type="button" className="screen-button screen-button-main" onClick={() => retryable.forEach((item) => void retryItem(item.id))}>
              Reintentar
            </button>
          )}
          <button type="button" className={retryable.length ? "screen-button" : "screen-button screen-button-main"} onClick={onOpenLibrary}>
            <span className="wide-only">Ver en la biblioteca</span>
            <span className="narrow-only">Biblioteca</span>
          </button>
        </div>
      </div>
    </>
  );
}

function Backdrop({ video }: { video: VideoInfo }) {
  return (
    <>
      {video.thumbnail && <Thumbnail src={video.thumbnail} size="large" />}
      <div className="veil" />
    </>
  );
}

/** El vídeo que se acaba de encontrar. Si hay una descarga en marcha, sigue contándose en una esquina. */
export function PreviewScreen({ video, active }: { video: VideoInfo; active: ActiveItem | null }) {
  return (
    <>
      <Thumbnail src={video.thumbnail} size="large" />
      {active && <span className="chip chip-left">{stageSummary(active.state.progress, active.format)}</span>}
    </>
  );
}

export const SearchingScreen = () => (
  <div className="layer layer-bottom">
    <ProgressLine percent={null} />
  </div>
);
