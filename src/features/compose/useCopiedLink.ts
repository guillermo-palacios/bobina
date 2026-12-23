import { useEffect, useState } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { isYouTubeLink } from "../../lib/links";

/**
 * ¿Hay un enlace de YouTube recién copiado? Se comprueba al activarse y cada vez que la ventana
 * recupera el foco. El portapapeles solo se lee mientras `active` y nunca sale del equipo.
 */
export function useCopiedLink(active: boolean): string | null {
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const check = () => {
      readText()
        .then((text) => (isYouTubeLink(text) ? text.trim() : null))
        // Portapapeles vacío o con una imagen.
        .catch(() => null)
        .then((link) => {
          if (alive) setCopied(link);
        });
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, [active]);

  return active ? copied : null;
}
