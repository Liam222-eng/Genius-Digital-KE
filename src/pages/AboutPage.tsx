import React from 'react';
import { ArrowRight, Download, FileText, Users } from 'lucide-react';
import type {
  PageRoute,
  SiteSettings,
  TeamMemberRecord,
  WebsiteInfoContentRecord,
} from '../types/models';
import { HERO_STUDIO_IMAGE } from '../data/defaults';
import { isValidSafeUrl } from '../lib/format';
import { filterPublicCompanyDocuments, filterPublicTeamMembers } from '../lib/websiteInfoUtils';
import { BrandedMedia } from '../components/BrandedMedia';

interface AboutPageProps {
  settings: SiteSettings;
  websiteInfo?: WebsiteInfoContentRecord | null;
  teamMembers?: TeamMemberRecord[];
  isDraftPreview?: boolean;
  onNavigate: (route: PageRoute) => void;
}

const DEFAULT_VALUES = [
  {
    title: 'Clarity before decoration',
    body: 'Every layout, sentence, and workflow should help visitors understand what you offer and how to reach you.',
  },
  {
    title: 'Honest scope and estimates',
    body: 'We distinguish working estimates from confirmed agreements, avoid hidden fees, and document deliverables upfront.',
  },
  {
    title: 'Owner-controlled assets',
    body: 'Domains, hosting accounts, source files, and business records belong under your organisation’s control.',
  },
  {
    title: 'Responsive and maintainable',
    body: 'Websites and visual assets are designed to work smoothly across phones, tablets, and desktops—and stay easy to update.',
  },
];

const VALID_ROUTES = new Set<string>([
  'home',
  'about',
  'services',
  'cyber-services',
  'portfolio',
  'pricing',
  'blog',
  'quote',
  'contact',
  'privacy',
]);

function safeRoute(raw: string | undefined, fallback: PageRoute): PageRoute {
  const cleaned = (raw || '').trim().toLowerCase();
  return VALID_ROUTES.has(cleaned) ? (cleaned as PageRoute) : fallback;
}

export function AboutPage({
  settings,
  websiteInfo,
  teamMembers = [],
  isDraftPreview = false,
  onNavigate,
}: AboutPageProps) {
  const cmsActive = Boolean(
    websiteInfo &&
      (isDraftPreview ||
        (websiteInfo.status === 'published' && websiteInfo.aboutPage.publicationStatus === 'published')),
  );
  const about = cmsActive ? websiteInfo?.aboutPage : undefined;
  const profile = cmsActive ? websiteInfo?.companyProfile : undefined;

  const heading = about?.heading?.trim() || '';
  const heroIntro = about?.heroIntro?.trim() || profile?.fullOverview?.trim() || settings.aboutOverview;
  const companyStory = about?.companyStory?.trim() || '';
  const whoWeAre = about?.whoWeAre?.trim() || '';
  const whatWeDo = about?.whatWeDo?.trim() || '';
  const mission = about?.mission?.trim() || profile?.mission?.trim() || settings.missionStatement;
  const vision = about?.vision?.trim() || profile?.vision?.trim() || '';
  const coreValues =
    about?.coreValues && about.coreValues.length > 0
      ? about.coreValues
      : profile?.coreValues && profile.coreValues.length > 0
        ? profile.coreValues
        : DEFAULT_VALUES;
  const whyChooseUs = about?.whyChooseUs && about.whyChooseUs.length > 0 ? about.whyChooseUs : [];
  const closingStatement =
    about?.closingStatement?.trim() ||
    'Explore our services or submit a quotation request for a tailored KES estimate.';
  const ctaText = about?.ctaText?.trim() || 'Request a Quote';
  const ctaRoute = safeRoute(about?.ctaRoute, 'quote');
  const secondaryCtaText = about?.secondaryCtaText?.trim() || 'View Services';
  const secondaryCtaRoute = safeRoute(about?.secondaryCtaRoute, 'services');
  const heroImageUrl =
    (about?.heroImageUrl && isValidSafeUrl(about.heroImageUrl) ? about.heroImageUrl : '') ||
    (profile?.profileImageUrl && isValidSafeUrl(profile.profileImageUrl) ? profile.profileImageUrl : '') ||
    HERO_STUDIO_IMAGE;
  const secondaryImageUrl =
    about?.secondaryImageUrl && isValidSafeUrl(about.secondaryImageUrl) ? about.secondaryImageUrl : '';

  const publicDocs = cmsActive ? filterPublicCompanyDocuments(websiteInfo?.documents) : [];
  const publicTeam = isDraftPreview
    ? teamMembers.filter((m) => !m.archived).sort((a, b) => a.sortOrder - b.sortOrder)
    : filterPublicTeamMembers(teamMembers);

  return (
    <div className="bg-white pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-semibold text-[#008975]">About {settings.businessName}</p>
            {heading ? (
              <h1
                className="font-semibold tracking-tight leading-[1.08] text-[#091929]"
                style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
              >
                {heading}
              </h1>
            ) : (
              <h1
                className="font-semibold tracking-tight leading-[1.08] text-[#091929]"
                style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
              >
                Design and <span className="gd-mint-text-glow">digital execution</span> built for clarity
              </h1>
            )}
            <p className="text-base text-[#334155] leading-relaxed whitespace-pre-line">{heroIntro}</p>
            {!whoWeAre && (
              <p className="text-base text-[#475569] leading-relaxed">
                Based in {settings.location}
                {settings.country ? `, ${settings.country}` : ''}
                {profile?.yearEstablished ? ` · Established ${profile.yearEstablished}` : ''}
                {profile?.industry ? ` · ${profile.industry}` : ''}.
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <BrandedMedia
              src={heroImageUrl}
              alt={`${settings.businessName} workspace in ${settings.location}`}
              fallbackLabel={settings.businessName}
              brandSize="md"
              zoomOnHover={false}
              className="aspect-[16/10] rounded-2xl border border-[#DCE5EE] shadow-xl shadow-[#091929]/12"
            />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-16 space-y-20">
        {(companyStory || whoWeAre || whatWeDo) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className={secondaryImageUrl ? 'lg:col-span-7 space-y-8' : 'lg:col-span-12 space-y-8'}>
              {companyStory && (
                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-[#008975]">Our Story</p>
                  <p className="text-base text-[#334155] leading-relaxed whitespace-pre-line">{companyStory}</p>
                </div>
              )}
              {(whoWeAre || whatWeDo) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {whoWeAre && (
                    <div className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-6 space-y-2">
                      <h2 className="text-lg font-semibold text-[#091929]">Who We Are</h2>
                      <p className="text-sm text-[#334155] leading-relaxed whitespace-pre-line">{whoWeAre}</p>
                    </div>
                  )}
                  {whatWeDo && (
                    <div className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-6 space-y-2">
                      <h2 className="text-lg font-semibold text-[#091929]">What We Do</h2>
                      <p className="text-sm text-[#334155] leading-relaxed whitespace-pre-line">{whatWeDo}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
            {secondaryImageUrl && (
              <div className="lg:col-span-5">
                <BrandedMedia
                  src={secondaryImageUrl}
                  alt={`${settings.businessName} overview`}
                  fallbackLabel={settings.businessName}
                  brandSize="sm"
                  zoomOnHover={false}
                  className="aspect-[4/3] rounded-2xl border border-[#DCE5EE] shadow-md shadow-[#091929]/10"
                />
              </div>
            )}
          </section>
        )}

        <section className={vision ? 'grid grid-cols-1 lg:grid-cols-2 gap-6' : ''}>
          <div className="gd-dark-surface gd-ambient-cta border border-[#16404A] rounded-2xl p-8 sm:p-10 shadow-xl shadow-[#091929]/12">
            <p className="text-sm font-semibold text-[#00F6C5] mb-3">Our Mission</p>
            <p className="text-lg sm:text-xl font-medium leading-relaxed text-white whitespace-pre-line">
              {mission}
            </p>
          </div>
          {vision && (
            <div className="gd-dark-surface bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 sm:p-10 shadow-xl shadow-[#091929]/12">
              <p className="text-sm font-semibold text-[#00F6C5] mb-3">Our Vision</p>
              <p className="text-lg sm:text-xl font-medium leading-relaxed text-white whitespace-pre-line">
                {vision}
              </p>
            </div>
          )}
        </section>

        <section className="space-y-10">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#008975] mb-2">Core Values</p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#091929]">
              What guides every project
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {coreValues.map((v, i) => (
              <div
                key={`${v.title}-${i}`}
                className="gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl p-7 space-y-2.5 gd-card-hover shadow-lg shadow-[#091929]/10"
              >
                <p className="text-xs font-mono tabular-nums text-[#00F6C5]">
                  {String(i + 1).padStart(2, '0')}.
                </p>
                <h3 className="text-xl font-semibold text-white">{v.title}</h3>
                <p className="text-sm text-[#AABBC7] leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>
        </section>

        {whyChooseUs.length > 0 && (
          <section className="space-y-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#008975] mb-2">Why Choose Us</p>
              <h2 className="text-3xl font-semibold tracking-tight text-[#091929]">
                Built for dependable outcomes
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {whyChooseUs.map((item, i) => (
                <div
                  key={`${item.title}-${i}`}
                  className="rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-6 space-y-2"
                >
                  <h3 className="text-base font-semibold text-[#091929]">{item.title}</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {publicTeam.length > 0 && (
          <section className="space-y-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#008975] mb-2 inline-flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                Team &amp; Leadership
              </p>
              <h2 className="text-3xl font-semibold tracking-tight text-[#091929]">
                People behind {settings.businessName}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {publicTeam.map((member) => (
                <article
                  key={member.id}
                  className="rounded-2xl border border-[#DCE5EE] bg-white overflow-hidden shadow-sm flex flex-col"
                >
                  {member.photoUrl && isValidSafeUrl(member.photoUrl) ? (
                    <div className="aspect-[4/3] bg-[#F4F7FA] overflow-hidden border-b border-[#DCE5EE]">
                      <img
                        src={member.photoUrl}
                        alt={member.name}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  ) : (
                    <div className="aspect-[4/3] bg-[#091929] flex items-center justify-center text-[#00F6C5] text-2xl font-semibold">
                      {member.name
                        .split(' ')
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase())
                        .join('')}
                    </div>
                  )}
                  <div className="p-6 space-y-2 flex-1">
                    <h3 className="text-lg font-semibold text-[#091929]">{member.name}</h3>
                    <p className="text-xs font-semibold text-[#008975]">{member.jobTitle}</p>
                    {member.bio && (
                      <p className="text-sm text-[#475569] leading-relaxed whitespace-pre-line">{member.bio}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {publicDocs.length > 0 && (
          <section className="space-y-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#008975] mb-2">Company Documents</p>
              <h2 className="text-2xl font-semibold tracking-tight text-[#091929]">
                Approved public downloads
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {publicDocs.map((docItem) => (
                <a
                  key={docItem.id}
                  href={docItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start justify-between gap-4 rounded-2xl border border-[#DCE5EE] bg-[#F4F7FA] p-5 hover:border-[#00BFA5] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-[#008975] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091929] truncate">{docItem.title}</p>
                      <p className="text-xs text-[#008975] font-medium">{docItem.category}</p>
                      {docItem.description && (
                        <p className="text-xs text-[#475569] mt-1">{docItem.description}</p>
                      )}
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-[#091929] shrink-0 mt-1" />
                </a>
              ))}
            </div>
          </section>
        )}

        <section className="gd-dark-surface bg-[#091929] rounded-2xl p-8 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-[#16404A] shadow-xl shadow-[#091929]/12">
          <div>
            <h2 className="text-2xl font-semibold text-white mb-1">
              Have a project or question in mind?
            </h2>
            <p className="text-sm text-[#AABBC7]">{closingStatement}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {secondaryCtaText && (
              <button
                type="button"
                onClick={() => onNavigate(secondaryCtaRoute)}
                className="px-5 py-2.5 text-sm gd-btn-secondary-dark cursor-pointer"
              >
                {secondaryCtaText}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate(ctaRoute)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              {ctaText}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
