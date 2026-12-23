import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { MediaFormat } from "../../lib/media";

/** Un archivo guardado. Refleja `Entry` de `library.rs`. */
export type LibraryEntry = {
  path: string;
  title: string;
  format: MediaFormat;
  uploader: string | null;
  thumbnail: string | null;
  /** Segundos. */
  duration: number | null;
  /** Milisegundos desde 1970. */
  savedAt: number;
};

/** `missing`: el archivo se ha movido o borrado desde que se descargó. */
export type ListedEntry = LibraryEntry & { missing: boolean };

export const listLibrary = () => invoke<ListedEntry[]>("library_list");
export const removeFromLibrary = (path: string) => invoke<void>("library_remove", { path });
export const importToLibrary = (entries: LibraryEntry[]) => invoke<void>("library_import", { entries });

export const onLibraryChanged = (handler: () => void): Promise<UnlistenFn> => listen("library-changed", handler);
