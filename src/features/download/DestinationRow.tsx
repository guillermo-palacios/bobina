import { Button } from "../../components/ui/Button";
import { FolderIcon } from "../../components/ui/icons";
import type { FolderInfo } from "./api";

type Props = {
  folder: FolderInfo | null;
  onChoose: () => void;
};

/** Dónde se guardará el archivo, con su nombre de Windows ("Descargas") y la ruta completa al pasar. */
export function DestinationRow({ folder, onChoose }: Props) {
  return (
    <div className="glass flex items-center gap-3 rounded-2xl py-2 pr-2 pl-4">
      <FolderIcon className="size-5 shrink-0 text-amber-300" />
      <p className="min-w-0 flex-1 truncate text-sm text-zinc-400" title={folder?.path}>
        Se guardará en{" "}
        <span className="font-semibold text-zinc-100">{folder?.label ?? "..."}</span>
      </p>
      <Button size="sm" variant="ghost" onClick={onChoose} disabled={!folder}>
        Cambiar carpeta
      </Button>
    </div>
  );
}
