/** Barra de progreso. Con `percent` nulo se anima de lado a lado (progreso indeterminado). */
export function ProgressBar({ percent }: { percent: number | null }) {
  const clamped = percent === null ? null : Math.min(100, Math.max(0, percent));
  return (
    <div
      className="h-3 w-full overflow-hidden rounded-full bg-zinc-800"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped === null ? undefined : Math.round(clamped)}
    >
      {clamped === null ? (
        <div className="animate-indeterminate h-full w-1/3 rounded-full bg-sky-500" />
      ) : (
        <div
          className="h-full rounded-full bg-sky-500 transition-[width] duration-300 ease-out"
          style={{ width: `${clamped}%` }}
        />
      )}
    </div>
  );
}
