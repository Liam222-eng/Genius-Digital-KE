import React, { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import type { NavLabelsConfig, PageRoute } from '../types/models';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';
import { BrandMark } from './BrandMark';

interface NavbarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  navLabels?: NavLabelsConfig;
  logoUrl?: string;
  businessName?: string;
}

const DEFAULT_NAV_ITEMS: Array<{ route: PageRoute; key: keyof NavLabelsConfig; fallback: string }> = [
  { route: 'home', key: 'home', fallback: 'Home' },
  { route: 'about', key: 'about', fallback: 'About' },
  { route: 'services', key: 'services', fallback: 'Services' },
  { route: 'portfolio', key: 'portfolio', fallback: 'Portfolio' },
  { route: 'pricing', key: 'pricing', fallback: 'Pricing' },
  { route: 'blog', key: 'blog', fallback: 'Blog' },
  { route: 'contact', key: 'contact', fallback: 'Contact' },
];

export function Navbar({ activeRoute, onNavigate, navLabels, logoUrl, businessName }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = DEFAULT_NAV_ITEMS.map((item) => ({
    route: item.route,
    label: navLabels?.[item.key]?.trim() || item.fallback,
  }));

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: PageRoute) => {
    if (isPlainLeftClick(e)) {
      e.preventDefault();
      setMenuOpen(false);
      onNavigate(route);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-[#DCE5EE]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Official Genius Digital Logo */}
        <a
          href={buildRoutePath('home')}
          onClick={(e) => handleLinkClick(e, 'home')}
          className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00BFA5] rounded-md shrink-0 transition-opacity hover:opacity-90"
          aria-label={`${businessName || 'Genius Digital'} home`}
        >
          <BrandMark inverted={false} size="sm" priority logoUrl={logoUrl} alt={businessName || 'Genius Digital'} />
        </a>

        {/* Zone 2: Centered Navigation Links */}
        <nav
          className="hidden md:flex items-center gap-6 lg:gap-7"
          aria-label="Primary navigation"
        >
          {navLinks.map((link) => {
            const isActive = activeRoute === link.route;
            return (
              <a
                key={link.route}
                href={buildRoutePath(link.route)}
                onClick={(e) => handleLinkClick(e, link.route)}
                className={`relative text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-[#091929] border-[#00BFA5] font-semibold'
                    : 'text-[#475569] border-transparent hover:text-[#091929] hover:border-[#00BFA5]/60'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Prominent "Let's Talk" CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <a
            href={buildRoutePath('contact')}
            onClick={(e) => handleLinkClick(e, 'contact')}
            className="hidden md:inline-flex items-center justify-center gap-1.5 px-5 py-2 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Let's Talk</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#DCE5EE] bg-[#F4F7FA] text-[#091929] hover:border-[#00BFA5] hover:text-[#008975] transition-colors cursor-pointer"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <nav
          className="md:hidden border-t border-[#DCE5EE] bg-white px-5 py-4 space-y-1 shadow-xl shadow-[#091929]/12"
          aria-label="Mobile navigation"
        >
          {navLinks.map((link) => (
            <a
              key={link.route}
              href={buildRoutePath(link.route)}
              onClick={(e) => handleLinkClick(e, link.route)}
              className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeRoute === link.route
                  ? 'bg-[#091929] text-white'
                  : 'text-[#334155] hover:bg-[#F4F7FA] hover:text-[#091929]'
              }`}
            >
              {link.label}
            </a>
          ))}
          <div className="pt-3 border-t border-[#DCE5EE] mt-2 flex flex-col gap-2">
            <a
              href={buildRoutePath('contact')}
              onClick={(e) => handleLinkClick(e, 'contact')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              <span>Let's Talk</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
            <a
              href={buildRoutePath('quote')}
              onClick={(e) => handleLinkClick(e, 'quote')}
              className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm gd-btn-secondary cursor-pointer"
            >
              Get a Quote
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
