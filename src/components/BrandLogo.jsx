import { useId } from 'react';

export default function BrandLogo({ size = 34, className = '', nameClassName = '', showName = true }) {
  const clipId = `ep-clip-${useId().replace(/:/g, '')}`;
  const height = Math.round(size * (56 / 48));

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <svg
        className="hp-logo-svg shrink-0"
        viewBox="0 0 48 56"
        width={size}
        height={height}
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M24 1.5 45 7.5V27C45 41 35.5 50 24 54.5 12.5 50 3 41 3 27V7.5Z" />
          </clipPath>
        </defs>
        <path d="M24 1.5 45 7.5V27C45 41 35.5 50 24 54.5 12.5 50 3 41 3 27V7.5Z" fill="#111" stroke="#fff" strokeWidth="2" />
        <g clipPath={`url(#${clipId})`}>
          <rect width="48" height="19" fill="#A51C30" />
          <path d="M0 19h48" stroke="#fff" strokeWidth="1.5" />
          <rect x="8" y="7" width="10" height="5" rx="1" fill="#fff" />
          <rect x="19" y="7" width="10" height="5" rx="1" fill="#fff" />
          <rect x="30" y="7" width="10" height="5" rx="1" fill="#fff" />
        </g>
        <path d="M9 36h9l4-8 5 16 4-8h8" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {showName ? (
        <span className={`hp-brand-name truncate font-extrabold leading-tight ${nameClassName}`}>
          ExamPulse
        </span>
      ) : null}
    </span>
  );
}
