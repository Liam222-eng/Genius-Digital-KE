import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Quote,
  Sparkles,
} from 'lucide-react';
import type {
  HomepageTestimonialItem,
  HomepageTestimonialsConfig,
  PageRoute,
  PortfolioItem,
} from '../types/models';
import { isValidSafeUrl } from '../lib/format';
import { getProjectDisplayImage } from '../lib/portfolioRepository';
import { BrandedMedia } from './BrandedMedia';
import { CmsImage } from './CmsImage';

interface TestimonialsCarouselSectionProps {
  config: HomepageTestimonialsConfig;
  testimonials: HomepageTestimonialItem[];
  publishedPortfolio: PortfolioItem[];
  onOpenProject: (item: PortfolioItem) => void;
  onNavigate: (route: PageRoute) => void;
}

type CarouselSlide =
  | {
      id: string;
      kind: 'testimonial';
      testimonial: HomepageTestimonialItem;
    }
  | {
      id: string;
      kind: 'story';
      project: PortfolioItem;
    };

type FilterTab = 'all' | 'testimonial' | 'story';

const AUTO_ADVANCE_MS = 6500;

export function TestimonialsCarouselSection({
  config,
  testimonials,
  publishedPortfolio,
  onOpenProject,
  onNavigate,
}: TestimonialsCarouselSectionProps) {
  // Prioritize real client success stories with verified results, then non-sample published projects,
  // and only fall back to published sample showcases (labeled honestly) when no real client stories exist yet.
  const storyProjects = useMemo(() => {
    const withResults = publishedPortfolio.filter(
      (p) => Boolean(p.results && p.results.trim()) && !p.isSample,
    );
    const nonSample = publishedPortfolio.filter(
      (p) => !p.isSample && !(p.results && p.results.trim()),
    );
    if (withResults.length > 0 || nonSample.length > 0) {
      return [...withResults, ...nonSample].slice(0, 6);
    }
    return publishedPortfolio.slice(0, 4);
  }, [publishedPortfolio]);

  const allSlides = useMemo<CarouselSlide[]>(() => {
    const tSlides: CarouselSlide[] = testimonials.map((t) => ({
      id: `t-${t.id}`,
      kind: 'testimonial',
      testimonial: t,
    }));
    const sSlides: CarouselSlide[] = storyProjects.map((p) => ({
      id: `s-${p.id}`,
      kind: 'story',
      project: p,
    }));
    // Interleave when both exist so visitors experience both voices and project stories
    if (tSlides.length > 0 && sSlides.length > 0) {
      const merged: CarouselSlide[] = [];
      const maxLen = Math.max(tSlides.length, sSlides.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (i < tSlides.length) merged.push(tSlides[i]);
        if (i < sSlides.length) merged.push(sSlides[i]);
      }
      return merged;
    }
    return [...tSlides, ...sSlides];
  }, [testimonials, storyProjects]);

  const hasBothKinds = testimonials.length > 0 && storyProjects.length > 0;
  const [filter, setFilter] = useState<FilterTab>('all');

  const slides = useMemo(() => {
    if (filter === 'all' || !hasBothKinds) return allSlides;
    return allSlides.filter((s) => s.kind === filter);
  }, [allSlides, filter, hasBothKinds]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const [isPausedByInteraction, setIsPausedByInteraction] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [filter, slides.length]);

  useEffect(() => {
    if (!isPlaying || isPausedByInteraction || slides.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, isPausedByInteraction, slides.length]);

  const goPrev = () => {
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(delta) > 45) {
      if (delta > 0) goNext();
      else goPrev();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  };

  const eyebrow = config.eyebrow?.trim() || 'Testimonials & Success Stories';
  const heading =
    config.heading?.trim() && config.heading.trim() !== 'What our clients say'
      ? config.heading.trim()
      : testimonials.length > 0 && storyProjects.length > 0
        ? 'Client feedback & project success stories'
        : testimonials.length > 0
          ? 'What our clients say'
          : 'Success stories & featured showcases';
  const description =
    config.description?.trim() ||
    'Verified client testimonials and published project outcomes from across our web, software, brand, and digital work.';

  return (
    <section
      className="bg-white border-t border-[#DCE5EE] py-20"
      aria-roledescription="carousel"
      aria-label="Customer testimonials and success stories"
      onMouseEnter={() => setIsPausedByInteraction(true)}
      onMouseLeave={() => setIsPausedByInteraction(false)}
      onFocus={() => setIsPausedByInteraction(true)}
      onBlur={() => setIsPausedByInteraction(false)}
      onKeyDown={handleKeyDown}
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-sm font-semibold text-[#008975]">{eyebrow}</p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#091929]">
              {heading}
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">{description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {hasBothKinds && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE]"
                role="tablist"
                aria-label="Filter carousel slides"
              >
                {(
                  [
                    { id: 'all', label: `All (${allSlides.length})` },
                    { id: 'testimonial', label: `Testimonials (${testimonials.length})` },
                    { id: 'story', label: `Stories (${storyProjects.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filter === tab.id
                        ? 'bg-[#091929] text-white'
                        : 'text-[#475569] hover:text-[#091929]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {slides.length > 1 && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="w-9 h-9 rounded-full border border-[#DCE5EE] bg-[#F4F7FA] text-[#475569] hover:text-[#091929] hover:border-[#00BFA5] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                  title={isPlaying ? 'Pause auto-play' : 'Resume auto-play'}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={goPrev}
                  className="w-10 h-10 rounded-full border border-[#DCE5EE] bg-white text-[#091929] hover:text-[#008975] hover:border-[#00BFA5] flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="w-10 h-10 rounded-full border border-[#DCE5EE] bg-white text-[#091929] hover:text-[#008975] hover:border-[#00BFA5] flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                  aria-label="Next slide"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Slides Viewport */}
        {slides.length === 0 ? (
          <div className="gd-dark-surface rounded-2xl border border-[#16404A] bg-[#091929] p-8 sm:p-12 text-center space-y-4 shadow-lg shadow-[#091929]/10">
            <Quote className="w-8 h-8 text-[#00F6C5] mx-auto" aria-hidden="true" />
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h3 className="text-lg font-semibold text-white">
                Verified client stories coming soon
              </h3>
              <p className="text-sm text-[#AABBC7] leading-relaxed">
                We only publish authentic testimonials and project outcomes shared with explicit client approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              Start a Project
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div
            className="gd-dark-surface overflow-hidden rounded-2xl border border-[#16404A] bg-[#091929] shadow-xl shadow-[#091929]/12"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            aria-live="polite"
          >
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
            >
              {slides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className="w-full shrink-0"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`Slide ${idx + 1} of ${slides.length}`}
                >
                  {slide.kind === 'testimonial' ? (
                    <article className="relative p-7 sm:p-10 lg:p-12 min-h-[300px] sm:min-h-[320px] flex flex-col justify-between gap-8 overflow-hidden">
                      <div
                        className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-[#00F6C5]/8 blur-3xl"
                        aria-hidden="true"
                      />
                      <div className="relative space-y-5 max-w-4xl">
                        <div className="flex items-center justify-between gap-4 flex-wrap">
                          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#00F6C5]">
                            <Quote className="w-4 h-4" aria-hidden="true" />
                            Verified Client Testimonial
                          </span>
                        </div>
                        <blockquote className="text-lg sm:text-2xl font-medium text-[#F4F7FA] leading-relaxed tracking-tight">
                          “{slide.testimonial.quote}”
                        </blockquote>
                      </div>

                      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-6 border-t border-[#16404A]">
                        <div className="flex items-center gap-3.5">
                          {slide.testimonial.imageUrl && isValidSafeUrl(slide.testimonial.imageUrl) ? (
                            <CmsImage
                              src={slide.testimonial.imageUrl}
                              alt={slide.testimonial.clientName}
                              className="w-12 h-12 rounded-full object-cover border border-[#00F6C5]/40 shrink-0"
                            />
                          ) : (
                            <div
                              className="w-12 h-12 rounded-full bg-[#091929] border border-[#16404A] text-[#00F6C5] font-semibold flex items-center justify-center shrink-0 text-sm"
                              aria-hidden="true"
                            >
                              {slide.testimonial.clientName
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0]?.toUpperCase() || '')
                                .join('')}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-base font-semibold text-[#F4F7FA] truncate">
                              {slide.testimonial.clientName}
                            </p>
                            {(slide.testimonial.clientRole || slide.testimonial.company) && (
                              <p className="text-xs text-[#AABBC7] truncate">
                                {[slide.testimonial.clientRole, slide.testimonial.company]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onNavigate('quote')}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Start your project
                          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  ) : (
                    <article className="grid grid-cols-1 md:grid-cols-12 min-h-[300px] sm:min-h-[340px]">
                      <div className="md:col-span-5 bg-[#091929] border-b md:border-b-0 md:border-r border-[#16404A] overflow-hidden">
                        <BrandedMedia
                          src={getProjectDisplayImage(slide.project)}
                          alt={slide.project.title}
                          fallbackLabel={slide.project.title}
                          className="aspect-[16/10] md:aspect-auto md:h-full md:min-h-[320px]"
                          zoomOnHover={false}
                        />
                      </div>

                      <div className="md:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-5">
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#00F6C5]">
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                              {slide.project.isSample
                                ? 'Sample Showcase'
                                : slide.project.results?.trim()
                                  ? 'Success Story'
                                  : 'Featured Project'}
                            </span>
                            <span className="text-[#AABBC7]/50" aria-hidden="true">·</span>
                            <span className="text-[#00BFA5] font-medium">{slide.project.category}</span>
                            {slide.project.clientName?.trim() && (
                              <>
                                <span className="text-[#AABBC7]/50" aria-hidden="true">·</span>
                                <span className="text-[#AABBC7]">{slide.project.clientName.trim()}</span>
                              </>
                            )}
                          </div>

                          <h3 className="text-xl sm:text-2xl font-semibold text-[#F4F7FA] leading-snug">
                            {slide.project.title}
                          </h3>

                          {slide.project.results?.trim() ? (
                            <div className="rounded-xl bg-[#0F2532] border border-[#00F6C5]/30 p-4 space-y-1">
                              <p className="text-[11px] font-semibold text-[#00F6C5]">Verified Outcome</p>
                              <p className="text-sm text-white leading-relaxed">
                                {slide.project.results.trim()}
                              </p>
                            </div>
                          ) : (
                            <p className="text-sm text-[#AABBC7] leading-relaxed line-clamp-3">
                              {slide.project.summary || slide.project.description}
                            </p>
                          )}

                          {slide.project.results?.trim() && slide.project.summary?.trim() && (
                            <p className="text-xs text-[#AABBC7] leading-relaxed line-clamp-2">
                              {slide.project.summary.trim()}
                            </p>
                          )}

                          {slide.project.technologiesUsed && slide.project.technologiesUsed.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {slide.project.technologiesUsed.slice(0, 4).map((tech) => (
                                <span
                                  key={tech}
                                  className="px-2 py-0.5 text-[11px] rounded bg-[#0F2532] border border-[#16404A] text-[#AABBC7]"
                                >
                                  {tech}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#16404A]">
                          <span className="text-xs text-[#AABBC7] truncate max-w-[60%]">
                            {slide.project.deliverablesLabel ||
                              (slide.project.servicesProvided && slide.project.servicesProvided.length > 0
                                ? slide.project.servicesProvided.slice(0, 2).join(' · ')
                                : '')}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenProject(slide.project)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold gd-btn-primary cursor-pointer whitespace-nowrap shrink-0"
                          >
                            View Full Story
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pagination Dots & Footer Bar */}
        {slides.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {slides.length > 1 && (
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose slide">
                  {slides.map((s, idx) => {
                    const active = idx === safeIndex;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`Go to slide ${idx + 1}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                          active ? 'w-7 bg-[#00BFA5]' : 'w-2 bg-[#CBD5E1] hover:bg-[#091929]/50'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
              <span className="text-xs font-mono tabular-nums text-[#475569]">
                {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008975] hover:text-[#091929] underline underline-offset-4 cursor-pointer transition-colors"
            >
              Explore all projects
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
