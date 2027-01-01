import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Link2,
  MessageCircle,
  Search,
  Share2,
  X,
} from 'lucide-react';
import type { BlogPostRecord, PageRoute, SiteSettings } from '../types/models';
import {
  BLOG_EDITORIAL_CATEGORIES,
  BLOG_HERO_IMAGE,
  estimateReadingTimeMinutes,
  formatBlogDate,
  parseArticleBlocks,
  postMatchesEditorialCategory,
  resolveBlogCategoryMeta,
} from '../data/blogEditorial';
import { buildRoutePath, CANONICAL_SITE_ORIGIN, isPlainLeftClick } from '../lib/routing';
import { buildWhatsAppUrl } from '../lib/format';

interface BlogPageProps {
  posts: BlogPostRecord[];
  settings: SiteSettings;
  activeSlug?: string;
  postsLoaded?: boolean;
  onSlugChange?: (slug: string, replace?: boolean) => void;
  onNavigate: (route: PageRoute) => void;
}

export function BlogPage({
  posts,
  settings,
  activeSlug = '',
  postsLoaded = true,
  onSlugChange,
  onNavigate,
}: BlogPageProps) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [localActiveSlug, setLocalActiveSlug] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const articlesSectionRef = useRef<HTMLElement | null>(null);

  // Defence-in-depth: publicly render only published, non-archived articles
  const publishedPosts = useMemo(
    () =>
      posts.filter((p) => p.published === true && (!p.status || p.status === 'published')),
    [posts],
  );

  const effectiveSlug = onSlugChange ? activeSlug : localActiveSlug;

  const activePost = useMemo(() => {
    if (!effectiveSlug) return null;
    const norm = effectiveSlug.trim().toLowerCase();
    return publishedPosts.find((p) => (p.slug || p.id).toLowerCase() === norm) || null;
  }, [publishedPosts, effectiveSlug]);

  const missingSlug = Boolean(effectiveSlug && postsLoaded && !activePost);

  useEffect(() => {
    if (effectiveSlug) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      setCopiedLink(false);
    }
  }, [effectiveSlug]);

  const openPost = (post: BlogPostRecord) => {
    const slug = (post.slug || post.id).trim();
    if (onSlugChange) {
      onSlugChange(slug);
    } else {
      setLocalActiveSlug(slug);
    }
  };

  const closePost = () => {
    if (onSlugChange) {
      onSlugChange('');
    } else {
      setLocalActiveSlug('');
    }
  };

  const handleSelectCategory = (nextCat: string) => {
    setCategory(nextCat);
    if (articlesSectionRef.current) {
      articlesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    if (articlesSectionRef.current) {
      articlesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleClearFilters = () => {
    setCategory('All');
    setSearchInput('');
    setAppliedSearch('');
  };

  const activeQuery = (appliedSearch || searchInput).trim().toLowerCase();

  const filteredPosts = useMemo(() => {
    return publishedPosts.filter((p) => {
      if (!postMatchesEditorialCategory(p.category, category)) return false;
      if (!activeQuery) return true;
      const haystack = [
        p.title,
        p.excerpt,
        p.category,
        p.authorName,
        ...(p.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(activeQuery);
    });
  }, [publishedPosts, category, activeQuery]);

  // Popular Posts uses actual published records only (prioritizing featured, then latest)
  const popularPosts = useMemo(() => {
    return [...publishedPosts]
      .sort(
        (a, b) =>
          Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
          (b.publishedAt || '').localeCompare(a.publishedAt || ''),
      )
      .slice(0, 4);
  }, [publishedPosts]);

  // Related articles for the dynamic article detail view
  const relatedPosts = useMemo(() => {
    if (!activePost) return [];
    const targetCat = resolveBlogCategoryMeta(activePost.category).name;
    const sameCat = publishedPosts.filter(
      (p) => p.id !== activePost.id && resolveBlogCategoryMeta(p.category).name === targetCat,
    );
    const others = publishedPosts.filter(
      (p) => p.id !== activePost.id && resolveBlogCategoryMeta(p.category).name !== targetCat,
    );
    return [...sameCat, ...others].slice(0, 3);
  }, [activePost, publishedPosts]);

  const articleBlocks = useMemo(
    () => (activePost ? parseArticleBlocks(activePost.content || activePost.excerpt) : []),
    [activePost],
  );

  // ==================== DYNAMIC ARTICLE DETAIL PAGE (/blog/:slug) ====================
  if (effectiveSlug && !missingSlug && !postsLoaded) {
    return (
      <div className="bg-white min-h-[60vh] flex items-center justify-center px-5 py-20">
        <p className="text-sm text-[#475569]">Loading article…</p>
      </div>
    );
  }

  if (activePost) {
    const catMeta = resolveBlogCategoryMeta(activePost.category);
    const readingTime = estimateReadingTimeMinutes(activePost.content, activePost.readingTimeMinutes);
    const heroImage = activePost.featuredImageUrl?.trim() || catMeta.image;
    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}${buildRoutePath('blog', {
      blogSlug: activePost.slug || activePost.id,
    })}`;
    const shareText = `${activePost.title} — ${settings.businessName}`;

    const handleCopyLink = async () => {
      try {
        await navigator.clipboard.writeText(canonicalUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2500);
      } catch {
        // Fallback ignored cleanly when clipboard API is unavailable
      }
    };

    const handleNativeShare = async () => {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: activePost.title, text: activePost.excerpt, url: canonicalUrl });
        } catch {
          // User cancelled share sheet
        }
      } else {
        await handleCopyLink();
      }
    };

    return (
      <div className="bg-white text-[#091929]">
        {/* Article Header */}
        <section className="border-b border-[#DCE5EE] bg-gradient-to-br from-[#FFFFFF] via-[#F4F7FA] to-[#E6F4F2]">
          <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-10 pb-12 sm:pt-14 sm:pb-16 space-y-6">
            <a
              href="/blog"
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  closePost();
                }
              }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#008975] hover:text-[#091929] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Blog
            </a>

            <div className="space-y-4 max-w-3xl">
              <p className="text-xs font-semibold tracking-wide text-[#008975]">
                {activePost.category}
              </p>
              <h1
                className="font-display font-bold tracking-[-0.03em] leading-[1.1] text-[#091929]"
                style={{ fontSize: 'clamp(1.9rem, 3.8vw, 3rem)', textWrap: 'balance' }}
              >
                {activePost.title}
              </h1>
              {activePost.excerpt && (
                <p className="text-base sm:text-lg text-[#334155] leading-relaxed">
                  {activePost.excerpt}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-sm text-[#475569] tabular-nums">
                <span className="font-medium text-[#091929]">{activePost.authorName}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={activePost.publishedAt}>{formatBlogDate(activePost.publishedAt)}</time>
                <span aria-hidden="true">·</span>
                <span>{readingTime} min read</span>
              </div>
            </div>

            {/* Share links */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-[#475569] mr-1">Share:</span>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] bg-white text-[#091929] hover:border-[#008975] hover:text-[#008975] transition-colors cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#008975]" /> : <Link2 className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy link'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${canonicalUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] bg-white text-[#091929] hover:border-[#008975] hover:text-[#008975] transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] bg-white text-[#091929] hover:border-[#008975] hover:text-[#008975] transition-colors"
              >
                LinkedIn
              </a>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(canonicalUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] bg-white text-[#091929] hover:border-[#008975] hover:text-[#008975] transition-colors"
              >
                X
              </a>
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex sm:hidden items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] bg-white text-[#091929] cursor-pointer"
                aria-label="Share article"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>
        </section>

        {/* Featured Image */}
        <div className="max-w-5xl mx-auto px-5 sm:px-8 -mt-4 sm:-mt-8 relative z-10">
          <div className="aspect-[16/9] rounded-2xl overflow-hidden border border-[#DCE5EE] bg-[#0F2532] shadow-lg shadow-[#091929]/10">
            <img
              src={heroImage}
              alt={activePost.title}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                if (e.currentTarget.src !== catMeta.image) {
                  e.currentTarget.src = catMeta.image;
                }
              }}
            />
          </div>
        </div>

        {/* Reading Canvas */}
        <article className="max-w-3xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
          <div className="space-y-6 text-[16px] sm:text-[17px] leading-[1.82] text-[#1E293B]">
            {articleBlocks.map((block, idx) => {
              if (block.type === 'h2') {
                return (
                  <h2
                    key={idx}
                    className="font-display text-2xl sm:text-[1.65rem] font-bold tracking-[-0.02em] text-[#091929] pt-5 leading-snug"
                  >
                    {block.text}
                  </h2>
                );
              }
              if (block.type === 'h3') {
                return (
                  <h3
                    key={idx}
                    className="font-display text-lg sm:text-xl font-semibold text-[#091929] pt-3 leading-snug"
                  >
                    {block.text}
                  </h3>
                );
              }
              if (block.type === 'ul') {
                return (
                  <ul key={idx} className="list-disc pl-6 space-y-2.5 text-[#334155]">
                    {block.items.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                );
              }
              if (block.type === 'ol') {
                return (
                  <ol key={idx} className="list-decimal pl-6 space-y-2.5 text-[#334155]">
                    {block.items.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ol>
                );
              }
              return (
                <p key={idx} className={idx === 0 ? 'text-[#091929] font-normal' : 'text-[#334155]'}>
                  {block.text}
                </p>
              );
            })}
          </div>

          {activePost.tags && activePost.tags.length > 0 && (
            <div className="mt-10 pt-6 border-t border-[#DCE5EE] flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569]">
              <span className="font-semibold text-[#091929]">Topics:</span>
              {activePost.tags.map((tag, idx) => (
                <React.Fragment key={tag}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span>{tag}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Request a Quote CTA */}
          <div className="mt-12 rounded-2xl bg-[#091929] text-white p-7 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2 max-w-lg">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                Need Professional Help?
              </h2>
              <p className="text-sm text-[#AABBC7] leading-relaxed">
                Get expert advice and practical digital solutions tailored for your business or organization.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('quote')}
                className="px-5 py-2.5 rounded-xl bg-[#00F6C5] text-[#091929] font-semibold text-sm hover:bg-[#00BFA5] transition-colors cursor-pointer whitespace-nowrap"
              >
                Request a Quote
              </button>
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappDigits,
                  `Hello ${settings.businessName}, I just read "${activePost.title}" on your blog and would like to discuss a project.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 rounded-xl border border-[#16404A] bg-[#0F2532] text-white font-semibold text-sm hover:border-[#00F6C5]/60 transition-colors whitespace-nowrap"
              >
                WhatsApp Us
              </a>
            </div>
          </div>
        </article>

        {/* Related Articles */}
        {relatedPosts.length > 0 && (
          <section className="border-t border-[#DCE5EE] bg-[#F4F7FA]">
            <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-[#091929]">
                  Related Articles
                </h2>
                <a
                  href="/blog"
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      closePost();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#008975] hover:text-[#091929] transition-colors"
                >
                  All Articles
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {relatedPosts.map((rel) => {
                  const relCat = resolveBlogCategoryMeta(rel.category);
                  const relMins = estimateReadingTimeMinutes(rel.content, rel.readingTimeMinutes);
                  const relHref = buildRoutePath('blog', { blogSlug: rel.slug || rel.id });
                  return (
                    <article
                      key={rel.id}
                      className="group bg-white rounded-2xl border border-[#DCE5EE] overflow-hidden flex flex-col hover:border-[#008975]/50 transition-colors"
                    >
                      <a
                        href={relHref}
                        onClick={(e) => {
                          if (isPlainLeftClick(e)) {
                            e.preventDefault();
                            openPost(rel);
                          }
                        }}
                        className="flex flex-col flex-1"
                      >
                        <div className="aspect-[16/10] bg-[#F4F7FA] overflow-hidden">
                          <img
                            src={rel.featuredImageUrl?.trim() || relCat.image}
                            alt={rel.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            onError={(e) => {
                              if (e.currentTarget.src !== relCat.image) {
                                e.currentTarget.src = relCat.image;
                              }
                            }}
                          />
                        </div>
                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#008975]">{rel.category}</p>
                            <h3 className="font-display text-base font-bold text-[#091929] group-hover:text-[#008975] transition-colors leading-snug line-clamp-2">
                              {rel.title}
                            </h3>
                            <p className="text-sm text-[#475569] line-clamp-2 leading-relaxed">
                              {rel.excerpt}
                            </p>
                          </div>
                          <p className="text-xs text-[#64748B] tabular-nums">
                            {formatBlogDate(rel.publishedAt)} · {relMins} min read
                          </p>
                        </div>
                      </a>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </div>
    );
  }

  // ==================== BLOG EDITORIAL HOMEPAGE (/blog) ====================
  return (
    <div className="bg-white text-[#091929] pb-20">
      {/* 1. Wide Editorial Hero */}
      <section className="relative overflow-hidden border-b border-[#DCE5EE] bg-gradient-to-br from-[#FFFFFF] via-[#F4F7FA] to-[#E6F4F1]">
        {/* Subtle network-inspired editorial line detail */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.22]"
          viewBox="0 0 1200 420"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <path d="M-20 340 L180 260 L380 310 L590 190 L820 240 L1020 120 L1220 170" stroke="#00BFA5" strokeWidth="1" />
          <path d="M80 60 L260 150 L490 90 L700 200 L940 70 L1180 120" stroke="#16404A" strokeWidth="0.7" opacity="0.45" />
          <circle cx="180" cy="260" r="3" fill="#00BFA5" />
          <circle cx="380" cy="310" r="2.5" fill="#16404A" opacity="0.6" />
          <circle cx="590" cy="190" r="3" fill="#00BFA5" />
          <circle cx="260" cy="150" r="2.5" fill="#16404A" opacity="0.5" />
        </svg>

        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
              <p className="text-xs font-semibold tracking-wide text-[#008975]">
                Genius Digital Editorial
              </p>
              <h1
                className="font-display font-bold tracking-[-0.03em] leading-[1.08] text-[#091929]"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.4rem)', textWrap: 'balance' }}
              >
                Insights, Ideas &amp; Digital Knowledge
              </h1>
              <p className="text-[16px] sm:text-[17px] text-[#091929]/90 leading-[1.68] max-w-2xl">
                Welcome to the Genius Digital Blog — your resource for practical technology insights, creative inspiration and digital business knowledge.
              </p>
              <p className="text-[15px] text-[#475569] leading-[1.7] max-w-2xl">
                Explore helpful articles covering website development, software solutions, IT support, cybersecurity, graphic design, branding, digital marketing and data analysis.
              </p>
              <p className="text-sm font-semibold text-[#008975] pt-1">
                Learn. Innovate. Grow Digitally.
              </p>
            </div>

            <div className="lg:col-span-5 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-[#DCE5EE] bg-[#0F2532] shadow-lg shadow-[#091929]/10 aspect-[16/10] lg:aspect-auto lg:min-h-[320px]">
                <img
                  src={BLOG_HERO_IMAGE}
                  alt="Modern Nairobi digital technology and software workspace at Genius Digital"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Photographic Category Navigation (zero decorative icons) */}
      <section className="border-b border-[#DCE5EE] bg-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 sm:py-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#091929]">
                Browse by Category
              </h2>
              <p className="text-sm text-[#475569]">
                Choose a topic to filter practical guides and digital business insights.
              </p>
            </div>
            {category !== 'All' && (
              <button
                type="button"
                onClick={() => setCategory('All')}
                className="text-sm font-semibold text-[#008975] hover:text-[#091929] underline underline-offset-4 cursor-pointer whitespace-nowrap"
              >
                Show All Categories
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {BLOG_EDITORIAL_CATEGORIES.map((cat) => {
              const isSelected = category === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => handleSelectCategory(isSelected ? 'All' : cat.name)}
                  aria-pressed={isSelected}
                  className={`group text-left rounded-2xl overflow-hidden border transition-all flex flex-col cursor-pointer ${
                    isSelected
                      ? 'border-[#008975] bg-[#F4F7FA] ring-2 ring-[#00BFA5]/25'
                      : 'border-[#DCE5EE] bg-white hover:border-[#008975]/55'
                  }`}
                >
                  <div className="w-full aspect-[4/3] bg-[#0F2532] overflow-hidden">
                    <img
                      src={cat.image}
                      alt={cat.imageAlt}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-4 space-y-1.5 flex-1">
                    <h3
                      className={`font-display text-[14px] font-bold leading-snug ${
                        isSelected ? 'text-[#008975]' : 'text-[#091929] group-hover:text-[#008975]'
                      }`}
                    >
                      {cat.name}
                    </h3>
                    <p className="text-xs text-[#475569] leading-relaxed line-clamp-2">
                      {cat.shortDescription}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Main Content: Latest Articles (3 columns desktop) + Right Sidebar */}
      <main
        ref={articlesSectionRef}
        className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 sm:pt-14 scroll-mt-20"
      >
        {missingSlug && (
          <div className="mb-8 rounded-2xl border border-amber-300 bg-amber-50 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-950">Article not found</p>
              <p className="text-xs text-amber-900">
                No published article matches <code className="font-mono text-[#008975]">/blog/{effectiveSlug}</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={closePost}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-300 bg-white text-amber-950 hover:bg-amber-100 cursor-pointer"
            >
              View All Articles
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px] gap-10 xl:gap-12 items-start">
          {/* Main Articles Column */}
          <div className="space-y-7 min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#DCE5EE] pb-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold text-[#091929]">
                  {category === 'All' ? 'Latest Articles' : category}
                </h2>
                <p className="text-xs text-[#475569] tabular-nums">
                  {publishedPosts.length === 0
                    ? 'Editorial articles are being prepared for publication.'
                    : `Showing ${filteredPosts.length} of ${publishedPosts.length} published article${publishedPosts.length === 1 ? '' : 's'}${
                        activeQuery ? ` matching “${appliedSearch || searchInput}”` : ''
                      }.`}
                </p>
              </div>
              {(category !== 'All' || activeQuery) && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#008975] hover:text-[#091929] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>

            {!postsLoaded && publishedPosts.length === 0 ? (
              <div className="py-16 text-center text-sm text-[#475569]">
                Loading published articles…
              </div>
            ) : publishedPosts.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-10 sm:p-14 text-center space-y-4">
                <h3 className="font-display text-xl font-bold text-[#091929]">
                  New articles are coming soon
                </h3>
                <p className="text-sm text-[#475569] max-w-md mx-auto leading-relaxed">
                  Our editorial guides on websites, cybersecurity, software systems, branding, IT support, and digital marketing are currently being reviewed and will appear here as soon as they are published.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('quote')}
                    className="px-5 py-2.5 rounded-xl bg-[#091929] text-white text-sm font-semibold hover:bg-[#0F2532] transition-colors cursor-pointer"
                  >
                    Request a Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('services')}
                    className="px-5 py-2.5 rounded-xl border border-[#DCE5EE] bg-white text-[#091929] text-sm font-semibold hover:border-[#008975] transition-colors cursor-pointer"
                  >
                    Explore Services
                  </button>
                </div>
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-10 text-center space-y-4">
                <h3 className="font-display text-lg font-bold text-[#091929]">
                  No matching articles found
                </h3>
                <p className="text-sm text-[#475569] max-w-md mx-auto">
                  Try a different search keyword or clear your selected category filter to browse all published articles.
                </p>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="px-4 py-2 rounded-xl border border-[#DCE5EE] bg-white text-sm font-semibold text-[#091929] hover:border-[#008975] cursor-pointer"
                >
                  Reset Search &amp; Filter
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredPosts.map((post) => {
                  const catMeta = resolveBlogCategoryMeta(post.category);
                  const readingTime = estimateReadingTimeMinutes(post.content, post.readingTimeMinutes);
                  const postHref = buildRoutePath('blog', { blogSlug: post.slug || post.id });
                  return (
                    <article
                      key={post.id}
                      className="group bg-white rounded-2xl border border-[#DCE5EE] overflow-hidden flex flex-col hover:border-[#008975]/55 transition-colors"
                    >
                      <a
                        href={postHref}
                        onClick={(e) => {
                          if (isPlainLeftClick(e)) {
                            e.preventDefault();
                            openPost(post);
                          }
                        }}
                        className="flex flex-col flex-1"
                      >
                        <div className="aspect-[16/10] bg-[#0F2532] overflow-hidden">
                          <img
                            src={post.featuredImageUrl?.trim() || catMeta.image}
                            alt={post.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            onError={(e) => {
                              if (e.currentTarget.src !== catMeta.image) {
                                e.currentTarget.src = catMeta.image;
                              }
                            }}
                          />
                        </div>
                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-2.5">
                            <p className="text-[11px] font-semibold text-[#008975] tracking-wide">
                              {post.category}
                            </p>
                            <h3 className="font-display text-[17px] font-bold text-[#091929] group-hover:text-[#008975] transition-colors leading-snug line-clamp-2">
                              {post.title}
                            </h3>
                            <p className="text-[13px] text-[#475569] leading-relaxed line-clamp-3">
                              {post.excerpt}
                            </p>
                          </div>
                          <div className="space-y-3 pt-3 border-t border-[#E2E8F0]">
                            <p className="text-[11px] text-[#64748B] tabular-nums">
                              {formatBlogDate(post.publishedAt)} · {readingTime} min read
                            </p>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#091929] group-hover:text-[#008975] transition-colors">
                              Read More
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </span>
                          </div>
                        </div>
                      </a>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Sidebar */}
          <aside className="space-y-7 lg:sticky lg:top-24">
            {/* A. Search Articles */}
            <div className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-[#091929]">
                Search Articles
              </h2>
              <form onSubmit={handleSearchSubmit} className="space-y-2.5">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      if (!e.target.value.trim()) setAppliedSearch('');
                    }}
                    placeholder="Keywords, topics, or tags…"
                    aria-label="Search blog articles"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#DCE5EE] bg-white text-[#091929] placeholder:text-[#64748B] focus:outline-none focus:border-[#008975] focus:ring-2 focus:ring-[#00BFA5]/20"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#091929] text-white text-sm font-semibold hover:bg-[#0F2532] transition-colors cursor-pointer"
                >
                  Search
                </button>
              </form>
              {activeQuery && (
                <p className="text-xs text-[#475569] tabular-nums">
                  {filteredPosts.length === 0
                    ? 'No articles matched your search.'
                    : `${filteredPosts.length} result${filteredPosts.length === 1 ? '' : 's'} found.`}
                </p>
              )}
            </div>

            {/* B. Popular Posts (Real Published Data Only) */}
            <div className="rounded-2xl border border-[#DCE5EE] bg-white p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#091929]">
                Popular Posts
              </h2>
              {popularPosts.length === 0 ? (
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Published articles will appear here automatically once live.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2E8F0]">
                  {popularPosts.map((pop) => {
                    const popCat = resolveBlogCategoryMeta(pop.category);
                    const popHref = buildRoutePath('blog', { blogSlug: pop.slug || pop.id });
                    return (
                      <li key={pop.id} className="py-3 first:pt-0 last:pb-0">
                        <a
                          href={popHref}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              openPost(pop);
                            }
                          }}
                          className="group flex items-start gap-3"
                        >
                          <div className="w-16 h-14 rounded-lg overflow-hidden bg-[#0F2532] shrink-0 border border-[#DCE5EE]">
                            <img
                              src={pop.featuredImageUrl?.trim() || popCat.image}
                              alt={pop.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                if (e.currentTarget.src !== popCat.image) {
                                  e.currentTarget.src = popCat.image;
                                }
                              }}
                            />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <h3 className="text-xs font-bold text-[#091929] group-hover:text-[#008975] transition-colors leading-snug line-clamp-2">
                              {pop.title}
                            </h3>
                            <p className="text-[11px] text-[#64748B] tabular-nums">
                              {formatBlogDate(pop.publishedAt)}
                            </p>
                          </div>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* C. Need Professional Help? CTA */}
            <div className="rounded-2xl bg-[#091929] border border-[#16404A] p-6 text-white space-y-3">
              <h2 className="font-display text-lg font-bold text-white">
                Need Professional Help?
              </h2>
              <p className="text-sm text-[#AABBC7] leading-relaxed">
                Get expert advice and practical digital solutions for your business.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('quote')}
                className="w-full mt-1 py-2.5 px-4 rounded-xl bg-[#00F6C5] text-[#091929] text-sm font-semibold hover:bg-[#00BFA5] transition-colors cursor-pointer"
              >
                Request a Quote
              </button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
