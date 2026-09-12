import type { ComponentType } from "react";
import { ArrowRightIcon, MusicIcon, VideoIcon } from "../../components/ui/icons";
import { cx } from "../../lib/cx";
import type { MediaFormat } from "./api";
import { FORMAT_LABEL } from "./stages";

type Option = {
  format: MediaFormat;
  title: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  /** Degradado del icono y reflejo al pasar el ratón. */
  accent: string;
  glow: string;
};

const OPTIONS: readonly Option[] = [
  {
    format: "video",
    title: "Descargar video",
    description: "Imagen y sonido, en la mejor calidad",
    icon: VideoIcon,
    accent: "from-sky-400 to-blue-600 shadow-sky-900/60",
    glow: "from-sky-500/20",
  },
  {
    format: "audio",
    title: "Descargar audio",
    description: "Solo el sonido, ideal para música",
    icon: MusicIcon,
    accent: "from-violet-400 to-fuchsia-600 shadow-violet-900/60",
    glow: "from-violet-500/20",
  },
];

type Props = {
  disabled: boolean;
  onPick: (format: MediaFormat) => void;
};

/** Las dos acciones principales, grandes y claras: video (MP4) o audio (MP3). */
export function FormatPicker({ disabled, onPick }: Props) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {OPTIONS.map((option) => (
        <FormatCard key={option.format} option={option} disabled={disabled} onClick={() => onPick(option.format)} />
      ))}
    </div>
  );
}

type CardProps = { option: Option; disabled: boolean; onClick: () => void };

function FormatCard({ option, disabled, onClick }: CardProps) {
  const Icon = option.icon;
  const badge = FORMAT_LABEL[option.format];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${option.title} (${badge})`}
      className={cx(
        "group glass relative flex items-center gap-4 overflow-hidden rounded-3xl p-5 text-left transition duration-300",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400",
        "enabled:hover:-translate-y-1 enabled:hover:border-white/20 enabled:hover:shadow-2xl enabled:hover:shadow-black/40 enabled:active:translate-y-0",
        "disabled:cursor-not-allowed disabled:opacity-45",
      )}
    >
      {!disabled && (
        <span
          aria-hidden="true"
          className={cx(
            "absolute inset-0 bg-linear-to-br to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100",
            option.glow,
          )}
        />
      )}
      <span
        className={cx(
          "relative grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br text-white shadow-lg",
          option.accent,
        )}
      >
        <Icon className="size-7" />
      </span>
      <span className="relative min-w-0 flex-1 pr-6">
        <span className="block text-lg font-bold tracking-tight whitespace-nowrap">{option.title}</span>
        <span className="mt-0.5 block text-sm leading-snug text-zinc-400">{option.description}</span>
      </span>
      <span className="absolute top-3.5 right-3.5 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wider text-zinc-300">
        {badge}
      </span>
      <ArrowRightIcon
        className={cx(
          "absolute right-4 bottom-4 size-5 text-zinc-600 transition duration-300",
          !disabled && "group-hover:translate-x-1 group-hover:text-zinc-200",
        )}
      />
    </button>
  );
}
