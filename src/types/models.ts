export type PageRoute =
  | 'home'
  | 'about'
  | 'services'
  | 'portfolio'
  | 'pricing'
  | 'quote'
  | 'contact'
  | 'privacy'
  | 'admin'
  | 'portal';

export const SERVICE_CATEGORIES = [
  'Software Development and Technology',
  'Creative and Brand Design',
  'Data and Digital Solutions',
  'Online Cyber and Government Services',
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

export interface SiteSettings {
  businessName: string;
  location: string;
  email: string;
  whatsappDisplay: string;
  whatsappDigits: string;
  tagline: string;
  aboutOverview: string;
  missionStatement: string;
  currency: 'KES';
  taxRatePct: number;
  quoteValidityDays: number;
  quoteTerms: string;
  instagramUrl: string;
  linkedinUrl: string;
  facebookUrl: string;
  privacyRetentionDays: number;
  heroEyebrow?: string;
  heroHeadline?: string;
  heroDescription?: string;
  heroPrimaryCta?: string;
  heroSecondaryCta?: string;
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
  imageUrl?: string;
  featuredOnHome?: boolean;
  sortOrder: number;
  active: boolean;
  updatedAt?: string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  description: string;
  coverImageUrl: string;
  galleryUrls: string[];
  videoUrl?: string;
  documentUrl?: string;
  documentLabel?: string;
  deliverablesLabel?: string;
  isSample: boolean;
  sortOrder: number;
  active: boolean;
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
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
  validityDays: number;
  status: QuoteStatus;
  adminNotes?: string;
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
  privacyAccepted: boolean;
  createdAt?: string;
  updatedAt?: string;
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

export interface AdminMemberRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'editor';
  createdAt?: string;
}

// --- Client Project Portal Types ---

export interface ClientRecord {
  id: string;
  fullName: string;
  businessName?: string;
  email: string;
  phone?: string;
  notes?: string;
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
