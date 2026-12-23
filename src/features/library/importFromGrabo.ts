import { error as logError } from "@tauri-apps/plugin-log";
import { loadJson, saveJson } from "../../lib/storage";
import { FOLDER_KEY } from "../settings/useDestination";
import { importToLibrary, type LibraryEntry } from "./api";
import { oldRecents } from "./grabo";

const OLD_RECENTS = "grabo.recientes";
const OLD_FOLDER = "grabo.carpetaDestino";

/**
 * Pasa a Bobina las descargas recientes y la carpeta elegida en Grabo (la versión 0.2), cuyo
 * almacenamiento trae `migrate.rs` en el primer arranque. Después borra lo antiguo.
 */
export async function importFromGrabo(): Promise<void> {
  const folder = loadJson(OLD_FOLDER);
  if (typeof folder === "string" && loadJson(FOLDER_KEY) === undefined) saveJson(FOLDER_KEY, folder);
  localStorage.removeItem(OLD_FOLDER);

  const entries: LibraryEntry[] = oldRecents(loadJson(OLD_RECENTS));
  try {
    if (entries.length > 0) await importToLibrary(entries);
    localStorage.removeItem(OLD_RECENTS);
  } catch (err) {
    void logError(`No se pudieron importar las descargas de Grabo: ${err}`);
  }
}
