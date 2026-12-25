import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Calendar, Search, User, X } from 'lucide-react';
import type { BlogPostRecord, PageRoute, SiteSettings } from '../types/models';
import { CmsImage } from '../components/CmsImage';

interface BlogPageProps {
  posts: BlogPostRecord[];
  settings: SiteSettings;
  onNavigate: (route: PageRoute) => void;
}

export function BlogPage({ posts, settings, onNavigate }: BlogPageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [activePost, setActivePost] = useState<BlogPostRecord | null>(null);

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
    <main className="max-w-7xl mx-auto px-5 sm:px-8 py-16 space-y-12">
      <div className="max-w-2xl space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#00F6C5]">
          Insights &amp; Guides
        </p>
        <h1 className="text-4xl sm:text-5xl font-extrabold text-[#F4F7FA] tracking-tight leading-tight">
          Genius Digital Blog
        </h1>
        <p className="text-base text-[#AABBC7] leading-relaxed">
          Practical guides on software development, brand design, data systems, and digital growth for businesses across Kenya.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#AABBC7] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles…"
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#16404A] bg-[#0F2532] text-[#F4F7FA] placeholder:text-[#AABBC7]/60"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'bg-[#0F2532] text-[#AABBC7] border border-[#16404A] hover:border-[#00BFA5] hover:text-[#F4F7FA]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#16404A] bg-[#0F2532] p-14 text-center space-y-4">
          <BookOpen className="w-9 h-9 text-[#00F6C5] mx-auto" />
          <h2 className="text-lg font-bold text-[#F4F7FA]">No articles published yet</h2>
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
          {filtered.map((post) => (
            <article
              key={post.id}
              onClick={() => setActivePost(post)}
              className="group rounded-2xl border border-[#16404A] bg-[#0F2532] overflow-hidden flex flex-col cursor-pointer hover:border-[#00F6C5]/70 transition-colors"
            >
              <div className="aspect-video bg-[#091929] overflow-hidden flex items-center justify-center">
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
                  <h2 className="text-lg font-bold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors leading-snug">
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
            </article>
          ))}
        </div>
      )}

      {/* Article Reader Modal */}
      {activePost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActivePost(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#16404A] bg-[#0F2532]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 px-6 py-4 border-b border-[#16404A] bg-[#0F2532]/95 backdrop-blur flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                {activePost.category}
              </span>
              <button
                type="button"
                onClick={() => setActivePost(null)}
                className="text-[#AABBC7] hover:text-[#F4F7FA] cursor-pointer"
                aria-label="Close article"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 sm:p-8 space-y-6">
              {activePost.featuredImageUrl && (
                <div className="aspect-video rounded-xl overflow-hidden border border-[#16404A] bg-[#091929]">
                  <CmsImage
                    src={activePost.featuredImageUrl}
                    alt={activePost.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="space-y-3">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#F4F7FA] leading-tight">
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
              <div className="text-sm sm:text-base text-[#AABBC7] leading-relaxed whitespace-pre-line">
                {activePost.content}
              </div>
              <div className="pt-6 border-t border-[#16404A] flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-[#AABBC7]">
                  Need help implementing this for your organisation?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActivePost(null);
                    onNavigate('quote');
                  }}
                  className="px-5 py-2 text-sm gd-btn-primary cursor-pointer"
                >
                  Request a Quote
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
