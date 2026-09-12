/** Fondo de ambiente: dos luces difusas con los colores de la marca y una trama muy sutil. */
export function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="animate-drift absolute -top-56 -left-48 size-[38rem] rounded-full bg-sky-500/20 blur-[130px]" />
      <div className="animate-drift absolute -top-40 -right-48 size-[34rem] rounded-full bg-violet-600/20 blur-[130px] [animation-delay:-12s] [animation-direction:alternate-reverse]" />
      <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.05)_1px,transparent_1px)] bg-[length:22px_22px] [mask-image:radial-gradient(ellipse_at_top,black_15%,transparent_70%)]" />
    </div>
  );
}
