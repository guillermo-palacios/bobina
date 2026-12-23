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
    <rect x="3.5" y="9.5" width="17" height="11" rx="2" />
    <path d="M5.5 6.5h13M7.5 3.5h9" />
  </Icon>
);

export const SettingsIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 4v5.5M6 14.5V20M12 4v2.5M12 11.5V20M18 4v8.5M18 17.5V20" />
    <circle cx="6" cy="12" r="2.3" />
    <circle cx="12" cy="9" r="2.3" />
    <circle cx="18" cy="15" r="2.3" />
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
  <svg className={className} viewBox="0 0 52 60" role="img" aria-label="Bobina">
    <path
      fillRule="evenodd"
      d="M4 2a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v20.3A21 21 0 1 1 4 38zM39 38a14 14 0 1 0-28 0a14 14 0 1 0 28 0zM30.6 38a5.6 5.6 0 1 0-11.2 0a5.6 5.6 0 1 0 11.2 0z"
    />
  </svg>
);
