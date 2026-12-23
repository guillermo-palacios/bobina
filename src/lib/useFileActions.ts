import { useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { describeOpenError, openMedia, revealInFolder } from "./files";

/** Reproducir un archivo guardado o verlo en su carpeta; `problem` explica por qué no se pudo. */
export function useFileActions(path: string) {
  const [problem, setProblem] = useState<string | null>(null);
  const run = (action: (path: string) => Promise<void>) => () => {
    action(path).then(
      () => setProblem(null),
      (err) => {
        void logError(`No se pudo abrir el archivo: ${err}`);
        setProblem(describeOpenError(err));
      },
    );
  };
  return { problem, open: run(openMedia), reveal: run(revealInFolder) };
}
