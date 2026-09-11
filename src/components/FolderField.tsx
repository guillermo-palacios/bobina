import type { FolderInfo } from "../lib/folders";
import { FolderIcon } from "./icons";

type Props = {
  folder: FolderInfo | null;
  onChoose: () => void;
  disabled: boolean;
};

/** Carpeta de destino con su nombre amigable ("Descargas") y la ruta completa en pequeño. */
export function FolderField({ folder, onChoose, disabled }: Props) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-zinc-400">Guardar en</p>
      <div className="flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
        <FolderIcon className="size-7 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-medium">{folder?.label ?? "Buscando carpeta..."}</p>
          <p className="truncate text-sm text-zinc-500" title={folder?.path}>
            {folder?.path}
          </p>
        </div>
        <button
          type="button"
          onClick={onChoose}
          disabled={disabled || !folder}
          className="shrink-0 rounded-lg bg-zinc-800 px-4 py-2 font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 enabled:hover:bg-zinc-700 disabled:opacity-40"
        >
          Cambiar
        </button>
      </div>
    </div>
  );
}
