const YOUTUBE_IMAGE = /^https:\/\/i\.ytimg\.com\/vi\/([\w-]+)\//;

/**
 * Direcciones que probar, de mejor a peor. YouTube guarda cada miniatura en varios tamaños; la
 * grande no existe en vídeos antiguos, y la intermedia trae franjas negras, así que no se usa.
 */
export function thumbnailSources(url: string | null, size: "small" | "large"): string[] {
  if (!url) return [];
  const id = YOUTUBE_IMAGE.exec(url)?.[1];
  if (!id) return [url];
  const small = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  return size === "large" ? [`https://i.ytimg.com/vi/${id}/hq720.jpg`, small] : [small];
}

/** Cuando falta una miniatura, YouTube responde con una imagen gris de este ancho. */
export const MISSING_THUMBNAIL_WIDTH = 120;
