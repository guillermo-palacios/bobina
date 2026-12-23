import { Button } from "../../components/ui/Button";
import { installingText, type UpdateState } from "./useUpdate";

type Props = { update: Extract<UpdateState, { step: "available" | "installing" }>; onInstall: () => void };

/** Aviso discreto en la pantalla de inicio. */
export function UpdateHint({ update, onInstall }: Props) {
  if (update.step === "installing") return <p role="status">{installingText(update.percent)}</p>;
  return (
    <div className="row spread">
      <p className="one-line">Hay una versión nueva de Bobina.</p>
      <Button variant="link" onClick={onInstall}>
        Actualizar
      </Button>
    </div>
  );
}
