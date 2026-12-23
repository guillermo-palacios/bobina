import type { ReactNode } from "react";
import { DownloadIcon, LibraryIcon, Logo, SettingsIcon } from "../ui/icons";

export type Section = "download" | "library" | "settings";

const SECTIONS: Array<{ id: Section; name: string; icon: ReactNode }> = [
  { id: "download", name: "Descargar", icon: <DownloadIcon /> },
  { id: "library", name: "Biblioteca", icon: <LibraryIcon /> },
  { id: "settings", name: "Ajustes", icon: <SettingsIcon /> },
];

type Props = {
  section: Section;
  /** Mientras se prepara por primera vez no hay a dónde ir. */
  disabled: boolean;
  onChange: (section: Section) => void;
};

export function Sidebar({ section, disabled, onChange }: Props) {
  return (
    <nav className="sidebar" aria-label="Secciones">
      <div className="brand" data-tauri-drag-region>
        <Logo />
      </div>
      {!disabled &&
        SECTIONS.map(({ id, name, icon }) => (
          <button key={id} type="button" className="tab" aria-current={id === section ? "page" : undefined} onClick={() => onChange(id)}>
            {icon}
            {name}
          </button>
        ))}
    </nav>
  );
}
