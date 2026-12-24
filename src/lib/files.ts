import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

/** Motivo por el que no se pudo abrir un archivo. Refleja `OpenError` de `media.rs`. */
export type OpenError = "notMedia" | "missing" | "failed";

/** Reproduce un archivo descargado con la aplicación predeterminada de Windows. */
export const openMedia = (path: string) => invoke<void>("open_media", { path });

/** Abre el Explorador con el archivo seleccionado. */
export const revealInFolder = (path: string) => revealItemInDir(path);

export const isMissingFile = (err: unknown) => err === "missing";

/** Explica un fallo de `openMedia` o `revealInFolder` a alguien sin conocimientos técnicos. */
export function describeOpenError(err: unknown): string {
  switch (err) {
    case "missing":
      return "Ese archivo ya no está en su carpeta. Puede que se haya movido o borrado.";
    case "notMedia":
      return "Ese archivo no es un vídeo ni un audio.";
    default:
      return "Windows no ha podido abrir el archivo.";
  }
}
