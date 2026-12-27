import type {
  BlogPostRecord,
  FaqItem,
  HomepageConfigRecord,
  PortfolioItem,
  PricingPackageRecord,
  ServiceItem,
  SiteSettings,
} from '../types/models';

export const HERO_STUDIO_IMAGE = '/src/assets/images/hero_genius_studio_1798025863407.jpg';
export const PORTFOLIO_WEB_IMAGE = '/src/assets/images/portfolio_web_platform_1798025863058.jpg';
export const PORTFOLIO_BRAND_IMAGE = '/src/assets/images/portfolio_brand_identity_1798025864031.jpg';
export const PORTFOLIO_UIUX_IMAGE = '/src/assets/images/portfolio_uiux_system_1798025864176.jpg';
export const PORTFOLIO_PRINT_IMAGE = '/src/assets/images/portfolio_print_campaign_1798025864377.jpg';

export const SERVICE_WEB_DESIGN_IMAGE = '/src/assets/images/service_website_design_1798128796365.jpg';
export const SERVICE_WEB_DEV_IMAGE = '/src/assets/images/service_website_development_1798128796234.jpg';
export const SERVICE_UIUX_IMAGE = '/src/assets/images/service_uiux_design_1798128796355.jpg';
export const SERVICE_DIGITAL_MARKETING_IMAGE = '/src/assets/images/service_digital_marketing_1798128796645.jpg';
export const SERVICE_DATA_ANALYSIS_IMAGE = '/src/assets/images/service_data_analysis_1798128796382.jpg';
export const SERVICE_TECH_SOLUTIONS_IMAGE = '/src/assets/images/service_technology_solutions_1798128796378.jpg';

export const BRIEF_DOCUMENT_URL = '/assets/aistudio/Genius_Digital_Full_Website_Project_Brief_754d116c.pdf';

export const CYBER_SERVICES_DISCLAIMER =
  'Genius Digital provides online application and administrative assistance services only. We are not a government agency, do not officially issue government documents, and cannot guarantee the approval of any government application. Only information strictly necessary for your requested assistance is collected and handled confidentially.';

export const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  'Software Development and Technology':
    'Custom software, responsive websites, APIs, databases, and reliable hosting engineered for business continuity.',
  'Creative and Brand Design':
    'Logos, brand systems, marketing collateral, digital illustrations, and crisp visual communication.',
  'Data and Digital Solutions':
    'Data cleaning, visual reporting, executive dashboards, digital marketing, and strategic online business support.',
  'Online Cyber and Government Services':
    'Practical online application and administrative assistance for Kenyan digital portals and career documents.',
};

export function getServiceImage(service: {
  id?: string;
  slug?: string;
  title?: string;
  category?: string;
  imageUrl?: string;
}): string {
  if (service.imageUrl && (service.imageUrl.startsWith('/') || service.imageUrl.startsWith('https://') || service.imageUrl.startsWith('http://'))) {
    return service.imageUrl;
  }

  const key = (service.id || service.slug || '').toLowerCase();
  const byId: Record<string, string> = {
    'website-design': SERVICE_WEB_DESIGN_IMAGE,
    'website-development': SERVICE_WEB_DEV_IMAGE,
    'software-development': SERVICE_WEB_DEV_IMAGE,
    'frontend-development': SERVICE_WEB_DESIGN_IMAGE,
    'backend-development': SERVICE_TECH_SOLUTIONS_IMAGE,
    'full-stack-development': SERVICE_WEB_DEV_IMAGE,
    'ui-ux-design': SERVICE_UIUX_IMAGE,
    'ui-design': SERVICE_UIUX_IMAGE,
    'web-application-development': SERVICE_WEB_DEV_IMAGE,
    'database-design-management': SERVICE_DATA_ANALYSIS_IMAGE,
    'website-maintenance': SERVICE_TECH_SOLUTIONS_IMAGE,
    'custom-business-systems': SERVICE_TECH_SOLUTIONS_IMAGE,
    'api-integration': SERVICE_TECH_SOLUTIONS_IMAGE,
    'website-hosting-deployment': SERVICE_TECH_SOLUTIONS_IMAGE,
    'graphic-design': PORTFOLIO_PRINT_IMAGE,
    'logo-design': PORTFOLIO_BRAND_IMAGE,
    'brand-identity-design': PORTFOLIO_BRAND_IMAGE,
    'branding-logo-design': PORTFOLIO_BRAND_IMAGE,
    'business-branding': PORTFOLIO_BRAND_IMAGE,
    'marketing-materials': PORTFOLIO_PRINT_IMAGE,
    'social-media-graphics': PORTFOLIO_PRINT_IMAGE,
    'posters-and-flyers': PORTFOLIO_PRINT_IMAGE,
    'business-cards': PORTFOLIO_BRAND_IMAGE,
    'company-profiles': PORTFOLIO_BRAND_IMAGE,
    'digital-illustrations': SERVICE_UIUX_IMAGE,
    'visual-communication': PORTFOLIO_PRINT_IMAGE,
    'data-analysis': SERVICE_DATA_ANALYSIS_IMAGE,
    'data-cleaning': SERVICE_DATA_ANALYSIS_IMAGE,
    'data-visualisation': SERVICE_DATA_ANALYSIS_IMAGE,
    'business-reporting': SERVICE_DATA_ANALYSIS_IMAGE,
    'dashboard-design': SERVICE_DATA_ANALYSIS_IMAGE,
    'digital-marketing': SERVICE_DIGITAL_MARKETING_IMAGE,
    'social-media-management': SERVICE_DIGITAL_MARKETING_IMAGE,
    'digital-strategy': SERVICE_DIGITAL_MARKETING_IMAGE,
    'online-business-support': SERVICE_TECH_SOLUTIONS_IMAGE,
    'technology-solutions': SERVICE_TECH_SOLUTIONS_IMAGE,
  };
  if (byId[key]) return byId[key];

  const text = `${key} ${service.title || ''} ${service.category || ''}`.toLowerCase();
  if (text.includes('kra') || text.includes('ecitizen') || text.includes('ntsa') || text.includes('passport') || text.includes('good conduct') || text.includes('cyber') || text.includes('cv')) {
    return SERVICE_TECH_SOLUTIONS_IMAGE;
  }
  if (text.includes('develop') || text.includes('software') || text.includes('full-stack') || text.includes('frontend')) return SERVICE_WEB_DEV_IMAGE;
  if (text.includes('ui') || text.includes('ux') || text.includes('illustration')) return SERVICE_UIUX_IMAGE;
  if (text.includes('brand') || text.includes('logo') || text.includes('card') || text.includes('profile')) return PORTFOLIO_BRAND_IMAGE;
  if (text.includes('print') || text.includes('graphic') || text.includes('poster') || text.includes('flyer')) return PORTFOLIO_PRINT_IMAGE;
  if (text.includes('market') || text.includes('social') || text.includes('strategy')) return SERVICE_DIGITAL_MARKETING_IMAGE;
  if (text.includes('data') || text.includes('report') || text.includes('dashboard') || text.includes('database')) return SERVICE_DATA_ANALYSIS_IMAGE;
  if (text.includes('web') || text.includes('design')) return SERVICE_WEB_DESIGN_IMAGE;
  return SERVICE_TECH_SOLUTIONS_IMAGE;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  businessName: 'Genius Digital',
  location: 'Nairobi, Kenya',
  email: 'geniusdigitalcreatives@gmail.com',
  whatsappDisplay: '+254 790 774 787',
  whatsappDigits: '254790774787',
  tagline: 'Clear design, dependable websites, and practical digital systems for growing brands.',
  aboutOverview:
    'Genius Digital is a Nairobi-based creative and digital solutions studio serving individuals, startups, small and medium-sized businesses, churches, and organisations. We focus on thoughtful design, clean engineering, and clear communication from initial brief to handover.',
  missionStatement:
    'To give businesses and community organisations practical, well-crafted digital tools, compelling visual identities, and reliable online business services that explain their work clearly and move operations forward.',
  currency: 'KES',
  taxRatePct: 0,
  quoteValidityDays: 30,
  quoteTerms:
    '1. Figures shown on this estimate are in Kenyan Shillings (KES) and reflect current starting guides pending confirmed project scope.\n2. Current working estimate applies 0% tax until applicable tax treatment is confirmed by the owner.\n3. This quotation is valid for the stated period from issue date. A quotation is not accepted or confirmed as a booking until formally agreed in writing.\n4. Project timelines, milestones, revisions, and payment arrangements are confirmed in the written project agreement prior to kickoff.\n5. Final source files, deliverables, and handover notes are shared upon completion as outlined in the agreed scope.',
  tiktokUrl: '',
  xUrl: '',
  instagramUrl: '',
  linkedinUrl: '',
  facebookUrl: '',
  privacyRetentionDays: 365,
  heroEyebrow: 'CREATIVE · STRATEGIC · IMPACTFUL',
  heroHeadline: 'Digital Solutions. Creative Thinking. Business Growth.',
  heroDescription:
    'We build powerful digital experiences, develop innovative software, create compelling visual identities and provide reliable online business services that help individuals and organisations move forward.',
  heroPrimaryCta: 'Explore Our Work',
  heroPrimaryCtaRoute: 'portfolio',
  heroSecondaryCta: 'Get a Quote',
  heroSecondaryCtaRoute: 'quote',
  footerNote:
    'Genius Digital — Nairobi, Kenya. Creative design, dependable web development, data solutions, and independent online application assistance.',
  servicesSectionHeading: 'Capabilities & Services',
  servicesSectionDesc:
    'Four focused divisions built to help individuals, startups, SMEs, churches, and organisations move forward online.',
  portfolioSectionHeading: 'Selected Work & Concepts',
  portfolioSectionDesc:
    'Preview our layout architecture, visual identity direction, and UI studies. Concept entries are clearly labelled until replaced with approved client projects.',
  processSectionHeading: 'How We Work',
  ctaHeading: 'Have a project or online request in mind?',
  ctaDescription:
    'Share your goals to receive a clear scope, working estimate, and practical next steps from our Nairobi studio.',
  metaTitle: 'Genius Digital | Digital Solutions, Software Development & Creative Design',
  metaDescription:
    'Digital Solutions, Software Development, Creative Design, Data Solutions, and independent Online Cyber & Government application assistance in Nairobi, Kenya.',
};

const CAT_TECH = 'Software Development and Technology';
const CAT_DESIGN = 'Creative and Brand Design';
const CAT_DATA = 'Data and Digital Solutions';
const CAT_CYBER = 'Online Cyber and Government Services';

export const DEFAULT_SERVICES: ServiceItem[] = [
  // A. Software Development and Technology (13)
  {
    id: 'software-development',
    title: 'Software Development',
    slug: 'software-development',
    category: CAT_TECH,
    shortSummary: 'Tailored desktop, web, and internal software solutions built around your exact operational workflow.',
    description:
      'End-to-end custom software engineering designed to replace manual spreadsheets, automate repetitive tasks, and support growing teams reliably.',
    deliverables: [
      'Requirements scoping and system architecture',
      'Clean modular application build',
      'Automated testing and security review',
      'Deployment guide and handover documentation',
    ],
    processNote: 'Starts with workflow mapping, followed by milestone builds and owner-led acceptance testing.',
    startingPriceKes: 65000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Final estimate depends on modules, user roles, and external integrations.',
    sortOrder: 1,
    active: true,
    featuredOnHome: true,
  },
  {
    id: 'website-design',
    title: 'Website Design',
    slug: 'website-design',
    category: CAT_TECH,
    shortSummary: 'Responsive layouts, structured information architecture, and clean visual direction tailored to your audience.',
    description:
      'Custom website design focused on clarity, mobile responsiveness, and straightforward user journeys that turn visitors into enquiries.',
    deliverables: [
      'Sitemap and page structure plan',
      'Desktop, tablet, and mobile responsive layouts',
      'Brand-aligned colour and typography system',
      'Conversion-focused enquiry and quote flows',
    ],
    processNote: 'Begins with a discovery brief, followed by layout review and owner approval before development.',
    startingPriceKes: 35000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Starting estimate for standard multi-page websites; final pricing depends on page count and approved content.',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'website-development',
    title: 'Website Development',
    slug: 'website-development',
    category: CAT_TECH,
    shortSummary: 'Fast, maintainable websites with enquiry forms, database workflows, and owner-controlled dashboards.',
    description:
      'Production-ready website builds designed for speed, accessibility, clean URLs, and practical ongoing management without developer bottlenecks.',
    deliverables: [
      'Clean responsive frontend and backend build',
      'Contact, quotation, and lead storage workflows',
      'Admin panel for updating content and pricing',
      'SEO metadata and launch handover guide',
    ],
    processNote: 'Built in structured milestones with staging review, functional testing, and launch documentation.',
    startingPriceKes: 55000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Estimate reflects core business websites; custom integrations or e-commerce are quoted after scoping.',
    sortOrder: 3,
    active: true,
  },
  {
    id: 'frontend-development',
    title: 'Frontend Development',
    slug: 'frontend-development',
    category: CAT_TECH,
    shortSummary: 'Modern, responsive interfaces using React and TypeScript built for clarity and fast load times.',
    description:
      'Implementation of high-precision user interfaces that remain smooth, accessible, and consistent across desktop, tablet, and mobile browsers.',
    deliverables: [
      'Component-based React & TypeScript build',
      'Responsive grid and interaction polish',
      'Accessible keyboard and contrast compliance',
      'API integration with loading and error states',
    ],
    processNote: 'Delivered from approved UI designs or wireframes with interactive preview checkpoints.',
    startingPriceKes: 35000,
    unitLabel: 'Per scope (estimate)',
    scopeNote: 'Depends on screen count, animation depth, and state complexity.',
    sortOrder: 4,
    active: true,
  },
  {
    id: 'backend-development',
    title: 'Backend Development',
    slug: 'backend-development',
    category: CAT_TECH,
    shortSummary: 'Secure APIs, server workflows, authentication logic, and reliable database integration.',
    description:
      'Structured server-side development ensuring business data stays validated, properly authorised, and fast under real-world traffic.',
    deliverables: [
      'REST or serverless API architecture',
      'Input validation and role-based security',
      'Database modelling and query optimisation',
      'Environment configuration documentation',
    ],
    processNote: 'Built with owner-owned cloud credentials and zero hardcoded secrets.',
    startingPriceKes: 45000,
    unitLabel: 'Per scope (estimate)',
    scopeNote: 'Final estimate scales with endpoints, integrations, and security rules.',
    sortOrder: 5,
    active: true,
  },
  {
    id: 'full-stack-development',
    title: 'Full-Stack Development',
    slug: 'full-stack-development',
    category: CAT_TECH,
    shortSummary: 'Unified frontend, backend, database, and admin dashboard delivery under one accountable team.',
    description:
      'Complete end-to-end web products combining customer-facing experiences with secure internal management panels and reporting.',
    deliverables: [
      'Customer interface and responsive layouts',
      'Authenticated backend and cloud database',
      'Admin operations dashboard',
      'Deployment setup and handover guide',
    ],
    processNote: 'Iterative delivery with milestone reviews covering UX, data flows, and security.',
    startingPriceKes: 75000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Quoted after confirming user roles, records, and workflow scope.',
    sortOrder: 6,
    active: true,
  },
  {
    id: 'ui-ux-design',
    title: 'UI/UX Design',
    slug: 'ui-ux-design',
    category: CAT_TECH,
    shortSummary: 'User flows, wireframes, interactive prototypes, and design systems for web and mobile products.',
    description:
      'Research-informed interface design that removes friction from forms, dashboards, portals, and mobile experiences before engineering begins.',
    deliverables: [
      'User journey mapping and core flows',
      'Low- and high-fidelity screen designs',
      'Reusable component and spacing guidelines',
      'Interactive clickable prototype for review',
    ],
    processNote: 'Structured around stakeholder feedback so screens and logic are validated prior to build.',
    startingPriceKes: 30000,
    unitLabel: 'Per scope (estimate)',
    scopeNote: 'Final estimate scales with total screens, user roles, and prototype depth.',
    sortOrder: 7,
    active: true,
  },
  {
    id: 'web-application-development',
    title: 'Web Application Development',
    slug: 'web-application-development',
    category: CAT_TECH,
    shortSummary: 'Interactive browser-based apps, client portals, booking platforms, and workflow dashboards.',
    description:
      'Custom web applications tailored for operations that need real-time records, approvals, status tracking, and structured customer access.',
    deliverables: [
      'Application architecture and UI workflows',
      'Real-time database and role permissions',
      'Document or PDF export support',
      'Testing and production rollout',
    ],
    processNote: 'Scoped in phases so the highest-value workflow launches cleanly first.',
    startingPriceKes: 70000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Depends on workflow count, external APIs, and reporting needs.',
    sortOrder: 8,
    active: true,
  },
  {
    id: 'database-design-management',
    title: 'Database Design and Management',
    slug: 'database-design-management',
    category: CAT_TECH,
    shortSummary: 'Clean schemas, indexing, security rules, backups, and ongoing database reliability support.',
    description:
      'Structured relational or document database design that eliminates duplication, speeds up queries, and keeps customer records safely isolated.',
    deliverables: [
      'Entity relationship / collection blueprint',
      'Access rules and validation constraints',
      'Data migration and cleanup planning',
      'Backup and maintenance checklist',
    ],
    processNote: 'Starts with reviewing existing spreadsheets or legacy tables to prevent data loss.',
    startingPriceKes: 25000,
    unitLabel: 'Per engagement (estimate)',
    scopeNote: 'Varies by table volume, migration complexity, and security audit depth.',
    sortOrder: 9,
    active: true,
  },
  {
    id: 'website-maintenance',
    title: 'Website Maintenance',
    slug: 'website-maintenance',
    category: CAT_TECH,
    shortSummary: 'Ongoing updates, bug fixes, content refreshes, uptime checks, and security patching.',
    description:
      'Dependable technical care to keep your live website fast, accurate, mobile-ready, and secure long after launch day.',
    deliverables: [
      'Regular content and image updates',
      'Dependency and security updates',
      'Form and link verification checks',
      'Monthly status summary',
    ],
    processNote: 'Available on monthly care plans or one-off technical support sessions.',
    startingPriceKes: 12000,
    unitLabel: 'Per month (estimate)',
    scopeNote: 'Major redesigns or new modules are quoted separately.',
    sortOrder: 10,
    active: true,
  },
  {
    id: 'custom-business-systems',
    title: 'Custom Business Systems',
    slug: 'custom-business-systems',
    category: CAT_TECH,
    shortSummary: 'Quotation systems, CRM trackers, inventory tools, and internal operations dashboards.',
    description:
      'Practical digital systems built specifically around Kenyan SME, agency, school, church, and organisation operations.',
    deliverables: [
      'Operational discovery and process blueprint',
      'Custom records, invoicing, or tracking system',
      'Staff permissions and audit logging',
      'Team walkthrough and quick-start guide',
    ],
    processNote: 'Designed around owner-controlled hosting and clear recurring cost expectations.',
    startingPriceKes: 65000,
    unitLabel: 'Per system (estimate)',
    scopeNote: 'Scoped based on modules, staff seats, and reporting exports.',
    sortOrder: 11,
    active: true,
  },
  {
    id: 'api-integration',
    title: 'API Integration',
    slug: 'api-integration',
    category: CAT_TECH,
    shortSummary: 'Connecting websites and business systems with email, messaging, payment-ready, and cloud APIs.',
    description:
      'Reliable third-party integrations that synchronise customer data, notifications, and business workflows without manual re-entry.',
    deliverables: [
      'API documentation and webhook review',
      'Secure server-side integration build',
      'Error handling and retry safeguards',
      'Verification checklist with test payloads',
    ],
    processNote: 'Third-party API credentials remain in owner-controlled accounts.',
    startingPriceKes: 20000,
    unitLabel: 'Per integration (estimate)',
    scopeNote: 'Third-party subscription fees or gateway charges are paid directly by the owner.',
    sortOrder: 12,
    active: true,
  },
  {
    id: 'website-hosting-deployment',
    title: 'Website Hosting and Deployment',
    slug: 'website-hosting-deployment',
    category: CAT_TECH,
    shortSummary: 'Domain DNS setup, SSL certificates, Vercel/cloud deployment, and environment configuration.',
    description:
      'Careful launch engineering that gets your site live on a fast, HTTPS-secured domain with clean rollback and environment setups.',
    deliverables: [
      'Domain DNS and HTTPS/SSL setup',
      'Cloud hosting pipeline configuration',
      'Production environment variable checks',
      'Launch verification across devices',
    ],
    processNote: 'Configured under owner-owned hosting and domain registrar accounts.',
    startingPriceKes: 10000,
    unitLabel: 'Per deployment (estimate)',
    scopeNote: 'Excludes annual domain renewal and cloud hosting plan fees.',
    sortOrder: 13,
    active: true,
  },

  // B. Creative and Brand Design (12)
  {
    id: 'graphic-design',
    title: 'Graphic Design',
    slug: 'graphic-design',
    category: CAT_DESIGN,
    shortSummary: 'Cohesive print and digital artwork for campaigns, announcements, presentations, and promotions.',
    description:
      'Clear, consistent visual collateral for businesses, churches, campaigns, and community organisations across print and digital channels.',
    deliverables: [
      'Print-ready PDF artwork and digital exports',
      'Consistent grid, hierarchy, and colour usage',
      'Editable layout options where agreed',
      'Specs ready for printing suppliers',
    ],
    processNote: 'Confirm dimensions, copy, and approved brand assets before layout starts.',
    startingPriceKes: 8000,
    unitLabel: 'Per design set (estimate)',
    scopeNote: 'Quoted per item or monthly retainer depending on volume and turnaround requirements.',
    sortOrder: 14,
    active: true,
    featuredOnHome: true,
  },
  {
    id: 'logo-design',
    title: 'Logo Design',
    slug: 'logo-design',
    category: CAT_DESIGN,
    shortSummary: 'Distinctive, scalable logo marks designed to read clearly on screens, signage, and print.',
    description:
      'Original wordmarks and icon marks crafted for longevity, legibility across sizes, and clean light/dark surface reproduction.',
    deliverables: [
      'Concept directions for review',
      'Primary, horizontal, and icon lockups',
      'Light, dark, and monochrome exports',
      'Vector source files (SVG/PDF) and PNG pack',
    ],
    processNote: 'Includes brief discovery, concept presentation, agreed refinements, and final handover.',
    startingPriceKes: 12000,
    unitLabel: 'Per logo package (estimate)',
    scopeNote: 'Add brand guidelines or stationery under Brand Identity Design.',
    sortOrder: 15,
    active: true,
  },
  {
    id: 'brand-identity-design',
    title: 'Brand Identity Design',
    slug: 'brand-identity-design',
    category: CAT_DESIGN,
    shortSummary: 'Complete visual systems including logo suite, colours, typography, patterns, and usage rules.',
    description:
      'Thoughtful visual identity packages built to stay legible and recognisable across websites, social profiles, documents, and physical print.',
    deliverables: [
      'Primary logo, secondary lockup, and icon mark',
      'Approved colour palette and typography guide',
      'Business card and letterhead starter layouts',
      'Brand guidelines PDF and master file pack',
    ],
    processNote: 'Includes creative direction alignment, concept presentation, agreed revisions, and final handover.',
    startingPriceKes: 25000,
    unitLabel: 'Per identity kit (estimate)',
    scopeNote: 'Final quote varies with collateral items and brand guideline depth.',
    sortOrder: 16,
    active: true,
  },
  {
    id: 'business-branding',
    title: 'Business Branding',
    slug: 'business-branding',
    category: CAT_DESIGN,
    shortSummary: 'Coordinated corporate branding across digital profiles, stationery, decks, and customer touchpoints.',
    description:
      'Practical brand rollout helping new and established companies look unified, trustworthy, and memorable wherever customers interact with them.',
    deliverables: [
      'Visual consistency audit and refresh plan',
      'Stationery and document templates',
      'Social and email signature kit',
      'Presentation deck cover and slide grid',
    ],
    processNote: 'Built from your existing logo or paired with a new identity system.',
    startingPriceKes: 30000,
    unitLabel: 'Per package (estimate)',
    scopeNote: 'Printing and signage fabrication are quoted separately if required.',
    sortOrder: 17,
    active: true,
  },
  {
    id: 'marketing-materials',
    title: 'Marketing Materials',
    slug: 'marketing-materials',
    category: CAT_DESIGN,
    shortSummary: 'Brochures, catalogues, pitch sheets, roll-up banners, and campaign sales collateral.',
    description:
      'Well-structured promotional materials that present your services clearly and support sales teams both online and in person.',
    deliverables: [
      'Multi-page print and web PDF layouts',
      'Aligned copy hierarchy and calls to action',
      'Bleed-ready production artwork',
      'Web-compressed sharing copies',
    ],
    processNote: 'Copy and product images are reviewed before final print-ready export.',
    startingPriceKes: 10000,
    unitLabel: 'Per set (estimate)',
    scopeNote: 'Final estimate scales with page count and revision rounds.',
    sortOrder: 18,
    active: true,
  },
  {
    id: 'social-media-graphics',
    title: 'Social Media Graphics',
    slug: 'social-media-graphics',
    category: CAT_DESIGN,
    shortSummary: 'Branded carousels, post templates, story sets, and announcement visuals for social platforms.',
    description:
      'Scroll-stopping, on-brand social visuals sized correctly for Instagram, Facebook, LinkedIn, WhatsApp Status, and X.',
    deliverables: [
      'Custom post and carousel designs',
      'Platform-matched aspect ratios',
      'Consistent typography and colour styling',
      'Optional reusable template kit',
    ],
    processNote: 'Available as campaign bundles or monthly design support.',
    startingPriceKes: 6000,
    unitLabel: 'Per pack (estimate)',
    scopeNote: 'Standard packs include 6–10 graphics; custom volumes quoted on request.',
    sortOrder: 19,
    active: true,
  },
  {
    id: 'posters-and-flyers',
    title: 'Posters and Flyers',
    slug: 'posters-and-flyers',
    category: CAT_DESIGN,
    shortSummary: 'Event posters, church programmes, promo flyers, and digital invitation artwork.',
    description:
      'High-impact posters and flyers balanced for quick reading at a glance, whether shared on WhatsApp or printed at A3/A4/A5.',
    deliverables: [
      'High-resolution print-ready PDF',
      'Optimised JPEG/PNG for WhatsApp and social',
      'Clean hierarchy for dates, venues, and contacts',
      'Fast revision turnaround',
    ],
    processNote: 'Requires confirmed event details, logos, and preferred dimensions.',
    startingPriceKes: 3500,
    unitLabel: 'Per design (estimate)',
    scopeNote: 'Discounted bundles available for multi-event series.',
    sortOrder: 20,
    active: true,
  },
  {
    id: 'business-cards',
    title: 'Business Cards',
    slug: 'business-cards',
    category: CAT_DESIGN,
    shortSummary: 'Clean, modern single- or double-sided business cards ready for local print houses.',
    description:
      'Tactile, legible business card layouts featuring sharp typography, QR code integration where desired, and accurate print bleeds.',
    deliverables: [
      'Front and back layout design',
      'Optional scannable QR code link',
      'Print-ready CMYK PDF with crop marks',
      'Team name variations on request',
    ],
    processNote: 'Designed to align directly with your logo and brand palette.',
    startingPriceKes: 2500,
    unitLabel: 'Per card design (estimate)',
    scopeNote: 'Physical card printing is not included in the design estimate.',
    sortOrder: 21,
    active: true,
  },
  {
    id: 'company-profiles',
    title: 'Company Profiles',
    slug: 'company-profiles',
    category: CAT_DESIGN,
    shortSummary: 'Executive PDF company profiles built for tenders, client pitches, and institutional introductions.',
    description:
      'Polished multi-page profiles organising your mission, services, leadership, projects, and contact credentials into a credible document.',
    deliverables: [
      'Structured content flow and page plan',
      'Branded cover, tables, and service layouts',
      'High-res print PDF and lightweight email PDF',
      'Editable layout arrangement summary',
    ],
    processNote: 'Requires approved business details, images, and service descriptions.',
    startingPriceKes: 15000,
    unitLabel: 'Per profile (estimate)',
    scopeNote: 'Estimated for 6–12 pages; longer tender booklets quoted per page.',
    sortOrder: 22,
    active: true,
  },
  {
    id: 'digital-illustrations',
    title: 'Digital Illustrations',
    slug: 'digital-illustrations',
    category: CAT_DESIGN,
    shortSummary: 'Custom vector artwork, icon sets, spot illustrations, and editorial visuals for brands and apps.',
    description:
      'Original brand-matched illustrations and visual metaphors that replace generic stock graphics across websites and publications.',
    deliverables: [
      'Concept sketch approval',
      'Final vector and high-res raster exports',
      'Matched palette integration',
      'Web-optimised SVG files where applicable',
    ],
    processNote: 'Scoped by illustration style, detail level, and quantity.',
    startingPriceKes: 7000,
    unitLabel: 'Per illustration (estimate)',
    scopeNote: 'Custom icon packs and series quoted as a bundle.',
    sortOrder: 23,
    active: true,
  },
  {
    id: 'ui-design',
    title: 'UI Design',
    slug: 'ui-design',
    category: CAT_DESIGN,
    shortSummary: 'Sharp visual interface styling for websites, mobile apps, SaaS dashboards, and portals.',
    description:
      'Focused interface craft emphasising typographic hierarchy, calm spacing, dark/light contrast, and reusable design tokens.',
    deliverables: [
      'Visual style guide and token specs',
      'Responsive desktop and mobile mockups',
      'Component states (hover, active, error)',
      'Developer-ready asset handoff',
    ],
    processNote: 'Pairs naturally with UX wireframing or frontend implementation.',
    startingPriceKes: 22000,
    unitLabel: 'Per interface set (estimate)',
    scopeNote: 'Depends on screen count and design system scope.',
    sortOrder: 24,
    active: true,
  },
  {
    id: 'visual-communication',
    title: 'Visual Communication',
    slug: 'visual-communication',
    category: CAT_DESIGN,
    shortSummary: 'Infographics, visual reports, diagram design, and executive presentation storytelling.',
    description:
      'Translating dense information, processes, and proposals into clear visual narratives that audiences grasp quickly.',
    deliverables: [
      'Information hierarchy and visual structure',
      'Custom charts, diagrams, or infographics',
      'Presentation-ready PDF or slide exports',
      'Consistent brand alignment',
    ],
    processNote: 'Starts with reviewing your source draft and key takeaways.',
    startingPriceKes: 12000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Quoted by slide count or infographic complexity.',
    sortOrder: 25,
    active: true,
  },

  // C. Data and Digital Solutions (9)
  {
    id: 'data-analysis',
    title: 'Data Analysis',
    slug: 'data-analysis',
    category: CAT_DATA,
    shortSummary: 'Structured spreadsheets, trend analysis, survey summaries, and decision-ready insights.',
    description:
      'Organise scattered business records, customer enquiries, or programme figures into clear tables, summaries, and actionable findings.',
    deliverables: [
      'Structured analysis workbook',
      'Summary tables and clear visual charts',
      'Written findings brief in plain language',
      'Documentation for ongoing updates',
    ],
    processNote: 'Begins with a review of source data format, privacy handling, and key reporting questions.',
    startingPriceKes: 22000,
    unitLabel: 'Per engagement (estimate)',
    scopeNote: 'Estimated by dataset size, number of sources, and analysis depth.',
    sortOrder: 26,
    active: true,
    featuredOnHome: true,
  },
  {
    id: 'data-cleaning',
    title: 'Data Cleaning',
    slug: 'data-cleaning',
    category: CAT_DATA,
    shortSummary: 'Deduplication, formatting standardisation, missing-value auditing, and spreadsheet restructuring.',
    description:
      'Turn messy CSVs, Excel exports, and survey logs into reliable, consistent datasets ready for reporting, imports, or analysis.',
    deliverables: [
      'Duplicate and anomaly audit',
      'Standardised dates, labels, and numeric types',
      'Clean master spreadsheet / CSV export',
      'Short changelog of corrections applied',
    ],
    processNote: 'Original source files remain untouched while cleaned outputs are delivered separately.',
    startingPriceKes: 12000,
    unitLabel: 'Per dataset (estimate)',
    scopeNote: 'Quoted by row count and number of messy source sheets.',
    sortOrder: 27,
    active: true,
  },
  {
    id: 'data-visualisation',
    title: 'Data Visualisation',
    slug: 'data-visualisation',
    category: CAT_DATA,
    shortSummary: 'Clear charts, visual scorecards, and interactive graphics that make performance easy to read.',
    description:
      'Purposeful visualisations that highlight trends, comparisons, and progress without clutter or misleading scales.',
    deliverables: [
      'Metric selection and chart mapping',
      'Clean branded chart graphics or embeds',
      'Plain-language annotations and legends',
      'Print and presentation-ready exports',
    ],
    processNote: 'Requires validated summary figures or paired data cleaning.',
    startingPriceKes: 15000,
    unitLabel: 'Per package (estimate)',
    scopeNote: 'Final quote varies with chart count and interactivity.',
    sortOrder: 28,
    active: true,
  },
  {
    id: 'business-reporting',
    title: 'Business Reporting',
    slug: 'business-reporting',
    category: CAT_DATA,
    shortSummary: 'Repeatable monthly, quarterly, and project reports built for owners and boards.',
    description:
      'Structured operational and performance reporting templates that keep leadership informed without hours of manual copy-pasting.',
    deliverables: [
      'KPI definition and reporting template',
      'Automated summary formulas or workbook',
      'Executive-ready PDF report layout',
      'Handover walkthrough for updates',
    ],
    processNote: 'Tailored to your existing sales, enquiry, or project tracking tools.',
    startingPriceKes: 18000,
    unitLabel: 'Per setup (estimate)',
    scopeNote: 'Recurring monthly reporting assistance is available separately.',
    sortOrder: 29,
    active: true,
  },
  {
    id: 'dashboard-design',
    title: 'Dashboard Design',
    slug: 'dashboard-design',
    category: CAT_DATA,
    shortSummary: 'Executive dashboards in spreadsheets, BI tools, or custom web apps for live visibility.',
    description:
      'Focused single-screen and multi-tab dashboards bringing sales, projects, enquiries, and operational health together cleanly.',
    deliverables: [
      'KPI hierarchy and wireframe layout',
      'Branded interactive dashboard build',
      'Filter controls by date or category',
      'User guide for ongoing refreshes',
    ],
    processNote: 'Built on real connected records with clear empty and zero states.',
    startingPriceKes: 28000,
    unitLabel: 'Per dashboard (estimate)',
    scopeNote: 'Estimated by data connections and custom web development needs.',
    sortOrder: 30,
    active: true,
  },
  {
    id: 'digital-marketing',
    title: 'Digital Marketing',
    slug: 'digital-marketing',
    category: CAT_DATA,
    shortSummary: 'Campaign planning, content calendars, search readiness, and practical channel guidance.',
    description:
      'Structured online visibility support designed to help startups, SMEs, and organisations reach the right audience without guesswork.',
    deliverables: [
      'Channel audit and campaign plan',
      'Content direction and publishing calendar',
      'On-page search metadata recommendations',
      'Periodic performance summary and next steps',
    ],
    processNote: 'Scoped around clear business objectives, approved budgets, and realistic reporting cycles.',
    startingPriceKes: 20000,
    unitLabel: 'Per month (estimate)',
    scopeNote: 'Excludes third-party advertising spend unless explicitly agreed in writing.',
    sortOrder: 31,
    active: true,
  },
  {
    id: 'social-media-management',
    title: 'Social Media Management',
    slug: 'social-media-management',
    category: CAT_DATA,
    shortSummary: 'Consistent content planning, captions, scheduling support, and community engagement guidance.',
    description:
      'Keep your business active and credible online with structured posting schedules aligned to campaigns and seasonal goals.',
    deliverables: [
      'Monthly content calendar',
      'Post captions and hashtag direction',
      'Scheduling coordination across channels',
      'Monthly reach and engagement summary',
    ],
    processNote: 'Pairs seamlessly with Social Media Graphics packages.',
    startingPriceKes: 18000,
    unitLabel: 'Per month (estimate)',
    scopeNote: 'Paid ad boosting budgets are billed directly to owner accounts.',
    sortOrder: 32,
    active: true,
  },
  {
    id: 'digital-strategy',
    title: 'Digital Strategy',
    slug: 'digital-strategy',
    category: CAT_DATA,
    shortSummary: 'Roadmaps aligning your website, brand, tools, and online marketing with measurable business goals.',
    description:
      'Clear, practical advisory sessions and action plans helping organisations prioritise the right digital investments first.',
    deliverables: [
      'Current digital presence review',
      'Prioritised 90-day action roadmap',
      'Tooling and budget guidance',
      'Follow-up strategy review session',
    ],
    processNote: 'Focused on practical execution rather than lengthy theoretical decks.',
    startingPriceKes: 20000,
    unitLabel: 'Per engagement (estimate)',
    scopeNote: 'Implementation of recommended builds is quoted separately.',
    sortOrder: 33,
    active: true,
  },
  {
    id: 'online-business-support',
    title: 'Online Business Support',
    slug: 'online-business-support',
    category: CAT_DATA,
    shortSummary: 'Practical digital admin, workspace setup, email configuration, forms, and tool onboarding.',
    description:
      'Hands-on remote support for small businesses setting up professional emails, shared drives, enquiry forms, and structured online workflows.',
    deliverables: [
      'Business email and cloud workspace setup',
      'Client intake forms and spreadsheets',
      'Google Business Profile setup guidance',
      'Quick reference handover notes',
    ],
    processNote: 'All accounts remain strictly registered under owner credentials.',
    startingPriceKes: 10000,
    unitLabel: 'Per setup (estimate)',
    scopeNote: 'Third-party workspace subscriptions are paid directly by the client.',
    sortOrder: 34,
    active: true,
  },

  // D. Online Cyber and Government Services (10)
  {
    id: 'kra-services',
    title: 'KRA Services',
    slug: 'kra-services',
    category: CAT_CYBER,
    shortSummary: 'Online assistance with KRA iTax returns, PIN updates, nil returns, and TCC application guidance.',
    description:
      'Administrative online assistance navigating the KRA iTax portal — including filing guidance, PIN retrieval support, email updates, and tax compliance application steps. Genius Digital is not a government agency and does not issue official tax certificates.',
    deliverables: [
      'iTax portal navigation and filing assistance',
      'Confirmation acknowledgement PDF copy',
      'Guidance on any required follow-up steps',
      'Minimal data collection handled confidentially',
    ],
    processNote: 'Only information necessary for your specific request is collected; statutory fees, if any, are paid directly by the applicant on official portals.',
    startingPriceKes: 500,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Administrative assistance fee only. Excludes official statutory charges or tax obligations.',
    sortOrder: 35,
    active: true,
    featuredOnHome: true,
  },
  {
    id: 'ecitizen-services',
    title: 'eCitizen Services',
    slug: 'ecitizen-services',
    category: CAT_CYBER,
    shortSummary: 'Guided assistance navigating eCitizen account setup, online applications, and payment invoice generation.',
    description:
      'Practical administrative help with eCitizen portal workflows, form entry, document uploading, and tracking application statuses. We are an independent assistance provider, not a government office.',
    deliverables: [
      'Portal form filling and attachment assistance',
      'Application reference summary',
      'Status check guidance',
      'Confidential document handling',
    ],
    processNote: 'All government approvals remain strictly with the relevant issuing authority.',
    startingPriceKes: 500,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Official portal fees are paid directly by the customer via approved government channels.',
    sortOrder: 36,
    active: true,
  },
  {
    id: 'business-registration-services',
    title: 'Business Registration Services',
    slug: 'business-registration-services',
    category: CAT_CYBER,
    shortSummary: 'Online application assistance for Business Name searches, registration filings, and portal guidance.',
    description:
      'Step-by-step online submission assistance on the official Business Registration Service (eCitizen) portal for entrepreneurs launching new ventures.',
    deliverables: [
      'Name availability search assistance',
      'Online application form preparation',
      'Document formatting and upload support',
      'Tracking update on submitted status',
    ],
    processNote: 'Approval timelines and certificates are issued solely by the official registry.',
    startingPriceKes: 1500,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Excludes official statutory registration fees payable directly on eCitizen.',
    sortOrder: 37,
    active: true,
  },
  {
    id: 'ats-cv-preparation',
    title: 'ATS-Compliant CV Preparation',
    slug: 'ats-cv-preparation',
    category: CAT_CYBER,
    shortSummary: 'Clean, keyword-aligned CV formatting and cover letters built for modern applicant tracking systems.',
    description:
      'Professional CV restructuring that presents your work history, achievements, and skills in a crisp, readable layout compatible with automated recruitment scanners.',
    deliverables: [
      'ATS-friendly PDF and editable Word file',
      'Clear achievement and skills formatting',
      'Tailored layout for target role sector',
      'One revision round after review',
    ],
    processNote: 'Built strictly from accurate career history supplied by the client.',
    startingPriceKes: 1500,
    unitLabel: 'Per CV (estimate)',
    scopeNote: 'Cover letters and LinkedIn summaries can be added on request.',
    sortOrder: 38,
    active: true,
  },
  {
    id: 'good-conduct-applications',
    title: 'Certificate of Good Conduct Applications',
    slug: 'good-conduct-applications',
    category: CAT_CYBER,
    shortSummary: 'Online application form assistance and booking support for Police Clearance Certificate requests.',
    description:
      'Administrative help completing the online application on eCitizen, generating your official payment slip, and preparing your appointment checklist for biometric submission.',
    deliverables: [
      'Online form entry and review',
      'Appointment & payment invoice guidance',
      'Document checklist for physical capture',
      'Status check support',
    ],
    processNote: 'Biometrics and certificate issuance are completed exclusively by the official agency.',
    startingPriceKes: 700,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Official application fees are paid directly on eCitizen by the applicant.',
    sortOrder: 39,
    active: true,
  },
  {
    id: 'immigration-passport-assistance',
    title: 'Immigration and Passport Application Assistance',
    slug: 'immigration-passport-assistance',
    category: CAT_CYBER,
    shortSummary: 'Online form assistance, document preparation checks, and appointment guidance for passport applications.',
    description:
      'Independent online administrative support helping applicants complete eCitizen passport forms accurately and prepare required supporting copies prior to official submission.',
    deliverables: [
      'Online form completion assistance',
      'Supporting document checklist review',
      'Invoice and booking guidance',
      'Follow-up status guidance',
    ],
    processNote: 'Genius Digital does not process, expedite, or guarantee passport approvals.',
    startingPriceKes: 1000,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Government passport fees are paid directly via official eCitizen channels.',
    sortOrder: 40,
    active: true,
  },
  {
    id: 'birth-certificate-assistance',
    title: 'Birth Certificate Application Assistance',
    slug: 'birth-certificate-assistance',
    category: CAT_CYBER,
    shortSummary: 'Online application assistance for birth certificate requests and replacement form guidance.',
    description:
      'Careful online form entry and document formatting assistance to help applicants prepare birth certificate applications accurately through official channels.',
    deliverables: [
      'Online application entry assistance',
      'Required document scan/format check',
      'Application reference copy',
      'Guidance on official collection steps',
    ],
    processNote: 'All civil registration records and certificates are issued solely by the government.',
    startingPriceKes: 700,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Excludes statutory charges paid on official portals.',
    sortOrder: 41,
    active: true,
  },
  {
    id: 'ntsa-services',
    title: 'NTSA Services',
    slug: 'ntsa-services',
    category: CAT_CYBER,
    shortSummary: 'Online administrative assistance with NTSA portal bookings, licence renewals, and vehicle search guidance.',
    description:
      'Independent assistance helping motorists navigate official NTSA online services such as driving licence renewal forms, inspection bookings, and status lookups.',
    deliverables: [
      'NTSA portal form and navigation assistance',
      'Booking or application summary copy',
      'Document preparation guidance',
      'Confidential handling of minimal info',
    ],
    processNote: 'Statutory charges and official approvals are handled solely by NTSA.',
    startingPriceKes: 500,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Excludes official NTSA fees payable directly by the applicant.',
    sortOrder: 42,
    active: true,
  },
  {
    id: 'online-application-assistance',
    title: 'Online Application Assistance',
    slug: 'online-application-assistance',
    category: CAT_CYBER,
    shortSummary: 'Support with scholarship, job, school, bursary, tender, and general online portal applications.',
    description:
      'Patient, accurate assistance filling out complex online application forms, resizing/merging PDF attachments, and verifying submissions before deadlines.',
    deliverables: [
      'Portal account guidance and form filling',
      'PDF merging, resizing, and scan cleanup',
      'Pre-submission accuracy check with you',
      'Submission confirmation summary',
    ],
    processNote: 'We never retain unnecessary personal copies after your assistance is complete.',
    startingPriceKes: 500,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Quoted based on form length and document formatting work.',
    sortOrder: 43,
    active: true,
  },
  {
    id: 'other-online-cyber-services',
    title: 'Other Available Online Cyber Services',
    slug: 'other-online-cyber-services',
    category: CAT_CYBER,
    shortSummary: 'Document formatting, PDF conversion, typing, online bookings, and general digital bureau support.',
    description:
      'Flexible online administrative support covering Word/PDF formatting, scanning assistance, form preparation, email setup, and everyday digital errands.',
    deliverables: [
      'Clean document typing and formatting',
      'PDF merging, splitting, and compression',
      'Online booking and form support',
      'Fast digital delivery via email or WhatsApp',
    ],
    processNote: 'Share what you need via the Cyber Service Request form for a quick confirmation.',
    startingPriceKes: 300,
    unitLabel: 'Assistance fee from',
    scopeNote: 'Final fee confirmed based on pages, urgency, and formatting scope.',
    sortOrder: 44,
    active: true,
  },
];

export const DEFAULT_PORTFOLIO: PortfolioItem[] = [
  {
    id: 'concept-business-website-system',
    title: 'Genius Digital Website & Quotation Architecture',
    category: 'Website Development',
    summary: 'Sample showcase demonstrating responsive page structure, interactive service quoting, and embedded document review.',
    description:
      'This entry showcases the live architectural layout and workflow defined in the Genius Digital project brief—combining clean editorial hierarchy, service discovery, itemised KES estimation, A4 PDF quotation export, and an authenticated management workspace. Replace or expand this record in the Admin Dashboard with owner-approved client case studies.',
    coverImageUrl: PORTFOLIO_WEB_IMAGE,
    galleryUrls: [PORTFOLIO_WEB_IMAGE, HERO_STUDIO_IMAGE],
    documentUrl: BRIEF_DOCUMENT_URL,
    documentLabel: 'View Project Brief (PDF)',
    deliverablesLabel: 'Web Architecture · Quotation System · Admin Portal',
    isSample: true,
    sortOrder: 1,
    active: true,
  },
  {
    id: 'concept-brand-stationery-suite',
    title: 'Editorial Brand & Stationery System',
    category: 'Branding & Logo Design',
    summary: 'Sample visual direction illustrating cohesive typography, uncoated print textures, and calm colour restraint.',
    description:
      'Demonstrates how a unified visual identity translates cleanly across business cards, embossed letterhead, colour swatches, and digital documents. Owner-approved client identity galleries can be uploaded and reordered directly from the Admin Dashboard without code edits.',
    coverImageUrl: PORTFOLIO_BRAND_IMAGE,
    galleryUrls: [PORTFOLIO_BRAND_IMAGE, PORTFOLIO_PRINT_IMAGE],
    deliverablesLabel: 'Visual Identity · Stationery · Brand Guidelines',
    isSample: true,
    sortOrder: 2,
    active: true,
  },
  {
    id: 'concept-mobile-ux-wireframes',
    title: 'Mobile Enquiry & Workflow Interface Study',
    category: 'UI/UX Design',
    summary: 'Sample layout study focused on readable forms, touch-friendly navigation, and calm screen hierarchy.',
    description:
      'Highlights wireframing and responsive interface planning for service-based organisations needing mobile-friendly customer flows, dashboards, and clear step-by-step confirmation states.',
    coverImageUrl: PORTFOLIO_UIUX_IMAGE,
    galleryUrls: [PORTFOLIO_UIUX_IMAGE, PORTFOLIO_WEB_IMAGE],
    deliverablesLabel: 'User Flows · Wireframes · Responsive UI',
    isSample: true,
    sortOrder: 3,
    active: true,
  },
  {
    id: 'concept-print-campaign-collateral',
    title: 'Event & Print Collateral Direction',
    category: 'Graphic Design',
    summary: 'Sample graphic layout series showcasing structured editorial posters, folded brochures, and handout systems.',
    description:
      'Designed to preview how church programmes, community campaigns, and business announcements can maintain consistent typographic clarity across both physical print and digital sharing.',
    coverImageUrl: PORTFOLIO_PRINT_IMAGE,
    galleryUrls: [PORTFOLIO_PRINT_IMAGE, PORTFOLIO_BRAND_IMAGE],
    deliverablesLabel: 'Posters · Brochures · Print Coordination',
    isSample: true,
    sortOrder: 4,
    active: true,
  },
];

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 'faq-services',
    question: 'What services does Genius Digital offer?',
    answer:
      'Genius Digital delivers services across four categories: Software Development and Technology, Creative and Brand Design, Data and Digital Solutions, and Online Cyber and Government Services assistance for individuals, startups, SMEs, churches, and organisations.',
    category: 'Services',
    keywords: ['services', 'offer', 'website', 'branding', 'design', 'marketing', 'data', 'cyber'],
    sortOrder: 1,
    active: true,
  },
  {
    id: 'faq-cyber-disclaimer',
    question: 'Are you a government agency for KRA, eCitizen, or passport services?',
    answer:
      'No. Genius Digital is an independent private studio providing online application and administrative assistance only. We do not officially issue government documents, cannot expedite official reviews, and cannot guarantee approval of any government application. Statutory portal fees are paid directly by applicants via official channels.',
    category: 'Cyber Services',
    keywords: ['government', 'agency', 'kra', 'ecitizen', 'passport', 'ntsa', 'good conduct', 'cyber'],
    sortOrder: 2,
    active: true,
  },
  {
    id: 'faq-quote-process',
    question: 'How do I request a quotation?',
    answer:
      'Open the Request a Quote page, enter your contact and project details, select one or more services, and submit the form. You will receive a unique quotation reference ID and can immediately download a clean A4 PDF working estimate in KES.',
    category: 'Quotations',
    keywords: ['quote', 'quotation', 'estimate', 'pdf', 'request', 'reference'],
    sortOrder: 3,
    active: true,
  },
  {
    id: 'faq-pricing-tax',
    question: 'Are the displayed prices final and do they include tax?',
    answer:
      'Displayed figures are working estimates in Kenyan Shillings (KES) and final pricing depends on confirmed project scope and owner approval. Current working estimates apply 0% tax until applicable tax treatment is confirmed by the owner.',
    category: 'Pricing',
    keywords: ['price', 'cost', 'kes', 'tax', 'vat', 'final', 'estimate'],
    sortOrder: 4,
    active: true,
  },
  {
    id: 'faq-privacy-cyber',
    question: 'How do you protect my personal details for online cyber requests?',
    answer:
      'We only collect the minimum information needed to assist with your specific request. Please do not paste passwords, PINs, or sensitive identity scans into public forms—we coordinate any required steps directly and securely with you.',
    category: 'Cyber Services',
    keywords: ['privacy', 'data', 'security', 'password', 'pin', 'documents', 'safe'],
    sortOrder: 5,
    active: true,
  },
  {
    id: 'faq-contact',
    question: 'How can I contact Genius Digital directly?',
    answer:
      'Genius Digital is based in Nairobi, Kenya. You can reach us on WhatsApp at +254 790 774 787 or by email at geniusdigitalcreatives@gmail.com, or submit a message through the Contact page.',
    category: 'Contact',
    keywords: ['contact', 'whatsapp', 'email', 'location', 'nairobi', 'phone', 'reach'],
    sortOrder: 6,
    active: true,
  },
  {
    id: 'faq-payments',
    question: 'How are payments and approvals handled?',
    answer:
      'Online payments are not automatically charged on the website. Once a quotation is formally agreed, verified payments (including M-Pesa or bank transfers confirmed by the owner) are recorded against your invoice and reflected inside your private client project link.',
    category: 'Quotations',
    keywords: ['payment', 'mpesa', 'pay', 'invoice', 'approved', 'booked'],
    sortOrder: 7,
    active: true,
  },
  {
    id: 'faq-process',
    question: 'How do I track my project without creating an account?',
    answer:
      'Every confirmed project receives a unique, private access link generated by the Genius Digital team. You do not need to register or remember a password—simply open your private link to view progress, approved files, quotations, invoices, and updates.',
    category: 'Process',
    keywords: ['process', 'portal', 'track', 'login', 'account', 'link', 'timeline'],
    sortOrder: 8,
    active: true,
  },
];

export const PORTFOLIO_CATEGORIES = [
  'All',
  'Software Development and Technology',
  'Creative and Brand Design',
  'Data and Digital Solutions',
  'Website Development',
  'Website Design',
  'UI/UX Design',
  'Branding & Logo Design',
  'Graphic Design',
  'Digital Marketing',
  'Data Analysis',
  'Technology Solutions',
] as const;

export const STARTER_BRAND_COLORS: Array<{ name: string; hex: string; role: string }> = [
  { name: 'Midnight Ocean', hex: '#091929', role: 'Primary dark canvas & backgrounds' },
  { name: 'Deep Teal', hex: '#0F2532', role: 'Cards, panels & elevated surfaces' },
  { name: 'Electric Mint', hex: '#00F6C5', role: 'Primary actions & active highlights' },
  { name: 'Teal Green', hex: '#00BFA5', role: 'Secondary accent & hover states' },
  { name: 'Soft White', hex: '#F4F7FA', role: 'Primary readable text' },
  { name: 'Muted Blue Grey', hex: '#AABBC7', role: 'Secondary labels & metadata' },
  { name: 'Border Teal', hex: '#16404A', role: 'Subtle borders & dividers' },
];

export const STARTER_BRAND_ASSETS = {
  logoPath: '/assets/aistudio/Genius_Digital_Brand_Logo_1b5039c6.png',
  ogImagePath: '/og-image.png',
  faviconPath: '/assets/aistudio/Genius_Digital_Brand_Logo_1b5039c6.png',
  websiteUrl: 'https://www.geniusdigital.co.ke/',
} as const;

/**
 * Returns a starter service copy with pricing intentionally left configurable
 * (KES 0 / Custom Quote) so initialization never invents live prices.
 */
export function makeConfigurableStarterService(service: ServiceItem): ServiceItem {
  return {
    ...service,
    startingPriceKes: 0,
    pricingType: 'Custom Quote',
    quoteOnly: true,
    unitLabel: 'Custom quote',
    scopeNote:
      service.category === 'Online Cyber and Government Services'
        ? 'Configure your administrative assistance fee before publishing. Excludes statutory government fees paid directly by applicants.'
        : 'Configure pricing in Services or Starter Content before publishing.',
  };
}

/**
 * Configurable starter pricing package templates (no fabricated prices or discounts).
 * Created as drafts (active: false, quoteOnly: true) until an admin sets final pricing.
 */
export const DEFAULT_PRICING_PACKAGES: PricingPackageRecord[] = [
  {
    id: 'pkg-web-starter-template',
    name: 'Business Website Starter',
    category: CAT_TECH,
    description:
      'Template package for organisations needing a clean, responsive multi-page website with enquiry and quotation workflows. Configure pricing and included scope before publishing.',
    priceKes: 0,
    quoteOnly: true,
    billingLabel: 'Custom quote',
    features: [
      'Responsive desktop and mobile layouts',
      'Contact and quotation request forms',
      'Basic search metadata setup',
      'Admin content handover walkthrough',
    ],
    featured: false,
    active: false,
    sortOrder: 1,
  },
  {
    id: 'pkg-brand-identity-template',
    name: 'Brand Identity Kit',
    category: CAT_DESIGN,
    description:
      'Template package covering logo directions, colour palette, typography rules, and starter business stationery. Set final price and deliverables before publishing.',
    priceKes: 0,
    quoteOnly: true,
    billingLabel: 'Custom quote',
    features: [
      'Primary logo and icon lockups',
      'Brand colour and typography sheet',
      'Starter stationery layouts',
      'Final PNG, PDF, and vector exports',
    ],
    featured: false,
    active: false,
    sortOrder: 2,
  },
  {
    id: 'pkg-data-digital-template',
    name: 'Data & Digital Support Plan',
    category: CAT_DATA,
    description:
      'Template package for spreadsheet cleanup, visual reporting, executive dashboards, or monthly digital support. Configure billing cycle and rate before publishing.',
    priceKes: 0,
    quoteOnly: true,
    billingLabel: 'Custom quote',
    features: [
      'Source data audit and structure review',
      'Clean reporting template or dashboard',
      'Plain-language findings summary',
      'Optional ongoing monthly review',
    ],
    featured: false,
    active: false,
    sortOrder: 3,
  },
  {
    id: 'pkg-cyber-assistance-template',
    name: 'Online Application Assistance',
    category: CAT_CYBER,
    description:
      'Template listing for independent online administrative and portal form assistance. Not an official government service; statutory portal fees are paid directly by applicants.',
    priceKes: 0,
    quoteOnly: true,
    billingLabel: 'Per request (configure fee)',
    features: [
      'Guided online form preparation',
      'Document formatting and upload checks',
      'Application reference summary copy',
      'Confidential minimal-data handling',
    ],
    featured: false,
    active: false,
    sortOrder: 4,
  },
];

/**
 * Educational draft blog guides (no fake news, achievements, or testimonials).
 * Created as drafts (published: false) for administrator review before publishing.
 */
export const DEFAULT_BLOG_POSTS: BlogPostRecord[] = [
  {
    id: 'guide-planning-business-website',
    title: 'How to Plan a Clear Business Website Before Development Starts',
    slug: 'plan-business-website-before-development',
    category: 'Website Planning',
    excerpt:
      'A practical checklist covering goals, page structure, content readiness, and contact workflows before building a company website.',
    content:
      'Starting a website project with a clear plan saves time and avoids costly rework.\n\n1. Define your primary goal\nDecide whether visitors should request a quotation, browse services, book a consultation, or read educational resources.\n\n2. Map essential pages\nMost organisations benefit from Home, About, Services, Portfolio, Contact, and a straightforward Quotation page.\n\n3. Prepare verified details early\nGather your logo files, accurate service descriptions, approved contact details, and high-resolution images before layout begins.\n\n4. Keep maintenance simple\nChoose a structure that lets your team update services, prices, and announcements without relying on manual code edits.',
    authorName: 'Genius Digital',
    publishedAt: '2026-01-01',
    seoTitle: 'Planning a Business Website | Genius Digital Guide',
    seoDescription:
      'Practical steps for organising pages, content, and enquiry flows before launching a business website.',
    published: false,
  },
  {
    id: 'guide-preparing-brand-assets',
    title: 'Preparing Your Brand Assets for Design and Print Projects',
    slug: 'preparing-brand-assets-design-print',
    category: 'Brand Design',
    excerpt:
      'Tips on organising logos, colours, written copy, and photo dimensions so design projects stay consistent across screens and print.',
    content:
      'Consistent branding starts with well-organised source assets.\n\n- Logos: Keep high-resolution PNG exports with transparent backgrounds alongside vector files (PDF or SVG) where available.\n- Colours: Record exact hex colour codes for primary, accent, and neutral tones so web pages and printed flyers match.\n- Typography: Limit documents and websites to one or two readable fonts with clear size hierarchy.\n- Proofreading: Double-check phone numbers, email addresses, dates, and service names before approving final print files.',
    authorName: 'Genius Digital',
    publishedAt: '2026-01-01',
    seoTitle: 'Preparing Brand Assets | Genius Digital Guide',
    seoDescription:
      'How to organise logos, colour codes, and copy for cohesive digital and print design.',
    published: false,
  },
  {
    id: 'guide-online-portal-assistance',
    title: 'What to Expect From Independent Online Application Assistance',
    slug: 'independent-online-application-assistance-guide',
    category: 'Digital Guidance',
    excerpt:
      'A clear overview of how independent administrative assistance works for online portals, data privacy, and statutory fee payments.',
    content:
      'When using an independent digital studio for online application assistance, clarity and privacy matter.\n\nIndependent assistance only\nGenius Digital provides administrative form guidance and document formatting support. We are not a government agency, do not issue official documents, and cannot guarantee approval timelines.\n\nDirect statutory payments\nOfficial portal fees are paid directly by the applicant through official government payment channels.\n\nMinimal data handling\nShare only information strictly required for the requested assistance, and avoid sending passwords or sensitive PINs over public web forms.',
    authorName: 'Genius Digital',
    publishedAt: '2026-01-01',
    seoTitle: 'Online Application Assistance Guide | Genius Digital',
    seoDescription:
      'Understand how independent online application assistance handles form guidance, privacy, and official portal fees.',
    published: false,
  },
];

/**
 * Default Homepage CMS configuration matching Genius Digital's existing live homepage.
 * Note: Testimonials and Statistics intentionally start EMPTY so zero fake quotes,
 * customer identities, or unverified metrics ever appear on the public website.
 */
export function buildHomepageConfigFromSettings(
  settings: SiteSettings = DEFAULT_SITE_SETTINGS,
): HomepageConfigRecord {
  const hs = settings.homeSections;
  return {
    versionNumber: 1,
    status: 'published',
    sections: [
      {
        id: 'promo_banner',
        type: 'promo_banner',
        label: 'Announcement Banner',
        enabled: Boolean(hs?.showPromoBanner && settings.promoBannerActive),
        status: hs?.showPromoBanner && settings.promoBannerActive ? 'published' : 'unpublished',
        order: 0,
      },
      {
        id: 'hero',
        type: 'hero',
        label: 'Hero Section',
        enabled: true,
        status: 'published',
        order: 1,
      },
      {
        id: 'about',
        type: 'about',
        label: 'About Preview',
        enabled: false,
        status: 'draft',
        order: 2,
      },
      {
        id: 'services',
        type: 'services',
        label: 'Services Preview',
        enabled: hs?.showServices !== false,
        status: hs?.showServices !== false ? 'published' : 'unpublished',
        order: 3,
      },
      {
        id: 'portfolio',
        type: 'portfolio',
        label: 'Portfolio Preview',
        enabled: hs?.showPortfolio !== false,
        status: hs?.showPortfolio !== false ? 'published' : 'unpublished',
        order: 4,
      },
      {
        id: 'why_choose_us',
        type: 'why_choose_us',
        label: 'Why Choose Us',
        enabled: false,
        status: 'draft',
        order: 5,
      },
      {
        id: 'process',
        type: 'process',
        label: 'Our Process',
        enabled: hs?.showProcess !== false,
        status: hs?.showProcess !== false ? 'published' : 'unpublished',
        order: 6,
      },
      {
        id: 'statistics',
        type: 'statistics',
        label: 'Verified Statistics',
        enabled: false,
        status: 'draft',
        order: 7,
      },
      {
        id: 'testimonials',
        type: 'testimonials',
        label: 'Testimonials & Success Stories',
        enabled: true,
        status: 'published',
        order: 8,
      },
      {
        id: 'blog',
        type: 'blog',
        label: 'Blog Preview',
        enabled: false,
        status: 'draft',
        order: 9,
      },
      {
        id: 'cta',
        type: 'cta',
        label: 'Call to Action',
        enabled: hs?.showCta !== false,
        status: hs?.showCta !== false ? 'published' : 'unpublished',
        order: 10,
      },
    ],
    promoBanner: {
      text: settings.promoBannerText || '',
      ctaLabel: settings.promoBannerCtaLabel || '',
      ctaRoute: settings.promoBannerCtaRoute || 'quote',
    },
    hero: {
      eyebrow: settings.heroEyebrow || 'CREATIVE · STRATEGIC · IMPACTFUL',
      headline: settings.heroHeadline || 'Digital Solutions. Creative Thinking. Business Growth.',
      description:
        settings.heroDescription ||
        'We build powerful digital experiences, develop innovative software, create compelling visual identities and provide reliable online business services that help individuals and organisations move forward.',
      primaryCtaText: settings.heroPrimaryCta || 'Explore Our Work',
      primaryCtaRoute: settings.heroPrimaryCtaRoute || 'portfolio',
      secondaryCtaText: settings.heroSecondaryCta || 'Get a Quote',
      secondaryCtaRoute: settings.heroSecondaryCtaRoute || 'quote',
      bgImageUrl: settings.heroBgImageUrl || '',
      mobileBgImageUrl: '',
      laptopImageUrl: settings.heroLaptopImageUrl || '',
      phoneImageUrl: settings.heroPhoneImageUrl || '',
      locationNote: `${settings.location || 'Nairobi, Kenya'} · Serving individuals, startups, SMEs, churches, and organisations.`,
      showHeroCards: hs?.showHeroCards !== false,
      featuredHeroServiceIds: [],
      animation: {
        enableFloating: true,
        speed: 'normal',
        enableMovement: true,
        enableGlows: true,
        networkOpacity: 1,
        bgOverlayOpacity: 0.2,
      },
    },
    about: {
      eyebrow: 'About Genius Digital',
      heading: 'Practical digital engineering and creative direction',
      description: settings.aboutOverview || DEFAULT_SITE_SETTINGS.aboutOverview,
      supportingContent: settings.missionStatement || DEFAULT_SITE_SETTINGS.missionStatement,
      imageUrl: '',
      ctaText: 'Learn More About Us',
      ctaRoute: 'about',
    },
    servicesPreview: {
      eyebrow: 'Service Divisions',
      heading: settings.servicesSectionHeading || 'Four core divisions built for real progress',
      description:
        settings.servicesSectionDesc ||
        'Explore structured services across software engineering, brand design, data & digital growth, and online cyber assistance.',
      featuredServiceIds: [],
      maxCount: 6,
    },
    portfolioPreview: {
      eyebrow: 'Portfolio Showcase',
      heading: settings.portfolioSectionHeading || 'Selected design direction and system previews',
      description:
        settings.portfolioSectionDesc ||
        'Concept showcases preview layout direction, design craft, and real deliverables across web, brand, and digital systems.',
      featuredPortfolioIds: [],
      maxCount: 4,
    },
    whyChooseUs: {
      eyebrow: 'Why Work With Us',
      heading: 'Clear scope, structured delivery, and direct communication',
      description: 'Every project follows transparent quotations, defined deliverables, and accessible handover documentation.',
      items: [
        {
          id: 'why-clear-scope',
          title: 'Itemised KES Quotations',
          description: 'Review clear scope, deliverables, validity periods, and working terms before any project begins.',
          imageUrl: '',
          order: 0,
        },
        {
          id: 'why-private-tracking',
          title: 'Private Client Progress Links',
          description: 'Track project milestones, updates, quotations, invoices, and approved deliverables through a private link.',
          imageUrl: '',
          order: 1,
        },
        {
          id: 'why-multi-discipline',
          title: 'Integrated Digital Studio',
          description: 'Coordinate software, design, data reporting, and online administrative assistance under one roof.',
          imageUrl: '',
          order: 2,
        },
      ],
    },
    process: {
      eyebrow: 'How We Work',
      heading: settings.processSectionHeading || 'From brief to handover without guesswork',
      steps: [
        {
          id: 'step-1',
          numberLabel: '01.',
          title: 'Share Your Brief',
          description: 'Tell us what you need via the quote form, cyber request form, email, or WhatsApp so we can review scope.',
          imageUrl: '',
          order: 0,
        },
        {
          id: 'step-2',
          numberLabel: '02.',
          title: 'Receive a Clear Estimate',
          description: 'We prepare an itemised KES quotation with deliverables, working terms, and validity period.',
          imageUrl: '',
          order: 1,
        },
        {
          id: 'step-3',
          numberLabel: '03.',
          title: 'Design & Build',
          description: 'Once agreed in writing, we move through structured layout reviews and implementation milestones.',
          imageUrl: '',
          order: 2,
        },
        {
          id: 'step-4',
          numberLabel: '04.',
          title: 'Track & Handover',
          description: 'Follow live progress through your private client access link—no account or password required.',
          imageUrl: '',
          order: 3,
        },
      ],
    },
    testimonials: {
      eyebrow: 'Testimonials & Success Stories',
      heading: 'Client feedback & project success stories',
      description: 'Verified client testimonials shared with permission alongside published project outcomes and showcases.',
      items: [],
    },
    statistics: {
      eyebrow: 'Verified Highlights',
      heading: 'Our work at a glance',
      description: 'Administrator-verified figures only. Hidden automatically until verified metrics are added.',
      items: [],
    },
    blogPreview: {
      eyebrow: 'Insights & Guides',
      heading: 'Practical articles from our studio',
      description: 'Read published guides on website planning, brand design, data clarity, and digital operations.',
      featuredBlogIds: [],
      maxCount: 3,
    },
    cta: {
      heading: settings.ctaHeading || 'Ready to build your next website, brand identity, or business system?',
      description:
        settings.ctaDescription ||
        'Build an itemised KES estimate online and receive a unique reference ID with an instant downloadable A4 PDF, or message us directly on WhatsApp.',
      primaryButtonText: 'Get a Quote',
      primaryButtonRoute: 'quote',
      showWhatsAppButton: true,
      whatsAppLabel: `WhatsApp ${settings.whatsappDisplay || '+254 790 774 787'}`,
      bgImageUrl: '',
    },
    seo: {
      seoTitle: settings.metaTitle || 'Genius Digital — Creative, Tech & Digital Solutions in Kenya',
      metaDescription:
        settings.metaDescription ||
        'Genius Digital provides web development, graphic design, data solutions, and online cyber services in Nairobi, Kenya.',
      canonicalUrl: 'https://www.geniusdigital.co.ke/',
      ogTitle: settings.metaTitle || 'Genius Digital — Creative, Tech & Digital Solutions in Kenya',
      ogDescription:
        settings.metaDescription ||
        'Genius Digital provides web development, graphic design, data solutions, and online cyber services in Nairobi, Kenya.',
      ogImageUrl: 'https://www.geniusdigital.co.ke/og-image.png',
      twitterImageUrl: 'https://www.geniusdigital.co.ke/og-image.png',
    },
  };
}

export const DEFAULT_HOMEPAGE_CONFIG: HomepageConfigRecord =
  buildHomepageConfigFromSettings(DEFAULT_SITE_SETTINGS);

