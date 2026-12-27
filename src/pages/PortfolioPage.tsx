import React, { useMemo, useState } from 'react';
import { ArrowUpRight, FileText, Star } from 'lucide-react';
import type { PortfolioCategoryRecord, PortfolioItem } from '../types/models';
import { getProjectDisplayImage, isPortfolioPubliclyVisible } from '../lib/portfolioRepository';
import { BrandedMedia } from '../components/BrandedMedia';

interface PortfolioPageProps {
  portfolio: PortfolioItem[];
  portfolioCategories?: PortfolioCategoryRecord[];
  onOpenProject: (item: PortfolioItem) => void;
}

export function PortfolioPage({
  portfolio,
  portfolioCategories = [],
  onOpenProject,
}: PortfolioPageProps) {
  // Strictly show published active projects only
  const publishedProjects = useMemo(
    () => portfolio.filter((p) => isPortfolioPubliclyVisible(p)),
    [portfolio],
  );

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of portfolioCategories) {
      if (c.active && !c.archived && c.name.trim()) {
        const key = c.name.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push(c.name.trim());
        }
      }
    }
    for (const p of publishedProjects) {
      const name = p.category?.trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    }
    return ['All', ...list];
  }, [portfolioCategories, publishedProjects]);

  const [activeCategory, setActiveCategory] = useState('All');

  const filtered = useMemo(() => {
    if (activeCategory === 'All') return publishedProjects;
    return publishedProjects.filter(
      (p) => p.category.trim().toLowerCase() === activeCategory.trim().toLowerCase(),
    );
  }, [publishedProjects, activeCategory]);

  return (
    <div className="bg-white pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-semibold text-[#008975]">Our Work &amp; Portfolio</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#091929] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Selected projects, <span className="gd-mint-text-glow">visual direction,</span> and documentation
          </h1>
          <p className="text-base text-[#475569] leading-relaxed max-w-3xl">
            Browse published work by category and open any project to inspect image galleries, technologies, outcomes, or approved supporting documentation.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 space-y-10">
        {/* Interactive Category Filter */}
        {categories.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F4F7FA] border border-[#DCE5EE] rounded-lg w-fit">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#091929] text-white'
                      : 'text-[#475569] hover:text-[#091929]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl p-12 text-center">
            <p className="text-base font-medium text-[#091929]">
              {publishedProjects.length === 0
                ? 'Published portfolio projects will appear here soon.'
                : 'No published projects in this category yet.'}
            </p>
            <p className="text-sm text-[#475569] mt-1">
              {publishedProjects.length === 0
                ? 'Check back shortly or request a quote to discuss your project.'
                : 'Choose another category above to explore available work.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {filtered.map((item) => (
              <article key={item.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => onOpenProject(item)}
                  className="gd-dark-surface text-left cursor-pointer bg-[#091929] border border-[#16404A] rounded-2xl overflow-hidden gd-card-hover shadow-lg shadow-[#091929]/10 focus-visible:outline-2 focus-visible:outline-[#00BFA5] flex flex-col h-full"
                >
                  <BrandedMedia
                    src={getProjectDisplayImage(item)}
                    alt={item.title}
                    fallbackLabel={item.title}
                    className="aspect-[4/3] border-b border-[#16404A]"
                  />
                  <div className="p-6 flex flex-col flex-1">
                    <p className="text-xs text-[#AABBC7] mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span className="text-[#00F6C5] font-medium">{item.category}</span>
                      {item.featured && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#00F6C5]">
                            <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                            Featured
                          </span>
                        </>
                      )}
                      {item.isSample && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Sample showcase</span>
                        </>
                      )}
                      {item.documentUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#00F6C5]">
                            <FileText className="w-3 h-3" aria-hidden="true" />
                            Document
                          </span>
                        </>
                      )}
                    </p>
                    <h2 className="text-xl font-semibold text-white group-hover:text-[#00F6C5] transition-colors flex items-center justify-between gap-2">
                      <span>{item.title}</span>
                      <ArrowUpRight
                        className="w-4 h-4 shrink-0 text-[#00F6C5] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </h2>
                    <p className="text-sm text-[#AABBC7] leading-relaxed mt-2 flex-1">{item.summary}</p>
                    <div className="mt-4 pt-3 border-t border-[#16404A] flex items-center justify-between gap-3">
                      <span className="text-xs text-[#AABBC7]/85 truncate">
                        {item.deliverablesLabel ||
                          (item.servicesProvided && item.servicesProvided.length > 0
                            ? item.servicesProvided.slice(0, 3).join(' · ')
                            : item.clientName || '')}
                      </span>
                      <span className="text-xs font-semibold text-[#00F6C5] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        View Project
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
