import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../../lib/cx";

const VARIANTS = {
  /** Acción principal: degradado de la marca. */
  primary:
    "bg-linear-to-r from-sky-500 to-violet-600 text-white shadow-lg shadow-violet-950/50 enabled:hover:brightness-110",
  /** Acción secundaria: superficie de cristal. */
  secondary: "glass text-zinc-100 enabled:hover:bg-white/10",
  /** Acción discreta, casi como un enlace. */
  ghost: "text-zinc-400 enabled:hover:bg-white/5 enabled:hover:text-zinc-100",
} as const;

const SIZES = {
  sm: "h-9 gap-1.5 rounded-xl px-3.5 text-sm",
  md: "h-11 gap-2 rounded-xl px-5",
  lg: "h-13 gap-2.5 rounded-2xl px-6 text-lg",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  icon?: ReactNode;
};

export function Button({ variant = "secondary", size = "md", icon, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition duration-200",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400",
        "enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
