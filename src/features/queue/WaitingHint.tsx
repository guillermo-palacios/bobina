import { Button } from "../../components/ui/Button";
import type { QueueItem } from "./api";
import { clearWaiting } from "./api";

/** Qué viene después de la descarga en curso. */
export function WaitingHint({ waiting }: { waiting: QueueItem[] }) {
  const [next, ...rest] = waiting;
  return (
    <div className="row spread">
      <p className="one-line">
        <span className="soft">A continuación:</span> {next.video.title}
        {rest.length > 0 && <span className="soft"> y {rest.length} más</span>}
      </p>
      <Button variant="link" onClick={() => void clearWaiting()}>
        Vaciar la cola
      </Button>
    </div>
  );
}
