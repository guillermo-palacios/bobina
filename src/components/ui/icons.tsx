import type { ReactNode } from "react";

type IconProps = { className?: string };

/** Base común: iconos de trazo de 24×24 que toman el color del texto. */
function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export const VideoIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
  </Icon>
);

export const MusicIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M9 17.5V6.2l10-2.2v11.3" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="16.5" cy="15.3" r="2.5" />
  </Icon>
);

export const FolderIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M3 7.5C3 6.7 3.7 6 4.5 6H9l2 2h8.5c.8 0 1.5.7 1.5 1.5v8c0 .8-.7 1.5-1.5 1.5h-15C3.7 19 3 18.3 3 17.5z" />
  </Icon>
);

export const PasteIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="5.5" y="4.5" width="13" height="16" rx="2" />
    <path d="M9 4.5V3h6v1.5M9 10.5h6M9 14.5h4" />
  </Icon>
);

export const LinkIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1" />
    <path d="M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" />
  </Icon>
);

export const CheckIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const CheckCircleIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.4 2.7 2.6L16 9.6" />
  </Icon>
);

export const AlertIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </Icon>
);

export const InfoIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.5h.01" />
  </Icon>
);

export const PlayIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </Icon>
);

export const ArrowRightIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M5 12h14m-5-5 5 5-5 5" />
  </Icon>
);

export const RefreshIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.5H15" />
  </Icon>
);

export const SparklesIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M11 4.5 12.6 9 17 10.5l-4.4 1.6L11 16.5l-1.6-4.4L5 10.5 9.4 9z" />
    <path d="M18 15.5v4M16 17.5h4" />
  </Icon>
);

export const XIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Icon>
);

export const MinusIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M6 12h12" />
  </Icon>
);

export const MaximizeIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="4.5" y="4.5" width="15" height="15" />
  </Icon>
);

export const RestoreIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M4.5 8.5v11h11v-11M8.5 8.5V4.5h11v11h-4" />
  </Icon>
);
