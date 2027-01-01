import type { BlogPostRecord, PageRoute, SiteSettings } from '../types/models';
import { CANONICAL_SITE_ORIGIN, buildCanonicalUrl } from './routing';

import { OFFICIAL_FACEBOOK_URL, resolvePublicContactEmails } from './format';

export const BRAND_NAME = 'Genius Digital';
export const OFFICIAL_BUSINESS_DESCRIPTION =
  'Genius Digital is a digital solutions and technology company providing website design and development, software development, IT support, UI/UX design, graphic design, branding, digital marketing, data analysis, business systems, and cybersecurity services. We help individuals, startups, businesses, churches and organizations build their digital presence, improve operations and solve technology challenges.';
export const HOME_SEO_TITLE =
  'Genius Digital | Digital Solutions, Software Development, IT Support & Creative Design';
export const HOME_SEO_DESCRIPTION =
  'Genius Digital provides website design and development, software development, IT support, UI/UX design, graphic design, branding, digital marketing, data analysis and cybersecurity services.';
export const ORGANIZATION_ID = `${CANONICAL_SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${CANONICAL_SITE_ORIGIN}/#website`;
export const OFFICIAL_LOGO_URL = `${CANONICAL_SITE_ORIGIN}/assets/aistudio/genius-logo-dark.png`;
export const DEFAULT_OG_IMAGE_URL = `${CANONICAL_SITE_ORIGIN}/og-image.png`;
export const BLOG_HERO_OG_IMAGE_URL = `${CANONICAL_SITE_ORIGIN}/og-blog/blog-hero.jpg`;
export const DEFAULT_OG_IMAGE_ALT =
  'Genius Digital — Digital Solutions, Software Development, IT Support & Creative Design';

export function resolveBlogOgImageUrl(category?: string, featuredImageUrl?: string): string {
  const custom = (featuredImageUrl || '').trim();
  if (/^https:\/\//i.test(custom)) return custom;
  if (custom.startsWith('/') && !custom.startsWith('//')) {
    return `${CANONICAL_SITE_ORIGIN}${custom}`;
  }
  const norm = (category || '').trim().toLowerCase();
  if (norm.includes('cyber') || norm.includes('security') || norm.includes('backup') || norm.includes('online safety')) {
    return `${CANONICAL_SITE_ORIGIN}/og-blog/cybersecurity-online-safety.jpg`;
  }
  if (norm.includes('design') || norm.includes('brand') || norm.includes('logo')) {
    return `${CANONICAL_SITE_ORIGIN}/og-blog/graphic-design-branding.jpg`;
  }
  if (norm.includes('market') || norm.includes('seo') || norm.includes('growth')) {
    return `${CANONICAL_SITE_ORIGIN}/og-blog/digital-marketing.jpg`;
  }
  if (norm.includes('data') || norm.includes('support') || norm.includes('computer') || norm.includes('it ')) {
    return `${CANONICAL_SITE_ORIGIN}/og-blog/it-support-data-insights.jpg`;
  }
  if (norm.includes('web') || norm.includes('software') || norm.includes('system')) {
    return `${CANONICAL_SITE_ORIGIN}/og-blog/website-software-development.jpg`;
  }
  return BLOG_HERO_OG_IMAGE_URL;
}

export interface RouteSeoMeta {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogType: 'website' | 'article';
  imageAlt: string;
  robots: string;
  canonicalUrl: string | null;
  breadcrumbName?: string;
}

const STATIC_ROUTE_SEO: Record<
  Exclude<PageRoute, 'admin' | 'admin-login' | 'portal' | 'not-found'>,
  Omit<RouteSeoMeta, 'robots' | 'canonicalUrl'>
> = {
  home: {
    title: HOME_SEO_TITLE,
    description: HOME_SEO_DESCRIPTION,
    ogTitle: HOME_SEO_TITLE,
    ogDescription: HOME_SEO_DESCRIPTION,
    ogType: 'website',
    imageAlt: DEFAULT_OG_IMAGE_ALT,
  },
  about: {
    title: 'About Genius Digital | Digital Solutions, Software, IT Support & Design',
    description: OFFICIAL_BUSINESS_DESCRIPTION,
    ogTitle: 'About Genius Digital | Digital Solutions, Software, IT Support & Design',
    ogDescription: HOME_SEO_DESCRIPTION,
    ogType: 'website',
    imageAlt: 'About Genius Digital — digital solutions, software development, IT support and creative design',
    breadcrumbName: 'About',
  },
  services: {
    title: 'Services | Software, Web Development, IT Support, Design & Cybersecurity — Genius Digital',
    description:
      'Explore Genius Digital services including website design and development, front-end, back-end and full-stack software development, UI/UX design, graphic design, branding, digital marketing, data analysis, IT support, business systems, API integration, database design, cybersecurity services, and independent online government application assistance.',
    ogTitle: 'Services | Genius Digital',
    ogDescription: HOME_SEO_DESCRIPTION,
    ogType: 'website',
    imageAlt: 'Genius Digital services — software, web development, IT support, branding and cybersecurity',
    breadcrumbName: 'Services',
  },
  'cyber-services': {
    title: 'Online Cyber & Independent Government Application Assistance | Genius Digital',
    description:
      'Independent administrative and online government application assistance in Kenya through Genius Digital, alongside our core software development, web design, IT support, creative design, and cybersecurity services. Genius Digital is not an official government service provider.',
    ogTitle: 'Online Cyber & Application Assistance | Genius Digital',
    ogDescription:
      'Independent guided assistance with online government applications and administrative portal tasks in Kenya from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital independent online cyber and government application assistance',
    breadcrumbName: 'Cyber Services',
  },
  portfolio: {
    title: 'Portfolio | Websites, Software, UI/UX & Branding Projects — Genius Digital',
    description:
      'Browse Genius Digital portfolio showcases featuring website design and development, software systems, UI/UX design, logo design, brand identity, graphic design, and digital solutions.',
    ogTitle: 'Portfolio | Genius Digital',
    ogDescription:
      'Selected website, software, UI/UX, branding, and creative design work from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital portfolio of websites, software, UI/UX and brand design projects',
    breadcrumbName: 'Portfolio',
  },
  pricing: {
    title: 'Pricing & Service Packages | Genius Digital',
    description:
      'Review Genius Digital service pricing tiers and packages in KES for websites, software development, IT support, UI/UX design, creative branding, and digital solutions, or request a custom quotation online.',
    ogTitle: 'Pricing & Packages | Genius Digital',
    ogDescription:
      'Transparent KES pricing guides and customizable packages from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital pricing and service packages',
    breadcrumbName: 'Pricing',
  },
  blog: {
    title: 'Blog & Technology Insights | Genius Digital',
    description:
      'Read practical guides and updates from Genius Digital on software development, website design, IT support, UI/UX design, graphic design, branding, digital marketing, data analysis, and cybersecurity.',
    ogTitle: 'Blog & Technology Insights | Genius Digital',
    ogDescription:
      'Practical guides on software development, IT support, branding, websites, data analysis, and cybersecurity from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital blog and technology insights',
    breadcrumbName: 'Blog',
  },
  quote: {
    title: 'Request a Quote | Genius Digital',
    description:
      'Build an itemised project quotation with Genius Digital for website design and development, software development, IT support, UI/UX design, branding, digital marketing, data analysis, business systems, or cybersecurity services.',
    ogTitle: 'Request a Quote | Genius Digital',
    ogDescription:
      'Get a custom KES quotation for software, websites, IT support, branding, or digital solutions from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Request a project quotation from Genius Digital',
    breadcrumbName: 'Request a Quote',
  },
  contact: {
    title: 'Contact Genius Digital | Business Inquiries, IT Support & Projects',
    description:
      'Contact Genius Digital via info@geniusdigital.co.ke, geniusdigitalcreatives@gmail.com, or WhatsApp +254 790 774 787 for website design, software development, IT support, branding, data analysis, and cybersecurity services.',
    ogTitle: 'Contact Genius Digital',
    ogDescription:
      'Reach Genius Digital at info@geniusdigital.co.ke or geniusdigitalcreatives@gmail.com for digital solutions, software development, IT support, and creative design.',
    ogType: 'website',
    imageAlt: 'Contact Genius Digital for business inquiries and project support',
    breadcrumbName: 'Contact',
  },
  privacy: {
    title: 'Privacy Policy | Genius Digital',
    description:
      'Read how Genius Digital collects, uses, stores, and protects client inquiry, quotation, and service request information.',
    ogTitle: 'Privacy Policy | Genius Digital',
    ogDescription: 'How Genius Digital handles and protects your information.',
    ogType: 'website',
    imageAlt: 'Genius Digital privacy policy',
    breadcrumbName: 'Privacy Policy',
  },
};

export function resolveRouteSeoMeta(params: {
  route: PageRoute;
  serviceSlug?: string;
  blogSlug?: string;
  cyberSlug?: string;
  activePost?: BlogPostRecord | null;
  pageOverride?: {
    seoTitle?: string;
    metaDescription?: string;
    robotsIndexing?: string;
    canonicalUrl?: string;
  };
  robotsDefault?: string;
}): RouteSeoMeta {
  const { route, serviceSlug, blogSlug, cyberSlug, activePost, pageOverride, robotsDefault } = params;

  if (route === 'admin' || route === 'admin-login') {
    return {
      title: route === 'admin-login' ? 'Admin Login | Genius Digital' : 'Admin Portal | Genius Digital',
      description: 'Private Genius Digital administration portal.',
      ogTitle: 'Admin Portal | Genius Digital',
      ogDescription: 'Private Genius Digital administration portal.',
      ogType: 'website',
      imageAlt: DEFAULT_OG_IMAGE_ALT,
      robots: 'noindex, nofollow',
      canonicalUrl: null,
    };
  }

  if (route === 'portal') {
    return {
      title: 'Client Portal | Genius Digital',
      description: 'Private Genius Digital client project portal.',
      ogTitle: 'Client Portal | Genius Digital',
      ogDescription: 'Private Genius Digital client project portal.',
      ogType: 'website',
      imageAlt: DEFAULT_OG_IMAGE_ALT,
      robots: 'noindex, nofollow',
      canonicalUrl: null,
    };
  }

  if (route === 'not-found') {
    return {
      title: 'Page Not Found | Genius Digital',
      description:
        'The page you requested could not be found. Return to Genius Digital to explore our digital solutions, software development, and creative design services.',
      ogTitle: 'Page Not Found | Genius Digital',
      ogDescription: 'The requested page could not be found on Genius Digital.',
      ogType: 'website',
      imageAlt: DEFAULT_OG_IMAGE_ALT,
      robots: 'noindex, nofollow',
      canonicalUrl: null,
    };
  }

  const canonicalUrl = buildCanonicalUrl(route, {
    serviceSlug: route === 'services' ? serviceSlug : '',
    blogSlug: route === 'blog' ? blogSlug : '',
    cyberSlug: route === 'cyber-services' ? cyberSlug : '',
  });

  if (route === 'blog' && activePost) {
    const postTitle = activePost.seoTitle?.trim() || `${activePost.title} | Genius Digital`;
    const postDesc =
      activePost.seoDescription?.trim() ||
      activePost.excerpt?.trim() ||
      `Read ${activePost.title} on the Genius Digital blog.`;
    return {
      title: postTitle,
      description: postDesc,
      ogTitle: postTitle,
      ogDescription: postDesc,
      ogType: 'article',
      imageAlt: `${activePost.title} — Genius Digital`,
      robots: robotsDefault || 'index, follow',
      canonicalUrl,
      breadcrumbName: activePost.title,
    };
  }

  const base = STATIC_ROUTE_SEO[route];
  const resolvedTitle = pageOverride?.seoTitle?.trim() || base.title;
  const resolvedDesc = pageOverride?.metaDescription?.trim() || base.description;
  const resolvedCanonical =
    pageOverride?.canonicalUrl && /^https:\/\/www\.geniusdigital\.co\.ke\//i.test(pageOverride.canonicalUrl)
      ? pageOverride.canonicalUrl
      : canonicalUrl;

  return {
    title: resolvedTitle,
    description: resolvedDesc,
    ogTitle: pageOverride?.seoTitle?.trim() || base.ogTitle,
    ogDescription: pageOverride?.metaDescription?.trim() || base.ogDescription,
    ogType: base.ogType,
    imageAlt: base.imageAlt,
    robots: pageOverride?.robotsIndexing?.trim() || robotsDefault || 'index, follow',
    canonicalUrl: resolvedCanonical,
    breadcrumbName: base.breadcrumbName,
  };
}

function collectVerifiedSameAs(settings?: SiteSettings | null): string[] {
  if (!settings) return [];
  const raw = [
    settings.instagramUrl,
    settings.facebookUrl || OFFICIAL_FACEBOOK_URL,
    settings.linkedinUrl,
    settings.xUrl,
    settings.tiktokUrl,
    settings.youtubeUrl,
  ];
  const out: string[] = [];
  for (const url of raw) {
    const trimmed = (url || '').trim();
    if (trimmed && /^https:\/\//i.test(trimmed) && !out.includes(trimmed)) {
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Builds the canonical Schema.org @graph connecting Organization, WebSite, and OfferCatalog
 * using only verified details present in site settings.
 */
export function buildSiteJsonLd(settings?: SiteSettings | null): Record<string, unknown> {
  const { primary: primaryEmail, additional: additionalEmail } = resolvePublicContactEmails(
    settings?.email,
  );
  const cleanDigits =
    settings?.whatsappDigits && /^\d{9,15}$/.test(settings.whatsappDigits.replace(/\D/g, ''))
      ? settings.whatsappDigits.replace(/\D/g, '')
      : '254790774787';
  const telephone = `+${cleanDigits}`;

  const contactPoints: Array<Record<string, unknown>> = [
    {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      telephone,
      email: primaryEmail,
      areaServed: 'KE',
      availableLanguage: ['en'],
    },
  ];
  if (additionalEmail && additionalEmail.toLowerCase() !== primaryEmail.toLowerCase()) {
    contactPoints.push({
      '@type': 'ContactPoint',
      contactType: 'sales',
      telephone,
      email: additionalEmail,
      areaServed: 'KE',
      availableLanguage: ['en'],
    });
  }

  const organization: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: BRAND_NAME,
    url: `${CANONICAL_SITE_ORIGIN}/`,
    logo: {
      '@type': 'ImageObject',
      url: OFFICIAL_LOGO_URL,
      width: 640,
      height: 220,
    },
    image: DEFAULT_OG_IMAGE_URL,
    description: OFFICIAL_BUSINESS_DESCRIPTION,
    telephone,
    email: primaryEmail,
    areaServed: {
      '@type': 'Country',
      name: 'Kenya',
    },
    contactPoint: contactPoints,
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Genius Digital Services',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Website Design and Development',
            description:
              'Responsive websites, web maintenance and support, front-end development, and back-end development.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Full-stack Software Development and Business Systems',
            description:
              'Custom software development, business systems and digital solutions, API integration, and database design.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'IT Support and Cybersecurity Services',
            description:
              'IT support, technical assistance, website maintenance and support, and cybersecurity services.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'UI/UX Design, Graphic Design and Branding',
            description: 'UI/UX design, graphic design, logo design, and brand identity systems.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Digital Marketing and Data Analysis',
            description:
              'Digital marketing, data analysis, reporting dashboards, and workflow digitization.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Independent Online Government Application Assistance',
            description:
              'Independent administrative assistance with online government applications in Kenya. Genius Digital is not an official government service provider.',
          },
        },
      ],
    },
  };

  const sameAs = collectVerifiedSameAs(settings);
  if (sameAs.length > 0) {
    organization.sameAs = sameAs;
  }

  const website: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: BRAND_NAME,
    url: `${CANONICAL_SITE_ORIGIN}/`,
    description: HOME_SEO_DESCRIPTION,
    inLanguage: 'en-KE',
    publisher: {
      '@id': ORGANIZATION_ID,
    },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [organization, website],
  };
}

export function buildRouteJsonLd(params: {
  route: PageRoute;
  canonicalUrl: string | null;
  breadcrumbName?: string;
  activePost?: BlogPostRecord | null;
}): Record<string, unknown> | null {
  const { route, canonicalUrl, breadcrumbName, activePost } = params;
  if (!canonicalUrl || route === 'home' || route === 'admin' || route === 'admin-login' || route === 'portal' || route === 'not-found') {
    return null;
  }

  const graph: Record<string, unknown>[] = [];

  if (route === 'blog' && activePost) {
    const mins =
      typeof activePost.readingTimeMinutes === 'number' && activePost.readingTimeMinutes >= 1
        ? Math.round(activePost.readingTimeMinutes)
        : activePost.content
          ? Math.max(1, Math.round(activePost.content.trim().split(/\s+/).filter(Boolean).length / 200))
          : null;
    graph.push({
      '@type': 'BlogPosting',
      headline: activePost.title,
      description: activePost.seoDescription || activePost.excerpt,
      url: canonicalUrl,
      mainEntityOfPage: canonicalUrl,
      ...(activePost.category ? { articleSection: activePost.category } : {}),
      ...(activePost.tags && activePost.tags.length > 0 ? { keywords: activePost.tags.join(', ') } : {}),
      ...(mins ? { timeRequired: `PT${mins}M` } : {}),
      image: resolveBlogOgImageUrl(activePost.category, activePost.featuredImageUrl),
      ...(activePost.publishedAt ? { datePublished: activePost.publishedAt } : {}),
      ...(activePost.updatedAt ? { dateModified: activePost.updatedAt.slice(0, 10) } : {}),
      author: {
        '@type': 'Organization',
        '@id': ORGANIZATION_ID,
        name: activePost.authorName?.trim() || BRAND_NAME,
      },
      publisher: {
        '@id': ORGANIZATION_ID,
      },
    });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${CANONICAL_SITE_ORIGIN}/blog` },
        { '@type': 'ListItem', position: 3, name: activePost.title, item: canonicalUrl },
      ],
    });
  } else if (breadcrumbName) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: breadcrumbName, item: canonicalUrl },
      ],
    });
  }

  if (graph.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}
