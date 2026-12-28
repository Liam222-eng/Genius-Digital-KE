import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalBehavior } from '../lib/useModalBehavior';
import { ArrowRight, BookOpen, Calendar, Search, User, X } from 'lucide-react';
import type { BlogPostRecord, PageRoute, SiteSettings } from '../types/models';
import { CmsImage } from '../components/CmsImage';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';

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
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [localActiveSlug, setLocalActiveSlug] = useState('');

  const effectiveSlug = onSlugChange ? activeSlug : localActiveSlug;
  const activePost = useMemo(() => {
    if (!effectiveSlug) return null;
    const norm = effectiveSlug.trim().toLowerCase();
    return posts.find((p) => (p.slug || p.id).toLowerCase() === norm) || null;
  }, [posts, effectiveSlug]);

  const articleScrollRef = useRef<HTMLDivElement | null>(null);
  const missingSlug = Boolean(effectiveSlug && postsLoaded && !activePost);

  useModalBehavior({
    isOpen: Boolean(activePost),
    onClose: () => {
      if (onSlugChange) onSlugChange('');
      else setLocalActiveSlug('');
    },
    scrollContainerRef: articleScrollRef,
    resetKey: activePost?.id || null,
  });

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

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of posts) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      const okCat = category === 'All' || p.category === category;
      const okQ =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return okCat && okQ;
    });
  }, [posts, category, search]);

  useEffect(() => {
    if (!activePost) return undefined;
    const prevTitle = document.title;
    const metaDesc = document.querySelector('meta[name="description"]');
    const prevDesc = metaDesc?.getAttribute('content') || '';
    document.title = activePost.seoTitle || `${activePost.title} | ${settings.businessName}`;
    if (metaDesc && (activePost.seoDescription || activePost.excerpt)) {
      metaDesc.setAttribute('content', activePost.seoDescription || activePost.excerpt);
    }
    return () => {
      document.title = prevTitle;
      if (metaDesc) metaDesc.setAttribute('content', prevDesc);
    };
  }, [activePost, settings.businessName]);

  return (
    <div className="pb-16">
      <section className="gd-ambient-hero border-b border-white/10">
        <div className="gd-liquid-sheen-layer" aria-hidden="true" />
        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#00F6C5]">
            Insights &amp; Guides
          </p>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight max-w-2xl">
            Genius Digital Blog
          </h1>
          <p className="text-base text-[#CBD5E1] leading-relaxed max-w-2xl">
            Practical guides on software development, brand design, data systems, and digital growth for businesses across Kenya.
          </p>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 space-y-12">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#AABBC7] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search articles…"
              className="w-full pl-10 pr-4 py-2.5 text-sm gd-input"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  category === cat
                    ? 'gd-btn-primary'
                    : 'gd-btn-secondary text-[#CBD5E1]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {missingSlug && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/12 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">Article not found</p>
              <p className="text-xs text-[#CBD5E1]">
                No published article matches <code className="font-mono text-[#00F6C5]">/blog/{effectiveSlug}</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={closePost}
              className="px-4 py-2 text-xs font-semibold gd-btn-secondary cursor-pointer"
            >
              View All Articles
            </button>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-2xl gd-glass-card p-14 text-center space-y-4">
            <BookOpen className="w-9 h-9 text-[#00F6C5] mx-auto" />
            <h2 className="text-lg font-bold text-white">No articles published yet</h2>
            <p className="text-sm text-[#AABBC7] max-w-md mx-auto">
              New guides and studio updates will appear here as soon as they are published.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              Explore Our Services <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((post) => {
              const postHref = buildRoutePath('blog', { blogSlug: post.slug || post.id });
              return (
                <article
                  key={post.id}
                  className="group gd-dark-surface gd-glass-card gd-card-hover rounded-2xl overflow-hidden flex flex-col"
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
                    <div className="aspect-video bg-[#0F2532] overflow-hidden flex items-center justify-center">
                      <CmsImage
                        src={post.featuredImageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        fallback={<BookOpen className="w-8 h-8 text-[#00F6C5]/40" />}
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-[#00F6C5] font-medium">
                          <span>{post.category}</span>
                          <span className="text-[#AABBC7]">{post.publishedAt}</span>
                        </div>
                        <h2 className="text-lg font-bold text-white group-hover:text-[#00F6C5] transition-colors leading-snug">
                          {post.title}
                        </h2>
                        <p className="text-sm text-[#AABBC7] line-clamp-3 leading-relaxed">
                          {post.excerpt}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F6C5]">
                        Read article <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </a>
                </article>
              );
            })}
          </div>
        )}

        {/* Article Reader Modal */}
        {activePost && createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-[#091929]/55 gd-modal-backdrop p-3 sm:p-6 overflow-hidden"
            role="dialog"
            aria-modal="true"
            onClick={closePost}
          >
            <div
              className="gd-dark-surface gd-modal-panel gd-glass-panel w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col rounded-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-white/12 bg-[#091929]/55 flex items-center justify-between gap-3 shrink-0">
                <span className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                  {activePost.category}
                </span>
                <button
                  type="button"
                  onClick={closePost}
                  className="w-9 h-9 rounded-xl gd-btn-secondary flex items-center justify-center text-[#CBD5E1] hover:text-[#00F6C5] cursor-pointer"
                  aria-label="Close article"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div ref={articleScrollRef} className="p-6 sm:p-8 space-y-6 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {activePost.featuredImageUrl && (
                  <div className="aspect-video rounded-xl overflow-hidden border border-white/12 bg-[#091929]/60">
                    <CmsImage
                      src={activePost.featuredImageUrl}
                      alt={activePost.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="space-y-3">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                    {activePost.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#AABBC7]">
                    <span className="inline-flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#00F6C5]" />
                      {activePost.authorName}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#00F6C5]" />
                      {activePost.publishedAt}
                    </span>
                  </div>
                </div>
                <div className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed whitespace-pre-line">
                  {activePost.content}
                </div>
                <div className="pt-6 border-t border-white/12 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs text-[#AABBC7]">
                    Need help implementing this for your organisation?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('quote');
                    }}
                    className="px-5 py-2 text-sm gd-btn-primary cursor-pointer"
                  >
                    Request a Quote
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
      </main>
    </div>
  );
}
