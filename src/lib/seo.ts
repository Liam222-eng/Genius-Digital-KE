import type { BlogPostRecord, PageRoute, SiteSettings } from '../types/models';
import { CANONICAL_SITE_ORIGIN, buildCanonicalUrl } from './routing';

export const BRAND_NAME = 'Genius Digital';
export const HOME_SEO_TITLE =
  'Genius Digital | Digital Solutions, Software Development & Creative Design';
export const HOME_SEO_DESCRIPTION =
  'Genius Digital delivers powerful digital solutions, innovative software development, professional creative design, branding and reliable online business services.';
export const ORGANIZATION_ID = `${CANONICAL_SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${CANONICAL_SITE_ORIGIN}/#website`;
export const OFFICIAL_LOGO_URL = `${CANONICAL_SITE_ORIGIN}/assets/aistudio/genius-logo-dark.png`;
export const DEFAULT_OG_IMAGE_URL = `${CANONICAL_SITE_ORIGIN}/og-image.png`;
export const DEFAULT_OG_IMAGE_ALT =
  'Genius Digital — Digital Solutions, Software Development & Creative Design';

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
    title: 'About Genius Digital | Digital Solutions, Software & Design Studio',
    description:
      'Learn about Genius Digital, a Nairobi-based studio delivering digital solutions, software development, website development, creative design, branding, and online business services across Kenya.',
    ogTitle: 'About Genius Digital | Digital Solutions, Software & Design Studio',
    ogDescription:
      'Learn how Genius Digital delivers software development, websites, creative design, branding, and digital business services in Kenya.',
    ogType: 'website',
    imageAlt: 'About Genius Digital — digital solutions, software development and creative design',
    breadcrumbName: 'About',
  },
  services: {
    title: 'Services | Software Development, Design & Digital Solutions — Genius Digital',
    description:
      'Explore Genius Digital services across software development, website development, creative graphic design, branding, data analysis, digital solutions, and online cyber assistance.',
    ogTitle: 'Services | Genius Digital',
    ogDescription:
      'Structured software development, website design, creative branding, data solutions, and online business services by Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital services — software, web development, branding and digital solutions',
    breadcrumbName: 'Services',
  },
  'cyber-services': {
    title: 'Online Cyber & Government Assistance Services | Genius Digital',
    description:
      'Get guided online cyber and government portal assistance services in Kenya through Genius Digital, with clear document checklists, status tracking, and transparent administrative fees.',
    ogTitle: 'Online Cyber & Government Assistance | Genius Digital',
    ogDescription:
      'Reliable guided online cyber and administrative assistance services in Kenya from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital online cyber and government assistance services',
    breadcrumbName: 'Cyber Services',
  },
  portfolio: {
    title: 'Portfolio | Websites, Branding & Software Projects — Genius Digital',
    description:
      'Browse Genius Digital portfolio showcases featuring website design, software systems, brand identity, graphic design, and digital solution concepts built for businesses and organisations.',
    ogTitle: 'Portfolio | Genius Digital',
    ogDescription:
      'Selected website, software, branding, and creative design work from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital portfolio of websites, software and brand design projects',
    breadcrumbName: 'Portfolio',
  },
  pricing: {
    title: 'Pricing & Service Packages | Genius Digital',
    description:
      'Review Genius Digital service pricing tiers and packages in KES for websites, software development, creative branding, and digital services, or build a custom project quotation online.',
    ogTitle: 'Pricing & Packages | Genius Digital',
    ogDescription:
      'Transparent KES pricing guides and customizable packages from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital pricing and service packages',
    breadcrumbName: 'Pricing',
  },
  blog: {
    title: 'Blog & Digital Insights | Genius Digital',
    description:
      'Read practical guides and updates from Genius Digital on software development, website planning, creative graphic design, branding, data systems, and digital services in Kenya.',
    ogTitle: 'Blog & Digital Insights | Genius Digital',
    ogDescription:
      'Practical guides on software development, branding, websites, and digital business services from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Genius Digital blog and digital insights',
    breadcrumbName: 'Blog',
  },
  quote: {
    title: 'Request a Quote | Genius Digital',
    description:
      'Build an itemised project quotation with Genius Digital for software development, website design, creative branding, data solutions, or online business services and receive an instant reference ID.',
    ogTitle: 'Request a Quote | Genius Digital',
    ogDescription:
      'Get a custom KES quotation for software, websites, branding, or digital solutions from Genius Digital.',
    ogType: 'website',
    imageAlt: 'Request a project quotation from Genius Digital',
    breadcrumbName: 'Request a Quote',
  },
  contact: {
    title: 'Contact Genius Digital | Business Inquiries & Project Support',
    description:
      'Contact Genius Digital for business inquiries, software development, website projects, creative design, branding, and online digital services in Nairobi, Kenya.',
    ogTitle: 'Contact Genius Digital',
    ogDescription:
      'Reach Genius Digital in Nairobi, Kenya for digital solutions, software development, creative design, and business inquiries.',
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
    settings.facebookUrl,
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
    description:
      'Digital solutions, software development, creative design and online business services.',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Nairobi',
      addressCountry: 'KE',
    },
    areaServed: {
      '@type': 'Country',
      name: 'Kenya',
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Genius Digital Services',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Software Development',
            description: 'Custom web applications, business software systems, and technical digital solutions.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Website Development',
            description: 'Responsive business websites, e-commerce platforms, UI/UX design, and web maintenance.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Creative Design and Branding',
            description: 'Graphic design, brand identity systems, logos, social media creatives, and print materials.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Data and Digital Solutions',
            description: 'Data analysis, reporting dashboards, digital marketing support, and workflow digitization.',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Online Cyber and Government Services',
            description: 'Guided administrative and online portal assistance services for individuals and businesses in Kenya.',
          },
        },
      ],
    },
  };

  const email = settings?.email?.trim() || '';
  const hasValidEmail = Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (hasValidEmail) {
    organization.email = email;
  }

  if (settings?.whatsappDigits && /^\d{9,15}$/.test(settings.whatsappDigits.replace(/\D/g, ''))) {
    const cleanDigits = settings.whatsappDigits.replace(/\D/g, '');
    organization.telephone = `+${cleanDigits}`;
    organization.contactPoint = [
      {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        telephone: `+${cleanDigits}`,
        ...(hasValidEmail ? { email } : {}),
        areaServed: 'KE',
        availableLanguage: ['en'],
      },
    ];
  } else if (hasValidEmail) {
    organization.contactPoint = [
      {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        email,
        areaServed: 'KE',
        availableLanguage: ['en'],
      },
    ];
  }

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
    graph.push({
      '@type': 'BlogPosting',
      headline: activePost.title,
      description: activePost.seoDescription || activePost.excerpt,
      url: canonicalUrl,
      mainEntityOfPage: canonicalUrl,
      ...(activePost.featuredImageUrl && /^https:\/\//i.test(activePost.featuredImageUrl)
        ? { image: activePost.featuredImageUrl }
        : { image: DEFAULT_OG_IMAGE_URL }),
      ...(activePost.publishedAt ? { datePublished: activePost.publishedAt } : {}),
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
