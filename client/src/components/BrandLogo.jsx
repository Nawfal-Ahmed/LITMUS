import React from 'react';

/**
 * Custom geometric Litmus mark: a minimalist three-band litmus test strip
 * inside a rounded navy tile — symbolizing verifying claims against real code.
 */
export function BrandMark({ size = 32, variant = 'tile' }) {
  if (variant === 'light') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="10" fill="#F0EFE0" />
        <rect x="11" y="7" width="14" height="7" rx="2" fill="#304B8E" />
        <rect x="11" y="15" width="14" height="6" rx="1.5" fill="#4688BD" />
        <rect x="11" y="22" width="14" height="7" rx="2" fill="#83D7EA" />
        <circle cx="25" cy="18" r="2.2" fill="#F0EFE0" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#304B8E" />
      <rect x="11" y="7" width="14" height="7" rx="2" fill="#F0EFE0" />
      <rect x="11" y="15" width="14" height="6" rx="1.5" fill="#83D7EA" />
      <rect x="11" y="22" width="14" height="7" rx="2" fill="#4688BD" />
      <rect x="11" y="7" width="14" height="22" rx="2" stroke="#1A2744" strokeOpacity="0.14" strokeWidth="1" />
    </svg>
  );
}

export function BrandLogo({ size = 30, subtitle = null, inverted = false }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <BrandMark size={size} variant={inverted ? 'light' : 'tile'} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display text-[17px] font-bold tracking-[-0.03em] ${
            inverted ? 'text-[#F0EFE0]' : 'text-[#1A2744]'
          }`}
        >
          litmus<span className={inverted ? 'text-[#83D7EA]' : 'text-[#4688BD]'}>.</span>
        </span>
        {subtitle && (
          <span
            className={`mt-0.5 text-[10px] font-medium tracking-[0.06em] uppercase ${
              inverted ? 'text-[#B8D4EC]' : 'text-[#5A6780]'
            }`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
