const relativeTime = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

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

/** Duración de un video: `0:19`, `12:05`, `1:02:03`. */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

const TIME_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "ahora mismo", "hace 5 minutos", "ayer"... */
export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.round((timestamp - now) / 1000);
  for (const [unit, size] of TIME_UNITS) {
    if (Math.abs(seconds) >= size) return relativeTime.format(Math.round(seconds / size), unit);
  }
  return "ahora mismo";
}

export const formatMegabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/** Nombre del archivo de una ruta de Windows (o de cualquier otra). */
export const fileName = (path: string) => path.split(/[\\/]/).pop() || path;
