import React from 'react';
import type { SiteSettings } from '../types/models';
import {
  buildWhatsAppUrl,
  isValidSafeUrl,
  normalizeSocialUrl,
  type SocialPlatform,
} from '../lib/format';

export function SocialIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  switch (platform) {
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M13.5 22v-8.25h2.77l.42-3.22H13.5V8.48c0-.93.26-1.57 1.6-1.57h1.7V4.03a22.8 22.8 0 0 0-2.48-.13c-2.46 0-4.14 1.5-4.14 4.25v2.38H7.4v3.22h2.78V22h3.32Z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6.94 8.5H3.56V19.5h3.38V8.5ZM5.25 3.5a1.97 1.97 0 1 0 0 3.94 1.97 1.97 0 0 0 0-3.94ZM20.44 13.02c0-3.17-1.69-4.65-3.95-4.65-1.82 0-2.64 1-3.1 1.7V8.5h-3.37c.04.96 0 11 0 11h3.37v-6.14c0-.33.02-.66.12-.89.26-.66.86-1.34 1.87-1.34 1.32 0 1.85 1 1.85 2.47v5.9h3.37l-.16-6.48Z" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12.04 2a9.92 9.92 0 0 0-8.44 15.13L2 22l5.02-1.56A9.93 9.93 0 1 0 12.04 2Zm5.8 14.08c-.24.68-1.42 1.3-1.95 1.38-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.38-.15-.19-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.26-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.15.31-.29.48-.15.17-.31.38-.44.5-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.46.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.7-.17 1.37Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.16c3.2 0 3.58.01 4.85.07 3.25.15 4.77 1.69 4.92 4.92.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.15 3.23-1.66 4.77-4.92 4.92-1.27.06-1.64.07-4.85.07s-3.58-.01-4.85-.07c-3.26-.15-4.77-1.7-4.92-4.92-.06-1.27-.07-1.64-.07-4.85s.01-3.58.07-4.85C2.38 3.92 3.9 2.38 7.15 2.23 8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 2.7.27.27 2.69.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.2 4.36 2.62 6.78 6.98 6.98C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c4.35-.2 6.78-2.62 6.98-6.98.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.2-4.35-2.62-6.78-6.98-6.98C15.67.01 15.26 0 12 0Zm0 5.84A6.16 6.16 0 1 0 12 18.16 6.16 6.16 0 0 0 12 5.84ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.41-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M23.5 6.2a3 3 0 0 0-2.12-2.13C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.57A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.12 2.13C4.5 20.5 12 20.5 12 20.5s7.5 0 9.38-.57a3 3 0 0 0 2.12-2.13A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.25 3.6-6.25 3.6Z" />
        </svg>
      );
  }
}

export interface SocialLinkEntry {
  platform: SocialPlatform;
  label: string;
  url: string;
}

export function getSocialLinks(settings: SiteSettings): SocialLinkEntry[] {
  const candidates: Array<SocialLinkEntry & { alwaysShow: boolean }> = [
    {
      platform: 'tiktok',
      label: 'TikTok',
      url: normalizeSocialUrl('tiktok', settings.tiktokUrl),
      alwaysShow: true,
    },
    {
      platform: 'facebook',
      label: 'Facebook',
      url: normalizeSocialUrl('facebook', settings.facebookUrl),
      alwaysShow: true,
    },
    {
      platform: 'x',
      label: 'X',
      url: normalizeSocialUrl('x', settings.xUrl),
      alwaysShow: true,
    },
    {
      platform: 'linkedin',
      label: 'LinkedIn',
      url: normalizeSocialUrl('linkedin', settings.linkedinUrl),
      alwaysShow: true,
    },
    {
      platform: 'whatsapp',
      label: 'WhatsApp',
      url: settings.whatsappDigits?.replace(/[^0-9]/g, '')
        ? buildWhatsAppUrl(
            settings.whatsappDigits,
            'Hello Genius Digital, I would like to discuss a project.',
          )
        : '',
      alwaysShow: true,
    },
    {
      platform: 'instagram',
      label: 'Instagram',
      url: normalizeSocialUrl('instagram', settings.instagramUrl),
      alwaysShow: false,
    },
    {
      platform: 'youtube',
      label: 'YouTube',
      url: normalizeSocialUrl('youtube', settings.youtubeUrl),
      alwaysShow: false,
    },
  ];

  return candidates
    .map((item) => {
      const safe = item.url && item.url.startsWith('http') && isValidSafeUrl(item.url) ? item.url : '';
      return { platform: item.platform, label: item.label, url: safe, alwaysShow: item.alwaysShow };
    })
    .filter((item) => item.alwaysShow || Boolean(item.url))
    .map(({ platform, label, url }) => ({ platform, label, url }));
}

interface SocialLinksBarProps {
  settings: SiteSettings;
  showLabels?: boolean;
  variant?: 'dark' | 'light';
  className?: string;
}

export function SocialLinksBar({
  settings,
  showLabels = false,
  variant = 'dark',
  className = '',
}: SocialLinksBarProps) {
  const links = getSocialLinks(settings);
  if (links.length === 0) return null;

  const isLight = variant === 'light';

  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${className}`} aria-label="Social media links">
      {links.map((item) => {
        if (item.url) {
          return (
            <a
              key={item.platform}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Follow ${settings.businessName} on ${item.label}`}
              title={item.label}
              className={
                showLabels
                  ? isLight
                    ? 'inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE] text-xs font-medium text-[#091929] hover:text-[#008975] hover:border-[#00BFA5] transition-colors'
                    : 'inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-xs font-medium text-[#F4F7FA] hover:text-[#00F6C5] hover:border-[#00F6C5] transition-colors'
                  : isLight
                    ? 'inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE] text-[#091929] hover:text-[#008975] hover:border-[#00BFA5] transition-colors'
                    : 'inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#0F2532] border border-[#16404A] text-[#F4F7FA] hover:text-[#00F6C5] hover:border-[#00F6C5] transition-colors'
              }
            >
              <SocialIcon platform={item.platform} className="w-4 h-4 shrink-0" />
              {showLabels && <span>{item.label}</span>}
            </a>
          );
        }

        return (
          <span
            key={item.platform}
            role="img"
            aria-label={`${item.label} (handle link coming soon)`}
            title={`${item.label} — Add handle link in Admin Portal Settings`}
            className={
              showLabels
                ? isLight
                  ? 'inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE] text-xs font-medium text-[#64748B]'
                  : 'inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#091929]/60 border border-[#16404A]/80 text-xs font-medium text-[#AABBC7]/75'
                : isLight
                  ? 'inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE] text-[#64748B]'
                  : 'inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#0F2532]/75 border border-[#16404A]/80 text-[#AABBC7]/75'
            }
          >
            <SocialIcon platform={item.platform} className="w-4 h-4 shrink-0" />
            {showLabels && <span>{item.label}</span>}
          </span>
        );
      })}
    </div>
  );
}
