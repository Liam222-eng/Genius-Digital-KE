import React from 'react';

export const OFFICIAL_LOGO_URL = '/assets/aistudio/genius-logo-dark.png';
export const OFFICIAL_LOGO_WHITE_URL = '/assets/aistudio/Genius_Digital_Brand_Logo_1b5039c6.png';

interface BrandMarkProps {
  inverted?: boolean;
  size?: 'sm' | 'md';
  priority?: boolean;
}

export function BrandMark({ inverted = true, size = 'md', priority = false }: BrandMarkProps) {
  const heightClass = size === 'sm' ? 'h-8 sm:h-9' : 'h-9 sm:h-10';
  const src = inverted ? OFFICIAL_LOGO_WHITE_URL : OFFICIAL_LOGO_URL;

  return (
    <span className="inline-flex items-center shrink-0">
      <img
        src={src}
        alt="Genius Digital"
        width={640}
        height={220}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={`${heightClass} w-auto object-contain block`}
        draggable={false}
      />
    </span>
  );
}
