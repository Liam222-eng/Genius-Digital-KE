export type PageRoute =
  | 'home'
  | 'about'
  | 'services'
  | 'cyber-services'
  | 'portfolio'
  | 'pricing'
  | 'blog'
  | 'quote'
  | 'contact'
  | 'privacy'
  | 'admin'
  | 'admin-login'
  | 'portal'
  | 'not-found';

export const SERVICE_CATEGORIES = [
  'Online, Cyber & Government Services',
  'Software & Technology Services',
  'Creative & Digital Design Services',
  'Digital Marketing & Business Growth Services',
  'IT Support & Data Services',
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const QUOTE_STATUSES = [
  'New',
  'Reviewing',
  'Quote Prepared',
  'Sent to Customer',
  'Accepted',
  'Declined',
  'In Progress',
  'Completed',
  'Archived',
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const ENQUIRY_STATUSES = [
  'New',
  'Contacted',
  'In Discussion',
  'Converted',
  'Closed',
  'Reviewed',
  'Replied',
  'Archived',
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const ENQUIRY_PRIMARY_STATUSES = [
  'New',
  'Contacted',
  'In Discussion',
  'Converted',
  'Closed',
] as const;

export const HANDOFF_STATUSES = ['New', 'Followed Up', 'Resolved'] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];

export const PROJECT_STATUSES = [
  'Pending',
  'Confirmed',
  'In Progress',
  'Under Review',
  'Awaiting Client Feedback',
  'Completed',
  'On Hold',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PORTAL_QUOTE_STATUSES = [
  'Draft',
  'Sent to Customer',
  'Accepted',
  'Declined',
  'Expired',
] as const;
export type PortalQuotationStatus = (typeof PORTAL_QUOTE_STATUSES)[number];

export const INVOICE_STATUSES = [
  'Draft',
  'Unpaid',
  'Partially Paid',
  'Paid',
  'Overdue',
  'Cancelled',
  'Void',
] as const;
export type InvoicePaymentStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = [
  'M-Pesa',
  'Bank Transfer',
  'Card',
  'Cash',
  'Other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_RECORD_STATUSES = [
  'Pending Verification',
  'Verified',
  'Failed',
  'Reversed',
] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

export const PORTAL_FILE_CATEGORIES = [
  'Logos',
  'Brand Identity',
  'Images',
  'Videos',
  'Documents',
  'Website Files',
  'Final Deliverables',
] as const;
export type PortalFileCategory = (typeof PORTAL_FILE_CATEGORIES)[number];

export const CYBER_REQUEST_STATUSES = [
  'Received',
  'Awaiting Information',
  'Processing',
  'Awaiting Customer Action',
  'Completed',
  'Cancelled',
] as const;
export type CyberRequestStatus = (typeof CYBER_REQUEST_STATUSES)[number];

export interface PortalVisibilityConfig {
  showDescription: boolean;
  showProgress: boolean;
  showTimeline: boolean;
  showUpdates: boolean;
  showQuotations: boolean;
  showInvoices: boolean;
  showPayments: boolean;
  showFiles: boolean;
  showMessages: boolean;
}

export const DEFAULT_PORTAL_VISIBILITY: PortalVisibilityConfig = {
  showDescription: true,
  showProgress: true,
  showTimeline: true,
  showUpdates: true,
  showQuotations: true,
  showInvoices: true,
  showPayments: true,
  showFiles: true,
  showMessages: true,
};

export interface HomeSectionsConfig {
  showHeroCards: boolean;
  showPromoBanner: boolean;
  showServices: boolean;
  showPortfolio: boolean;
  showProcess: boolean;
  showCta: boolean;
}

export const DEFAULT_HOME_SECTIONS: HomeSectionsConfig = {
  showHeroCards: true,
  showPromoBanner: false,
  showServices: true,
  showPortfolio: true,
  showProcess: true,
  showCta: true,
};

export interface NavLabelsConfig {
  home?: string;
  about?: string;
  services?: string;
  portfolio?: string;
  pricing?: string;
  blog?: string;
  contact?: string;
}

export interface OtherSocialLink {
  label: string;
  url: string;
}

export interface SiteSettings {
  businessName: string;
  tradingName?: string;
  country?: string;
  operatingInfo?: string;
  siteUrl?: string;
  defaultLanguage?: string;
  defaultTimezone?: string;
  siteVisibility?: 'public' | 'private' | 'maintenance';
  location: string;
  email: string;
  phoneDisplay?: string;
  altPhoneDisplay?: string;
  physicalAddress?: string;
  googleMapsUrl?: string;
  workingHours?: string;
  contactPageIntro?: string;
  whatsappDisplay: string;
  whatsappDigits: string;
  tagline: string;
  aboutOverview: string;
  missionStatement: string;
  footerNote?: string;
  currency: 'KES';
  taxRatePct: number;
  quoteValidityDays: number;
  quoteTerms: string;
  documentPrefix?: string;
  tiktokUrl?: string;
  xUrl?: string;
  instagramUrl: string;
  linkedinUrl: string;
  facebookUrl: string;
  youtubeUrl?: string;
  otherSocialLinks?: OtherSocialLink[];
  privacyRetentionDays: number;
  showPricingPublic?: boolean;
  heroEyebrow?: string;
  heroHeadline?: string;
  heroDescription?: string;
  heroPrimaryCta?: string;
  heroPrimaryCtaRoute?: string;
  heroSecondaryCta?: string;
  heroSecondaryCtaRoute?: string;
  heroBgImageUrl?: string;
  heroLaptopImageUrl?: string;
  heroPhoneImageUrl?: string;
  promoBannerActive?: boolean;
  promoBannerText?: string;
  promoBannerCtaLabel?: string;
  promoBannerCtaRoute?: string;
  servicesSectionHeading?: string;
  servicesSectionDesc?: string;
  portfolioSectionHeading?: string;
  portfolioSectionDesc?: string;
  processSectionHeading?: string;
  ctaHeading?: string;
  ctaDescription?: string;
  homeSections?: HomeSectionsConfig;
  navLabels?: NavLabelsConfig;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogImageUrl?: string;
  googleSiteVerification?: string;
  googleAnalyticsId?: string;
  robotsIndexing?: 'index, follow' | 'noindex, nofollow' | 'noindex, follow';
  enquiryNotificationEmail?: string;
  emailSenderName?: string;
  enquiryNotificationsEnabled?: boolean;
  logoUrl?: string;
  footerLogoUrl?: string;
  faviconUrl?: string;
  defaultTheme?: 'light' | 'dark';
  brandAccentColor?: string;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  updatedAt?: string;
}

export const SERVICE_PRICING_TYPES = [
  'Fixed Price',
  'Starting From',
  'Hourly',
  'Monthly',
  'Custom Quote',
] as const;
export type ServicePricingType = (typeof SERVICE_PRICING_TYPES)[number];

export const SERVICE_PUBLICATION_STATUSES = [
  'draft',
  'published',
  'unpublished',
  'archived',
] as const;
export type ServicePublicationStatus = (typeof SERVICE_PUBLICATION_STATUSES)[number];

export interface ServiceCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  sortOrder: number;
  published: boolean;
  archived: boolean;
  updatedAt?: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  slug: string;
  category: string;
  shortSummary: string;
  description: string;
  deliverables: string[];
  processNote: string;
  startingPriceKes: number;
  unitLabel: string;
  scopeNote: string;
  pricingType?: ServicePricingType;
  quoteOnly?: boolean;
  currency?: 'KES';
  showPricePublic?: boolean;
  pricingNotes?: string;
  tags?: string[];
  publicationStatus?: ServicePublicationStatus;
  seoTitle?: string;
  metaDescription?: string;
  ogImageUrl?: string;
  imageUrl?: string;
  galleryUrls?: string[];
  featuredOnHome?: boolean;
  archived?: boolean;
  sortOrder: number;
  active: boolean;
  updatedAt?: string;
}

export const PORTFOLIO_PUBLICATION_STATUSES = [
  'draft',
  'published',
  'unpublished',
  'archived',
] as const;
export type PortfolioPublicationStatus = (typeof PORTFOLIO_PUBLICATION_STATUSES)[number];

export const SUGGESTED_PORTFOLIO_CATEGORIES = [
  'Website Design',
  'Web Development',
  'Software Development',
  'UI/UX Design',
  'Graphic Design',
  'Branding & Identity',
  'Digital Marketing',
  'Data Analysis',
  'Other',
] as const;

export interface PortfolioCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  active: boolean;
  archived: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortfolioGalleryItem {
  url: string;
  mediaId?: string;
  altText?: string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  slug?: string;
  category: string;
  categoryId?: string;
  projectType?: string;
  clientName?: string;
  completionDate?: string;
  summary: string;
  description: string;
  coverImageUrl: string;
  mainMediaId?: string;
  thumbnailUrl?: string;
  thumbnailMediaId?: string;
  galleryUrls: string[];
  galleryItems?: PortfolioGalleryItem[];
  videoUrl?: string;
  documentUrl?: string;
  documentLabel?: string;
  deliverablesLabel?: string;
  servicesProvided?: string[];
  technologiesUsed?: string[];
  objectives?: string;
  challenges?: string;
  solution?: string;
  results?: string;
  liveUrl?: string;
  externalUrl?: string;
  caseStudyUrl?: string;
  featured?: boolean;
  featuredOrder?: number;
  publicationStatus?: PortfolioPublicationStatus;
  createdBy?: string;
  isSample: boolean;
  sortOrder: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  keywords: string[];
  sortOrder: number;
  active: boolean;
  updatedAt?: string;
}

export interface SelectedServiceLine {
  serviceId: string;
  title: string;
  unitLabel: string;
  unitPriceKes: number;
  quantity: number;
  lineAmountKes: number;
}

export interface QuoteRecord {
  id: string;
  referenceId: string;
  fullName: string;
  organisation?: string;
  email: string;
  phone: string;
  projectTitle?: string;
  projectType?: string;
  description: string;
  estimatedBudget?: string;
  referenceLink?: string;
  preferredContact: 'WhatsApp' | 'Email' | 'Phone';
  additionalNotes?: string;
  selectedServices: SelectedServiceLine[];
  currency: 'KES';
  subtotalKes: number;
  discountKes?: number;
  discountLabel?: string;
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
  validityDays: number;
  status: QuoteStatus;
  adminNotes?: string;
  sentAt?: string;
  clientDecisionNote?: string;
  privacyAccepted: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface EnquiryRecord {
  id: string;
  referenceId: string;
  fullName: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: EnquiryStatus;
  adminNotes?: string;
  assignedToUid?: string;
  assignedToName?: string;
  privacyAccepted: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const ENQUIRY_HISTORY_KINDS = [
  'note',
  'email',
  'whatsapp',
  'phone',
  'status',
  'assignment',
] as const;
export type EnquiryHistoryKind = (typeof ENQUIRY_HISTORY_KINDS)[number];

export interface EnquiryHistoryEntry {
  id: string;
  kind: EnquiryHistoryKind;
  body: string;
  actorName: string;
  actorEmail: string;
  createdAt?: string;
}

export const ANALYTICS_SOURCES = ['Direct', 'Search', 'Social', 'WhatsApp', 'Referral', 'Campaign'] as const;
export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[number];

export const ANALYTICS_DEVICES = ['Mobile', 'Tablet', 'Desktop'] as const;
export type AnalyticsDevice = (typeof ANALYTICS_DEVICES)[number];

export interface AnalyticsEventRecord {
  id: string;
  type: 'page_view' | 'service_view' | 'quote_click' | 'whatsapp_click';
  path: string;
  landingPath?: string;
  serviceId?: string;
  serviceTitle?: string;
  actionLabel?: string;
  targetUrl?: string;
  visitorId: string;
  sessionId?: string;
  source: AnalyticsSource;
  device: AnalyticsDevice;
  browser?: string;
  visitorType?: 'new' | 'returning';
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  dateKey: string;
  createdAt?: string;
}

export interface LiveVisitorSession {
  sessionId: string;
  path: string;
  landingPath: string;
  source: AnalyticsSource;
  device: AnalyticsDevice;
  browser?: string;
  visitorType?: 'new' | 'returning';
  referrerHost?: string;
  startedAt: string;
  lastSeenAt: string;
}

export interface LiveVisitorSnapshot {
  count: number;
  activeSessions: number;
  timeoutSeconds: number;
  sessions: LiveVisitorSession[];
  asOf: string;
  storageMode?: 'server_file' | 'memory_ephemeral';
}

export interface DailyVisitorSummary {
  dateKey: string;
  totalVisits: number;
  uniqueVisitors: number;
  uniqueSessions: number;
  newVisitors: number;
  returningVisitors: number;
  serviceViews: number;
  topPages: Array<{ label: string; count: number }>;
  topServices: Array<{ label: string; count: number }>;
  trafficSources: Array<{ label: string; count: number }>;
  deviceCategories: Array<{ label: string; count: number }>;
  browserCategories: Array<{ label: string; count: number }>;
  buttonClicks: {
    quoteClick: number;
    whatsappClick: number;
    total: number;
  };
}

export interface CyberServiceRequestRecord {
  id: string;
  referenceId: string;
  serviceId?: string;
  serviceTitle: string;
  customerName: string;
  email: string;
  phone: string;
  preferredContact: 'WhatsApp' | 'Email' | 'Phone';
  requestDetails: string;
  documentsNote?: string;
  serviceFeeKes: number;
  status: CyberRequestStatus;
  clientStatusNote?: string;
  adminNotes?: string;
  privacyAccepted: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChatHandoffRecord {
  id: string;
  kind: 'handoff' | 'unresolved';
  visitorName?: string;
  visitorContact?: string;
  question: string;
  botResponse?: string;
  status: HandoffStatus;
  consentGiven: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: string;
}

export const ADMIN_PERMISSION_MODULES = [
  { key: 'overview', label: 'Overview' },
  { key: 'starter', label: 'Starter Content' },
  { key: 'homepage', label: 'Homepage CMS' },
  { key: 'services', label: 'Services' },
  { key: 'media', label: 'Media Library' },
  { key: 'portfolio', label: 'Portfolio' },
  { key: 'pricing', label: 'Pricing Packages' },
  { key: 'blog', label: 'Blog' },
  { key: 'websiteInfo', label: 'Website Info' },
  { key: 'customers', label: 'Customers' },
  { key: 'enquiries', label: 'Enquiries' },
  { key: 'quotes', label: 'Quotations' },
  { key: 'projects', label: 'Projects' },
  { key: 'links', label: 'Client Access Links' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'payments', label: 'Payments' },
  { key: 'cyberServices', label: 'Cyber Services' },
  { key: 'files', label: 'Files & Deliverables' },
  { key: 'messages', label: 'Messages' },
  { key: 'analytics', label: 'Analytics & Reports' },
  { key: 'settings', label: 'Settings & Permissions' },
] as const;

export type AdminModuleKey = (typeof ADMIN_PERMISSION_MODULES)[number]['key'];

export const ALL_ADMIN_MODULE_KEYS: string[] = ADMIN_PERMISSION_MODULES.map((m) => m.key);
export const SUPER_ADMIN_ACCESS_LABEL = `Full Access — All ${ADMIN_PERMISSION_MODULES.length} Modules`;
export const PERMANENT_OWNER_ACCESS_LABEL = `Permanent Owner — All ${ADMIN_PERMISSION_MODULES.length} Modules`;

export type AdminRole =
  | 'super_admin'
  | 'owner'
  | 'admin'
  | 'content_manager'
  | 'editor'
  | 'staff';

export function isSuperAdminRole(role: unknown): boolean {
  return role === 'super_admin' || role === 'owner';
}

export function isEffectiveSuperAdmin(params: {
  emailVerified: boolean;
  isOwnerEmail: boolean;
  member?: Partial<AdminMemberRecord> | null;
}): boolean {
  if (!params.emailVerified) return false;
  if (params.isOwnerEmail) return true;
  if (!params.member || params.member.active === false) return false;
  return isSuperAdminRole(params.member.role);
}

export function getEffectiveMemberPermissions(
  member: {
    role?: unknown;
    permissions?: unknown;
  },
  options?: { isPermanentOwner?: boolean },
): string[] {
  if (options?.isPermanentOwner || isSuperAdminRole(member.role)) {
    return [...ALL_ADMIN_MODULE_KEYS];
  }
  return Array.isArray(member.permissions)
    ? member.permissions.filter((p): p is string => typeof p === 'string')
    : [];
}

export function evaluateAdminModuleAccess(params: {
  emailVerified: boolean;
  isOwnerEmail: boolean;
  member?: Partial<AdminMemberRecord> | null;
  moduleKey: string;
}): boolean {
  if (!params.emailVerified) return false;
  if (!ALL_ADMIN_MODULE_KEYS.includes(params.moduleKey)) return false;
  if (params.isOwnerEmail) return true;
  if (!params.member || params.member.active === false) return false;
  if (isSuperAdminRole(params.member.role)) return true;
  const assigned = Array.isArray(params.member.permissions)
    ? params.member.permissions.filter((p): p is string => typeof p === 'string')
    : [];
  return assigned.includes(params.moduleKey);
}

export function resolveMemberAccessSummary(
  member: {
    role?: unknown;
    active?: boolean;
    permissions?: unknown;
  },
  options?: { isPermanentOwner?: boolean },
): string {
  if (options?.isPermanentOwner) return PERMANENT_OWNER_ACCESS_LABEL;
  if (member.active === false) return 'Inactive — Access Disabled';
  if (isSuperAdminRole(member.role)) return SUPER_ADMIN_ACCESS_LABEL;
  const assigned = Array.isArray(member.permissions)
    ? new Set(
        member.permissions.filter(
          (p): p is string => typeof p === 'string' && ALL_ADMIN_MODULE_KEYS.includes(p),
        ),
      )
    : new Set<string>();
  const count = assigned.size;
  return `${count} assigned ${count === 1 ? 'module' : 'modules'}`;
}

export const ADMIN_ROLE_OPTIONS: ReadonlyArray<{
  value: AdminRole;
  label: string;
  description: string;
}> = [
  {
    value: 'super_admin',
    label: 'Super Administrator',
    description: `${SUPER_ADMIN_ACCESS_LABEL}. Full website and business module editing access (admin account and role management reserved for Permanent Owner).`,
  },
  {
    value: 'admin',
    label: 'Administrator',
    description: 'Broad operational access to assigned modules (administrator accounts, roles, and security controls are reserved for the Permanent Owner).',
  },
  {
    value: 'content_manager',
    label: 'Content Manager',
    description: 'Manages website pages, Homepage CMS, services, media library, portfolio, pricing packages, blog, and website info according to assigned modules.',
  },
  {
    value: 'editor',
    label: 'Editor',
    description: 'Creates and updates assigned content modules such as Homepage CMS, media library, portfolio, and blog.',
  },
  {
    value: 'staff',
    label: 'Staff',
    description: 'Restricted day-to-day access limited strictly to assigned operational modules.',
  },
  {
    value: 'owner',
    label: 'Owner',
    description: `${PERMANENT_OWNER_ACCESS_LABEL}. Exclusive owner-level control over administrator accounts, roles, and security configuration.`,
  },
];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Administrator',
  owner: 'Owner',
  admin: 'Administrator',
  content_manager: 'Content Manager',
  editor: 'Editor',
  staff: 'Staff',
};

export const ADMIN_DEFAULT_PERMISSIONS_BY_ROLE: Record<AdminRole, string[]> = {
  super_admin: ALL_ADMIN_MODULE_KEYS,
  owner: ALL_ADMIN_MODULE_KEYS,
  admin: ALL_ADMIN_MODULE_KEYS.filter((key) => key !== 'settings'),
  content_manager: [
    'overview',
    'starter',
    'homepage',
    'services',
    'media',
    'portfolio',
    'pricing',
    'blog',
    'websiteInfo',
  ],
  editor: ['overview', 'homepage', 'media', 'portfolio', 'blog'],
  staff: ['overview', 'enquiries', 'quotes', 'projects', 'files', 'messages'],
};

export interface AdminMemberRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  permissions?: string[];
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const SUGGESTED_MEDIA_FOLDERS = [
  'Brand Assets',
  'Website Banners',
  'Homepage Images',
  'Services Images',
  'Portfolio Images',
  'Blog Images',
  'Client Documents',
  'General Media',
] as const;

export const MEDIA_FOLDERS = [
  ...SUGGESTED_MEDIA_FOLDERS,
  'General',
  'Hero',
  'Services',
  'Portfolio',
  'Blog',
  'Banners',
  'Illustrations',
] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export type MediaFileCategory = 'image' | 'video' | 'document';
export type MediaVisibility = 'public' | 'private';
export type MediaAssetStatus = 'active' | 'archived';

export interface MediaFolderRecord {
  id: string;
  name: string;
  slug: string;
  description?: string;
  isDefault?: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MediaAssetRecord {
  id: string;
  title: string;
  folder: MediaFolder | string;
  fileName: string;
  originalFileName?: string;
  mimeType: string;
  mediaKind?: MediaFileCategory;
  sizeBytes: number;
  storageType: 'inline' | 'external';
  url: string;
  altText?: string;
  caption?: string;
  description?: string;
  tags?: string[];
  uploadedBy?: string;
  visibility?: MediaVisibility;
  status?: MediaAssetStatus;
  createdAt?: string;
  updatedAt?: string;
}

export const PRICING_PACKAGE_TYPES = [
  'Fixed Price',
  'Starting From',
  'Hourly',
  'Monthly',
  'Yearly',
  'Custom Quote',
  'Free',
] as const;
export type PricingPackageType = (typeof PRICING_PACKAGE_TYPES)[number];

export const PRICING_PACKAGE_STATUSES = [
  'draft',
  'published',
  'unpublished',
  'archived',
] as const;
export type PricingPackageStatus = (typeof PRICING_PACKAGE_STATUSES)[number];

export const PRICING_CURRENCIES = ['KES', 'USD', 'EUR', 'GBP'] as const;
export type PricingCurrency = (typeof PRICING_CURRENCIES)[number];

export interface PricingFeatureItem {
  text: string;
  included: boolean;
  note?: string;
}

export interface PricingPackageRecord {
  id: string;
  name: string;
  slug?: string;
  category: string;
  serviceId?: string;
  serviceTitle?: string;
  shortDescription?: string;
  description: string;
  imageUrl?: string;
  mediaId?: string;
  pricingType?: PricingPackageType;
  currency?: PricingCurrency;
  priceKes: number;
  originalPrice?: number;
  billingInterval?: string;
  pricingNotes?: string;
  taxNote?: string;
  quoteOnly: boolean;
  billingLabel: string;
  features: string[];
  featureItems?: PricingFeatureItem[];
  featured: boolean;
  popular?: boolean;
  customLabel?: string;
  publicationStatus?: PricingPackageStatus;
  active: boolean;
  sortOrder: number;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type BlogPostStatus = 'draft' | 'published' | 'archived';

export interface BlogPostRecord {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  featuredImageUrl?: string;
  authorName: string;
  publishedAt: string;
  readingTimeMinutes?: number;
  tags?: string[];
  featured?: boolean;
  status?: BlogPostStatus;
  seoTitle?: string;
  seoDescription?: string;
  published: boolean;
  updatedAt?: string;
}

// --- Client Project Portal & Customers Module Types ---

export const CUSTOMER_TYPES = ['Individual', 'Business'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_STATUSES = ['Active', 'Lead', 'Inactive', 'Archived'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_SOURCES = [
  'Website',
  'Referral',
  'Social Media',
  'Direct',
  'Other',
] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export type CustomerActivityKind =
  | 'created'
  | 'updated'
  | 'status'
  | 'note'
  | 'project'
  | 'quote'
  | 'enquiry'
  | 'invoice'
  | 'payment'
  | 'file'
  | 'message';

export interface CustomerActivityEntry {
  id: string;
  kind: CustomerActivityKind;
  title: string;
  detail?: string;
  actor?: string;
  timestamp: string;
  source?: 'customer' | 'audit' | 'project' | 'quote' | 'enquiry' | 'invoice' | 'payment' | 'file' | 'message';
}

export interface CustomerProfileMeta {
  customerCode?: string;
  customerType?: CustomerType;
  altPhone?: string;
  address?: string;
  city?: string;
  country?: string;
  registrationNumber?: string;
  industry?: string;
  website?: string;
  status?: CustomerStatus;
  registeredDate?: string;
  assignedAdminUid?: string;
  assignedAdminName?: string;
  source?: CustomerSource;
  activities?: Array<{
    t: string; // ISO timestamp (compact for 1500-char Firestore notes limit)
    k: string; // short kind code
    m: string; // concise message
    a?: string; // actor name
  }>;
}

export interface ClientRecord {
  id: string;
  fullName: string;
  businessName?: string;
  email: string;
  phone?: string;
  /** Raw Firestore notes field (may contain GD_META_V1 envelope + plain notes) */
  notes?: string;
  /** Hydrated plain administrative notes (never shown to clients) */
  plainNotes?: string;
  /** Hydrated customer metadata decoded from the Firestore-safe notes envelope */
  customerCode?: string;
  customerType?: CustomerType;
  altPhone?: string;
  address?: string;
  city?: string;
  country?: string;
  registrationNumber?: string;
  industry?: string;
  website?: string;
  status?: CustomerStatus;
  registeredDate?: string;
  assignedAdminUid?: string;
  assignedAdminName?: string;
  source?: CustomerSource;
  activities?: CustomerActivityEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalProjectRecord {
  id: string;
  projectRef: string;
  clientId: string;
  clientName: string;
  businessName?: string;
  clientEmail?: string;
  title: string;
  serviceCategory: string;
  description: string;
  startDate?: string;
  expectedCompletionDate?: string;
  progressPct: number;
  status: ProjectStatus;
  currentSpaceHash: string;
  linkStatus: 'active' | 'revoked';
  tokenPrefix?: string;
  sourceQuoteId?: string;
  adminNotes?: string;
  visibility?: PortalVisibilityConfig;
  expiresAt?: string;
  tokenCreatedAt?: string;
  lastTokenRotatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalTokenHistoryRecord {
  id: string;
  tokenHash: string;
  tokenPrefix: string;
  status: 'active' | 'revoked';
  createdAt?: string;
  revokedAt?: string;
}

export interface PortalSpaceRecord {
  projectId: string;
  projectRef: string;
  clientName: string;
  businessName?: string;
  title: string;
  serviceCategory: string;
  description: string;
  startDate?: string;
  expectedCompletionDate?: string;
  progressPct: number;
  status: ProjectStatus;
  active: boolean;
  visibility?: PortalVisibilityConfig;
  expiresAt?: string;
  revokedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalMilestoneRecord {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  completedDate?: string;
  status: ProjectStatus;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalUpdateRecord {
  id: string;
  title: string;
  body: string;
  statusSnapshot?: string;
  progressPctSnapshot?: number;
  createdAt?: string;
}

export interface PortalQuotationRecord {
  id: string;
  referenceId: string;
  title: string;
  description?: string;
  clientName?: string;
  businessName?: string;
  clientEmail?: string;
  clientPhone?: string;
  selectedServices: SelectedServiceLine[];
  currency: 'KES';
  subtotalKes: number;
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
  issueDate?: string;
  expiryDate?: string;
  validityDays: number;
  terms?: string;
  status: PortalQuotationStatus;
  clientDecisionNote?: string;
  clientDecisionAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InvoiceLineItem {
  description: string;
  unitLabel: string;
  unitPriceKes: number;
  quantity: number;
  lineAmountKes: number;
}

export interface PortalInvoiceRecord {
  id: string;
  invoiceNumber: string;
  projectName: string;
  clientName?: string;
  businessName?: string;
  clientEmail?: string;
  lineItems: InvoiceLineItem[];
  currency: 'KES';
  subtotalKes: number;
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
  amountPaidKes: number;
  balanceKes: number;
  issueDate: string;
  dueDate: string;
  paymentStatus: InvoicePaymentStatus;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalPaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  amountKes: number;
  method: PaymentMethod;
  reference: string;
  mpesaCheckoutRequestId?: string;
  mpesaReceiptNumber?: string;
  status: PaymentRecordStatus;
  verifiedBy?: string;
  paidAt?: string;
  notes?: string;
  createdAt?: string;
}

export interface PortalFileRecord {
  id: string;
  title: string;
  fileName: string;
  category: PortalFileCategory;
  storageType: 'inline' | 'external';
  externalUrl?: string;
  mimeType: string;
  sizeBytes: number;
  description?: string;
  approvedForClient: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalMessageRecord {
  id: string;
  sender: 'client' | 'admin';
  senderName: string;
  kind: 'message' | 'revision' | 'feedback' | 'update';
  body: string;
  readByAdmin?: boolean;
  createdAt?: string;
}

export interface PortalDashboardBundle {
  space: PortalSpaceRecord;
  milestones: PortalMilestoneRecord[];
  updates: PortalUpdateRecord[];
  quotations: PortalQuotationRecord[];
  invoices: PortalInvoiceRecord[];
  payments: PortalPaymentRecord[];
  files: PortalFileRecord[];
  messages: PortalMessageRecord[];
}

export interface CrossProjectInvoiceItem {
  projectId: string;
  projectRef: string;
  projectTitle: string;
  spaceHash: string;
  invoice: PortalInvoiceRecord;
}

export interface CrossProjectPaymentItem {
  projectId: string;
  projectRef: string;
  projectTitle: string;
  spaceHash: string;
  payment: PortalPaymentRecord;
}

export interface CrossProjectFileItem {
  projectId: string;
  projectRef: string;
  projectTitle: string;
  spaceHash: string;
  file: PortalFileRecord;
}

export interface CrossProjectMessageItem {
  projectId: string;
  projectRef: string;
  projectTitle: string;
  clientName: string;
  spaceHash: string;
  message: PortalMessageRecord;
}

// --- MODULE 03: Homepage CMS Types ---

export const HOMEPAGE_SECTION_TYPES = [
  'promo_banner',
  'hero',
  'about',
  'services',
  'portfolio',
  'why_choose_us',
  'process',
  'testimonials',
  'statistics',
  'blog',
  'cta',
] as const;
export type HomepageSectionType = (typeof HOMEPAGE_SECTION_TYPES)[number];

export const HOMEPAGE_SECTION_STATUSES = [
  'draft',
  'published',
  'unpublished',
  'archived',
] as const;
export type HomepageSectionStatus = (typeof HOMEPAGE_SECTION_STATUSES)[number];

export type HomepageAnimationSpeed = 'slow' | 'normal' | 'fast';

export interface HomepageSectionConfig {
  id: string;
  type: HomepageSectionType;
  label: string;
  enabled: boolean;
  status: HomepageSectionStatus;
  order: number;
}

export interface HomepagePromoBannerConfig {
  text: string;
  ctaLabel: string;
  ctaRoute: string;
}

export interface HomepageAnimationConfig {
  enableFloating: boolean;
  speed: HomepageAnimationSpeed;
  enableMovement: boolean;
  enableGlows: boolean;
  networkOpacity: number; // 0 to 1
  bgOverlayOpacity: number; // 0 to 1
}

export interface HomepageHeroConfig {
  eyebrow: string;
  headline: string;
  description: string;
  primaryCtaText: string;
  primaryCtaRoute: string;
  secondaryCtaText: string;
  secondaryCtaRoute: string;
  bgImageUrl: string;
  mobileBgImageUrl: string;
  laptopImageUrl: string;
  phoneImageUrl: string;
  locationNote: string;
  showHeroCards: boolean;
  featuredHeroServiceIds: string[];
  animation: HomepageAnimationConfig;
}

export interface HomepageAboutConfig {
  eyebrow: string;
  heading: string;
  description: string;
  supportingContent: string;
  imageUrl: string;
  ctaText: string;
  ctaRoute: string;
}

export interface HomepageServicesPreviewConfig {
  eyebrow: string;
  heading: string;
  description: string;
  featuredServiceIds: string[];
  maxCount: number;
}

export interface HomepagePortfolioPreviewConfig {
  eyebrow: string;
  heading: string;
  description: string;
  featuredPortfolioIds: string[];
  maxCount: number;
}

export interface HomepageWhyItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  order: number;
}

export interface HomepageWhyChooseUsConfig {
  eyebrow: string;
  heading: string;
  description: string;
  items: HomepageWhyItem[];
}

export interface HomepageProcessStep {
  id: string;
  numberLabel: string;
  title: string;
  description: string;
  imageUrl: string;
  order: number;
}

export interface HomepageProcessConfig {
  eyebrow: string;
  heading: string;
  steps: HomepageProcessStep[];
}

export interface HomepageTestimonialItem {
  id: string;
  quote: string;
  clientName: string;
  clientRole: string;
  company: string;
  imageUrl: string;
  permissionVerified: boolean;
  published: boolean;
  order: number;
}

export interface HomepageTestimonialsConfig {
  eyebrow: string;
  heading: string;
  description: string;
  items: HomepageTestimonialItem[];
}

export interface HomepageStatItem {
  id: string;
  value: string;
  label: string;
  note: string;
  verifiedByAdmin: boolean;
  order: number;
}

export interface HomepageStatisticsConfig {
  eyebrow: string;
  heading: string;
  description: string;
  items: HomepageStatItem[];
}

export interface HomepageBlogPreviewConfig {
  eyebrow: string;
  heading: string;
  description: string;
  featuredBlogIds: string[];
  maxCount: number;
}

export interface HomepageCtaConfig {
  heading: string;
  description: string;
  primaryButtonText: string;
  primaryButtonRoute: string;
  showWhatsAppButton: boolean;
  whatsAppLabel: string;
  bgImageUrl: string;
}

export interface HomepageSeoConfig {
  seoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  twitterImageUrl: string;
}

export interface HomepageConfigRecord {
  versionNumber: number;
  status: 'draft' | 'published';
  sections: HomepageSectionConfig[];
  promoBanner: HomepagePromoBannerConfig;
  hero: HomepageHeroConfig;
  about: HomepageAboutConfig;
  servicesPreview: HomepageServicesPreviewConfig;
  portfolioPreview: HomepagePortfolioPreviewConfig;
  whyChooseUs: HomepageWhyChooseUsConfig;
  process: HomepageProcessConfig;
  testimonials: HomepageTestimonialsConfig;
  statistics: HomepageStatisticsConfig;
  blogPreview: HomepageBlogPreviewConfig;
  cta: HomepageCtaConfig;
  seo: HomepageSeoConfig;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

export interface HomepageRevisionRecord {
  id: string;
  versionNumber: number;
  status: 'draft' | 'published' | 'restored' | 'unpublished';
  actorUid: string;
  actorEmail: string;
  changedSections: string[];
  note: string;
  snapshot: HomepageConfigRecord;
  createdAt?: string;
}

// =========================================================================
// CYBER SERVICES MODULE (Defensive Cybersecurity Catalogue & Requests)
// =========================================================================

export const CYBER_SERVICE_CATEGORIES = [
  'Website Security Assessment',
  'Security Awareness & Training',
  'Website Security Hardening',
  'Vulnerability Assessment',
  'Data Protection Guidance',
  'Security Configuration Review',
  'Backup & Recovery Planning',
  'Cybersecurity Consultation',
  'Incident Response Coordination',
] as const;
export type CyberServiceCategory = (typeof CYBER_SERVICE_CATEGORIES)[number];

export const CYBER_SERVICE_PUBLICATION_STATUSES = [
  'draft',
  'published',
  'unpublished',
  'archived',
] as const;
export type CyberServicePublicationStatus = (typeof CYBER_SERVICE_PUBLICATION_STATUSES)[number];

export const CYBER_SERVICE_PRICING_VISIBILITIES = [
  'hidden',
  'starting',
  'fixed',
  'quote',
] as const;
export type CyberServicePricingVisibility = (typeof CYBER_SERVICE_PRICING_VISIBILITIES)[number];

export const CYBER_ENGAGEMENT_STATUSES = [
  'New',
  'Under Review',
  'Awaiting Client Information',
  'Awaiting Authorization',
  'Quotation Required',
  'Quotation Sent',
  'Approved',
  'In Progress',
  'Completed',
  'Declined',
  'Cancelled',
] as const;
export type CyberEngagementStatus = (typeof CYBER_ENGAGEMENT_STATUSES)[number];

export const CYBER_DOCUMENT_TYPES = [
  'Authorization Document',
  'Scope Document',
  'Consultation Document',
  'Security Review Report',
  'Recommendations',
  'Completion Document',
] as const;
export type CyberDocumentType = (typeof CYBER_DOCUMENT_TYPES)[number];

export interface CyberServiceCatalogItem {
  id: string;
  title: string;
  slug: string;
  category: CyberServiceCategory;
  shortDescription: string;
  fullDescription: string;
  imageUrl?: string;
  features: string[];
  clientRequirements: string[];
  estimatedDelivery?: string;
  pricingVisibility: CyberServicePricingVisibility;
  priceKes?: number;
  requiresAuthorization: boolean;
  featured: boolean;
  publicationStatus: CyberServicePublicationStatus;
  seoTitle?: string;
  seoDescription?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CyberEngagementRequestRecord {
  id: string;
  referenceId: string;
  serviceId?: string;
  serviceTitle: string;
  serviceCategory?: string;
  clientId?: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  organisation?: string;
  needsDescription: string;
  targetUrl?: string;
  preferredTimeframe?: string;
  requiresAuthorization: boolean;
  authorizationConfirmed: boolean;
  authorizedEntity?: string;
  approvedDomainOrSystem?: string;
  assessmentScope?: string;
  excludedSystems?: string;
  authorizationValidFrom?: string;
  authorizationValidUntil?: string;
  authorizationApproved: boolean;
  authorizationReviewedByUid?: string;
  authorizationReviewedByEmail?: string;
  authorizationApprovedAt?: string;
  authorizationDocumentId?: string;
  authorizationDocumentName?: string;
  status: CyberEngagementStatus;
  assignedAdminUid?: string;
  assignedAdminName?: string;
  internalNotes?: string;
  linkedEnquiryId?: string;
  linkedQuoteId?: string;
  linkedProjectId?: string;
  privacyAccepted: boolean;
  completedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CyberRequestDocumentRecord {
  id: string;
  requestId: string;
  title: string;
  fileName: string;
  docType: CyberDocumentType;
  mimeType: string;
  sizeBytes: number;
  dataBase64?: string;
  description?: string;
  uploadedByUid: string;
  uploadedByEmail: string;
  createdAt?: string;
}

// =========================================================================
// MODULE 09 — WEBSITE INFO (Draft / Published Public Company Content & Team)
// =========================================================================

export const WEBSITE_INFO_PUBLICATION_STATUSES = [
  'draft',
  'published',
  'unpublished',
] as const;
export type WebsiteInfoPublicationStatus = (typeof WEBSITE_INFO_PUBLICATION_STATUSES)[number];

export const WEBSITE_DOC_CATEGORIES = [
  'Company Profile PDF',
  'Brochure',
  'Service Overview PDF',
  'Public Information Document',
] as const;
export type WebsiteDocCategory = (typeof WEBSITE_DOC_CATEGORIES)[number];

export interface WebsiteInfoValueItem {
  title: string;
  body: string;
}

export interface CompanyProfileContent {
  shortIntro: string;
  fullOverview: string;
  mission: string;
  vision: string;
  coreValues: WebsiteInfoValueItem[];
  businessDescription: string;
  industry: string;
  yearEstablished?: string;
  profileImageUrl?: string;
  publicationStatus: WebsiteInfoPublicationStatus;
}

export interface AboutPageContent {
  heading: string;
  heroIntro: string;
  companyStory: string;
  whoWeAre: string;
  whatWeDo: string;
  mission: string;
  vision: string;
  coreValues: WebsiteInfoValueItem[];
  whyChooseUs: WebsiteInfoValueItem[];
  closingStatement: string;
  ctaText: string;
  ctaRoute: string;
  secondaryCtaText?: string;
  secondaryCtaRoute?: string;
  heroImageUrl?: string;
  secondaryImageUrl?: string;
  publicationStatus: WebsiteInfoPublicationStatus;
}

export interface WebsiteInfoDocumentItem {
  id: string;
  title: string;
  category: WebsiteDocCategory;
  description?: string;
  mediaAssetId?: string;
  url: string;
  visibility: 'public';
  published: boolean;
}

export interface WebsiteInfoPageSeo {
  seoTitle?: string;
  metaDescription?: string;
  ogImageUrl?: string;
  canonicalUrl?: string;
  robotsIndexing?: 'index, follow' | 'noindex, nofollow' | 'noindex, follow';
}

export interface WebsiteInfoSeoMap {
  about: WebsiteInfoPageSeo;
  contact: WebsiteInfoPageSeo;
  companyProfile: WebsiteInfoPageSeo;
}

export interface WebsiteInfoContentRecord {
  id: 'draft' | 'published';
  status: WebsiteInfoPublicationStatus;
  companyProfile: CompanyProfileContent;
  aboutPage: AboutPageContent;
  documents: WebsiteInfoDocumentItem[];
  seo: WebsiteInfoSeoMap;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedAt?: string;
  publishedByUid?: string;
  publishedByEmail?: string;
  publishedAt?: string;
}

export interface TeamMemberRecord {
  id: string;
  name: string;
  jobTitle: string;
  bio: string;
  photoUrl?: string;
  sortOrder: number;
  published: boolean;
  archived: boolean;
  createdAt?: string;
  updatedAt?: string;
}
