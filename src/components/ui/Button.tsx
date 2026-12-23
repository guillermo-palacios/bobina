import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../../lib/cx";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** `solid` para la acción principal; `link` para las secundarias, que no deben competir con ella. */
  variant?: "plain" | "solid" | "link";
  icon?: ReactNode;
};

export function Button({ variant = "plain", icon, className, children, ...rest }: Props) {
  return (
    <button type="button" className={cx(variant === "link" ? "link" : "button", variant === "solid" && "button-solid", className)} {...rest}>
      {icon}
      <span>{children}</span>
    </button>
  );
}
