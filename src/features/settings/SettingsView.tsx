import type { ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { FolderIcon } from "../../components/ui/icons";
import { Segmented } from "../../components/ui/Segmented";
import { QUALITIES } from "../../lib/media";
import type { Settings } from "./settings";
import type { FolderInfo } from "./useDestination";

type Props = {
  settings: Settings;
  onChange: (changes: Partial<Settings>) => void;
  folder: FolderInfo | null;
  onChooseFolder: () => void;
  /** Fila de la versión, que además ofrece actualizar. */
  about: ReactNode;
};

export function SettingsView({ settings, onChange, folder, onChooseFolder, about }: Props) {
  return (
    <div className="page">
      <h1>Ajustes</h1>
      <Setting title="Tamaño del texto">
        <Segmented
          label="Tamaño del texto"
          options={[
            { value: 1, name: "Normal" },
            { value: 1.12, name: "Grande" },
            { value: 1.25, name: "Muy grande" },
          ]}
          value={settings.textScale}
          onChange={(textScale) => onChange({ textScale })}
        />
      </Setting>
      <Setting title="Aspecto">
        <Segmented
          label="Aspecto"
          options={[
            { value: "windows", name: "Como Windows" },
            { value: "light", name: "Claro" },
            { value: "dark", name: "Oscuro" },
          ]}
          value={settings.theme}
          onChange={(theme) => onChange({ theme })}
        />
      </Setting>
      <Setting title="Calidad habitual">
        <Segmented label="Calidad habitual" options={QUALITIES} value={settings.quality} onChange={(quality) => onChange({ quality })} />
      </Setting>
      <Setting title="Carpeta" detail={folder?.path}>
        <Button icon={<FolderIcon />} onClick={onChooseFolder}>
          Cambiar
        </Button>
      </Setting>
      <Setting title="Avisar al terminar" detail="Con una notificación de Windows, si estás en otra ventana">
        <Segmented
          label="Avisar al terminar"
          options={[
            { value: true, name: "Sí" },
            { value: false, name: "No" },
          ]}
          value={settings.notify}
          onChange={(notify) => onChange({ notify })}
        />
      </Setting>
      {about}
    </div>
  );
}

export function Setting({ title, detail, children }: { title: string; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <h2>{title}</h2>
        {detail && <p className="soft">{detail}</p>}
      </div>
      {children}
    </div>
  );
}
