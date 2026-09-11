import { useCallback, useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { error as logError } from "@tauri-apps/plugin-log";
import { folderInfo, type FolderInfo } from "../lib/folders";

const STORAGE_KEY = "convertidor.carpetaDestino";

function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(path: string) {
  try {
    localStorage.setItem(STORAGE_KEY, path);
  } catch {
    // Sin almacenamiento disponible: la próxima vez se volverá a usar Descargas.
  }
}

/** Carpeta donde se guardan las descargas: la última elegida o, por defecto, Descargas. */
export function useDestination() {
  const [folder, setFolder] = useState<FolderInfo | null>(null);
  // Evita abrir un segundo selector si el primero sigue abierto.
  const choosing = useRef(false);

  useEffect(() => {
    let active = true;
    folderInfo(readSaved())
      .then((info) => active && setFolder(info))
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
      save(info.path);
    } catch (err) {
      void logError(`No se pudo cambiar la carpeta de destino: ${err}`);
    } finally {
      choosing.current = false;
    }
  }, [folder]);

  return { folder, chooseFolder };
}
