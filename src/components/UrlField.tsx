import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { warn as logWarn } from "@tauri-apps/plugin-log";
import { PasteIcon } from "./icons";

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
};

/** Campo grande para el enlace, con un botón "Pegar" para no depender de Ctrl+V. */
export function UrlField({ value, onChange, disabled }: Props) {
  const paste = async () => {
    try {
      const text = (await readText()).trim();
      if (text) onChange(text);
    } catch (err) {
      // Portapapeles vacío o con una imagen: no hay nada que pegar.
      void logWarn(`No se pudo leer el portapapeles: ${err}`);
    }
  };

  return (
    <div className="space-y-2">
      <label htmlFor="url" className="block text-sm font-medium text-zinc-400">
        Enlace del video
      </label>
      <div className="flex gap-3">
        <input
          id="url"
          type="text"
          inputMode="url"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          placeholder="https://www.youtube.com/watch?v=..."
          className="h-14 min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-lg text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none disabled:opacity-60"
        />
        <button
          type="button"
          onClick={paste}
          disabled={disabled}
          className="flex h-14 shrink-0 items-center gap-2 rounded-xl bg-zinc-800 px-5 text-lg font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 enabled:hover:bg-zinc-700 disabled:opacity-40"
        >
          <PasteIcon className="size-5" />
          Pegar
        </button>
      </div>
    </div>
  );
}
