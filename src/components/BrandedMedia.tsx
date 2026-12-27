import React from 'react';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';
import { SafeImage } from './SafeImage';

interface BrandedMediaProps {
  src: string;
  alt: string;
  fallbackLabel?: string;
  className?: string;
  imgClassName?: string;
  showBrandMark?: boolean;
  brandSize?: 'sm' | 'md';
  zoomOnHover?: boolean;
  priority?: boolean;
}

/**
 * Displays a photographic service, studio, or portfolio visual with a subtle
 * dark scrim and a discreet corner overlay of the official Genius Digital logo
 * (preserving its exact original proportions and contrast).
 */
export function BrandedMedia({
  src,
  alt,
  fallbackLabel,
  className = '',
  imgClassName = '',
  showBrandMark = true,
  brandSize = 'sm',
  zoomOnHover = true,
  priority = false,
}: BrandedMediaProps) {
  const logoHeightClass = brandSize === 'md' ? 'h-5 sm:h-6' : 'h-4 sm:h-[18px]';
  const zoomClass = zoomOnHover ? 'transition-transform duration-500 ease-out group-hover:scale-[1.03]' : '';

  return (
    <div className={`relative overflow-hidden bg-[#091929] ${className}`}>
      <SafeImage
        src={src}
        alt={alt}
        fallbackLabel={fallbackLabel}
        priority={priority}
        className={`w-full h-full object-cover ${zoomClass} ${imgClassName}`}
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#091929]/75 via-[#091929]/12 to-transparent"
        aria-hidden="true"
      />
      {showBrandMark && (
        <img
          src={OFFICIAL_LOGO_WHITE_URL}
          alt=""
          aria-hidden="true"
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className={`pointer-events-none select-none absolute bottom-3 left-3.5 ${logoHeightClass} w-auto object-contain opacity-85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]`}
        />
      )}
    </div>
  );
}
