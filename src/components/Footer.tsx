import React from 'react';
import type { PageRoute, SiteSettings } from '../types/models';
import { buildMailtoUrl, buildWhatsAppUrl, isValidSafeUrl } from '../lib/format';
import { BrandMark } from './BrandMark';
import { StaticNetworkWatermark } from './StaticNetworkWatermark';

interface FooterProps {
  settings: SiteSettings;
  onNavigate: (route: PageRoute) => void;
}

export function Footer({ settings, onNavigate }: FooterProps) {
  const year = new Date().getFullYear();
  const socials = [
    { label: 'Instagram', url: settings.instagramUrl },
    { label: 'LinkedIn', url: settings.linkedinUrl },
    { label: 'Facebook', url: settings.facebookUrl },
  ].filter((s) => s.url && s.url.startsWith('http') && isValidSafeUrl(s.url));

  return (
    <footer className="relative overflow-hidden bg-[#091929] text-[#F4F7FA] border-t border-[#16404A] mt-24">
      <StaticNetworkWatermark
        variant="band"
        className="absolute inset-x-0 bottom-0 w-full h-24 opacity-45"
      />
      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#16404A]">
          <div className="md:col-span-5 space-y-4">
            <BrandMark inverted />
            <p className="text-sm text-[#AABBC7] leading-relaxed max-w-sm">
              {settings.tagline ||
                'Creative and digital solutions for individuals, startups, SMEs, churches, and organisations across Nairobi and Kenya.'}
            </p>
            <p className="text-xs text-[#00F6C5] font-medium">{settings.location}</p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h2 className="text-sm font-semibold text-[#F4F7FA]">Explore</h2>
            <ul className="space-y-2.5 text-sm text-[#AABBC7]">
              {[
                { label: 'Home', route: 'home' as PageRoute },
                { label: 'About', route: 'about' as PageRoute },
                { label: 'Services', route: 'services' as PageRoute },
                { label: 'Portfolio', route: 'portfolio' as PageRoute },
                { label: 'Pricing & Packages', route: 'pricing' as PageRoute },
                { label: 'Request a Quote', route: 'quote' as PageRoute },
              ].map((item) => (
                <li key={item.route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    className="hover:text-[#00F6C5] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#F4F7FA]">Direct Contact</h2>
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
              <li className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer underline underline-offset-4"
                >
                  Open Contact Form
                </button>
              </li>
            </ul>
            {socials.length > 0 && (
              <div className="pt-3 flex items-center gap-4 text-xs text-[#AABBC7]">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#00F6C5] underline underline-offset-4 transition-colors"
                  >
                    {s.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#AABBC7]">
          <p>
            © {year} {settings.businessName}. All rights reserved.
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('privacy')}
              className="hover:text-[#00F6C5] transition-colors cursor-pointer"
            >
              Privacy & Data Notice
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:text-[#00F6C5] transition-colors cursor-pointer"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
