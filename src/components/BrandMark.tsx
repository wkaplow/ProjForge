import { useState } from 'react';

export const TENICA_LOGO_SRC = '/assets/aistudio/TENICA_Logo_a38734cf.png';

interface TenicaLogoProps {
  className?: string;
}

export function TenicaLogo({ className = 'h-7 w-auto' }: TenicaLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="inline-flex items-center gap-2 shrink-0" aria-label="TENICA Global Solutions">
        <svg
          viewBox="0 0 64 56"
          className="h-6 w-auto shrink-0"
          aria-hidden="true"
        >
          <polygon points="2,2 62,2 50,14 14,14" fill="#0a0a0a" />
          <polygon points="14,20 26,20 26,40 4,54" fill="#8b2635" />
          <polygon points="38,20 50,20 60,54 38,40" fill="#8b2635" />
        </svg>
        <span className="flex flex-col leading-none">
          <span className="font-display text-sm font-bold tracking-wider text-slate-950">
            TENICA
          </span>
          <span className="text-[8px] font-medium tracking-[0.14em] text-slate-500">
            GLOBAL SOLUTIONS
          </span>
        </span>
      </span>
    );
  }

  return (
    <img
      src={TENICA_LOGO_SRC}
      alt="TENICA Global Solutions"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-contain shrink-0 select-none`}
    />
  );
}
