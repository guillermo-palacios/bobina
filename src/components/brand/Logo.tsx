import logoUrl from "../../assets/logo.svg";

/** Marca de Grabo. El mismo SVG genera los iconos de la app (`npx tauri icon src/assets/logo.svg`). */
export function Logo({ className }: { className?: string }) {
  return <img src={logoUrl} alt="" draggable={false} className={className} />;
}
