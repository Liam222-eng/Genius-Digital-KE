import type { FaqItem, PortfolioItem, ServiceItem, SiteSettings } from '../types/models';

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

export function getServiceImage(service: {
  id?: string;
  slug?: string;
  title?: string;
  category?: string;
}): string {
  const key = (service.id || service.slug || '').toLowerCase();
  const byId: Record<string, string> = {
    'website-design': SERVICE_WEB_DESIGN_IMAGE,
    'website-development': SERVICE_WEB_DEV_IMAGE,
    'ui-ux-design': SERVICE_UIUX_IMAGE,
    'graphic-design': PORTFOLIO_PRINT_IMAGE,
    'branding-logo-design': PORTFOLIO_BRAND_IMAGE,
    'digital-marketing': SERVICE_DIGITAL_MARKETING_IMAGE,
    'data-analysis': SERVICE_DATA_ANALYSIS_IMAGE,
    'technology-solutions': SERVICE_TECH_SOLUTIONS_IMAGE,
  };
  if (byId[key]) return byId[key];

  const text = `${key} ${service.title || ''} ${service.category || ''}`.toLowerCase();
  if (text.includes('develop') || text.includes('code') || text.includes('web app')) return SERVICE_WEB_DEV_IMAGE;
  if (text.includes('ui') || text.includes('ux') || text.includes('prototype')) return SERVICE_UIUX_IMAGE;
  if (text.includes('brand') || text.includes('logo') || text.includes('identity')) return PORTFOLIO_BRAND_IMAGE;
  if (text.includes('print') || text.includes('graphic') || text.includes('poster') || text.includes('flyer')) return PORTFOLIO_PRINT_IMAGE;
  if (text.includes('market') || text.includes('campaign') || text.includes('seo')) return SERVICE_DIGITAL_MARKETING_IMAGE;
  if (text.includes('data') || text.includes('analytic') || text.includes('report')) return SERVICE_DATA_ANALYSIS_IMAGE;
  if (text.includes('tech') || text.includes('automation') || text.includes('system')) return SERVICE_TECH_SOLUTIONS_IMAGE;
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
    'To give businesses and community organisations practical, well-crafted digital tools and visual identities that explain their work clearly and make customer enquiries straightforward.',
  currency: 'KES',
  taxRatePct: 0,
  quoteValidityDays: 30,
  quoteTerms:
    '1. Figures shown on this estimate are in Kenyan Shillings (KES) and reflect current starting guides pending confirmed project scope.\n2. Current working estimate applies 0% tax until applicable tax treatment is confirmed by the owner.\n3. This quotation is valid for the stated period from issue date. A quotation is not accepted or confirmed as a booking until formally agreed in writing.\n4. Project timelines, milestones, revisions, and payment arrangements are confirmed in the written project agreement prior to kickoff.\n5. Final source files, deliverables, and handover notes are shared upon completion as outlined in the agreed scope.',
  instagramUrl: '',
  linkedinUrl: '',
  facebookUrl: '',
  privacyRetentionDays: 365,
};

export const DEFAULT_SERVICES: ServiceItem[] = [
  {
    id: 'website-design',
    title: 'Website Design',
    slug: 'website-design',
    category: 'Web & Digital',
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
    sortOrder: 1,
    active: true,
  },
  {
    id: 'website-development',
    title: 'Website Development',
    slug: 'website-development',
    category: 'Web & Digital',
    shortSummary: 'Fast, maintainable web applications with enquiry forms, database workflows, and admin dashboards.',
    description:
      'Full-stack website and web-system builds designed for speed, accessibility, clean URLs, and practical ongoing management without developer bottlenecks.',
    deliverables: [
      'Clean responsive frontend and backend build',
      'Contact, quotation, and lead storage workflows',
      'Admin panel for updating content and pricing',
      'Basic SEO metadata, sitemap, and handover guide',
    ],
    processNote: 'Built in structured milestones with staging review, functional testing, and launch documentation.',
    startingPriceKes: 55000,
    unitLabel: 'Per project (estimate)',
    scopeNote: 'Estimate reflects core business websites; custom integrations or e-commerce are quoted after scoping.',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'ui-ux-design',
    title: 'UI/UX Design',
    slug: 'ui-ux-design',
    category: 'Product & Design',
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
    sortOrder: 3,
    active: true,
  },
  {
    id: 'graphic-design',
    title: 'Graphic Design',
    slug: 'graphic-design',
    category: 'Brand & Print',
    shortSummary: 'Posters, flyers, event graphics, social templates, presentations, and print-ready layouts.',
    description:
      'Clear, consistent visual collateral for businesses, churches, campaigns, and community organisations across print and digital channels.',
    deliverables: [
      'Print-ready PDF artwork and digital exports',
      'Consistent grid, hierarchy, and colour usage',
      'Editable layout options where agreed',
      'Coordination specs for printing suppliers',
    ],
    processNote: 'Confirm dimensions, copy, and approved brand assets before layout starts.',
    startingPriceKes: 8000,
    unitLabel: 'Per design set (estimate)',
    scopeNote: 'Quoted per item or monthly retainer depending on volume and turnaround requirements.',
    sortOrder: 4,
    active: true,
  },
  {
    id: 'branding-logo-design',
    title: 'Branding & Logo Design',
    slug: 'branding-logo-design',
    category: 'Brand & Print',
    shortSummary: 'Logo marks, visual identity systems, colour palettes, typography pairings, and brand guidelines.',
    description:
      'Thoughtful visual identity packages built to stay legible and recognisable across websites, social profiles, documents, and physical print.',
    deliverables: [
      'Primary logo, secondary lockup, and icon mark',
      'Approved colour palette and typography guide',
      'Business card and letterhead starter layouts',
      'High-resolution vector and web file pack',
    ],
    processNote: 'Includes creative direction alignment, concept presentation, agreed revisions, and final file handover.',
    startingPriceKes: 25000,
    unitLabel: 'Per identity kit (estimate)',
    scopeNote: 'Final quote varies with collateral items and brand guideline depth.',
    sortOrder: 5,
    active: true,
  },
  {
    id: 'digital-marketing',
    title: 'Digital Marketing',
    slug: 'digital-marketing',
    category: 'Growth & Strategy',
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
    sortOrder: 6,
    active: true,
  },
  {
    id: 'data-analysis',
    title: 'Data Analysis',
    slug: 'data-analysis',
    category: 'Growth & Strategy',
    shortSummary: 'Structured spreadsheets, reporting dashboards, survey summaries, and decision-ready insights.',
    description:
      'Organise scattered business records, customer enquiries, or programme figures into clear tables, summaries, and visual reports.',
    deliverables: [
      'Data cleaning and structured workbook setup',
      'Summary tables and clear visual charts',
      'Written findings brief in plain language',
      'Documentation for ongoing updates',
    ],
    processNote: 'Begins with a review of source data format, privacy handling, and key reporting questions.',
    startingPriceKes: 22000,
    unitLabel: 'Per engagement (estimate)',
    scopeNote: 'Estimated by dataset size, number of sources, and dashboard complexity.',
    sortOrder: 7,
    active: true,
  },
  {
    id: 'technology-solutions',
    title: 'Technology Solutions',
    slug: 'technology-solutions',
    category: 'Web & Digital',
    shortSummary: 'Practical workflow automation, email setup, quotation tools, and digital systems advisory.',
    description:
      'Right-sized technical support for teams adopting modern web tools, structured enquiry handling, and reliable cloud foundations.',
    deliverables: [
      'Current workflow and tooling review',
      'Setup of agreed forms, email, or cloud services',
      'Integration planning and technical documentation',
      'Staff orientation and handover checklist',
    ],
    processNote: 'Prioritises owner-controlled accounts, security fundamentals, and manageable recurring costs.',
    startingPriceKes: 28000,
    unitLabel: 'Per scope (estimate)',
    scopeNote: 'Third-party hosting, domains, and software subscriptions are billed directly to owner accounts.',
    sortOrder: 8,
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
      'Genius Digital offers Website Design, Website Development, UI/UX Design, Graphic Design, Branding & Logo Design, Digital Marketing, Data Analysis, and Technology Solutions for individuals, startups, SMEs, churches, and organisations.',
    category: 'Services',
    keywords: ['services', 'offer', 'website', 'branding', 'design', 'marketing', 'data'],
    sortOrder: 1,
    active: true,
  },
  {
    id: 'faq-quote-process',
    question: 'How do I request a quotation?',
    answer:
      'Open the Request a Quote page, enter your contact and project details, select one or more services, and submit the form. You will receive a unique quotation reference ID and can immediately download a clean A4 PDF working estimate in KES.',
    category: 'Quotations',
    keywords: ['quote', 'quotation', 'estimate', 'pdf', 'request', 'reference'],
    sortOrder: 2,
    active: true,
  },
  {
    id: 'faq-pricing-tax',
    question: 'Are the displayed prices final and do they include tax?',
    answer:
      'Displayed figures are working estimates in Kenyan Shillings (KES) and final pricing depends on confirmed project scope and owner approval. Current working estimates apply 0% tax until applicable tax treatment is confirmed by the owner.',
    category: 'Pricing',
    keywords: ['price', 'cost', 'kes', 'tax', 'vat', 'final', 'estimate'],
    sortOrder: 3,
    active: true,
  },
  {
    id: 'faq-contact',
    question: 'How can I contact Genius Digital directly?',
    answer:
      'Genius Digital is based in Nairobi, Kenya. You can reach us on WhatsApp at +254 790 774 787 or by email at geniusdigitalcreatives@gmail.com, or submit a message through the Contact page.',
    category: 'Contact',
    keywords: ['contact', 'whatsapp', 'email', 'location', 'nairobi', 'phone', 'reach'],
    sortOrder: 4,
    active: true,
  },
  {
    id: 'faq-payments',
    question: 'How are payments and approvals handled?',
    answer:
      'Online payments are not active in this first release. A quotation request or PDF estimate does not mean a quote is accepted or paid—final scope, terms, and payment arrangements are confirmed directly with the Genius Digital owner.',
    category: 'Quotations',
    keywords: ['payment', 'mpesa', 'pay', 'invoice', 'approved', 'booked'],
    sortOrder: 5,
    active: true,
  },
  {
    id: 'faq-process',
    question: 'What does your typical project process look like?',
    answer:
      'Projects begin with confirming scope and approved content, followed by design review, implementation or production, testing across desktop and mobile, and final handover with owner-controlled documentation.',
    category: 'Process',
    keywords: ['process', 'steps', 'how', 'workflow', 'handover', 'timeline'],
    sortOrder: 6,
    active: true,
  },
];

export const PORTFOLIO_CATEGORIES = [
  'All',
  'Website Development',
  'Website Design',
  'UI/UX Design',
  'Branding & Logo Design',
  'Graphic Design',
  'Digital Marketing',
  'Data Analysis',
  'Technology Solutions',
] as const;
