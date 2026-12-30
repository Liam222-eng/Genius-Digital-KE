import React from 'react';
import type { PageRoute, SiteSettings, WebsiteInfoContentRecord } from '../types/models';
import { buildMailtoUrl, buildTelUrl, buildWhatsAppUrl, isValidSafeUrl } from '../lib/format';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';
import { BrandMark } from './BrandMark';
import { SocialLinksBar } from './SocialLinksBar';
import { StaticNetworkWatermark } from './StaticNetworkWatermark';

interface FooterProps {
  settings?: SiteSettings | null;
  websiteInfo?: WebsiteInfoContentRecord | null;
  isInitialLoading?: boolean;
  catalogError?: boolean;
  onNavigate: (route: PageRoute) => void;
}

export function Footer({
  settings,
  websiteInfo,
  isInitialLoading = false,
  catalogError = false,
  onNavigate,
}: FooterProps) {
  const year = new Date().getFullYear();
  const businessName = settings?.businessName || 'Genius Digital';

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: PageRoute) => {
    if (isPlainLeftClick(e)) {
      e.preventDefault();
      onNavigate(route);
    }
  };

  return (
    <footer className="gd-dark-surface relative overflow-hidden bg-[#06121F]/80 backdrop-blur-md text-white border-t border-[#00F6C5]/18 mt-24">
      <StaticNetworkWatermark
        variant="band"
        className="absolute inset-x-0 bottom-0 w-full h-24 opacity-40"
      />
      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-white/12">
          <div className="md:col-span-5 space-y-4">
            <BrandMark
              inverted
              logoUrl={settings?.footerLogoUrl || settings?.logoUrl}
              alt={businessName}
            />
            <p className="text-sm text-[#AABBC7] leading-relaxed max-w-sm">
              {(websiteInfo?.status === 'published' && websiteInfo.companyProfile.shortIntro?.trim()) ||
                settings?.tagline ||
                'Creative and digital solutions for individuals, startups, SMEs, churches, and organisations across Nairobi and Kenya.'}
            </p>
            <p className="text-xs text-[#00F6C5] font-medium">
              {settings?.physicalAddress ? `${settings.physicalAddress} · ` : ''}
              {settings?.location || 'Nairobi, Kenya'}
            </p>
            {settings?.workingHours && (
              <p className="text-xs text-[#AABBC7]">{settings.workingHours}</p>
            )}
          </div>

          <div className="md:col-span-3 space-y-3.5">
            <h2 className="font-display text-sm font-semibold tracking-tight text-white">Explore</h2>
            <ul className="space-y-2.5 text-sm text-[#AABBC7]">
              {[
                { label: 'Home', route: 'home' as PageRoute },
                { label: 'About', route: 'about' as PageRoute },
                { label: 'Services', route: 'services' as PageRoute },
                { label: 'Cyber Services', route: 'cyber-services' as PageRoute },
                { label: 'Portfolio', route: 'portfolio' as PageRoute },
                { label: 'Pricing & Packages', route: 'pricing' as PageRoute },
                { label: 'Blog & Insights', route: 'blog' as PageRoute },
                { label: 'Request a Quote', route: 'quote' as PageRoute },
              ].map((item) => (
                <li key={item.route}>
                  <a
                    href={buildRoutePath(item.route)}
                    onClick={(e) => handleLinkClick(e, item.route)}
                    className="hover:text-[#00F6C5] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3.5">
            <h2 className="font-display text-sm font-semibold tracking-tight text-white">Direct Contact</h2>
            {settings ? (
              <>
                <ul className="space-y-2.5 text-sm text-[#AABBC7]">
                  <li>
                    <a
                      href={buildMailtoUrl(settings.email, 'Project Enquiry — Genius Digital', '')}
                      className="hover:text-[#00F6C5] transition-colors break-all"
                    >
                      {settings.email}
                    </a>
                  </li>
                  <li>
                    <a
                      href={buildWhatsAppUrl(
                        settings.whatsappDigits,
                        'Hello Genius Digital, I would like to discuss a project.',
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#00F6C5] transition-colors"
                    >
                      WhatsApp: {settings.whatsappDisplay}
                    </a>
                  </li>
                  {(settings.phoneDisplay?.trim() || settings.whatsappDisplay?.trim()) && (() => {
                    const displayPhone = settings.phoneDisplay?.trim() || settings.whatsappDisplay?.trim() || '';
                    const telUrl = buildTelUrl(displayPhone);
                    return (
                      <li>
                        {telUrl ? (
                          <a
                            href={telUrl}
                            className="hover:text-[#00F6C5] transition-colors whitespace-nowrap"
                          >
                            Phone: {displayPhone}
                          </a>
                        ) : (
                          <span className="whitespace-nowrap">Phone: {displayPhone}</span>
                        )}
                      </li>
                    );
                  })()}
                  {settings.altPhoneDisplay && (
                    <li>
                      {buildTelUrl(settings.altPhoneDisplay) ? (
                        <a
                          href={buildTelUrl(settings.altPhoneDisplay)}
                          className="hover:text-[#00F6C5] transition-colors"
                        >
                          Alt. Phone: {settings.altPhoneDisplay}
                        </a>
                      ) : (
                        <span>Alt. Phone: {settings.altPhoneDisplay}</span>
                      )}
                    </li>
                  )}
                  {settings.googleMapsUrl &&
                    /^https?:\/\//i.test(settings.googleMapsUrl) &&
                    isValidSafeUrl(settings.googleMapsUrl) && (
                      <li>
                        <a
                          href={settings.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-[#00F6C5] transition-colors underline underline-offset-4"
                        >
                          View Location on Google Maps
                        </a>
                      </li>
                    )}
                  <li className="pt-2">
                    <a
                      href={buildRoutePath('contact')}
                      onClick={(e) => handleLinkClick(e, 'contact')}
                      className="text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer underline underline-offset-4"
                    >
                      Open Contact Form
                    </a>
                  </li>
                </ul>
                <div className="pt-3 space-y-2">
                  <p className="text-xs font-medium text-[#AABBC7]">Follow us</p>
                  <SocialLinksBar settings={settings} />
                </div>
              </>
            ) : isInitialLoading ? (
              <div className="space-y-3 pt-1" aria-label="Loading contact details">
                <div className="h-4 w-48 rounded bg-white/10 animate-pulse" />
                <div className="h-4 w-40 rounded bg-white/10 animate-pulse" />
                <div className="h-4 w-36 rounded bg-white/10 animate-pulse" />
                <div className="pt-2">
                  <a
                    href={buildRoutePath('contact')}
                    onClick={(e) => handleLinkClick(e, 'contact')}
                    className="text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer underline underline-offset-4"
                  >
                    Open Contact Form
                  </a>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-[#AABBC7]">
                <p>
                  {catalogError
                    ? 'Live contact details could not be loaded right now. Use the retry control above or visit the Contact page.'
                    : 'Published contact details are not available yet.'}
                </p>
                <a
                  href={buildRoutePath('contact')}
                  onClick={(e) => handleLinkClick(e, 'contact')}
                  className="inline-block text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer underline underline-offset-4"
                >
                  Open Contact Form
                </a>
              </div>
            )}
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#AABBC7]">
          <div className="space-y-1">
            <p>
              © {year} {businessName}. All rights reserved.
            </p>
            {settings?.footerNote && <p className="text-[#AABBC7]/80">{settings.footerNote}</p>}
          </div>
          <div className="flex items-center gap-5">
            <a
              href={buildRoutePath('privacy')}
              onClick={(e) => handleLinkClick(e, 'privacy')}
              className="hover:text-[#00F6C5] transition-colors cursor-pointer"
            >
              Privacy &amp; Data Notice
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
