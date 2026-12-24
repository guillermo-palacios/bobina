import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

type IconProps = { className?: string };

function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg className={cx("icon", className)} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

export const DownloadIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 4v10.5M7.5 10.3l4.5 4.5 4.5-4.5" />
    <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
  </Icon>
);

export const LibraryIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="8.5" width="17" height="12" rx="2.2" />
    <path d="M5.7 5.8h12.6M8 3.2h8" />
    <path d="M10.4 12v5l4.2-2.5z" fill="currentColor" />
  </Icon>
);

export const SettingsIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10.1 5.3L10.4 2.9L13.6 2.9L13.9 5.3L15.5 5.9L17.3 4.5L19.5 6.7L18.1 8.5L18.7 10.1L21.1 10.4L21.1 13.6L18.7 13.9L18.1 15.5L19.5 17.3L17.3 19.5L15.5 18.1L13.9 18.7L13.6 21.1L10.4 21.1L10.1 18.7L8.5 18.1L6.7 19.5L4.5 17.3L5.9 15.5L5.3 13.9L2.9 13.6L2.9 10.4L5.3 10.1L5.9 8.5L4.5 6.7L6.7 4.5L8.5 5.9z" />
    <circle cx="12" cy="12" r="2.9" />
  </Icon>
);

export const CloseIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Icon>
);

export const LinkIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10 13.5a4.5 4.5 0 0 0 6.7.5l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4L11.5 6.4" />
    <path d="M14 10.5a4.5 4.5 0 0 0-6.7-.5l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" />
  </Icon>
);

export const VideoIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M10.2 9.2v5.6l4.7-2.8z" fill="currentColor" />
  </Icon>
);

export const MusicIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9 18V6.5l11-2.3v11.6" />
    <circle cx="6.3" cy="18" r="2.7" />
    <circle cx="17.3" cy="15.8" r="2.7" />
  </Icon>
);

export const FolderIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.7l2 2.2h8.3A1.5 1.5 0 0 1 21 9.7v7.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </Icon>
);

export const ChevronIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 9.5l6 6 6-6" />
  </Icon>
);

export const SearchIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="M15.5 15.5L20.5 20.5" />
  </Icon>
);

export const PlayIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M7.5 5v14l11.5-7z" fill="currentColor" />
  </Icon>
);

/** Símbolo de la marca: la bobina y la cinta que sale de ella dibujan una b. */
export const Logo = ({ className }: IconProps) => (
  <svg className={className} viewBox="-1 0 52 60" role="img" aria-label="Bobina">
    <path
      fillRule="evenodd"
      d="M4 2a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v20.3A21 21 0 1 1 4 38zM39 38a14 14 0 1 0-28 0a14 14 0 1 0 28 0zM30.6 38a5.6 5.6 0 1 0-11.2 0a5.6 5.6 0 1 0 11.2 0z"
    />
  </svg>
);
