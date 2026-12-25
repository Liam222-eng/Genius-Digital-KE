import React, { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import type { NavLabelsConfig, PageRoute } from '../types/models';
import { BrandMark } from './BrandMark';

interface NavbarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  navLabels?: NavLabelsConfig;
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

export function Navbar({ activeRoute, onNavigate, navLabels }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = DEFAULT_NAV_ITEMS.map((item) => ({
    route: item.route,
    label: navLabels?.[item.key]?.trim() || item.fallback,
  }));

  const handleNav = (route: PageRoute) => {
    setMenuOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0F2532]/90 backdrop-blur-md border-b border-[#16404A]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Official Genius Digital Logo */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00F6C5] rounded-md shrink-0 transition-opacity hover:opacity-90"
          aria-label="Genius Digital home"
        >
          <BrandMark inverted size="sm" />
        </button>

        {/* Zone 2: Centered Navigation Links */}
        <nav
          className="hidden md:flex items-center gap-6 lg:gap-7"
          aria-label="Primary navigation"
        >
          {navLinks.map((link) => {
            const isActive = activeRoute === link.route;
            return (
              <button
                key={link.route}
                type="button"
                onClick={() => handleNav(link.route)}
                className={`relative text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-[#00F6C5] border-[#00F6C5]'
                    : 'text-[#AABBC7] border-transparent hover:text-[#F4F7FA] hover:border-[#00BFA5]/70'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Prominent "Let's Talk" CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('contact')}
            className="hidden md:inline-flex items-center justify-center gap-1.5 px-5 py-2 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Let's Talk</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#16404A] bg-[#091929] text-[#F4F7FA] hover:border-[#00F6C5]/60 hover:text-[#00F6C5] transition-colors cursor-pointer"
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
          className="md:hidden border-t border-[#16404A] bg-[#0F2532] px-5 py-4 space-y-1 shadow-2xl shadow-black/50"
          aria-label="Mobile navigation"
        >
          {navLinks.map((link) => (
            <button
              key={link.route}
              type="button"
              onClick={() => handleNav(link.route)}
              className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeRoute === link.route
                  ? 'bg-[#00F6C5]/14 text-[#00F6C5] border border-[#00F6C5]/35'
                  : 'text-[#AABBC7] hover:bg-[#16404A] hover:text-[#F4F7FA]'
              }`}
            >
              {link.label}
            </button>
          ))}
          <div className="pt-3 border-t border-[#16404A] mt-2 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => handleNav('contact')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              <span>Let's Talk</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleNav('quote')}
              className="w-full px-4 py-2.5 text-sm gd-btn-secondary cursor-pointer"
            >
              Get a Quote
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
