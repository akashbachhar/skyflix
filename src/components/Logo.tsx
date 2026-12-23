import { useId } from "react";

/**
 * SKYFLIX wordmark: condensed letters set on a shallow arc, a deep cinema-red
 * gradient with a lit top edge, and a small star glinting over the X.
 */
export default function Logo({ className, title = "Skyflix" }: { className?: string; title?: string }) {
  const uid = useId().replace(/:/g, "");
  const arc = `sf-arc-${uid}`;
  const red = `sf-red-${uid}`;
  const shine = `sf-shine-${uid}`;
  const glow = `sf-glow-${uid}`;
  const star = `sf-star-${uid}`;

  const text = (fill: string, extra?: object) => (
    <text
      fill={fill}
      fontSize="118"
      letterSpacing="3"
      style={{ fontFamily: "var(--font-display), Impact, 'Arial Narrow', sans-serif" }}
      {...extra}
    >
      <textPath href={`#${arc}`} startOffset="50%" textAnchor="middle">
        SKYFLIX
      </textPath>
    </text>
  );

  return (
    <svg className={className} viewBox="0 0 440 128" role="img" aria-label={title}>
      <defs>
        {/* letters sit on a gentle upward arch, a little taller at the edges */}
        <path id={arc} d="M14 116 Q220 92 426 116" />
        <linearGradient id={red} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff4b3e" />
          <stop offset="0.45" stopColor="#e50914" />
          <stop offset="1" stopColor="#8f0711" />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.18" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="0.42" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id={glow} x="-10%" y="-30%" width="120%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity="0.6" />
        </filter>
        <radialGradient id={star}>
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.5" stopColor="#bfe6ff" />
          <stop offset="1" stopColor="#6ec1ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g filter={`url(#${glow})`}>{text(`url(#${red})`)}</g>
      {text(`url(#${shine})`)}
      <g className="logo-star" transform="translate(410 20)">
        <circle r="9" fill={`url(#${star})`} opacity="0.55" />
        <path d="M0 -11 L2 -2 L11 0 L2 2 L0 11 L-2 2 L-11 0 L-2 -2 Z" fill="#fff" />
      </g>
    </svg>
  );
}

/** Square "S" monogram, used for the favicon and the profile badge. */
export function Monogram({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`m-a-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff4b3e" />
          <stop offset="1" stopColor="#c00812" />
        </linearGradient>
        <linearGradient id={`m-b-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a3060f" />
          <stop offset="1" stopColor="#d10b16" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#0b0b10" />
      <path d="M17 11h31v10H27v7h21v25H16V43h22v-6H17z" fill={`url(#m-b-${uid})`} />
      <path d="M17 11h31v10H17zM17 28h31v9H17zM16 43h32v10H16z" fill={`url(#m-a-${uid})`} />
    </svg>
  );
}
