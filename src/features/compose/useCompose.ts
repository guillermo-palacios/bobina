import { useCallback, useRef, useState } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { parseLink } from "../../lib/links";
import { toUserError, type Clip, type Quality, type UserError, type VideoInfo } from "../../lib/media";
import { cancelProbe, previewLink, probeLink } from "./api";

export type VideoStep = {
  step: "video";
  video: VideoInfo;
  /** Ya se puede guardar, pero aún no se sabe todo (falta la duración). */
  checking: boolean;
  quality: Quality;
  clip: Clip | null;
  trimming: boolean;
};
export type ListStep = { step: "list"; title: string; uploader: string | null; videos: VideoInfo[]; chosen: ReadonlySet<number> };

/** Desde que se pega un enlace hasta que se pulsa Guardar. */
export type Compose = { step: "idle"; problem: UserError | null } | { step: "searching" } | VideoStep | ListStep;

const IDLE: Compose = { step: "idle", problem: null };

const NOT_A_LINK: UserError = {
  title: "Eso no parece un enlace",
  message: "Cópialo otra vez desde YouTube.",
  retryable: false,
};
const NOTHING_COPIED: UserError = {
  title: "No hay ningún enlace copiado",
  message: "En YouTube, pulsa Compartir y luego Copiar.",
  retryable: false,
};

/** `usualQuality` es la de Ajustes: con ella empieza cada vídeo. */
export function useCompose(usualQuality: Quality) {
  const [text, setText] = useState("");
  const [compose, setCompose] = useState<Compose>(IDLE);
  // Cada búsqueda anula las anteriores: una respuesta atrasada no puede cambiar la pantalla.
  const lastSearch = useRef(0);

  const search = useCallback(
    async (input: string) => {
      const link = input.trim();
      setText(link);
      const id = ++lastSearch.current;
      if (!parseLink(link)) {
        setCompose({ step: "idle", problem: link ? NOT_A_LINK : NOTHING_COPIED });
        return;
      }
      setCompose({ step: "searching" });
      const show = (video: VideoInfo, checking: boolean): VideoStep => ({
        step: "video",
        video,
        checking,
        quality: usualQuality,
        clip: null,
        trimming: false,
      });
      // Lo primero que se sepa del vídeo se enseña ya; la consulta completa sigue por detrás.
      previewLink(link).then(
        (video) => {
          if (video && id === lastSearch.current) {
            setCompose((current) => (current.step === "searching" ? show(video, true) : current));
          }
        },
        () => undefined,
      );
      let next: Compose = IDLE;
      try {
        const found = await probeLink(link);
        if (found?.kind === "video") {
          next = show(found, false);
        } else if (found) {
          const { title, uploader, videos } = found;
          next = { step: "list", title, uploader, videos, chosen: new Set(videos.keys()) };
        }
      } catch (err) {
        next = { step: "idle", problem: toUserError(err) };
      }
      if (id !== lastSearch.current) return;
      // Se conserva lo que se haya elegido mientras tanto.
      setCompose((current) => (current.step === "video" && next.step === "video" ? { ...current, video: next.video, checking: false } : next));
    },
    [usualQuality],
  );

  const paste = useCallback(() => readText().then(search, () => search("")), [search]);

  const type = useCallback((value: string) => {
    setText(value);
    setCompose(IDLE);
  }, []);

  /** Vuelve a dejar el campo vacío, listo para otro enlace. */
  const reset = useCallback(() => {
    lastSearch.current++;
    void cancelProbe();
    setText("");
    setCompose(IDLE);
  }, []);

  return { text, compose, setCompose, search, paste, type, reset };
}
