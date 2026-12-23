import { Button } from "../../components/ui/Button";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { batchTitle, stagePercent, type QueueView } from "./queue";
import { ProgressLine } from "./DeckScreen";

/** Resumen de la descarga al pie de las pantallas donde no se ve la pletina. */
export function MiniDeck({ queue, onOpen }: { queue: QueueView; onOpen: () => void }) {
  const { active, done, failed } = queue;
  const item = active ?? failed[0] ?? done[0];
  if (!item) return null;
  let title = item.video.title;
  let status = "Guardado";
  if (active) status = `${stagePercent(active.state.progress)} %`;
  else if (done.length + failed.length > 1) [title, status] = [batchTitle(queue), ""];
  else if (failed.length) status = "No se pudo guardar";
  return (
    <div className="mini-deck">
      {active && <ProgressLine percent={stagePercent(active.state.progress)} />}
      <Thumbnail src={item.video.thumbnail} format={item.format} />
      <b className="one-line grow">{title}</b>
      <p className="soft">{status}</p>
      <Button onClick={onOpen}>Ver</Button>
    </div>
  );
}
