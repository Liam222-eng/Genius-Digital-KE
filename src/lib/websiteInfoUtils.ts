import type {
  SiteSettings,
  TeamMemberRecord,
  WebsiteInfoContentRecord,
  WebsiteInfoDocumentItem,
} from '../types/models';
import { getSocialLinks } from '../components/SocialLinksBar';

export function isSafeWebsiteUrl(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 1000) return false;
  return /^https?:\/\/[^\s]+$/i.test(trimmed) || (trimmed.startsWith('/') && !trimmed.startsWith('//'));
}

export function isSafeCanonicalUrl(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  return /^https:\/\/[^\s]+$/i.test(trimmed);
}

export function createEmptyWebsiteInfoDraft(
  id: 'draft' | 'published' = 'draft',
  settings?: Partial<SiteSettings>,
): WebsiteInfoContentRecord {
  return {
    id,
    status: id === 'published' ? 'published' : 'draft',
    companyProfile: {
      shortIntro: settings?.tagline || '',
      fullOverview: settings?.aboutOverview || '',
      mission: settings?.missionStatement || '',
      vision: '',
      coreValues: [],
      businessDescription: '',
      industry: '',
      yearEstablished: '',
      profileImageUrl: '',
      publicationStatus: 'draft',
    },
    aboutPage: {
      heading: '',
      heroIntro: settings?.aboutOverview || '',
      companyStory: '',
      whoWeAre: '',
      whatWeDo: '',
      mission: settings?.missionStatement || '',
      vision: '',
      coreValues: [],
      whyChooseUs: [],
      closingStatement: '',
      ctaText: 'Request a Quote',
      ctaRoute: 'quote',
      secondaryCtaText: 'View Services',
      secondaryCtaRoute: 'services',
      heroImageUrl: '',
      secondaryImageUrl: '',
      publicationStatus: 'draft',
    },
    documents: [],
    seo: {
      about: { seoTitle: '', metaDescription: '', ogImageUrl: '', canonicalUrl: '', robotsIndexing: 'index, follow' },
      contact: { seoTitle: '', metaDescription: '', ogImageUrl: '', canonicalUrl: '', robotsIndexing: 'index, follow' },
      companyProfile: { seoTitle: '', metaDescription: '', ogImageUrl: '', canonicalUrl: '', robotsIndexing: 'index, follow' },
    },
  };
}

export function filterPublicCompanyDocuments(
  docs: WebsiteInfoDocumentItem[] | undefined | null,
): WebsiteInfoDocumentItem[] {
  if (!Array.isArray(docs)) return [];
  return docs.filter(
    (d) =>
      d &&
      d.visibility === 'public' &&
      d.published === true &&
      typeof d.url === 'string' &&
      d.url.trim().length > 0 &&
      isSafeWebsiteUrl(d.url),
  );
}

export function filterPublicTeamMembers(
  members: TeamMemberRecord[] | undefined | null,
): TeamMemberRecord[] {
  if (!Array.isArray(members)) return [];
  return members
    .filter((m) => m && m.published === true && m.archived !== true && m.name.trim().length >= 2)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
}

export interface WebsiteInfoDashboardMetrics {
  companyCompletionPct: number;
  companyFilledCount: number;
  companyTotalFields: number;
  aboutStatus: string;
  contactCompletionPct: number;
  contactStatus: string;
  socialCount: number;
  socialStatus: string;
  profilePublicationStatus: string;
  lastUpdatedAt?: string;
  lastUpdatedBy?: string;
}

export function computeWebsiteInfoMetrics(params: {
  settings: SiteSettings;
  draft: WebsiteInfoContentRecord | null;
  published: WebsiteInfoContentRecord | null;
}): WebsiteInfoDashboardMetrics {
  const { settings, draft, published } = params;
  const active = draft || published;

  const companyChecks = [
    Boolean(settings.businessName?.trim()),
    Boolean(settings.location?.trim()),
    Boolean(active?.companyProfile.shortIntro?.trim() || settings.tagline?.trim()),
    Boolean(active?.companyProfile.fullOverview?.trim() || settings.aboutOverview?.trim()),
    Boolean(active?.companyProfile.mission?.trim() || settings.missionStatement?.trim()),
    Boolean(active?.companyProfile.vision?.trim()),
    Boolean(active?.companyProfile.businessDescription?.trim()),
    Boolean(active?.companyProfile.industry?.trim()),
    Boolean((active?.companyProfile.coreValues || []).length > 0),
    Boolean(settings.logoUrl?.trim()),
  ];
  const companyFilledCount = companyChecks.filter(Boolean).length;
  const companyTotalFields = companyChecks.length;
  const companyCompletionPct = Math.round((companyFilledCount / companyTotalFields) * 100);

  const contactChecks = [
    Boolean(settings.email?.trim()),
    Boolean(settings.whatsappDisplay?.trim()),
    Boolean(settings.phoneDisplay?.trim()),
    Boolean(settings.location?.trim()),
    Boolean(settings.workingHours?.trim()),
    Boolean(settings.contactPageIntro?.trim()),
  ];
  const contactFilled = contactChecks.filter(Boolean).length;
  const contactCompletionPct = Math.round((contactFilled / contactChecks.length) * 100);
  const contactStatus =
    contactCompletionPct === 100
      ? 'Complete'
      : contactCompletionPct >= 50
        ? 'Partially Configured'
        : 'Incomplete';

  const socialCount = getSocialLinks(settings).filter((l) => l.platform !== 'whatsapp').length;
  const socialStatus = socialCount > 0 ? `${socialCount} configured` : 'Not configured';

  const aboutStatus =
    published?.status === 'published' && published.aboutPage.publicationStatus === 'published'
      ? 'Published'
      : draft?.aboutPage.publicationStatus === 'unpublished' || published?.status === 'unpublished'
        ? 'Unpublished'
        : 'Draft';

  const profilePublicationStatus =
    published?.status === 'published' && published.companyProfile.publicationStatus === 'published'
      ? 'Published'
      : draft?.companyProfile.publicationStatus === 'unpublished' || published?.status === 'unpublished'
        ? 'Unpublished'
        : 'Draft';

  const lastUpdatedAt = active?.updatedAt || settings.updatedAt;
  const lastUpdatedBy = active?.updatedByEmail || undefined;

  return {
    companyCompletionPct,
    companyFilledCount,
    companyTotalFields,
    aboutStatus,
    contactCompletionPct,
    contactStatus,
    socialCount,
    socialStatus,
    profilePublicationStatus,
    lastUpdatedAt,
    lastUpdatedBy,
  };
}
