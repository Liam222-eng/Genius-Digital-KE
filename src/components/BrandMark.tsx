import React from 'react';

export const OFFICIAL_LOGO_URL = '/assets/aistudio/genius-logo_9b88bc2b.png';
export const OFFICIAL_LOGO_WHITE_URL = '/assets/aistudio/genius-logo-white_d48a2a48.png';

interface BrandMarkProps {
  inverted?: boolean;
  size?: 'sm' | 'md';
}

export function BrandMark({ inverted = false, size = 'md' }: BrandMarkProps) {
  const heightClass = size === 'sm' ? 'h-8 sm:h-9' : 'h-9 sm:h-10';
  const src = inverted ? OFFICIAL_LOGO_WHITE_URL : OFFICIAL_LOGO_URL;

  return (
    <span className="inline-flex items-center shrink-0">
      <img
        src={src}
        alt="Genius Digital"
        className={`${heightClass} w-auto object-contain block`}
        draggable={false}
      />
    </span>
  );
}
