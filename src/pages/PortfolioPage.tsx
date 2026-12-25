import React, { useMemo, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import type { PortfolioItem } from '../types/models';
import { BrandedMedia } from '../components/BrandedMedia';

interface PortfolioPageProps {
  portfolio: PortfolioItem[];
  onOpenProject: (item: PortfolioItem) => void;
}

export function PortfolioPage({ portfolio, onOpenProject }: PortfolioPageProps) {
  const categories = useMemo(() => {
    const uniq = Array.from(new Set(portfolio.map((p) => p.category)));
    return ['All', ...uniq];
  }, [portfolio]);

  const [activeCategory, setActiveCategory] = useState('All');

  const filtered = useMemo(() => {
    if (activeCategory === 'All') return portfolio;
    return portfolio.filter((p) => p.category === activeCategory);
  }, [portfolio, activeCategory]);

  return (
    <div className="space-y-12 pb-6">
      <section className="gd-ambient-hero border-b border-[#16404A]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-medium text-[#00F6C5]">Portfolio</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F4F7FA] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Selected projects, <span className="gd-mint-text-glow">visual direction,</span> and documentation
          </h1>
          <p className="text-base text-[#AABBC7] leading-relaxed max-w-3xl">
            Browse by discipline and open any item to inspect full image galleries or attached approved documents. Entries marked as sample showcase are replaceable placeholders pending owner-approved client assets.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
        {/* Interactive Category Filter */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0F2532] border border-[#16404A] rounded-lg w-fit">
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#00F6C5] text-[#091929]'
                    : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-12 text-center">
            <p className="text-base font-medium text-[#F4F7FA]">No portfolio items in this category yet.</p>
            <p className="text-sm text-[#AABBC7] mt-1">
              Switch filters to view available entries or add owner-approved projects in the Admin Dashboard.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {filtered.map((item) => (
              <article key={item.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => onOpenProject(item)}
                  className="text-left cursor-pointer bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden gd-card-hover focus-visible:outline-2 focus-visible:outline-[#00F6C5] flex flex-col h-full"
                >
                  <BrandedMedia
                    src={item.coverImageUrl}
                    alt={item.title}
                    fallbackLabel={item.title}
                    className="aspect-[4/3] border-b border-[#16404A]"
                  />
                  <div className="p-6 flex flex-col flex-1">
                    <p className="text-xs text-[#AABBC7] mb-1.5">
                      <span className="text-[#00BFA5]">{item.category}</span>
                      {item.isSample && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Sample showcase</span>
                        </>
                      )}
                      {item.documentUrl && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="inline-flex items-center gap-1 text-[#00F6C5]">
                            <FileText className="w-3 h-3" aria-hidden="true" />
                            Document included
                          </span>
                        </>
                      )}
                    </p>
                    <h2 className="text-xl font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors flex items-center justify-between gap-2">
                      <span>{item.title}</span>
                      <ArrowUpRight
                        className="w-4 h-4 shrink-0 text-[#00F6C5] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </h2>
                    <p className="text-sm text-[#AABBC7] leading-relaxed mt-2 flex-1">{item.summary}</p>
                    {item.deliverablesLabel && (
                      <p className="text-xs text-[#AABBC7]/85 mt-4 pt-3 border-t border-[#16404A]">
                        {item.deliverablesLabel}
                      </p>
                    )}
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
