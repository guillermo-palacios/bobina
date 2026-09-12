const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;

/**
 * Interpreta lo que el usuario pega como enlace web: admite espacios alrededor y enlaces sin
 * `https://`. Sigue la misma regla que `normalize_url` en `download.rs`, que tiene la última palabra.
 */
export function parseLink(input: string): URL | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    const isWeb = url.protocol === "https:" || url.protocol === "http:";
    return isWeb && url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

export function isYouTubeLink(input: string): boolean {
  const url = parseLink(input);
  return url !== null && YOUTUBE_HOST.test(url.hostname);
}

export type LinkState = "empty" | "youtube" | "web" | "invalid";

/** Qué es lo que hay escrito en el campo del enlace, para orientar al usuario. */
export function linkState(input: string): LinkState {
  if (!input.trim()) return "empty";
  if (isYouTubeLink(input)) return "youtube";
  return parseLink(input) ? "web" : "invalid";
}

/** Versión corta para mostrar: `youtube.com/watch?v=jNQXAC9IVRw`. */
export function shortLink(input: string): string {
  const url = parseLink(input);
  if (!url) return input.trim();
  const path = url.pathname === "/" ? "" : url.pathname;
  return `${url.hostname.replace(/^www\./, "")}${path}${url.search}`;
}
