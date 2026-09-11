import type { ReactNode } from "react";

const TONES = {
  sky: "bg-sky-600 enabled:hover:bg-sky-500 focus-visible:outline-sky-400",
  violet: "bg-violet-600 enabled:hover:bg-violet-500 focus-visible:outline-violet-400",
} as const;

type Props = {
  icon: ReactNode;
  label: string;
  tone: keyof typeof TONES;
  disabled: boolean;
  onClick: () => void;
};

/** Botón grande de acción principal. */
export function ActionButton({ icon, label, tone, disabled, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex h-24 flex-col items-center justify-center gap-2 rounded-2xl px-4 text-lg font-semibold text-white shadow-lg shadow-black/30 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${TONES[tone]}`}
    >
      {icon}
      {label}
    </button>
  );
}
