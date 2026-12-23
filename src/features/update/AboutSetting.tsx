import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { APP_NAME } from "../../brand";
import { Button } from "../../components/ui/Button";
import { Setting } from "../settings/SettingsView";
import { installingText, type UpdateState } from "./useUpdate";

type Props = { update: UpdateState; busy: boolean; onCheck: () => void; onInstall: () => void };

/** Versión instalada y, si la hay, la nueva. */
export function AboutSetting({ update, busy, onCheck, onInstall }: Props) {
  const [version, setVersion] = useState("");
  useEffect(() => void getVersion().then(setVersion), []);

  return (
    <Setting title={`${APP_NAME} ${version}`} detail={<span role="status">{describe(update, busy)}</span>}>
      {update.step === "available" ? (
        <Button variant="solid" disabled={busy} onClick={onInstall}>
          Actualizar
        </Button>
      ) : (
        <Button disabled={update.step === "checking" || update.step === "installing"} onClick={onCheck}>
          Buscar actualización
        </Button>
      )}
    </Setting>
  );
}

function describe(update: UpdateState, busy: boolean): string {
  switch (update.step) {
    case "unknown":
      return "Programa gratuito y de código abierto";
    case "checking":
      return "Buscando…";
    case "latest":
      return "Está al día";
    case "available":
      return busy ? `La versión ${update.version} se podrá instalar cuando acaben las descargas` : `Hay una versión nueva: ${update.version}`;
    case "installing":
      return installingText(update.percent);
    case "failed":
      return update.message;
  }
}
