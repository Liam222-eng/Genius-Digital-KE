import React from 'react';
import type { SiteSettings } from '../types/models';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';
import { StaticNetworkWatermark } from './StaticNetworkWatermark';
import { resolvePublicContactEmails } from '../lib/format';

interface DocumentLetterheadProps {
  title: string;
  reference: string;
  statusLabel?: string;
  settings: SiteSettings;
  children: React.ReactNode;
  className?: string;
}

/**
 * Standardized printable A4-ready Genius Digital business letterhead container.
 * Uses pure static SVG network artwork (never animated canvas) so browser previews,
 * colour prints, and grayscale prints remain sharp and legible.
 */
export function DocumentLetterhead({
  title,
  reference,
  statusLabel,
  settings,
  children,
  className = '',
}: DocumentLetterheadProps) {
  return (
    <div
      className={`gd-print-sheet relative overflow-hidden rounded-2xl bg-[#FFFFFF] text-[#091929] border border-[#16404A]/30 shadow-2xl shadow-black/45 ${className}`}
    >
      {/* Header Band with Deep Navy / Midnight Navy + static vector network */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#091929] via-[#091929] to-[#0F2532] px-6 sm:px-8 py-6 text-[#F4F7FA]">
        <StaticNetworkWatermark
          variant="header"
          className="absolute inset-0 w-full h-full opacity-90"
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#00F6C5] via-[#00BFA5] to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <img
              src={OFFICIAL_LOGO_WHITE_URL}
              alt={settings.businessName || 'Genius Digital'}
              draggable={false}
              className="h-9 sm:h-10 w-auto object-contain block"
            />
            <p className="text-[11px] font-medium text-[#00F6C5]">
              {settings.location || 'Nairobi, Kenya'}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-lg sm:text-xl font-bold tracking-wide text-[#F4F7FA]">
              {title}
            </p>
            <p className="text-xs font-mono text-[#AABBC7] mt-0.5">Ref: {reference}</p>
            {statusLabel && (
              <p className="inline-block mt-1.5 px-2.5 py-0.5 rounded bg-[#00F6C5]/15 border border-[#00F6C5]/45 text-[11px] font-semibold text-[#00F6C5]">
                {statusLabel}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Body with subtle faded bottom-corner static network watermark */}
      <div className="relative px-6 sm:px-8 py-6">
        <StaticNetworkWatermark
          variant="corner"
          className="absolute bottom-0 right-0 w-64 sm:w-80 h-auto opacity-55 z-0"
        />
        <div className="relative z-10">{children}</div>
      </div>

      {/* Consistent Document Footer */}
      <div className="relative border-t border-[#CBDCE2] bg-[#F3F8FA] px-6 sm:px-8 py-3 text-[11px] text-[#4E6472] flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-[#091929]">{settings.businessName || 'Genius Digital'}</span>
        <span>
          {(() => {
            const { primary, additional } = resolvePublicContactEmails(settings.email);
            return `${settings.location} · ${primary}${
              additional && additional.toLowerCase() !== primary.toLowerCase() ? ` · ${additional}` : ''
            } · WhatsApp ${settings.whatsappDisplay}`;
          })()}
        </span>
      </div>
    </div>
  );
}
