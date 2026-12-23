/** Tiempo restante en lenguaje natural ("Quedan unos 20 segundos"); `null` si no se conoce. */
export function formatEta(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds <= 5) return "Ya casi está";
  if (seconds < 50) return `Quedan unos ${Math.ceil(seconds / 5) * 5} segundos`;
  if (seconds < 90) return "Queda un minuto";
  if (seconds < 3600) return `Quedan unos ${Math.round(seconds / 60)} minutos`;
  const hours = Math.round(seconds / 3600);
  return hours === 1 ? "Queda una hora" : `Quedan unas ${hours} horas`;
}

/** Como en los reproductores: `0:19`, `12:05`, `1:02:03`. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/** Duración de un vídeo; `null` si no se conoce. */
export const formatDuration = (seconds: number | null | undefined) =>
  seconds != null && Number.isFinite(seconds) && seconds > 0 ? formatClock(seconds) : null;

/** Lee un momento escrito a mano (`1:23`, `1:02:03`, `83` segundos, `1.23`); `null` si no lo es. */
export function parseClock(text: string): number | null {
  const parts = text.trim().split(/[:.,'\s]+/);
  if (parts.length > 3 || !parts.every((part) => /^\d{1,5}$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const month = new Intl.DateTimeFormat("es", { month: "long" });
const monthAndYear = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" });

/** Grupo de la biblioteca al que pertenece una fecha: "Hoy", "Ayer", "Esta semana", "Noviembre"... */
export function formatPeriod(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const today = new Date(now);
  const days = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days < 7) return "Esta semana";
  const name = (date.getFullYear() === today.getFullYear() ? month : monthAndYear).format(date);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const formatMegabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/** `plural(1, "vídeo", "vídeos")` → "1 vídeo". */
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Para buscar sin que importen los acentos ni las mayúsculas. */
export const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
