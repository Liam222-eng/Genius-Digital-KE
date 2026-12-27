import React from 'react';
import { ArrowLeft, ArrowRight, Compass } from 'lucide-react';
import type { PageRoute } from '../types/models';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';

interface NotFoundPageProps {
  missingPath: string;
  onNavigate: (route: PageRoute) => void;
}

const QUICK_LINKS: Array<{ route: PageRoute; label: string; description: string }> = [
  { route: 'services', label: 'Services', description: 'Explore web, brand, data, and digital solutions.' },
  { route: 'portfolio', label: 'Portfolio', description: 'View completed work and case studies.' },
  { route: 'pricing', label: 'Pricing', description: 'Check transparent packages and starting guides.' },
  { route: 'contact', label: 'Contact', description: 'Reach our Nairobi team directly.' },
];

export function NotFoundPage({ missingPath, onNavigate }: NotFoundPageProps) {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: PageRoute) => {
    if (isPlainLeftClick(e)) {
      e.preventDefault();
      onNavigate(route);
    }
  };

  return (
    <section className="gd-ambient-hero min-h-[68vh] flex items-center bg-white">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-20 text-center space-y-8">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#00BFA5]/40 bg-[#00BFA5]/10 text-xs font-semibold text-[#008975]">
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          Error 404 — Page Not Found
        </div>

        <div className="space-y-4">
          <h1
            className="font-bold tracking-tight text-[#091929]"
            style={{ fontSize: 'clamp(2.2rem, 4.5vw, 3.6rem)' }}
          >
            We couldn&apos;t find that page
          </h1>
          <p className="text-base text-[#475569] max-w-xl mx-auto leading-relaxed">
            The address{' '}
            <code className="px-2 py-0.5 rounded bg-[#F4F7FA] border border-[#DCE5EE] text-[#091929] font-mono text-sm break-all">
              {missingPath || '/'}
            </code>{' '}
            does not exist or may have moved.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href={buildRoutePath('home')}
            onClick={(e) => handleLinkClick(e, 'home')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm gd-btn-primary"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Home
          </a>
          <a
            href={buildRoutePath('quote')}
            onClick={(e) => handleLinkClick(e, 'quote')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm gd-btn-secondary"
          >
            Request a Quote
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6 text-left">
          {QUICK_LINKS.map((item) => (
            <a
              key={item.route}
              href={buildRoutePath(item.route)}
              onClick={(e) => handleLinkClick(e, item.route)}
              className="group gd-dark-surface rounded-xl border border-[#16404A] bg-[#091929] p-4 hover:border-[#00F6C5]/70 transition-colors shadow-md shadow-[#091929]/10"
            >
              <p className="text-sm font-semibold text-white group-hover:text-[#00F6C5] transition-colors">
                {item.label}
              </p>
              <p className="text-xs text-[#AABBC7] mt-1 leading-relaxed">{item.description}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
