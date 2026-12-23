const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;

/**
 * Interpreta lo que el usuario pega como enlace web: admite espacios alrededor y enlaces sin
 * `https://`. Sigue la misma regla que `link::normalize` en Rust, que tiene la última palabra.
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
