import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { PageRoute } from '../types/models';
import { BrandMark } from './BrandMark';

interface NavbarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
}

const NAV_LINKS: Array<{ route: PageRoute; label: string }> = [
  { route: 'about', label: 'About' },
  { route: 'services', label: 'Services' },
  { route: 'portfolio', label: 'Portfolio' },
  { route: 'pricing', label: 'Pricing' },
  { route: 'contact', label: 'Contact' },
];

export function Navbar({ activeRoute, onNavigate }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleNav = (route: PageRoute) => {
    setMenuOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#061421]/88 backdrop-blur-md border-b border-[#1B3B49]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00F6D5] rounded-md shrink-0 transition-opacity hover:opacity-90"
          aria-label="Genius Digital home"
        >
          <BrandMark inverted size="sm" />
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          className="hidden md:flex items-center gap-7"
          aria-label="Primary navigation"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeRoute === link.route;
            return (
              <button
                key={link.route}
                type="button"
                onClick={() => handleNav(link.route)}
                className={`relative text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-[#00F6D5] border-[#00F6D5]'
                    : 'text-[#A8BBC5] border-transparent hover:text-[#F5FAFC] hover:border-[#00BFA5]/60'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('quote')}
            className="hidden md:inline-flex items-center justify-center px-5 py-2 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            Request a Quote
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#1B3B49] bg-[#102C38] text-[#F5FAFC] hover:border-[#00F6D5]/60 hover:text-[#00F6D5] transition-colors cursor-pointer"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <nav
          className="md:hidden border-t border-[#1B3B49] bg-[#102C38] px-5 py-4 space-y-1 shadow-2xl shadow-black/40"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            onClick={() => handleNav('home')}
            className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeRoute === 'home'
                ? 'bg-[#00F6D5]/12 text-[#00F6D5] border border-[#00F6D5]/30'
                : 'text-[#A8BBC5] hover:bg-[#143645] hover:text-[#F5FAFC]'
            }`}
          >
            Home
          </button>
          {NAV_LINKS.map((link) => (
            <button
              key={link.route}
              type="button"
              onClick={() => handleNav(link.route)}
              className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeRoute === link.route
                  ? 'bg-[#00F6D5]/12 text-[#00F6D5] border border-[#00F6D5]/30'
                  : 'text-[#A8BBC5] hover:bg-[#143645] hover:text-[#F5FAFC]'
              }`}
            >
              {link.label}
            </button>
          ))}
          <div className="pt-3 border-t border-[#1B3B49] mt-2">
            <button
              type="button"
              onClick={() => handleNav('quote')}
              className="w-full px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              Request a Quote
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
