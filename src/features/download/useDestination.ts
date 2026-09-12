import { useCallback, useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { error as logError } from "@tauri-apps/plugin-log";
import { STORAGE_PREFIX } from "../../brand";
import { loadJson, saveJson } from "../../lib/storage";
import { folderInfo, type FolderInfo } from "./api";

const STORAGE_KEY = `${STORAGE_PREFIX}carpetaDestino`;

/** Carpeta donde se guardan las descargas: la última elegida o, por defecto, Descargas. */
export function useDestination() {
  const [folder, setFolder] = useState<FolderInfo | null>(null);
  // Evita abrir un segundo selector si el primero sigue abierto.
  const choosing = useRef(false);

  useEffect(() => {
    let active = true;
    const saved = loadJson(STORAGE_KEY);
    folderInfo(typeof saved === "string" ? saved : null)
      .then((info) => {
        if (active) setFolder(info);
      })
      .catch((err) => logError(`No se pudo leer la carpeta de destino: ${err}`));
    return () => {
      active = false;
    };
  }, []);

  const chooseFolder = useCallback(async () => {
    if (choosing.current) return;
    choosing.current = true;
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        defaultPath: folder?.path,
        title: "Elige dónde guardar las descargas",
      });
      if (typeof picked !== "string") return; // Cerró el diálogo sin elegir.
      const info = await folderInfo(picked);
      setFolder(info);
      saveJson(STORAGE_KEY, info.path);
    } catch (err) {
      void logError(`No se pudo cambiar la carpeta de destino: ${err}`);
    } finally {
      choosing.current = false;
    }
  }, [folder]);

  return { folder, chooseFolder };
}
