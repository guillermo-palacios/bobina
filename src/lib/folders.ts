import { invoke } from "@tauri-apps/api/core";

/** Refleja `FolderInfo` de `folders.rs`. */
export type FolderInfo = {
  path: string;
  /** Nombre corto para mostrar: "Descargas", "Escritorio"... */
  label: string;
};

/** Describe `path`; si no existe (o es `null`), devuelve la carpeta Descargas. */
export const folderInfo = (path: string | null) => invoke<FolderInfo>("folder_info", { path });
