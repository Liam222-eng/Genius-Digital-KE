import type {
  CyberServiceCatalogItem,
  CyberServiceCategory,
  MediaAssetRecord,
} from '../types/models';

export interface DefensiveCyberServiceTemplate
  extends Omit<CyberServiceCatalogItem, 'id' | 'createdAt' | 'updatedAt' | 'imageUrl'> {
  /** Keywords used to match an existing public image asset from the Media Library when available. */
  mediaMatchKeywords: readonly string[];
}

/**
 * Ten professional defensive and authorized cybersecurity service offerings
 * for the existing Genius Digital Cyber Services catalogue (`cyberServiceCatalog`).
 *
 * Every entry starts as `draft` with `pricingVisibility: 'quote'` (Request a Quote)
 * and contains no invented prices, certifications, delivery guarantees, or offensive tooling.
 */
export const DEFENSIVE_CYBER_SERVICE_TEMPLATES: readonly DefensiveCyberServiceTemplate[] = [
  {
    title: 'Website Security Assessment',
    slug: 'website-security-assessment',
    category: 'Website Security Assessment' as CyberServiceCategory,
    shortDescription:
      'Review an authorized website configuration to identify potential security weaknesses and prioritized improvements.',
    fullDescription:
      'We review the configuration, headers, access pathways, hosting settings, and visible attack surface of a website you own or hold explicit written authorization to assess.\n\nThis is a strictly defensive, non-disruptive assessment designed to highlight practical configuration weaknesses and give your team a clear, prioritized remediation roadmap. No destructive testing, unauthorized access, or service disruption is performed.',
    features: [
      'Security review report summarizing observed configuration findings',
      'Prioritized remediation recommendations grouped by practical risk level',
      'Review of HTTPS/TLS setup, security headers, and public exposure settings',
      'Summary walkthrough to clarify next steps for your technical or business team',
    ],
    clientRequirements: [
      'Written confirmation of website ownership or explicit owner authorization',
      'Primary domain URL and any in-scope staging or subdomain addresses',
      'Agreed assessment scope, exclusions, and preferred review window',
      'Technical contact available to confirm hosting or platform context',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Website Security Assessment | Genius Digital',
    seoDescription:
      'Authorized defensive review of website configurations to identify potential security weaknesses, delivered with a clear report and prioritized recommendations.',
    mediaMatchKeywords: ['website security', 'security assessment', 'web security', 'cyber'],
  },
  {
    title: 'Website Security Hardening',
    slug: 'website-security-hardening',
    category: 'Website Security Hardening' as CyberServiceCategory,
    shortDescription:
      'Improve website security through safer configurations, access controls, and practical defensive best practices.',
    fullDescription:
      'We strengthen authorized websites by applying safer configuration defaults, tighter administrative access controls, updated security headers, and protective maintenance practices.\n\nWork is coordinated around your existing hosting environment and platform so stability and usability remain intact while common misconfigurations and unnecessary exposures are reduced.',
    features: [
      'Practical configuration improvements applied within agreed scope',
      'Hardened administrative access controls and stronger account protection guidance',
      'Recommended security headers, HTTPS enforcement, and platform updates',
      'Post-hardening recommendations for ongoing safe website maintenance',
    ],
    clientRequirements: [
      'Written authorization confirming permission to modify the website or hosting settings',
      'Temporary, least-privilege administrative or hosting access as agreed',
      'Confirmed current backup of website files and database prior to changes',
      'Details of CMS, plugins, integrations, and any critical downtime windows',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Website Security Hardening | Genius Digital',
    seoDescription:
      'Improve website resilience with safer configurations, access controls, and defensive security best practices tailored to your authorized platform.',
    mediaMatchKeywords: ['hardening', 'website security', 'web security', 'cyber'],
  },
  {
    title: 'Vulnerability Assessment',
    slug: 'vulnerability-assessment',
    category: 'Vulnerability Assessment' as CyberServiceCategory,
    shortDescription:
      'Assess an explicitly authorized website or system for potential security weaknesses within an agreed written scope.',
    fullDescription:
      'Within a documented scope and written authorization window, we evaluate an authorized website or business system to identify potential configuration weaknesses, outdated components, and common exposure risks.\n\nFindings are presented clearly for both management and technical teams with practical risk prioritization and defensive remediation steps. We do not perform unauthorized testing, exploitation, or service-disruptive activity.',
    features: [
      'Findings summary documenting identified potential weaknesses inside agreed scope',
      'Clear risk prioritization to help teams address higher-impact items first',
      'Actionable defensive remediation recommendations for each observation',
      'Scope and exclusions documentation confirming authorized testing boundaries',
    ],
    clientRequirements: [
      'Signed written authorization from the asset owner specifying exact systems in scope',
      'Defined list of approved domains, applications, or environments and exclusions',
      'Agreed assessment validity dates and emergency escalation contact',
      'Confirmation of current backups before any active configuration checks',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Vulnerability Assessment | Genius Digital',
    seoDescription:
      'Authorized, scope-bound vulnerability assessments for websites and business systems with risk prioritization and defensive remediation guidance.',
    mediaMatchKeywords: ['vulnerability', 'security assessment', 'cyber security', 'cyber'],
  },
  {
    title: 'Website Malware Detection and Cleanup',
    slug: 'website-malware-detection-and-cleanup',
    category: 'Incident Response Coordination' as CyberServiceCategory,
    shortDescription:
      'Help investigate and address suspected website malware and restore safer day-to-day website operation.',
    fullDescription:
      'If your website shows unexpected redirects, suspicious files, spam pages, or warning notices, we help investigate the issue defensively within your authorized hosting environment.\n\nWhere authorized, we coordinate cleanup of confirmed malicious modifications, advise on credential rotation and clean restoration, and outline practical hardening recommendations to reduce the likelihood of repeat incidents. No outcome can be guaranteed where third-party hosting or historical compromises remain outside our control.',
    features: [
      'Investigation findings summarizing suspected or confirmed malicious indicators',
      'Authorized cleanup and removal of identified malicious files or injections within scope',
      'Guidance on resetting credentials, rotating keys, and reviewing admin accounts',
      'Post-cleanup security recommendations to support safer ongoing operation',
    ],
    clientRequirements: [
      'Written authorization confirming ownership and permission to inspect or clean the site',
      'Hosting, control panel, or CMS access scoped strictly to the affected website',
      'Summary of observed symptoms, warning messages, and when changes were first noticed',
      'Access to clean backups if available and an emergency owner contact',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Website Malware Detection & Cleanup | Genius Digital',
    seoDescription:
      'Defensive investigation, authorized cleanup support, and recovery guidance for websites affected by suspected malware or unauthorized changes.',
    mediaMatchKeywords: ['malware', 'incident', 'cleanup', 'cyber security', 'cyber'],
  },
  {
    title: 'Security Configuration Review',
    slug: 'security-configuration-review',
    category: 'Security Configuration Review' as CyberServiceCategory,
    shortDescription:
      'Review security-related configurations for websites, cloud services, and internal business systems.',
    fullDescription:
      'Misconfigurations are one of the most common sources of avoidable risk for growing organizations. We conduct a structured, read-only defensive review of security-related settings across your authorized websites, hosting panels, cloud accounts, and business applications.\n\nYou receive a practical configuration review highlighting unnecessary exposure, overly broad permissions, and concrete improvement recommendations aligned to your operational needs.',
    features: [
      'Structured review of access permissions, authentication policies, and exposure settings',
      'Identification of risky default settings or redundant accounts and integrations',
      'Prioritized configuration improvement recommendations tailored to your stack',
      'Optional review session to walk your administrator through each change',
    ],
    clientRequirements: [
      'Written authorization identifying the specific systems and accounts to review',
      'Read-only configuration access, exported settings, or supervised screen-share session',
      'Brief overview of your organization roles and key business workflows',
      'List of any critical integrations or compliance considerations to keep in mind',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Security Configuration Review | Genius Digital',
    seoDescription:
      'Defensive configuration reviews for websites and business systems to spot risky defaults, access gaps, and practical improvement opportunities.',
    mediaMatchKeywords: ['configuration', 'security review', 'system security', 'cyber'],
  },
  {
    title: 'Business Email Security',
    slug: 'business-email-security',
    category: 'Security Configuration Review' as CyberServiceCategory,
    shortDescription:
      'Help businesses improve email account protection, authentication records, and defences against phishing.',
    fullDescription:
      'Business email is frequently targeted for impersonation, phishing, and account takeover. We help organizations review and strengthen their domain email settings—including SPF, DKIM, and DMARC guidance—alongside multi-factor authentication, account recovery practices, and safe forwarding controls.\n\nAll guidance is strictly defensive and focused on protecting legitimate business communication and customer trust.',
    features: [
      'Email security configuration guidance covering SPF, DKIM, and DMARC alignment',
      'Account protection recommendations including MFA and recovery hygiene',
      'Review of mailbox forwarding rules and shared inbox access practices',
      'Practical phishing-reduction recommendations for staff and administrators',
    ],
    clientRequirements: [
      'Written authorization from the domain or business owner',
      'Details of your email provider (e.g. Google Workspace, Microsoft 365, or cPanel mail)',
      'Domain name and DNS management context for configuration guidance',
      'Overview of active mailboxes, aliases, or shared team addresses',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Business Email Security | Genius Digital',
    seoDescription:
      'Improve business email account protection, SPF/DKIM/DMARC authentication guidance, and phishing resilience for your organization.',
    mediaMatchKeywords: ['email security', 'phishing', 'domain security', 'cyber'],
  },
  {
    title: 'Data Protection Guidance',
    slug: 'data-protection-guidance',
    category: 'Data Protection Guidance' as CyberServiceCategory,
    shortDescription:
      'Help businesses understand practical data protection, safe data handling, and role-based access management.',
    fullDescription:
      'We provide plain-language, practical guidance to help small businesses, startups, churches, and organizations handle customer and staff records more safely.\n\nOur sessions cover data minimization, sensible retention habits, access management, safer document sharing, and day-to-day habits aligned with responsible data stewardship. This is practical technical and operational guidance and does not constitute formal legal advice.',
    features: [
      'Practical data protection recommendations tailored to how your team operates',
      'Guidance on safer collection, storage, sharing, and retention of sensitive records',
      'Role-based access review checklist to limit unnecessary exposure',
      'Clear next-step priorities for improving internal data handling habits',
    ],
    clientRequirements: [
      'Brief overview of the types of business or customer records your team handles',
      'List of main tools and storage platforms used (e.g. spreadsheets, cloud drives, CRMs)',
      'Designated team contact to participate in the guidance review',
      'Any specific operational concerns or upcoming projects involving data handling',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: false,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Data Protection Guidance | Genius Digital',
    seoDescription:
      'Practical guidance on safe data handling, access management, and responsible data protection habits for growing organizations.',
    mediaMatchKeywords: ['data protection', 'privacy', 'access management', 'cyber'],
  },
  {
    title: 'Backup and Recovery Planning',
    slug: 'backup-and-recovery-planning',
    category: 'Backup & Recovery Planning' as CyberServiceCategory,
    shortDescription:
      'Help businesses establish practical backup routines, storage separation, and clear recovery planning.',
    fullDescription:
      'Reliable backups are essential for recovering from accidental deletion, hardware failure, ransomware incidents, or platform outages. We help organizations map what needs protecting and build a straightforward, sustainable backup and recovery plan.\n\nWe cover backup frequency, off-site separation, access restrictions on backup stores, routine restore checks, and simple step-by-step recovery roles so teams know what to do under pressure.',
    features: [
      'Tailored backup strategy outlining what to back up, how often, and where to store copies',
      'Practical recovery recommendations and prioritized restoration steps',
      'Guidance on periodic restore verification and protecting backup access credentials',
      'Simple checklist format teams can maintain as systems evolve',
    ],
    clientRequirements: [
      'Inventory of critical websites, databases, emails, documents, and business tools',
      'Overview of any existing backup arrangements and storage providers',
      'Indicative tolerance for downtime and acceptable data recovery points',
      'Key staff contact responsible for maintaining ongoing backup checks',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: false,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Backup and Recovery Planning | Genius Digital',
    seoDescription:
      'Establish practical backup strategies, off-site storage practices, and structured recovery plans to keep business operations resilient.',
    mediaMatchKeywords: ['backup', 'recovery', 'resilience', 'cyber'],
  },
  {
    title: 'Cybersecurity Awareness Training',
    slug: 'cybersecurity-awareness-training',
    category: 'Security Awareness & Training' as CyberServiceCategory,
    shortDescription:
      'Provide practical educational guidance to help teams recognize phishing, suspicious messages, and online risks.',
    fullDescription:
      'Well-informed teams are a strong first line of defence. We deliver clear, jargon-free awareness sessions tailored for staff, business owners, community groups, and church teams.\n\nTopics cover recognizing phishing emails and suspicious WhatsApp or SMS messages, password hygiene, multi-factor authentication, safer device and Wi-Fi habits, and how to report suspected issues promptly without blame.',
    features: [
      'Interactive defensive awareness session tailored to non-technical or mixed teams',
      'Practical examples of phishing, impersonation, and common online security risks',
      'Educational takeaway materials and quick-reference checklists for ongoing use',
      'Q&A covering everyday workplace tools, messaging apps, and account safety',
    ],
    clientRequirements: [
      'Approximate group size and role mix (e.g. admin staff, leadership, remote team)',
      'Preferred session format (remote video call or coordinated arrangement) and duration',
      'Key platforms your team uses daily (email, messaging, cloud drives, finance tools)',
      'Any specific recurring scams or awareness priorities you want addressed',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: false,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Cybersecurity Awareness Training | Genius Digital',
    seoDescription:
      'Educational cybersecurity awareness sessions and materials helping teams recognize phishing, suspicious messages, and everyday online risks.',
    mediaMatchKeywords: ['training', 'awareness', 'phishing', 'education', 'cyber'],
  },
  {
    title: 'Cybersecurity Consultation',
    slug: 'cybersecurity-consultation',
    category: 'Cybersecurity Consultation' as CyberServiceCategory,
    shortDescription:
      'Professional guidance on cybersecurity concerns, security planning, and safer everyday technology practices.',
    fullDescription:
      'Whether you are launching a new website, reviewing an existing business workflow, responding to a security concern, or planning defensive improvements on a modest budget, our consultation sessions give you clear, practical direction.\n\nWe listen to your context, answer questions in plain English, and leave you with a structured, prioritized action plan focused on realistic defensive steps—without jargon, scare tactics, or unnecessary complexity.',
    features: [
      'Dedicated consultation session covering your specific security questions or plans',
      'Clear recommended action plan outlining realistic defensive priorities',
      'Guidance on safer software, hosting, account, and vendor practices',
      'Summary notes indicating which follow-up services or internal actions make sense',
    ],
    clientRequirements: [
      'Brief description of your security concern, project, or planning goal',
      'Key decision-maker or technical contact attending the consultation',
      'Preferred date/time window and contact method (online meeting, call, or email)',
      'Any non-sensitive background context (do not share passwords in enquiry forms)',
    ],
    pricingVisibility: 'quote',
    requiresAuthorization: false,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: 'Cybersecurity Consultation | Genius Digital',
    seoDescription:
      'Get clear, practical defensive cybersecurity guidance, planning advice, and a recommended action plan tailored to your organization.',
    mediaMatchKeywords: ['consultation', 'advisory', 'cybersecurity', 'cyber'],
  },
];

function isPublicSafeImageUrl(url?: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.length > 1000) return false;
  return /^https?:\/\/[^\s]+$/i.test(trimmed) || (trimmed.startsWith('/') && !trimmed.startsWith('//'));
}

/**
 * Matches an existing public, non-archived image from the Media Library when one
 * genuinely fits the offering's keywords. Returns `undefined` when no relevant
 * asset exists so the page renders its polished liquid-glass fallback instead of
 * an unrelated image.
 */
export function findMatchingMediaImageUrl(
  template: DefensiveCyberServiceTemplate,
  mediaAssets: readonly MediaAssetRecord[],
): string | undefined {
  const eligible = mediaAssets.filter((asset) => {
    const isImage =
      asset.mediaKind === 'image' ||
      (typeof asset.mimeType === 'string' && asset.mimeType.toLowerCase().startsWith('image/'));
    if (!isImage) return false;
    if (asset.status === 'archived') return false;
    if (asset.visibility === 'private') return false;
    return isPublicSafeImageUrl(asset.url);
  });

  if (eligible.length === 0) return undefined;

  for (const rawKeyword of template.mediaMatchKeywords) {
    const kw = rawKeyword.toLowerCase();
    const matched = eligible.find((asset) => {
      const haystack = [
        asset.title,
        asset.fileName,
        asset.folder,
        ...(asset.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(kw);
    });
    if (matched) return matched.url.trim();
  }

  return undefined;
}
