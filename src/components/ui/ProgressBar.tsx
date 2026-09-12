type Props = {
  /** 0–100, o `null` si no se sabe cuánto falta (la barra se anima de lado a lado). */
  percent: number | null;
  label?: string;
};

export function ProgressBar({ percent, label }: Props) {
  const value = percent === null ? null : Math.min(100, Math.max(0, percent));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.round(value)}
      className="relative h-3 w-full overflow-hidden rounded-full bg-white/[0.07]"
    >
      {value === null ? (
        <div className="animate-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-linear-to-r from-sky-500 to-violet-500" />
      ) : (
        <div
          className="relative h-full overflow-hidden rounded-full bg-linear-to-r from-sky-500 to-violet-500 shadow-[0_0_20px_rgb(139_92_246/0.5)] transition-[width] duration-500 ease-out"
          style={{ width: `${value}%` }}
        >
          <div className="animate-shimmer absolute inset-0 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.35),transparent)] bg-[length:200%_100%]" />
        </div>
      )}
    </div>
  );
}
