import React, { useId } from 'react';

export interface BrandLogoProps {
  size?: number;
  className?: string;
  /** Plays the cursor-blink -> pop-up <|> wing unfold intro on mount (use React key to replay). */
  intro?: boolean;
  /** Live Agent activity state: center cursor | pulses with warm vermilion-gold glow and < > wings breathe. */
  active?: boolean;
  title?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  className = '',
  intro = false,
  active = false,
  title = 'WorldScript · 我思',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `ws-bg-${uid}`;
  const rimId = `ws-rim-${uid}`;
  const leftId = `ws-left-${uid}`;
  const rightId = `ws-right-${uid}`;
  const barId = `ws-bar-${uid}`;
  const haloId = `ws-halo-${uid}`;

  return (
    <span
      role="img"
      aria-label={title}
      data-active={active ? 'true' : 'false'}
      data-intro={intro ? 'true' : 'false'}
      style={{ width: size, height: size }}
      className={`ws-brand-logo shrink-0 select-none ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={bgId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1b2029" />
            <stop offset="52%" stopColor="#13171f" />
            <stop offset="100%" stopColor="#0b0e13" />
          </linearGradient>
          <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#f5d58c" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id={leftId} x1="12" y1="18" x2="29" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#72cbb0" />
            <stop offset="50%" stopColor="#4ea88d" />
            <stop offset="100%" stopColor="#286b5c" />
          </linearGradient>
          <linearGradient id={rightId} x1="35" y1="18" x2="52" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f5d88b" />
            <stop offset="50%" stopColor="#dfb158" />
            <stop offset="100%" stopColor="#c4862f" />
          </linearGradient>
          <linearGradient id={barId} x1="32" y1="9" x2="32" y2="55" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#f5d58c" />
            <stop offset="100%" stopColor="#e04f3e" />
          </linearGradient>
          <radialGradient id={haloId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f5d58c" stopOpacity="0.7" />
            <stop offset="55%" stopColor="#e04f3e" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#e04f3e" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Obsidian rounded-square frame */}
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="15"
          fill={`url(#${bgId})`}
          stroke={`url(#${rimId})`}
          strokeWidth="1.5"
          className="ws-logo-frame"
        />

        {/* Subtle warm spine halo illuminated on hover / active */}
        <ellipse
          cx="32"
          cy="32"
          rx="12"
          ry="24"
          fill={`url(#${haloId})`}
          className="ws-cursor-halo"
        />

        {/* Left jade-green '<' geometric code-chevron / book wing */}
        <g className="ws-wing-left">
          <g className={intro ? 'ws-wing-left-intro' : undefined}>
            <path
              d="M28.8 18.8 L12.4 32 L28.8 45.2 L28.8 38 L21.35 32 L28.8 26 Z"
              fill={`url(#${leftId})`}
            />
          </g>
        </g>

        {/* Right mud-gold '>' geometric code-chevron / book wing */}
        <g className="ws-wing-right">
          <g className={intro ? 'ws-wing-right-intro' : undefined}>
            <path
              d="M35.2 18.8 L51.6 32 L35.2 45.2 L35.2 38 L42.65 32 L35.2 26 Z"
              fill={`url(#${rightId})`}
            />
          </g>
        </g>

        {/* Luminous center vertical cursor '|' spine */}
        <g className="ws-cursor">
          <g className={intro ? 'ws-cursor-intro' : undefined}>
            <rect
              x="30.2"
              y="10.5"
              width="3.6"
              height="43"
              rx="1.8"
              fill={`url(#${barId})`}
            />
          </g>
        </g>
      </svg>
    </span>
  );
};

export interface SloganLockupProps {
  variant?: 'compact' | 'hero';
  intro?: boolean;
  className?: string;
}

/**
 * Brand lockup & slogan:
 * - `compact` (sidebar): 江山如话 · The Wor[l]d, The Word.
 * - `hero` (Home Hero headline): WorldScript · The wor[l]d, the word
 * Highlights the glowing vermilion cursor 'l' inside "world" to express the word -> world metaphor.
 */
export const SloganLockup: React.FC<SloganLockupProps> = ({
  variant = 'hero',
  intro = false,
  className = '',
}) => {
  if (variant === 'compact') {
    return (
      <span
        className={`inline-flex max-w-full items-baseline gap-1 truncate text-[10px] leading-tight tracking-tight text-[#8d887e] ${className}`}
      >
        <span className="shrink-0 font-serif text-[#c2b8a3]">江山如话</span>
        <span className="text-[#5e5950]">·</span>
        <span className="truncate font-mono text-[9.5px] tracking-normal text-[#969086]">
          The Wor
          <span className="ws-cursor-l font-mono">l</span>
          d, The Word.
        </span>
      </span>
    );
  }

  return (
    <h1
      className={`font-serif text-[22px] leading-tight font-semibold tracking-tight text-[#faf6ee] sm:text-[25px] min-[1360px]:text-[29px] ${className}`}
    >
      <span className="text-[#faf6ee]">WorldScript</span>{' '}
      <span className="font-sans font-normal text-[#d4a853]/75" aria-hidden="true">
        ·
      </span>{' '}
      <span className="font-normal tracking-[-0.01em] text-[#ece3d2]">
        The wor
        <span
          className={`ws-cursor-l font-sans ${intro ? 'ws-cursor-l-intro' : ''}`}
          title="word → world：落笔成界，光标生万象"
        >
          l
        </span>
        d, the word
      </span>
    </h1>
  );
};
