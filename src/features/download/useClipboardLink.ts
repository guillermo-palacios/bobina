import { useCallback, useEffect, useState } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { isYouTubeLink } from "../../lib/links";

/**
 * Enlace de YouTube que el usuario acaba de copiar (p. ej. en el navegador), para ofrecérselo sin
 * que tenga que pegarlo. Se comprueba al activarse y cada vez que la ventana recupera el foco.
 * El portapapeles solo se lee mientras `active` (campo vacío); nunca sale del equipo.
 *
 * Debe vivir en un componente que no se desmonte entre descargas: recuerda qué enlace ya se usó
 * o se rechazó para no volver a ofrecerlo.
 */
export function useClipboardLink(active: boolean) {
  const [copied, setCopied] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const check = () => {
      readText()
        .then((text) => {
          if (alive) setCopied(isYouTubeLink(text) ? text.trim() : null);
        })
        .catch(() => {
          // Portapapeles vacío o con una imagen: no hay nada que ofrecer.
          if (alive) setCopied(null);
        });
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, [active]);

  const suggestion = active && copied !== null && copied !== dismissed ? copied : null;

  /** No volver a ofrecer `link` (por defecto, la sugerencia actual): ya se usó o se rechazó. */
  const dismiss = useCallback((link?: string) => setDismissed(link?.trim() ?? copied), [copied]);

  return { suggestion, dismiss };
}
