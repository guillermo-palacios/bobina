/**
 * Acceso a `localStorage` que nunca lanza: si no hay almacenamiento disponible o el dato está
 * dañado, se usa el valor por defecto y la app sigue funcionando.
 */
export function loadJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento: el dato se pierde al cerrar, pero la app funciona igual.
  }
}
