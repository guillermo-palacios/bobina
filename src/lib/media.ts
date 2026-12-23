/** Tipos que comparten la consulta, la cola y la biblioteca. Reflejan los de `ytdlp/mod.rs`. */

export type MediaFormat = "video" | "audio";
export type Quality = "normal" | "max" | "small";

/** Fragmento, en segundos desde el principio. */
export type Clip = { start: number; end: number };

export type VideoInfo = {
  url: string;
  title: string;
  uploader: string | null;
  thumbnail: string | null;
  /** Segundos. */
  duration: number | null;
};

/** Fallo explicado para la pantalla. Refleja `UserError` de `ytdlp/errors.rs`. */
export type UserError = { title: string; message: string; retryable: boolean };

export const UNEXPECTED_ERROR: UserError = {
  title: "Algo ha fallado",
  message: "Vuelve a intentarlo dentro de un momento.",
  retryable: true,
};

/** Los comandos rechazan con un `UserError`; un fallo de la propia comunicación llega como texto. */
export const toUserError = (err: unknown): UserError =>
  typeof err === "object" && err !== null && "title" in err ? (err as UserError) : UNEXPECTED_ERROR;

export const QUALITIES: Array<{ value: Quality; name: string; detail: string }> = [
  { value: "normal", name: "Normal", detail: "Hasta 1080p. Se reproduce en cualquier tele, móvil u ordenador." },
  { value: "max", name: "Máxima", detail: "Hasta 4K. Ocupa más y puede no verse en equipos antiguos." },
  { value: "small", name: "Ocupa poco", detail: "480p, y la música a 128 kbps. Para guardar mucho en poco sitio." },
];
