import type { ReactNode, SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

function Icon({ children, ...rest }: P & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const PlayIcon = (p: P) => (
  <Icon {...p} stroke="none" fill="currentColor">
    <path d="M7 4.6v14.8a1 1 0 0 0 1.52.85l12.1-7.4a1 1 0 0 0 0-1.7L8.52 3.75A1 1 0 0 0 7 4.6z" />
  </Icon>
);
export const PauseIcon = (p: P) => (
  <Icon {...p} stroke="none" fill="currentColor">
    <rect x="5.5" y="4" width="4.5" height="16" rx="1" />
    <rect x="14" y="4" width="4.5" height="16" rx="1" />
  </Icon>
);
export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const InfoIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v6M12 7.6v.01" />
  </Icon>
);
export const ChevronDownIcon = (p: P) => (
  <Icon {...p}>
    <path d="M6 9l6 6 6-6" />
  </Icon>
);
export const ChevronLeftIcon = (p: P) => (
  <Icon {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const ChevronRightIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
export const ArrowLeftIcon = (p: P) => (
  <Icon {...p}>
    <path d="M20 12H4M10 6l-6 6 6 6" />
  </Icon>
);
export const Back10Icon = (p: P) => (
  <Icon {...p}>
    <path d="M3.6 10.2A8.6 8.6 0 1 1 4.4 16" />
    <path d="M3.2 4.8v5.6h5.6" />
    <text x="12.6" y="15.6" fontSize="7.2" fontWeight="700" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="inherit">
      10
    </text>
  </Icon>
);
export const Fwd10Icon = (p: P) => (
  <Icon {...p}>
    <path d="M20.4 10.2A8.6 8.6 0 1 0 19.6 16" />
    <path d="M20.8 4.8v5.6h-5.6" />
    <text x="11.4" y="15.6" fontSize="7.2" fontWeight="700" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="inherit">
      10
    </text>
  </Icon>
);
export const VolumeIcon = ({ level, ...p }: P & { level: 0 | 1 | 2 }) => (
  <Icon {...p}>
    <path d="M4 9.2h3.6L12.5 5v14l-4.9-4.2H4z" fill="currentColor" />
    {level === 0 ? (
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    ) : (
      <>
        <path d="M15.8 9.2a4 4 0 0 1 0 5.6" />
        {level === 2 && <path d="M18.4 6.4a8 8 0 0 1 0 11.2" />}
      </>
    )}
  </Icon>
);
export const SubtitlesIcon = (p: P) => (
  <Icon {...p}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
    <path d="M6.5 12.5h3M12 12.5h5.5M6.5 15.5h7M16 15.5h1.5" />
  </Icon>
);
export const SpeedIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4.6 18.5a9 9 0 1 1 14.8 0" />
    <path d="M12 14l4.2-4.6" />
    <circle cx="12" cy="14" r="1.2" fill="currentColor" />
  </Icon>
);
export const FullscreenIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
);
export const ExitFullscreenIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />
  </Icon>
);
export const PipIcon = (p: P) => (
  <Icon {...p}>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
    <rect x="12" y="11.5" width="7" height="5.5" rx="1" fill="currentColor" stroke="none" />
  </Icon>
);
export const NextIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 5.5v13l10-6.5z" fill="currentColor" />
    <path d="M18.5 5.5v13" />
  </Icon>
);
export const SearchIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="10.8" cy="10.8" r="6.6" />
    <path d="M15.8 15.8l4.6 4.6" />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const ReplayIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.6 10.2A8.6 8.6 0 1 1 4.4 16" />
    <path d="M3.2 4.8v5.6h5.6" />
  </Icon>
);
export const DownloadIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
  </Icon>
);
export const FolderIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2h8.8A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </Icon>
);

export const MinusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 12h14" />
  </Icon>
);

/** Text size: a large and a small "T". */
export const TextSizeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3 6h10M8 6v13" />
    <path d="M14 12h7M17.5 12v7" />
  </Icon>
);

/** Background opacity: a square, half filled. */
export const OpacityIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M4 16 16 4h1a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="currentColor" stroke="none" />
  </Icon>
);
