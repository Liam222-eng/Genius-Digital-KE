import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Home,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  Layers,
  Link2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  evaluateAdminModuleAccess,
  isEffectiveSuperAdmin,
  ENQUIRY_HISTORY_KINDS,
  ENQUIRY_PRIMARY_STATUSES,
  ENQUIRY_STATUSES,
  QUOTE_STATUSES,
  type AdminMemberRecord,
  type AnalyticsEventRecord,
  type LiveVisitorSnapshot,
  type AuditLogRecord,
  type BlogPostRecord,
  type ChatHandoffRecord,
  type ClientRecord,
  type CrossProjectFileItem,
  type CrossProjectInvoiceItem,
  type CrossProjectMessageItem,
  type CrossProjectPaymentItem,
  type CyberServiceRequestRecord,
  type EnquiryHistoryEntry,
  type EnquiryHistoryKind,
  type EnquiryRecord,
  type EnquiryStatus,
  type FaqItem,
  type MediaAssetRecord,
  type PageRoute,
  type PortfolioItem,
  type PortalProjectRecord,
  type PricingPackageRecord,
  type QuoteRecord,
  type QuoteStatus,
  type SelectedServiceLine,
  type ServiceItem,
  type SiteSettings,
} from '../types/models';
import {
  applyAdminThemeToDocument,
  clearAdminDocumentTheme,
  persistAdminTheme,
  readStoredAdminTheme,
  type AdminTheme,
} from '../lib/adminTheme';
import { resolveCurrentAdminAccess } from '../lib/adminAccess';
import { auth, googleProvider, isPermanentOwnerAccount } from '../lib/firebase';
import {
  addEnquiryHistoryEntry,
  createAdminQuoteRecord,
  fetchAdminDashboardData,
  fetchEnquiryHistory,
  publishSelectedStarterContent,
  saveSiteSettings,
  updateEnquiryRecord,
  updateQuoteRecord,
} from '../lib/repository';
import {
  fetchAnalyticsBundle,
  fetchLiveVisitors,
  setAnalyticsAdminMode,
} from '../lib/analytics';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  computeQuoteTotals,
  formatDate,
  formatDateTime,
  formatKes,
  makeReferenceId,
} from '../lib/format';
import { downloadQuotationPdf } from '../lib/pdf';
import { AdminPortalPanel } from '../components/admin/AdminPortalPanel';
import { AdminSettingsRolesModule } from '../components/admin/AdminSettingsRolesModule';
import { AdminCyberServicesModule } from '../components/admin/AdminCyberServicesModule';
import { AdminWebsiteInfoModule } from '../components/admin/AdminWebsiteInfoModule';
import {
  AdminAnalyticsPanel,
  AdminCustomersPanel,
  AdminFilesPanel,
  AdminInvoicesPanel,
  AdminLinksPanel,
  AdminMessagesPanel,
  AdminOverviewPanel,
  AdminPaymentsPanel,
  type OverviewQuickAction,
} from '../components/admin/AdminBusinessPanels';
import { AdminBlogPanel } from '../components/admin/AdminCmsPanels';
import { AdminHomepageCmsModule } from '../components/admin/AdminHomepageCmsModule';
import { AdminMediaLibraryModule } from '../components/admin/AdminMediaLibraryModule';
import { AdminPortfolioModule } from '../components/admin/AdminPortfolioModule';
import { AdminPricingPackagesModule } from '../components/admin/AdminPricingPackagesModule';
import { AdminServicesModule } from '../components/admin/AdminServicesModule';
import { AdminStarterContentPanel } from '../components/admin/AdminStarterContentPanel';
import { fetchAllCmsAdminData } from '../lib/cmsRepository';
import { buildQuoteLineFromPackage, formatPackagePriceDisplay, getEffectivePricingStatus } from '../lib/pricingRepository';
import { BrandMark } from '../components/BrandMark';
import {
  convertQuoteToPortalProject,
  createClientRecord,
  fetchAdminPortalOverview,
  fetchAllClientsForLookupDetailed,
  fetchClientsPage,
  fetchCrossProjectAdminAggregates,
  fetchProjectsPage,
  type ClientsPageCursor,
  type ProjectsPageCursor,
} from '../lib/portalRepository';
import {
  deriveDisplayCustomerCode,
  findDuplicateClient,
  formatCustomerCreationPermissionError,
  mergeClientsDeduped,
} from '../lib/customersUtils';
import {
  DEFAULT_COMPLETE_PORTAL_STATE,
  mergeRecordsDeduped,
  type PortalCompletenessState,
} from '../lib/paginationUtils';

type AdminTab =
  | 'overview'
  | 'starter'
  | 'homepage'
  | 'services'
  | 'media'
  | 'portfolio'
  | 'pricing'
  | 'blog'
  | 'customers'
  | 'enquiries'
  | 'quotes'
  | 'projects'
  | 'links'
  | 'invoices'
  | 'payments'
  | 'files'
  | 'messages'
  | 'cyber'
  | 'analytics'
  | 'content'
  | 'settings';

const ADMIN_TABS: ReadonlySet<AdminTab> = new Set<AdminTab>([
  'overview',
  'starter',
  'homepage',
  'services',
  'media',
  'portfolio',
  'pricing',
  'blog',
  'customers',
  'enquiries',
  'quotes',
  'projects',
  'links',
  'invoices',
  'payments',
  'files',
  'messages',
  'cyber',
  'analytics',
  'content',
  'settings',
]);

function readAdminTabFromPath(): AdminTab {
  if (typeof window === 'undefined') return 'overview';
  const parts = window.location.pathname.replace(/\/+$/, '').toLowerCase().split('/').filter(Boolean);
  if (parts[0] === 'admin' && parts[1] && parts[1] !== 'login') {
    if (parts[1] === 'cyber-services') return 'cyber';
    if (parts[1] === 'website-info') return 'content';
    if (ADMIN_TABS.has(parts[1] as AdminTab)) {
      return parts[1] as AdminTab;
    }
  }
  return 'overview';
}

interface AdminPageProps {
  routeMode: 'login' | 'dashboard';
  onNavigatePath: (path: string, replace?: boolean) => void;
  onNavigatePublic: (route: PageRoute) => void;
  onCatalogUpdated: () => Promise<void>;
}

type ServerAuthMode =
  | 'loading'
  | 'env'
  | 'claimed'
  | 'setup-required'
  | 'env-missing'
  | 'unreachable';

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function AdminPage({
  routeMode,
  onNavigatePath,
  onNavigatePublic,
  onCatalogUpdated,
}: AdminPageProps) {
  const [serverMode, setServerMode] = useState<ServerAuthMode>('loading');
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionAuthenticated, setSessionAuthenticated] = useState(false);
  const [mediaBlobConfigured, setMediaBlobConfigured] = useState(false);
  const [passwordResetMode, setPasswordResetMode] = useState<'env-var' | 'google-account'>('google-account');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminTheme, setAdminTheme] = useState<AdminTheme>(() => readStoredAdminTheme(null));
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const notifBoxRef = useRef<HTMLDivElement>(null);
  const profileBoxRef = useRef<HTMLDivElement>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginConfirmPassword, setLoginConfirmPassword] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [idleNotice, setIdleNotice] = useState('');
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);
  const idleTimeoutMsRef = useRef<number>(10 * 60 * 1000);
  const lastActivityRef = useRef<number>(Date.now());
  const lastTouchSentRef = useRef<number>(0);
  const serverExpiresAtRef = useRef<number | null>(null);
  const idleLoggingOutRef = useRef<boolean>(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentAdminMember, setCurrentAdminMember] = useState<AdminMemberRecord | null>(null);
  const [authError, setAuthError] = useState('');

  // Stage 2: Email OTP two-factor verification state
  const [otpRequired, setOtpRequired] = useState(false);
  const [otpConfigured, setOtpConfigured] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpUid, setOtpUid] = useState<string | null>(null);
  const [configMissingVars, setConfigMissingVars] = useState<string[]>([]);
  const [otpCode, setOtpCode] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpNotice, setOtpNotice] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpResendAvailableAt, setOtpResendAvailableAt] = useState<number | null>(null);
  const [otpRemainingAttempts, setOtpRemainingAttempts] = useState<number | null>(null);
  const [otpLockedOut, setOtpLockedOut] = useState(false);
  const [otpNowMs, setOtpNowMs] = useState(() => Date.now());
  const otpAutoSentRef = useRef<string | null>(null);

  const [tab, setTabState] = useState<AdminTab>(() => readAdminTabFromPath());
  const setTab = useCallback((nextTab: AdminTab) => {
    setTabState(nextTab);
    if (typeof window !== 'undefined') {
      const targetPath = nextTab === 'overview' ? '/admin' : `/admin/${nextTab}`;
      if (window.location.pathname.replace(/\/+$/, '') !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const handlePop = () => {
      const next = readAdminTabFromPath();
      setTabState(next);
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [seeding, setSeeding] = useState(false);

  const [settingsExists, setSettingsExists] = useState(false);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRecord[]>([]);
  const [pricingPackages, setPricingPackages] = useState<PricingPackageRecord[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPostRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [cyberRequests, setCyberRequests] = useState<CyberServiceRequestRecord[]>([]);
  const [handoffs, setHandoffs] = useState<ChatHandoffRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [admins, setAdmins] = useState<AdminMemberRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [clientsHasMore, setClientsHasMore] = useState(false);
  const [clientsNextCursor, setClientsNextCursor] = useState<ClientsPageCursor>(null);
  const [loadingMoreClients, setLoadingMoreClients] = useState(false);
  const [projects, setProjects] = useState<PortalProjectRecord[]>([]);
  const [projectsHasMore, setProjectsHasMore] = useState(false);
  const [projectsNextCursor, setProjectsNextCursor] = useState<ProjectsPageCursor>(null);
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false);
  const [portalCompleteness, setPortalCompleteness] = useState<PortalCompletenessState>(
    DEFAULT_COMPLETE_PORTAL_STATE,
  );
  const [crossInvoices, setCrossInvoices] = useState<CrossProjectInvoiceItem[]>([]);
  const [crossPayments, setCrossPayments] = useState<CrossProjectPaymentItem[]>([]);
  const [crossFiles, setCrossFiles] = useState<CrossProjectFileItem[]>([]);
  const [crossMessages, setCrossMessages] = useState<CrossProjectMessageItem[]>([]);
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEventRecord[]>([]);
  const [liveVisitors, setLiveVisitors] = useState<LiveVisitorSnapshot | null>(null);
  const [analyticsStorageMode, setAnalyticsStorageMode] = useState<
    'server_file' | 'memory_ephemeral' | 'firestore_only'
  >('firestore_only');
  const [analyticsEmailConfigured, setAnalyticsEmailConfigured] = useState<boolean | undefined>(undefined);
  const [analyticsNotificationRecipients, setAnalyticsNotificationRecipients] = useState<string[]>([
    'info@geniusdigital.co.ke',
    'geniusdigitalcreatives@gmail.com',
  ]);
  const [freshLinks, setFreshLinks] = useState<Record<string, string>>({});

  // Quote & Enquiry filtering & editing
  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('All');
  const [enquirySearch, setEnquirySearch] = useState('');
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState('All');
  const [editingQuote, setEditingQuote] = useState<QuoteRecord | null>(null);
  const [showNewQuoteBuilder, setShowNewQuoteBuilder] = useState(false);
  const [newQuotePrefill, setNewQuotePrefill] = useState<{
    fullName: string;
    email: string;
    phone: string;
    projectTitle: string;
    description: string;
    sourceEnquiryId?: string;
    sourceEnquiryRef?: string;
  } | null>(null);
  const [portalInitialLink, setPortalInitialLink] = useState<{
    projectRef: string;
    url: string;
  } | null>(null);
  // Module 21 Settings & Roles tracks its active section internally.
  const [servicesInitialCategory, setServicesInitialCategory] = useState<string | null>(null);
  const [focusedEnquiryId, setFocusedEnquiryId] = useState<string | null>(null);
  const [customersOpenAdd, setCustomersOpenAdd] = useState(false);
  const [projectsOpenCreate, setProjectsOpenCreate] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4000);
  };

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data) {
        setServerMode('unreachable');
        setSessionAuthenticated(false);
        setAdminUsername(null);
        return;
      }
      const mode = data.mode;
      if (
        mode === 'env' ||
        mode === 'claimed' ||
        mode === 'setup-required' ||
        mode === 'env-missing'
      ) {
        setServerMode(mode);
      } else {
        setServerMode('unreachable');
      }
      setMediaBlobConfigured(Boolean(data.mediaBlobConfigured));
      if (data.passwordResetMode === 'env-var' || data.passwordResetMode === 'google-account') {
        setPasswordResetMode(data.passwordResetMode);
      }
      if (typeof data.idleTimeoutSeconds === 'number' && data.idleTimeoutSeconds > 0) {
        idleTimeoutMsRef.current = data.idleTimeoutSeconds * 1000;
      }
      setOtpRequired(Boolean(data.otpRequired));
      setOtpConfigured(Boolean(data.otpConfigured));
      setEmailConfigured(Boolean(data.emailConfigured));
      if (Array.isArray(data.configMissing)) {
        setConfigMissingVars(
          data.configMissing.filter((v): v is string => typeof v === 'string' && v.length > 0),
        );
      } else {
        setConfigMissingVars([]);
      }
      if (data.authenticated) {
        const expMs =
          typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Number.NaN;
        if (!Number.isNaN(expMs)) {
          serverExpiresAtRef.current = expMs;
          lastActivityRef.current = Math.min(
            Date.now(),
            expMs - idleTimeoutMsRef.current,
          );
        } else {
          lastActivityRef.current = Date.now();
        }
        setIdleNotice('');
        setIdleWarningSeconds(null);
        setSessionAuthenticated(true);
        setOtpVerified(Boolean(data.otpVerified));
        setOtpUid(typeof data.otpUid === 'string' ? data.otpUid : null);
        setAdminUsername(typeof data.username === 'string' ? data.username : null);
      } else {
        serverExpiresAtRef.current = null;
        setIdleWarningSeconds(null);
        setSessionAuthenticated(false);
        setOtpVerified(false);
        setOtpUid(null);
        setAdminUsername(null);
        if (data.reason === 'idle-timeout') {
          setIdleNotice(
            'Your session expired after 10 minutes of inactivity. Please sign in again.',
          );
          if (auth.currentUser) {
            void signOut(auth);
          }
        }
      }
    } catch {
      setServerMode('unreachable');
      setSessionAuthenticated(false);
      setOtpVerified(false);
      setOtpUid(null);
      setAdminUsername(null);
    } finally {
      setSessionChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  // Hydrate per-administrator theme preference and keep document surface synchronized
  const adminThemeIdentity = user?.uid || user?.email || adminUsername || null;
  useEffect(() => {
    const resolved = readStoredAdminTheme(adminThemeIdentity);
    setAdminTheme(resolved);
    applyAdminThemeToDocument(resolved);
  }, [adminThemeIdentity]);

  useEffect(() => {
    applyAdminThemeToDocument(adminTheme);
  }, [adminTheme]);

  useEffect(() => {
    return () => {
      clearAdminDocumentTheme();
    };
  }, []);

  const toggleAdminTheme = useCallback(() => {
    setAdminTheme((prev) => {
      const next: AdminTheme = prev === 'dark' ? 'light' : 'dark';
      persistAdminTheme(next, adminThemeIdentity);
      return next;
    });
  }, [adminThemeIdentity]);

  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifBoxRef.current && !notifBoxRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileBoxRef.current && !profileBoxRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Silent media refresh: updates mediaAssets without setting global loading=true,
  // preventing active Service/Portfolio/Blog/Homepage edit forms from unmounting mid-upload.
  const refreshMediaAssets = useCallback(async () => {
    try {
      const access = await resolveCurrentAdminAccess();
      if (!access.canReadMediaAssets) return;
      const cmsData = await fetchAllCmsAdminData(access);
      setMediaAssets(cmsData.mediaAssets);
    } catch {
      // Non-fatal silent refresh
    }
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setLoadError('');
    try {
      const access = await resolveCurrentAdminAccess();
      setCurrentAdminMember(access.member);

      if (!access.isAdmin) {
        setSettingsExists(false);
        setSettings(DEFAULT_SITE_SETTINGS);
        setServices([]);
        setPortfolio([]);
        setFaqs([]);
        setMediaAssets([]);
        setPricingPackages([]);
        setBlogPosts([]);
        setQuotes([]);
        setEnquiries([]);
        setCyberRequests([]);
        setHandoffs([]);
        setAuditLogs([]);
        setAdmins([]);
        setClients([]);
        setClientsHasMore(false);
        setClientsNextCursor(null);
        setProjects([]);
        setProjectsHasMore(false);
        setProjectsNextCursor(null);
        setPortalCompleteness(DEFAULT_COMPLETE_PORTAL_STATE);
        setAnalyticsEvents([]);
        setCrossInvoices([]);
        setCrossPayments([]);
        setCrossFiles([]);
        setCrossMessages([]);
        return;
      }

      const [dataRes, portalRes, cmsRes, eventsRes] = await Promise.allSettled([
        fetchAdminDashboardData(access),
        fetchAdminPortalOverview(access),
        fetchAllCmsAdminData(access),
        fetchAnalyticsBundle(365, access),
      ]);

      const failures: string[] = [];

      let quotesComplete = true;
      let enquiriesComplete = true;
      if (dataRes.status === 'fulfilled') {
        const data = dataRes.value;
        quotesComplete = !data.quotesHasMore;
        enquiriesComplete = !data.enquiriesHasMore;
        setSettingsExists(data.settingsExists);
        setSettings(data.settings);
        setServices(data.services);
        setPortfolio(data.portfolio);
        setFaqs(data.faqs);
        setQuotes(data.quotes);
        setEnquiries(data.enquiries);
        setCyberRequests(data.cyberRequests);
        setHandoffs(data.handoffs);
        setAuditLogs(data.auditLogs);
        setAdmins(data.admins);
      } else {
        failures.push('dashboard');
        quotesComplete = false;
        enquiriesComplete = false;
        console.warn('Could not load dashboard core data:', dataRes.reason);
      }

      let loadedProjects: PortalProjectRecord[] = [];
      let nextCompleteness: PortalCompletenessState = {
        ...DEFAULT_COMPLETE_PORTAL_STATE,
        quotesComplete,
        enquiriesComplete,
      };
      if (portalRes.status === 'fulfilled') {
        const portalOverview = portalRes.value;
        loadedProjects = portalOverview.projects;
        setClients(portalOverview.clients);
        setClientsHasMore(portalOverview.clientsHasMore);
        setClientsNextCursor(portalOverview.clientsNextCursor);
        setProjects(portalOverview.projects);
        setProjectsHasMore(portalOverview.projectsHasMore);
        setProjectsNextCursor(portalOverview.projectsNextCursor);
        nextCompleteness = {
          ...nextCompleteness,
          clientsComplete: portalOverview.clientsComplete,
          projectsComplete: portalOverview.projectsComplete,
          clientsError: portalOverview.clientsError,
          projectsError: portalOverview.projectsError,
        };
      } else {
        failures.push('portal');
        setClients([]);
        setClientsHasMore(false);
        setClientsNextCursor(null);
        setProjects([]);
        setProjectsHasMore(false);
        setProjectsNextCursor(null);
        nextCompleteness = {
          ...nextCompleteness,
          clientsComplete: false,
          projectsComplete: false,
          clientsError: 'Could not load customer records.',
          projectsError: 'Could not load project records.',
        };
        console.warn('Could not load portal overview:', portalRes.reason);
      }

      if (cmsRes.status === 'fulfilled') {
        const cmsData = cmsRes.value;
        setMediaAssets(cmsData.mediaAssets);
        setPricingPackages(cmsData.pricingPackages);
        setBlogPosts(cmsData.blogPosts);
      } else {
        failures.push('cms');
        setMediaAssets([]);
        setPricingPackages([]);
        setBlogPosts([]);
        console.warn('Could not load CMS data:', cmsRes.reason);
      }

      if (eventsRes.status === 'fulfilled') {
        setAnalyticsEvents(eventsRes.value.events);
        setLiveVisitors(eventsRes.value.live);
        setAnalyticsStorageMode(eventsRes.value.storageMode);
        setAnalyticsEmailConfigured(eventsRes.value.emailConfigured);
        if (eventsRes.value.notificationRecipients?.length) {
          setAnalyticsNotificationRecipients(eventsRes.value.notificationRecipients);
        }
      } else {
        setAnalyticsEvents([]);
        setLiveVisitors(null);
      }

      if (loadedProjects.length > 0) {
        try {
          const aggs = await fetchCrossProjectAdminAggregates(loadedProjects, access);
          setCrossInvoices(aggs.invoices);
          setCrossPayments(aggs.payments);
          setCrossFiles(aggs.files);
          setCrossMessages(aggs.messages);
          nextCompleteness = {
            ...nextCompleteness,
            invoicesComplete: aggs.invoicesComplete,
            paymentsComplete: aggs.paymentsComplete,
            filesComplete: aggs.filesComplete,
            messagesComplete: aggs.messagesComplete,
            aggregatesProjectsScanned: aggs.projectsScanned,
            aggregatesProjectsTotal: aggs.projectsTotal,
            aggregatesTruncated: aggs.truncatedByProjectLimit,
          };
        } catch (aggErr) {
          console.warn('Could not load cross-project aggregates:', aggErr);
          setCrossInvoices([]);
          setCrossPayments([]);
          setCrossFiles([]);
          setCrossMessages([]);
          nextCompleteness = {
            ...nextCompleteness,
            invoicesComplete: false,
            paymentsComplete: false,
            filesComplete: false,
            messagesComplete: false,
          };
        }
      } else {
        setCrossInvoices([]);
        setCrossPayments([]);
        setCrossFiles([]);
        setCrossMessages([]);
      }
      setPortalCompleteness(nextCompleteness);

      if (failures.length === 4) {
        const message = 'Could not load dashboard data. Verify your admin permissions and connection, then retry.';
        setLoadError(message);
        notify(message);
      }
    } catch (err) {
      console.error(err);
      const message = 'Could not load dashboard data. Verify your admin permissions and connection, then retry.';
      setLoadError(message);
      notify(message);
    } finally {
      if (!silent) setLoading(false);
      else setRefreshing(false);
    }
  }, []);

  const handleReloadAll = useCallback(async () => {
    await loadData(true);
    await onCatalogUpdated();
  }, [loadData, onCatalogUpdated]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError('');
      if (nextUser) {
        const access = await resolveCurrentAdminAccess();
        setIsAdmin(access.isAdmin);
        setCurrentAdminMember(access.member);
      } else {
        setIsAdmin(false);
        setCurrentAdminMember(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const otpSatisfied = !otpRequired || Boolean(user && otpVerified && otpUid === user.uid);

  useEffect(() => {
    if (sessionAuthenticated && user && user.emailVerified && isAdmin && otpSatisfied) {
      void loadData();
    }
  }, [sessionAuthenticated, user, isAdmin, otpSatisfied, loadData]);

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!data) {
        setLoginError(
          'Authentication backend did not return a valid response. Ensure the latest API files are deployed and try again.',
        );
        return;
      }
      if (!res.ok) {
        setLoginError(
          typeof data.error === 'string' ? data.error : 'Invalid username or password.',
        );
        return;
      }
      if (typeof data.idleTimeoutSeconds === 'number' && data.idleTimeoutSeconds > 0) {
        idleTimeoutMsRef.current = data.idleTimeoutSeconds * 1000;
      }
      const expMs = typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Number.NaN;
      serverExpiresAtRef.current = !Number.isNaN(expMs) ? expMs : null;
      lastActivityRef.current = Date.now();
      lastTouchSentRef.current = Date.now();
      setIdleNotice('');
      setIdleWarningSeconds(null);
      setSessionAuthenticated(Boolean(data.authenticated));
      setOtpRequired(Boolean(data.otpRequired));
      setOtpConfigured(Boolean(data.otpConfigured));
      setOtpVerified(Boolean(data.otpVerified));
      setOtpUid(typeof data.otpUid === 'string' ? data.otpUid : null);
      setOtpCode('');
      setOtpMaskedEmail('');
      setOtpError('');
      setOtpNotice('');
      setOtpExpiresAt(null);
      setOtpResendAvailableAt(null);
      setOtpRemainingAttempts(null);
      setOtpLockedOut(false);
      otpAutoSentRef.current = null;
      setAdminUsername(typeof data.username === 'string' ? data.username : null);
      setServerMode((data.mode as ServerAuthMode) || 'env');
      setLoginPassword('');
    } catch {
      setLoginError('Unable to reach authentication server. Please try again.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleFirstRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (loginUsername.trim().length < 2) {
      setLoginError('Choose a username of at least 2 characters.');
      return;
    }
    if (loginPassword.length < 6) {
      setLoginError('Choose a password of at least 6 characters.');
      return;
    }
    if (loginPassword !== loginConfirmPassword) {
      setLoginError('Passwords do not match.');
      return;
    }

    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!data) {
        setLoginError(
          'Authentication backend did not return a valid response. Ensure the latest API files are deployed and try again.',
        );
        return;
      }
      if (!res.ok) {
        setLoginError(
          typeof data.error === 'string' ? data.error : 'Could not save admin login.',
        );
        return;
      }
      if (typeof data.idleTimeoutSeconds === 'number' && data.idleTimeoutSeconds > 0) {
        idleTimeoutMsRef.current = data.idleTimeoutSeconds * 1000;
      }
      const expMs = typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Number.NaN;
      serverExpiresAtRef.current = !Number.isNaN(expMs) ? expMs : null;
      lastActivityRef.current = Date.now();
      lastTouchSentRef.current = Date.now();
      setIdleNotice('');
      setIdleWarningSeconds(null);
      setSessionAuthenticated(Boolean(data.authenticated));
      setOtpRequired(Boolean(data.otpRequired));
      setOtpConfigured(Boolean(data.otpConfigured));
      setOtpVerified(Boolean(data.otpVerified));
      setOtpUid(typeof data.otpUid === 'string' ? data.otpUid : null);
      setOtpCode('');
      setOtpMaskedEmail('');
      setOtpError('');
      setOtpNotice('');
      setOtpExpiresAt(null);
      setOtpResendAvailableAt(null);
      setOtpRemainingAttempts(null);
      setOtpLockedOut(false);
      otpAutoSentRef.current = null;
      setAdminUsername(typeof data.username === 'string' ? data.username : null);
      setServerMode((data.mode as ServerAuthMode) || 'claimed');
      setLoginPassword('');
      setLoginConfirmPassword('');
    } catch {
      setLoginError('Unable to reach authentication server. Please try again.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const performSignOut = useCallback(
    async (noticeMessage = '') => {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
      } catch {
        // Clear local session regardless
      }
      serverExpiresAtRef.current = null;
      setIdleWarningSeconds(null);
      setIdleNotice(noticeMessage);
      setSessionAuthenticated(false);
      setOtpVerified(false);
      setOtpUid(null);
      setOtpCode('');
      setOtpMaskedEmail('');
      setOtpError('');
      setOtpNotice('');
      setOtpExpiresAt(null);
      setOtpResendAvailableAt(null);
      setOtpRemainingAttempts(null);
      setOtpLockedOut(false);
      otpAutoSentRef.current = null;
      setAdminUsername(null);
      setIsAdmin(false);
      setAnalyticsAdminMode(false);
      setTabState('overview');
      if (auth.currentUser) {
        await signOut(auth);
      }
      onNavigatePath('/admin/login', true);
    },
    [onNavigatePath],
  );

  const handleSignOutAll = useCallback(async () => {
    await performSignOut('');
  }, [performSignOut]);

  const touchSession = useCallback(async () => {
    lastActivityRef.current = Date.now();
    lastTouchSentRef.current = Date.now();
    setIdleWarningSeconds(null);
    try {
      const res = await fetch('/api/admin/touch', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await parseJsonSafe(res);
      if (res.status === 401 || (data && data.authenticated === false)) {
        if (!idleLoggingOutRef.current) {
          idleLoggingOutRef.current = true;
          await performSignOut(
            'Your session expired after 10 minutes of inactivity. Please sign in again.',
          );
          idleLoggingOutRef.current = false;
        }
        return;
      }
      if (res.ok && data && typeof data.expiresAt === 'string') {
        const expMs = Date.parse(data.expiresAt);
        if (!Number.isNaN(expMs)) {
          serverExpiresAtRef.current = expMs;
        }
      }
    } catch {
      // Transient network hiccup; watcher will re-check on next interaction or server expiry
    }
  }, [performSignOut]);

  // Enforce 10-minute inactivity auto-logout & sliding session renewal on real activity
  useEffect(() => {
    if (!sessionAuthenticated) {
      setIdleWarningSeconds(null);
      return;
    }

    const TOUCH_THROTTLE_MS = 60_000;
    const WARNING_THRESHOLD_MS = 60_000;

    const handleActivity = () => {
      const now = Date.now();
      const elapsedSinceActivity = now - lastActivityRef.current;
      const serverExpired =
        serverExpiresAtRef.current !== null && now >= serverExpiresAtRef.current;

      if (elapsedSinceActivity >= idleTimeoutMsRef.current || serverExpired) {
        if (!idleLoggingOutRef.current) {
          idleLoggingOutRef.current = true;
          void performSignOut(
            'Your session expired after 10 minutes of inactivity. Please sign in again.',
          ).finally(() => {
            idleLoggingOutRef.current = false;
          });
        }
        return;
      }

      lastActivityRef.current = now;
      setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
      if (now - lastTouchSentRef.current >= TOUCH_THROTTLE_MS) {
        void touchSession();
      }
    };

    const checkInactivity = () => {
      const now = Date.now();
      const remainingLocal = idleTimeoutMsRef.current - (now - lastActivityRef.current);
      const remainingServer =
        serverExpiresAtRef.current !== null ? serverExpiresAtRef.current - now : remainingLocal;
      const remaining = Math.min(remainingLocal, remainingServer);

      if (remaining <= 0) {
        if (!idleLoggingOutRef.current) {
          idleLoggingOutRef.current = true;
          void performSignOut(
            'Your session expired after 10 minutes of inactivity. Please sign in again.',
          ).finally(() => {
            idleLoggingOutRef.current = false;
          });
        }
        return;
      }

      if (remaining <= WARNING_THRESHOLD_MS) {
        setIdleWarningSeconds(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
      'mousemove',
    ];
    for (const ev of events) {
      window.addEventListener(ev, handleActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const timer = window.setInterval(checkInactivity, 5_000);
    checkInactivity();

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, handleActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(timer);
    };
  }, [sessionAuthenticated, performSignOut, touchSession]);

  const handleSignInGoogle = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof (err as { code?: unknown })?.code === 'string'
          ? (err as { code: string }).code
          : '';
      switch (code) {
        case 'auth/popup-blocked':
          setAuthError(
            'Sign-in pop-up was blocked by your browser. Allow pop-ups for this site (or check your mobile browser settings) and try again.',
          );
          break;
        case 'auth/popup-closed-by-user':
          setAuthError('Google Sign-In was closed before completing. Tap Connect Google Account to try again.');
          break;
        case 'auth/cancelled-popup-request':
          setAuthError('Another sign-in window is already open. Close extra pop-ups and try again.');
          break;
        case 'auth/unauthorized-domain':
          setAuthError(
            'This domain is not yet authorised for Google Sign-In. Ask a Super Admin to add it under Firebase Console → Authentication → Settings → Authorized domains.',
          );
          break;
        case 'auth/network-request-failed':
          setAuthError('Network error during Google Sign-In. Check your internet connection and try again.');
          break;
        default:
          setAuthError(
            'Google Sign-In could not be completed. Please try again on a supported browser with pop-ups enabled.',
          );
          break;
      }
    }
  };

  const handleRequestOtp = useCallback(async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) {
      setOtpError('Please reconnect your verified Google account first.');
      return;
    }
    setOtpSending(true);
    setOtpError('');
    setOtpNotice('');
    try {
      const idToken = await activeUser.getIdToken();
      const res = await fetch('/api/admin/otp/request', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      const data = await parseJsonSafe(res);
      if (res.status === 401 && data && (data.code === 'expired' || data.code === 'idle-timeout' || data.code === 'revoked' || data.code === 'missing')) {
        await performSignOut('Your sign-in session expired. Please sign in again.');
        return;
      }
      if (!res.ok || !data || !data.ok) {
        if (typeof data?.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setOtpResendAvailableAt(Date.now() + data.retryAfterSec * 1000);
        }
        setOtpError(
          typeof data?.error === 'string'
            ? data.error
            : 'Could not send verification code right now. Please try again.',
        );
        return;
      }
      const now = Date.now();
      const expSec = typeof data.expiresInSeconds === 'number' ? data.expiresInSeconds : 300;
      const resendSec = typeof data.resendAfterSeconds === 'number' ? data.resendAfterSeconds : 60;
      setOtpMaskedEmail(typeof data.maskedEmail === 'string' ? data.maskedEmail : 'your email');
      setOtpExpiresAt(now + expSec * 1000);
      setOtpResendAvailableAt(now + resendSec * 1000);
      setOtpNowMs(now);
      setOtpCode('');
      setOtpRemainingAttempts(5);
      setOtpLockedOut(false);
      setOtpNotice('A 6-digit verification code has been sent to your verified email address.');
    } catch {
      setOtpError('Unable to reach the verification service. Please check your connection and retry.');
    } finally {
      setOtpSending(false);
    }
  }, [performSignOut]);

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setOtpError('Enter the complete 6-digit verification code from your email.');
      return;
    }
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) {
      setOtpError('Your Google sign-in session is no longer active. Please reconnect.');
      return;
    }
    setOtpVerifying(true);
    setOtpError('');
    setOtpNotice('');
    try {
      const idToken = await activeUser.getIdToken();
      const res = await fetch('/api/admin/otp/verify', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ code: cleanCode }),
      });
      const data = await parseJsonSafe(res);
      if (res.status === 401 && data && (data.code === 'expired' || data.code === 'idle-timeout' || data.code === 'revoked' || data.code === 'missing')) {
        await performSignOut('Your sign-in session expired. Please sign in again.');
        return;
      }
      if (!res.ok || !data || !data.ok) {
        if (typeof data?.remainingAttempts === 'number') {
          setOtpRemainingAttempts(data.remainingAttempts);
          if (data.remainingAttempts <= 0) {
            setOtpLockedOut(true);
          }
        }
        if (data?.code === 'max-attempts') {
          setOtpLockedOut(true);
          setOtpRemainingAttempts(0);
        }
        if (data?.code === 'expired') {
          setOtpExpiresAt(Date.now() - 1000);
        }
        setOtpError(
          typeof data?.error === 'string'
            ? data.error
            : 'Invalid or expired verification code.',
        );
        return;
      }
      if (typeof data.idleTimeoutSeconds === 'number' && data.idleTimeoutSeconds > 0) {
        idleTimeoutMsRef.current = data.idleTimeoutSeconds * 1000;
      }
      const expMs = typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Number.NaN;
      serverExpiresAtRef.current = !Number.isNaN(expMs) ? expMs : null;
      lastActivityRef.current = Date.now();
      lastTouchSentRef.current = Date.now();
      setOtpVerified(true);
      setOtpUid(typeof data.otpUid === 'string' ? data.otpUid : activeUser.uid);
      setOtpCode('');
      setOtpError('');
      setOtpNotice('');
      setOtpLockedOut(false);
    } catch {
      setOtpError('Unable to reach the verification service. Please try again.');
    } finally {
      setOtpVerifying(false);
    }
  };

  // Auto-send OTP once when a verified administrator reaches Step 3
  useEffect(() => {
    if (!sessionAuthenticated || !user || !user.emailVerified || !isAdmin) return;
    if (!otpRequired || (otpVerified && otpUid === user.uid)) return;
    if (!otpConfigured) return;
    if (otpAutoSentRef.current === user.uid) return;
    otpAutoSentRef.current = user.uid;
    void handleRequestOtp();
  }, [sessionAuthenticated, user, isAdmin, otpRequired, otpConfigured, otpVerified, otpUid, handleRequestOtp]);

  // Live 1-second ticker for OTP expiry & resend countdown timers
  useEffect(() => {
    if (!sessionAuthenticated || !otpRequired || otpVerified) return;
    if (!otpExpiresAt && !otpResendAvailableAt) return;
    const id = window.setInterval(() => {
      setOtpNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionAuthenticated, otpRequired, otpVerified, otpExpiresAt, otpResendAvailableAt]);

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    return quotes.filter((item) => {
      if (quoteStatusFilter !== 'All' && item.status !== quoteStatusFilter) return false;
      if (!q) return true;
      return (
        item.referenceId.toLowerCase().includes(q) ||
        item.fullName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        (item.projectTitle || '').toLowerCase().includes(q)
      );
    });
  }, [quotes, quoteSearch, quoteStatusFilter]);

  const filteredEnquiries = useMemo(() => {
    const q = enquirySearch.trim().toLowerCase();
    return enquiries.filter((item) => {
      if (enquiryStatusFilter !== 'All' && item.status !== enquiryStatusFilter) return false;
      if (!q) return true;
      return `${item.referenceId} ${item.fullName} ${item.email} ${item.subject} ${item.message}`
        .toLowerCase()
        .includes(q);
    });
  }, [enquiries, enquirySearch, enquiryStatusFilter]);

  const isOwner = isPermanentOwnerAccount({
    uid: user?.uid,
    email: user?.email,
    emailVerified: user?.emailVerified,
  });
  const currentMember = useMemo(() => {
    if (!user) return undefined;
    const byUid = admins.find((m) => m.id === user.uid);
    if (byUid) return byUid;
    if (currentAdminMember && currentAdminMember.uid === user.uid) return currentAdminMember;
    if (!user.email) return undefined;
    const targetEmail = user.email.toLowerCase();
    return admins.find(
      (m) => typeof m.email === 'string' && m.email.toLowerCase() === targetEmail,
    );
  }, [admins, currentAdminMember, user]);
  const isSuperAdmin = isEffectiveSuperAdmin({
    emailVerified: Boolean(user?.emailVerified),
    isOwnerEmail: isOwner,
    member: currentMember,
  });

  const fullyAuthenticated = Boolean(
    sessionAuthenticated && user && user.emailVerified && isAdmin && otpSatisfied,
  );
  // Enforce clean URL separation between /admin/login and /admin ONLY after session checks complete
  useEffect(() => {
    if (!sessionChecked || serverMode === 'loading' || !authReady) return;
    if (!fullyAuthenticated && routeMode === 'dashboard') {
      onNavigatePath('/admin/login', true);
    } else if (fullyAuthenticated && routeMode === 'login') {
      onNavigatePath('/admin', true);
    }
  }, [sessionChecked, serverMode, authReady, fullyAuthenticated, routeMode, onNavigatePath]);

  const canAccessModule = useCallback(
    (moduleKey: AdminTab): boolean =>
      evaluateAdminModuleAccess({
        emailVerified: Boolean(user?.emailVerified),
        isOwnerEmail: isOwner,
        member: currentMember,
        moduleKey:
          moduleKey === 'cyber'
            ? 'cyberServices'
            : moduleKey === 'content'
              ? 'websiteInfo'
              : moduleKey,
      }),
    [user?.emailVerified, isOwner, currentMember],
  );

  const isDarkTheme = adminTheme === 'dark';
  const shellThemeClass = isDarkTheme ? 'dark gd-admin-shell' : 'gd-admin-shell';

  useEffect(() => {
    if (fullyAuthenticated) {
      setAnalyticsAdminMode(true);
    }
  }, [fullyAuthenticated]);

  useEffect(() => {
    if (!fullyAuthenticated) return;
    if (tab !== 'overview' && tab !== 'analytics') return;
    const allowed = canAccessModule('analytics') || canAccessModule('overview');
    if (!allowed) {
      setLiveVisitors(null);
      return;
    }

    let cancelled = false;
    const poll = async () => {
      const snap = await fetchLiveVisitors(true);
      if (!cancelled && snap) {
        setLiveVisitors(snap);
        if (snap.storageMode) setAnalyticsStorageMode(snap.storageMode);
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void poll();
      }
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [fullyAuthenticated, tab, canAccessModule]);

  if (!sessionChecked || serverMode === 'loading' || !authReady) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${shellThemeClass} px-5 text-sm text-[#475569] dark:text-[#AABBC7]`}>
        Checking admin session...
      </div>
    );
  }

  // Step 1: Username & Password gate (verified strictly on server via HttpOnly session cookie)
  if (!sessionAuthenticated) {
    if (serverMode === 'env-missing' || serverMode === 'unreachable') {
      const isEnvMissing = serverMode === 'env-missing';
      return (
        <div className={`min-h-screen flex items-center justify-center ${shellThemeClass} px-5 py-20`}>
          <div className="max-w-lg w-full gd-admin-card rounded-2xl p-8 space-y-5 text-center">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#008975] dark:text-[#00F6C5]">Genius Digital</p>
              <h1 className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA]">
                {isEnvMissing
                  ? 'Admin Environment Variables Needed'
                  : 'Authentication Server Unreachable'}
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                {isEnvMissing
                  ? 'The admin login backend is live, but required server environment variables are missing. Add them in Vercel Project Settings → Environment Variables (or your host secrets), then redeploy.'
                  : 'Could not reach the /api authentication backend. If you deployed on Vercel via GitHub, push the latest serverless API files (api/index.js, server/api.mjs, vercel.json) so Vercel can build and serve /api routes.'}
              </p>
            </div>
            <div className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 text-left text-xs text-[#475569] dark:text-[#AABBC7] space-y-1.5">
              <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">Quick deployment checklist:</p>
              {isEnvMissing ? (
                <>
                  <p>1. Open Vercel → Project Settings → Environment Variables.</p>
                  <p>
                    2. Add{' '}
                    {(configMissingVars.length > 0
                      ? configMissingVars
                      : [
                          'ADMIN_USERNAME',
                          'ADMIN_PASSWORD',
                          'SESSION_SECRET',
                          'RESEND_API_KEY',
                          'OTP_FROM_EMAIL',
                          'UPSTASH_REDIS_REST_URL',
                          'UPSTASH_REDIS_REST_TOKEN',
                        ]
                    ).join(', ')}
                    .
                  </p>
                  <p>3. Redeploy your project, then click Retry below.</p>
                </>
              ) : (
                <>
                  <p>1. Push the latest repository updates to GitHub to trigger a Vercel redeploy.</p>
                  <p>2. Confirm ADMIN_USERNAME and ADMIN_PASSWORD are set in Vercel Environment Variables.</p>
                  <p>3. Add your live domain to Firebase Console → Authentication → Authorized domains.</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setServerMode('loading');
                void checkStatus();
              }}
              className="w-full py-3 px-4 text-sm font-semibold gd-admin-btn-primary rounded-xl transition-colors cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        </div>
      );
    }

    const isSetup = serverMode === 'setup-required';
    return (
      <div className={`min-h-screen flex flex-col ${shellThemeClass}`}>
        <header className="border-b border-[#DCE5EE] dark:border-[#16404A] gd-admin-surface px-6 h-16 flex items-center justify-between gap-4">
          <BrandMark inverted={isDarkTheme} size="sm" />
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleAdminTheme}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] transition-colors cursor-pointer"
              aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigatePublic('home')}
              className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#008975] dark:hover:text-[#00F6C5] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Return to website
            </button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-14">
          <div className="w-full max-w-md gd-admin-card rounded-2xl p-8 space-y-6">
            <div className="space-y-2 text-center">
              <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Administrator Access</p>
              <h1 className="text-2xl font-bold text-[#091929] dark:text-[#F4F7FA]">
                {isSetup ? 'Set Up Admin Login' : 'Admin Portal Sign In'}
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                {isSetup
                  ? 'Choose your admin username and password for this preview session. For permanent production login, set ADMIN_USERNAME and ADMIN_PASSWORD in your environment variables.'
                  : 'Enter your administrator credentials to manage Genius Digital.'}
              </p>
            </div>

            {idleNotice && !loginError && (
              <div
                role="status"
                className="bg-[#ECFDF8] dark:bg-[#091929] border border-[#008975]/40 dark:border-[#00BFA5]/60 text-[#007564] dark:text-[#00F6C5] text-xs rounded-xl p-3"
              >
                {idleNotice}
              </div>
            )}

            {loginError && (
              <div
                role="alert"
                className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200 text-xs rounded-xl p-3"
              >
                {loginError}
              </div>
            )}

            <form
              onSubmit={isSetup ? handleFirstRunSetup : handleCredentialLogin}
              className="space-y-4"
              autoComplete="off"
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Username</span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3.5 py-2.5 text-sm gd-input"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Password</span>
                <input
                  type="password"
                  required
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-sm gd-input"
                />
              </label>

              {isSetup && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Confirm password</span>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={loginConfirmPassword}
                    onChange={(e) => setLoginConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={loginSubmitting}
                className="w-full py-3 px-4 text-sm font-semibold gd-admin-btn-primary disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {loginSubmitting
                  ? isSetup
                    ? 'Saving...'
                    : 'Signing in...'
                  : isSetup
                    ? 'Save & Enter Admin Portal'
                    : 'Sign in'}
              </button>
            </form>

            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] text-center leading-relaxed border-t border-[#DCE5EE] dark:border-[#16404A] pt-4">
              {passwordResetMode === 'env-var'
                ? 'Need to reset your password? Update ADMIN_PASSWORD in your hosting Environment Variables and redeploy.'
                : 'Database access is verified with your authorised Google account after this step.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Unlocked via username/password — connect verified Google account for live Firestore access
  if (!user || !user.emailVerified || !isAdmin) {
    return (
      <div className={`min-h-screen flex flex-col ${shellThemeClass}`}>
        <header className="border-b border-[#DCE5EE] dark:border-[#16404A] gd-admin-surface px-6 h-16 flex items-center justify-between gap-4">
          <BrandMark inverted={isDarkTheme} size="sm" />
          <button
            type="button"
            onClick={toggleAdminTheme}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] transition-colors cursor-pointer"
            aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-16">
          <div className="max-w-lg w-full gd-admin-card rounded-2xl p-8 space-y-6 text-center">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#008975] dark:text-[#00F6C5]">
                Signed in as {adminUsername || 'Admin'}
              </p>
              <h1 className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Connect Google Account for Database Access
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                Your database rules protect customer quotations, enquiries, and chatbot follow-ups behind verified Google authentication. Connect your authorised administrator Google account to load and manage live records.
              </p>
            </div>
            {user && !user.emailVerified && (
              <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs rounded-xl p-3 text-left leading-relaxed">
                Your Google account email (<strong>{user.email}</strong>) is not verified. Verify your email address in your Google Account before accessing the Admin Portal.
              </div>
            )}
            {user && user.emailVerified && !isAdmin && (
              <div className="bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-xl p-3 text-left leading-relaxed">
                The account <strong>{user.email}</strong> is not authorised to read protected admin records.
              </div>
            )}
            {idleWarningSeconds !== null && (
              <div
                role="status"
                className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#008975]/60 dark:border-[#00F6C5]/60 text-[#091929] dark:text-[#F4F7FA] text-xs rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left"
              >
                <span>
                  Signing out in <strong>{idleWarningSeconds}s</strong> due to inactivity.
                </span>
                <button
                  type="button"
                  onClick={() => void touchSession()}
                  className="px-3 py-1.5 rounded-lg gd-admin-btn-primary font-semibold cursor-pointer shrink-0"
                >
                  Stay Signed In
                </button>
              </div>
            )}
            {authError && (
              <div className="bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-xl p-3 text-left">
                {authError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => void handleSignInGoogle()}
                className="flex-1 py-3 px-4 text-sm font-semibold gd-admin-btn-primary rounded-xl transition-colors cursor-pointer"
              >
                {user && !isAdmin ? 'Switch Google Account' : 'Connect Google Account'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignOutAll()}
                className="py-3 px-4 text-sm font-medium text-[#091929] dark:text-[#F4F7FA] bg-transparent border border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975] dark:hover:border-[#00F6C5]/55 hover:text-[#008975] dark:hover:text-[#00F6C5] rounded-xl transition-colors cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Step 3: Two-factor Email OTP verification (enforced strictly by server when OTP is required)
  if (otpRequired && !otpSatisfied) {
    const expirySecondsLeft = otpExpiresAt ? Math.max(0, Math.ceil((otpExpiresAt - otpNowMs) / 1000)) : null;
    const resendSecondsLeft = otpResendAvailableAt
      ? Math.max(0, Math.ceil((otpResendAvailableAt - otpNowMs) / 1000))
      : 0;
    const isCodeExpired = expirySecondsLeft !== null && expirySecondsLeft <= 0;
    const expiryFormatted =
      expirySecondsLeft !== null
        ? `${Math.floor(expirySecondsLeft / 60)}:${String(expirySecondsLeft % 60).padStart(2, '0')}`
        : null;

    return (
      <div className={`min-h-screen flex flex-col ${shellThemeClass}`}>
        <header className="border-b border-[#DCE5EE] dark:border-[#16404A] gd-admin-surface px-6 h-16 flex items-center justify-between gap-4">
          <BrandMark inverted={isDarkTheme} size="sm" />
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleAdminTheme}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] transition-colors cursor-pointer"
              aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOutAll()}
              className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#008975] dark:hover:text-[#00F6C5] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-14">
          <div className="w-full max-w-md gd-admin-card rounded-2xl p-8 space-y-6">
            <div className="space-y-2 text-center">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#ECFDF8] dark:bg-[#091929] border border-[#008975]/30 dark:border-[#00F6C5]/40 flex items-center justify-center text-[#008975] dark:text-[#00F6C5]">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5] pt-1">
                Step 3 of 3 · Two-Factor Verification
              </p>
              <h1 className="text-2xl font-bold text-[#091929] dark:text-[#F4F7FA]">
                Verify Your Email Code
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                {otpMaskedEmail ? (
                  <>
                    Enter the 6-digit one-time code sent to{' '}
                    <span className="font-semibold text-[#091929] dark:text-[#F4F7FA]">
                      {otpMaskedEmail}
                    </span>
                    .
                  </>
                ) : (
                  'We are sending a 6-digit one-time code to your verified administrator email address.'
                )}
              </p>
            </div>

            {!otpConfigured && (
              <div
                role="alert"
                className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs rounded-xl p-3 leading-relaxed"
              >
                Email OTP delivery is not configured on this server yet. Configure RESEND_API_KEY, OTP_FROM_EMAIL, UPSTASH_REDIS_REST_URL, and UPSTASH_REDIS_REST_TOKEN to enable two-factor verification.
              </div>
            )}

            {otpNotice && !otpError && (
              <div
                role="status"
                className="bg-[#ECFDF8] dark:bg-[#091929] border border-[#008975]/40 dark:border-[#00BFA5]/60 text-[#007564] dark:text-[#00F6C5] text-xs rounded-xl p-3"
              >
                {otpNotice}
              </div>
            )}

            {otpError && (
              <div
                role="alert"
                className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200 text-xs rounded-xl p-3 leading-relaxed"
              >
                {otpError}
              </div>
            )}

            {isCodeExpired && !otpLockedOut && (
              <div
                role="alert"
                className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs rounded-xl p-3"
              >
                This verification code has expired. Request a new 6-digit code to continue.
              </div>
            )}

            {otpLockedOut && (
              <div
                role="alert"
                className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200 text-xs rounded-xl p-3"
              >
                Maximum incorrect attempts reached. This code is invalidated—request a new verification code.
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="space-y-4" autoComplete="off">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#091929] dark:text-[#F4F7FA]">
                    6-Digit Verification Code
                  </span>
                  {expiryFormatted && !isCodeExpired && !otpLockedOut && (
                    <span className="text-[#475569] dark:text-[#AABBC7] tabular-nums">
                      Expires in <strong className="text-[#091929] dark:text-[#F4F7FA]">{expiryFormatted}</strong>
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  disabled={otpVerifying || !otpConfigured}
                  className="w-full px-4 py-3 text-center font-mono text-2xl tracking-[0.45em] gd-input"
                />
              </label>

              {otpRemainingAttempts !== null && otpRemainingAttempts > 0 && otpRemainingAttempts < 5 && !otpLockedOut && (
                <p className="text-[11px] text-center text-[#475569] dark:text-[#AABBC7]">
                  {otpRemainingAttempts} {otpRemainingAttempts === 1 ? 'attempt' : 'attempts'} remaining for this code.
                </p>
              )}

              <button
                type="submit"
                disabled={
                  otpVerifying ||
                  otpSending ||
                  !otpConfigured ||
                  otpCode.length !== 6 ||
                  isCodeExpired ||
                  otpLockedOut
                }
                className="w-full py-3 px-4 text-sm font-semibold gd-admin-btn-primary disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {otpVerifying ? 'Verifying code...' : 'Verify & Open Dashboard'}
              </button>
            </form>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] text-xs">
              <button
                type="button"
                disabled={otpSending || !otpConfigured || resendSecondsLeft > 0}
                onClick={() => void handleRequestOtp()}
                className="font-semibold text-[#008975] dark:text-[#00F6C5] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer tabular-nums"
              >
                {otpSending
                  ? 'Sending code...'
                  : resendSecondsLeft > 0
                    ? `Resend code in ${resendSecondsLeft}s`
                    : 'Resend verification code'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignOutAll()}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                Back to sign in
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // All 21 existing modules preserved with exact original labels and permissions, organized logically
  const navGroups: Array<{
    label: string;
    items: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
  }> = [
    {
      label: 'Workspace',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
      ],
    },
    {
      label: 'Website & Content',
      items: [
        { id: 'starter', label: 'Starter Content', icon: Database },
        { id: 'homepage', label: 'Homepage CMS', icon: Home },
        { id: 'services', label: 'Services', icon: Layers },
        { id: 'media', label: 'Media Library', icon: ImageIcon },
        { id: 'portfolio', label: 'Portfolio', icon: FolderOpen },
        { id: 'pricing', label: 'Pricing Packages', icon: Tag },
        { id: 'blog', label: 'Blog', icon: BookOpen },
        { id: 'content', label: 'Website Info', icon: Globe },
      ],
    },
    {
      label: 'Sales & Clients',
      items: [
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'enquiries', label: 'Enquiries', icon: Inbox },
        { id: 'quotes', label: 'Quotations', icon: FileText },
        { id: 'cyber', label: 'Cyber Services', icon: ShieldCheck },
      ],
    },
    {
      label: 'Delivery & Finance',
      items: [
        { id: 'projects', label: 'Projects', icon: Briefcase },
        { id: 'links', label: 'Client Access Links', icon: Link2 },
        { id: 'invoices', label: 'Invoices', icon: Receipt },
        { id: 'payments', label: 'Payments', icon: CreditCard },
        { id: 'files', label: 'Files & Deliverables', icon: Download },
        { id: 'messages', label: 'Messages', icon: MessageSquare },
      ],
    },
    {
      label: 'System',
      items: [{ id: 'settings', label: 'Settings & Roles', icon: Settings }],
    },
  ];

  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessModule(item.id)),
    }))
    .filter((group) => group.items.length > 0);
  const navItems = visibleNavGroups.flatMap((g) => g.items);
  const activeNavItem = navItems.find((item) => item.id === tab) || navGroups.flatMap((g) => g.items).find((item) => item.id === tab);

  const normalizedRoleLabel = isOwner
    ? 'Permanent Owner'
    : isSuperAdmin
      ? 'Super Admin'
      : currentMember?.role
        ? currentMember.role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Administrator';

  const displayName =
    currentMember?.displayName ||
    user.displayName ||
    adminUsername ||
    (user.email ? user.email.split('@')[0] : 'Admin');
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'GD';

  // Real notification alerts derived strictly from authorized loaded records
  const headerAlerts: Array<{ id: string; title: string; detail: string; targetTab: AdminTab }> = [];
  const newQuotesCount = quotes.filter((q) => q.status === 'New').length;
  const newEnquiriesCount = enquiries.filter((e) => e.status === 'New').length;
  const unreadMessagesCount = crossMessages.filter(
    (m) => m.message.sender === 'client' && !m.message.readByAdmin,
  ).length;
  const overdueInvoicesCount = crossInvoices.filter(
    (i) => i.invoice.paymentStatus === 'Overdue',
  ).length;

  if (newEnquiriesCount > 0) {
    headerAlerts.push({
      id: 'enq',
      title: `${newEnquiriesCount} new enquir${newEnquiriesCount === 1 ? 'y' : 'ies'}`,
      detail: 'Open Enquiries to review and respond.',
      targetTab: 'enquiries',
    });
  }
  if (newQuotesCount > 0) {
    headerAlerts.push({
      id: 'quote',
      title: `${newQuotesCount} new quotation request${newQuotesCount === 1 ? '' : 's'}`,
      detail: 'Open Quotations to prepare a proposal.',
      targetTab: 'quotes',
    });
  }
  if (unreadMessagesCount > 0) {
    headerAlerts.push({
      id: 'msg',
      title: `${unreadMessagesCount} unread client message${unreadMessagesCount === 1 ? '' : 's'}`,
      detail: 'Reply promptly from Messages.',
      targetTab: 'messages',
    });
  }
  if (overdueInvoicesCount > 0) {
    headerAlerts.push({
      id: 'inv',
      title: `${overdueInvoicesCount} overdue invoice${overdueInvoicesCount === 1 ? '' : 's'}`,
      detail: 'Review balances inside Invoices.',
      targetTab: 'invoices',
    });
  }
  const alertCount = newQuotesCount + newEnquiriesCount + unreadMessagesCount + overdueInvoicesCount;

  // Quick global search across accessible modules & already-loaded Firestore records (zero extra queries)
  const searchNeedle = globalSearch.trim().toLowerCase();
  const searchMatches: Array<{ id: string; label: string; meta: string; onSelect: () => void }> = [];
  if (searchNeedle.length >= 1) {
    for (const item of navItems) {
      if (item.label.toLowerCase().includes(searchNeedle)) {
        searchMatches.push({
          id: `mod:${item.id}`,
          label: item.label,
          meta: 'Module',
          onSelect: () => {
            setTab(item.id);
            setSearchOpen(false);
            setGlobalSearch('');
          },
        });
      }
    }
    if (canAccessModule('enquiries')) {
      for (const e of enquiries) {
        if (`${e.referenceId} ${e.fullName} ${e.email} ${e.subject}`.toLowerCase().includes(searchNeedle)) {
          searchMatches.push({
            id: `enq:${e.id}`,
            label: e.subject || e.fullName,
            meta: `Enquiry · ${e.fullName}`,
            onSelect: () => {
              setFocusedEnquiryId(e.id);
              setTab('enquiries');
              setSearchOpen(false);
              setGlobalSearch('');
            },
          });
          if (searchMatches.length >= 10) break;
        }
      }
    }
    if (canAccessModule('quotes') && searchMatches.length < 10) {
      for (const q of quotes) {
        if (`${q.referenceId} ${q.fullName} ${q.email} ${q.projectTitle || ''}`.toLowerCase().includes(searchNeedle)) {
          searchMatches.push({
            id: `quote:${q.id}`,
            label: `${q.referenceId} — ${q.fullName}`,
            meta: `Quotation · ${q.status}`,
            onSelect: () => {
              setEditingQuote(q);
              setTab('quotes');
              setSearchOpen(false);
              setGlobalSearch('');
            },
          });
          if (searchMatches.length >= 10) break;
        }
      }
    }
    if (canAccessModule('projects') && searchMatches.length < 10) {
      for (const p of projects) {
        if (`${p.projectRef} ${p.title} ${p.clientName}`.toLowerCase().includes(searchNeedle)) {
          searchMatches.push({
            id: `proj:${p.id}`,
            label: p.title,
            meta: `Project · ${p.clientName}`,
            onSelect: () => {
              setTab('projects');
              setSearchOpen(false);
              setGlobalSearch('');
            },
          });
          if (searchMatches.length >= 10) break;
        }
      }
    }
    if (canAccessModule('customers') && searchMatches.length < 10) {
      for (const c of clients) {
        if (`${c.fullName} ${c.businessName || ''} ${c.email}`.toLowerCase().includes(searchNeedle)) {
          searchMatches.push({
            id: `cli:${c.id}`,
            label: c.fullName,
            meta: `Customer · ${c.email}`,
            onSelect: () => {
              setTab('customers');
              setSearchOpen(false);
              setGlobalSearch('');
            },
          });
          if (searchMatches.length >= 10) break;
        }
      }
    }
  }

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const result = await publishSelectedStarterContent({
        includeSettings: true,
        includeServices: true,
        includePortfolio: true,
        includeFaqs: true,
        overwriteExisting: false,
        settingsDraft: settings || DEFAULT_SITE_SETTINGS,
        settingsExists,
        existingServiceIds: new Set(services.map((s) => s.id)),
        existingPortfolioIds: new Set(portfolio.map((p) => p.id)),
        existingFaqIds: new Set(faqs.map((f) => f.id)),
      });
      await handleReloadAll();
      const parts: string[] = [];
      if (result.settingsSaved) parts.push('settings');
      if (result.servicesWritten > 0) parts.push(`${result.servicesWritten} services`);
      if (result.portfolioWritten > 0) parts.push(`${result.portfolioWritten} portfolio previews`);
      if (result.faqsWritten > 0) parts.push(`${result.faqsWritten} FAQs`);
      notify(
        parts.length > 0
          ? `Published missing starter ${parts.join(', ')} live to Firestore.`
          : 'All starter content is already published live.',
      );
    } catch {
      notify('Could not publish starter content.');
    } finally {
      setSeeding(false);
    }
  };

  const renderSidebarNav = (onSelectItem?: () => void) => (
    <div className="space-y-5">
      {visibleNavGroups.map((group) => (
        <div key={group.label} className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-[#64748B] dark:text-[#7E96A8]">
            {group.label}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  onSelectItem?.();
                }}
                className={`w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'gd-admin-btn-primary font-semibold shadow-sm'
                    : 'text-[#334155] dark:text-[#AABBC7] font-medium hover:bg-[#EEF3F6] dark:hover:bg-[#16404A]/80 hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div className={`min-h-screen flex ${shellThemeClass}`}>
      {/* Fixed-Width Desktop Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[#DCE5EE] dark:border-[#16404A] gd-admin-sidebar sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className="flex items-center gap-2 min-w-0 cursor-pointer"
            aria-label="Genius Digital Admin Portal"
          >
            <BrandMark inverted={isDarkTheme} size="sm" />
          </button>
        </div>

        <nav
          aria-label="Admin portal modules"
          className="flex-1 overflow-y-auto px-3 py-4"
        >
          {renderSidebarNav()}
        </nav>

        <div className="p-3 border-t border-[#DCE5EE] dark:border-[#16404A] shrink-0">
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929]/70 text-xs font-medium text-[#334155] dark:text-[#AABBC7] hover:border-[#008975] dark:hover:border-[#00F6C5]/60 hover:text-[#008975] dark:hover:text-[#00F6C5] transition-colors cursor-pointer"
          >
            <span className="truncate">View Public Website</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] gd-admin-sidebar border-r border-[#DCE5EE] dark:border-[#16404A] flex flex-col h-full shadow-2xl">
            <div className="h-16 px-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between shrink-0">
              <BrandMark inverted={isDarkTheme} size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav
              aria-label="Admin portal modules"
              className="flex-1 overflow-y-auto px-3 py-4"
            >
              {renderSidebarNav(() => setMobileMenuOpen(false))}
            </nav>
            <div className="p-3 border-t border-[#DCE5EE] dark:border-[#16404A] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigatePublic('home');
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-xs font-medium text-[#334155] dark:text-[#AABBC7] cursor-pointer"
              >
                <span>View Public Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss menu backdrop"
            className="flex-1 bg-[#091929]/55 cursor-pointer"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Right Column: Top Navigation Bar + Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 gd-admin-surface border-b border-[#DCE5EE] dark:border-[#16404A] px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Hamburger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] cursor-pointer shrink-0"
              aria-label="Toggle admin sidebar"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-[#AABBC7] truncate">
                <span className="hidden sm:inline">Admin Portal</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">
                  {activeNavItem?.label || 'Overview'}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Quick Search */}
          <div ref={searchBoxRef} className="hidden md:block relative flex-1 max-w-md mx-2">
            <Search className="w-4 h-4 text-[#64748B] dark:text-[#7E96A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalSearch}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search modules, clients, quotes, projects..."
              aria-label="Search admin portal"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl gd-input"
            />
            {searchOpen && searchNeedle.length >= 1 && (
              <div className="absolute left-0 right-0 mt-2 gd-admin-card rounded-xl overflow-hidden shadow-xl z-40 max-h-80 overflow-y-auto">
                {searchMatches.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#475569] dark:text-[#AABBC7]">
                    No matching modules or records found.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                    {searchMatches.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={m.onSelect}
                          className="w-full px-4 py-2.5 text-left hover:bg-[#F4F7FA] dark:hover:bg-[#16404A]/60 transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                            {m.label}
                          </p>
                          <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] truncate">
                            {m.meta}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right: Toast + Theme Toggle + Notifications + Admin Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {toast && (
              <span className="hidden xl:inline-block text-xs font-medium text-[#007564] dark:text-[#00F6C5] bg-[#ECFDF8] dark:bg-[#091929] border border-[#008975]/30 dark:border-[#16404A] px-3 py-1.5 rounded-lg max-w-[220px] truncate">
                {toast}
              </span>
            )}

            <button
              type="button"
              onClick={toggleAdminTheme}
              title={isDarkTheme ? 'Switch to Light mode' : 'Switch to Dark mode'}
              aria-label={isDarkTheme ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#334155] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/60 transition-colors cursor-pointer"
            >
              {isDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div ref={notifBoxRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                title="Notifications"
                aria-label={`${alertCount} notifications`}
                aria-expanded={notifOpen}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#334155] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/60 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {alertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full gd-admin-btn-primary text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {alertCount > 99 ? '99+' : alertCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] gd-admin-card rounded-2xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                      Notifications
                    </p>
                    <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7] tabular-nums">
                      {alertCount} pending
                    </span>
                  </div>
                  {headerAlerts.length === 0 ? (
                    <p className="px-4 py-6 text-xs text-center text-[#64748B] dark:text-[#AABBC7]">
                      No pending alerts right now.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#DCE5EE] dark:divide-[#16404A] max-h-72 overflow-y-auto">
                      {headerAlerts.map((alert) => (
                        <li key={alert.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setTab(alert.targetTab);
                              setNotifOpen(false);
                            }}
                            className="w-full px-4 py-3 text-left hover:bg-[#F4F7FA] dark:hover:bg-[#16404A]/50 transition-colors cursor-pointer space-y-0.5"
                          >
                            <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                              {alert.title}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                              {alert.detail}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="px-4 py-2.5 border-t border-[#DCE5EE] dark:border-[#16404A]">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('overview');
                        setNotifOpen(false);
                      }}
                      className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                    >
                      Open Overview Alerts
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Administrator Profile Menu */}
            <div ref={profileBoxRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-expanded={profileOpen}
                aria-label="Administrator profile menu"
                className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-lg gd-admin-btn-primary text-[11px] font-bold flex items-center justify-center shrink-0">
                  {avatarInitials}
                </span>
                <span className="hidden sm:flex flex-col items-start leading-tight max-w-[130px]">
                  <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate w-full text-left">
                    {displayName}
                  </span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#AABBC7] truncate w-full text-left">
                    {normalizedRoleLabel}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#AABBC7] shrink-0 hidden sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 gd-admin-card rounded-2xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#DCE5EE] dark:border-[#16404A]">
                    <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] truncate">
                      {user.email}
                    </p>
                    <p className="text-[11px] text-[#008975] dark:text-[#00F6C5] font-medium mt-1">
                      {normalizedRoleLabel}
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {canAccessModule('settings') && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('settings');
                          setProfileOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#334155] dark:text-[#F4F7FA] hover:bg-[#F4F7FA] dark:hover:bg-[#16404A] cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5 text-[#64748B] dark:text-[#AABBC7]" />
                        Settings &amp; Roles
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleAdminTheme}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#334155] dark:text-[#F4F7FA] hover:bg-[#F4F7FA] dark:hover:bg-[#16404A] cursor-pointer"
                    >
                      {isDarkTheme ? (
                        <Sun className="w-3.5 h-3.5 text-[#00F6C5]" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-[#008975]" />
                      )}
                      {isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigatePublic('home');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#334155] dark:text-[#F4F7FA] hover:bg-[#F4F7FA] dark:hover:bg-[#16404A] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#64748B] dark:text-[#AABBC7]" />
                      Open Live Website
                    </button>
                  </div>
                  <div className="p-1.5 border-t border-[#DCE5EE] dark:border-[#16404A]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void handleSignOutAll();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Mobile Search Bar */}
          <div className="md:hidden relative">
            <Search className="w-4 h-4 text-[#64748B] dark:text-[#7E96A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search modules or records..."
              aria-label="Search admin portal"
              className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl gd-input"
            />
            {searchOpen && searchNeedle.length >= 1 && searchMatches.length > 0 && (
              <div className="mt-1.5 gd-admin-card rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <ul className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                  {searchMatches.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={m.onSelect}
                        className="w-full px-3.5 py-2.5 text-left cursor-pointer"
                      >
                        <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                          {m.label}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] truncate">
                          {m.meta}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {idleWarningSeconds !== null && (
            <div
              role="status"
              className="gd-admin-card border-[#008975]/50 dark:border-[#00F6C5]/60 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#091929] dark:text-[#F4F7FA]"
            >
              <span>
                Inactive session detected — you will be asked to sign in again in{' '}
                <strong className="text-[#008975] dark:text-[#00F6C5]">{idleWarningSeconds}s</strong>.
              </span>
              <button
                type="button"
                onClick={() => void touchSession()}
                className="px-3.5 py-1.5 rounded-lg gd-admin-btn-primary font-semibold cursor-pointer shrink-0"
              >
                Stay Signed In
              </button>
            </div>
          )}

          {toast && (
            <div className="xl:hidden text-xs font-medium text-[#007564] dark:text-[#00F6C5] bg-[#ECFDF8] dark:bg-[#0F2532] border border-[#008975]/30 dark:border-[#16404A] px-3.5 py-2.5 rounded-xl">
              {toast}
            </div>
          )}

          {(!settingsExists || services.length === 0) && !loading && tab !== 'starter' && (
            <div className="gd-admin-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#008975]/40 dark:border-[#00BFA5]/50">
              <div>
                <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Database starter content ready</p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
                  Add, manage, edit, or publish the approved starter settings, services, portfolio previews, and FAQs live.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('starter')}
                  className="px-4 py-2.5 text-sm font-semibold rounded-xl border border-[#008975]/50 dark:border-[#00F6C5]/60 bg-white dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:bg-[#ECFDF8] dark:hover:bg-[#00F6C5] dark:hover:text-[#091929] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Add, Manage &amp; Edit
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeed()}
                  className="px-4 py-2.5 text-sm font-semibold gd-admin-btn-primary rounded-xl whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {seeding ? 'Publishing...' : 'Publish Starter Content'}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="gd-admin-card rounded-2xl p-10 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
              Loading workspace records...
            </div>
          ) : !canAccessModule(tab) ? (
            <div role="alert" className="gd-admin-card border-amber-400/60 dark:border-amber-500/40 rounded-2xl p-6 text-sm text-[#091929] dark:text-[#F4F7FA] space-y-2">
              <h2 className="text-lg font-semibold text-amber-800 dark:text-amber-200">Access Restricted</h2>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Your current role does not have permission to view this module. Contact a Super Administrator if you need access.
              </p>
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <AdminOverviewPanel
                  clients={clients}
                  enquiries={enquiries}
                  quotes={quotes}
                  projects={projects}
                  services={services}
                  invoices={crossInvoices}
                  payments={crossPayments}
                  messages={crossMessages}
                  cyberRequests={cyberRequests}
                  auditLogs={auditLogs}
                  analyticsEvents={analyticsEvents}
                  liveVisitors={liveVisitors}
                  analyticsStorageMode={analyticsStorageMode}
                  publishedServicesCount={services.filter((s) => s.active && !s.archived).length}
                  unreadClientMessages={
                    crossMessages.filter((m) => m.message.sender === 'client' && !m.message.readByAdmin).length
                  }
                  currency={settings?.currency || 'KES'}
                  adminUid={user?.uid}
                  settingsExists={settingsExists}
                  seeding={seeding}
                  loadError={loadError}
                  refreshing={refreshing}
                  restrictedModules={[
                    'starter',
                    'services',
                    'media',
                    'customers',
                    'enquiries',
                    'quotes',
                    'projects',
                    'invoices',
                    'payments',
                    'messages',
                    'cyber',
                    'analytics',
                    'settings',
                  ].filter((mod) => !canAccessModule(mod as AdminTab))}
                  completeness={portalCompleteness}
                  onRefresh={() => loadData(true)}
                  onSeed={handleSeed}
                  onJumpTab={(next) => setTab(next as AdminTab)}
                  onOpenEnquiry={(enquiryId) => {
                    setEnquirySearch('');
                    setEnquiryStatusFilter('All');
                    setFocusedEnquiryId(enquiryId);
                    setTab('enquiries');
                  }}
                  onOpenQuote={(quote) => {
                    setQuoteSearch('');
                    setQuoteStatusFilter('All');
                    setShowNewQuoteBuilder(false);
                    setEditingQuote(quote);
                    setTab('quotes');
                  }}
                  onQuickAction={(action: OverviewQuickAction) => {
                    switch (action) {
                      case 'add-customer':
                        setCustomersOpenAdd(true);
                        setTab('customers');
                        break;
                      case 'view-enquiries':
                        setTab('enquiries');
                        break;
                      case 'create-quote':
                        setNewQuotePrefill(null);
                        setEditingQuote(null);
                        setShowNewQuoteBuilder(true);
                        setTab('quotes');
                        break;
                      case 'create-project':
                        setProjectsOpenCreate(true);
                        setTab('projects');
                        break;
                      case 'create-invoice':
                        setTab('invoices');
                        break;
                      case 'open-media':
                        setTab('media');
                        break;
                      case 'manage-services':
                        setTab('services');
                        break;
                    }
                  }}
                />
              )}

              {tab === 'starter' && (
                <AdminStarterContentPanel
                  settings={settings || DEFAULT_SITE_SETTINGS}
                  settingsExists={settingsExists}
                  services={services}
                  portfolio={portfolio}
                  pricingPackages={pricingPackages}
                  blogPosts={blogPosts}
                  faqs={faqs}
                  handoffs={handoffs}
                  mediaAssets={mediaAssets}
                  auditLogs={auditLogs}
                  adminUid={user?.uid}
                  onAssetsChanged={refreshMediaAssets}
                  onReload={handleReloadAll}
                  onNotify={notify}
                  onOpenMediaLibrary={() => setTab('media')}
                />
              )}

              {tab === 'customers' && (
                <AdminCustomersPanel
                  clients={clients}
                  enquiries={enquiries}
                  quotes={quotes}
                  projects={projects}
                  invoices={crossInvoices}
                  payments={crossPayments}
                  files={crossFiles}
                  messages={crossMessages}
                  auditLogs={auditLogs}
                  admins={admins}
                  settings={settings || DEFAULT_SITE_SETTINGS}
                  currentUserUid={user?.uid || ''}
                  currentUserName={currentMember?.displayName || user?.email || 'Admin'}
                  canManageCustomers={canAccessModule('customers')}
                  clientsHasMore={clientsHasMore}
                  loadingMoreClients={loadingMoreClients}
                  projectsComplete={portalCompleteness.projectsComplete}
                  invoicesComplete={portalCompleteness.invoicesComplete}
                  onLoadMoreClients={async () => {
                    if (!clientsNextCursor || loadingMoreClients) return;
                    setLoadingMoreClients(true);
                    try {
                      const nextPage = await fetchClientsPage({ cursor: clientsNextCursor });
                      if (nextPage.forbidden) {
                        notify('You do not have permission to load additional customer records.');
                        return;
                      }
                      setClients((prev) => mergeClientsDeduped(prev, nextPage.clients));
                      setClientsHasMore(nextPage.hasMore);
                      setClientsNextCursor(nextPage.nextCursor);
                      setPortalCompleteness((prev) => ({
                        ...prev,
                        clientsComplete: !nextPage.hasMore,
                      }));
                    } catch (err) {
                      notify(
                        err instanceof Error
                          ? err.message
                          : 'Could not load more customer records.',
                      );
                    } finally {
                      setLoadingMoreClients(false);
                    }
                  }}
                  initialOpenAdd={customersOpenAdd}
                  onClearInitialAdd={() => setCustomersOpenAdd(false)}
                  onReload={loadData}
                  onNotify={notify}
                  onProjectCreated={(projectRef, url) => {
                    setPortalInitialLink({ projectRef, url });
                    setTab('links');
                  }}
                />
              )}

              {tab === 'enquiries' && settings && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={enquirySearch}
                        onChange={(e) => setEnquirySearch(e.target.value)}
                        placeholder="Search enquiries..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                      />
                    </div>
                    <select
                      aria-label="Filter enquiries by status"
                      value={enquiryStatusFilter}
                      onChange={(e) => setEnquiryStatusFilter(e.target.value)}
                      className="px-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                    >
                      <option value="All">All statuses</option>
                      {ENQUIRY_PRIMARY_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                    {filteredEnquiries.length === 0 ? (
                      <p className="py-10 px-6 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
                        No matching contact enquiries found.
                      </p>
                    ) : (
                      filteredEnquiries.map((enq) => {
                        const matchedCustomer = findDuplicateClient(clients, {
                          email: enq.email,
                          phone: enq.phone,
                        })?.client;
                        const canManageCust = canAccessModule('customers');
                        return (
                          <EnquiryRowPanel
                            key={enq.id}
                            enquiry={enq}
                            admins={admins}
                            initialExpanded={focusedEnquiryId === enq.id}
                            onClearInitialExpand={() => {
                              if (focusedEnquiryId === enq.id) setFocusedEnquiryId(null);
                            }}
                            onReload={() => loadData(true)}
                            onNotify={notify}
                            matchedCustomer={matchedCustomer}
                            canManageCustomers={canManageCust}
                            onViewCustomer={
                              canManageCust ? () => setTab('customers') : undefined
                            }
                            onConvertToCustomer={
                              canManageCust
                                ? async () => {
                                    let lookupPool = clients;
                                    if (!portalCompleteness.clientsComplete) {
                                      const lookup = await fetchAllClientsForLookupDetailed();
                                      if (!lookup.isComplete && !lookup.forbidden) {
                                        notify(
                                          lookup.error ||
                                            'Could not verify all existing customers before converting this enquiry. Please retry.',
                                        );
                                        return;
                                      }
                                      if (!lookup.forbidden) lookupPool = lookup.clients;
                                    }
                                    const existing = findDuplicateClient(lookupPool, {
                                      email: enq.email,
                                      phone: enq.phone,
                                    })?.client;
                                    if (existing) {
                                      notify(
                                        `Customer already exists: ${existing.fullName} (${deriveDisplayCustomerCode(existing)}).`,
                                      );
                                      setTab('customers');
                                      return;
                                    }
                                    let auditWarning: string | undefined;
                                    const created = await createClientRecord({
                                      fullName: enq.fullName,
                                      email: enq.email,
                                      phone: enq.phone || undefined,
                                      notes: `Converted from website enquiry ${enq.referenceId}: ${enq.subject}`.slice(
                                        0,
                                        900,
                                      ),
                                      meta: {
                                        customerType: 'Individual',
                                        status: 'Active',
                                        source: 'Website',
                                        registeredDate: new Date().toISOString().slice(0, 10),
                                      },
                                      actorName:
                                        currentMember?.displayName || user?.email || 'Admin',
                                      onAuditWarning: (msg) => {
                                        auditWarning = msg;
                                      },
                                    });
                                    await addEnquiryHistoryEntry(
                                      enq.id,
                                      'note',
                                      `Converted enquiry to customer record ${deriveDisplayCustomerCode(created)}.`,
                                    ).catch(() => undefined);
                                    await loadData(true);
                                    notify(
                                      auditWarning ||
                                        `Registered customer ${created.fullName} (${deriveDisplayCustomerCode(created)}).`,
                                    );
                                  }
                                : undefined
                            }
                            onConvertToQuote={() => {
                              setNewQuotePrefill({
                                fullName: enq.fullName,
                                email: enq.email,
                                phone: enq.phone || '',
                                projectTitle: enq.subject,
                                description: enq.message,
                                sourceEnquiryId: enq.id,
                                sourceEnquiryRef: enq.referenceId,
                              });
                              setShowNewQuoteBuilder(true);
                              setTab('quotes');
                            }}
                          />
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {tab === 'quotes' && settings && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={quoteSearch}
                        onChange={(e) => setQuoteSearch(e.target.value)}
                        placeholder="Search ref, name, email, or project..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        aria-label="Filter quotations by status"
                        value={quoteStatusFilter}
                        onChange={(e) => setQuoteStatusFilter(e.target.value)}
                        className="px-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                      >
                        <option value="All">All statuses</option>
                        {QUOTE_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setNewQuotePrefill(null);
                          setShowNewQuoteBuilder(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        New Quotation
                      </button>
                    </div>
                  </div>

                  {showNewQuoteBuilder && (
                    <NewQuoteBuilderPanel
                      services={services}
                      pricingPackages={pricingPackages}
                      settings={settings}
                      prefill={newQuotePrefill}
                      onClose={() => {
                        setShowNewQuoteBuilder(false);
                        setNewQuotePrefill(null);
                      }}
                      onCreated={async (refId) => {
                        if (newQuotePrefill?.sourceEnquiryId && newQuotePrefill.sourceEnquiryRef) {
                          await updateEnquiryRecord(
                            newQuotePrefill.sourceEnquiryId,
                            newQuotePrefill.sourceEnquiryRef,
                            'Converted',
                            `Converted to quotation ${refId}`,
                          );
                        }
                        setShowNewQuoteBuilder(false);
                        setNewQuotePrefill(null);
                        await loadData();
                        notify(`Created quotation ${refId}.`);
                      }}
                    />
                  )}

                  {editingQuote && (
                    <QuoteEditorPanel
                      quote={editingQuote}
                      services={services}
                      pricingPackages={pricingPackages}
                      settings={settings}
                      onClose={() => setEditingQuote(null)}
                      onSaved={async () => {
                        setEditingQuote(null);
                        await loadData(true);
                        notify(`Updated quotation ${editingQuote.referenceId}.`);
                      }}
                      onCreatePortal={async () => {
                        try {
                          const res = await convertQuoteToPortalProject(
                            editingQuote,
                            clients,
                            portalCompleteness.clientsComplete,
                          );
                          setEditingQuote(null);
                          setPortalInitialLink({
                            projectRef: res.project.projectRef,
                            url: res.accessUrl,
                          });
                          await loadData(true);
                          setTab('projects');
                          notify(`Created Project ${res.project.projectRef} from ${editingQuote.referenceId}.`);
                        } catch (err) {
                          const permMsg = formatCustomerCreationPermissionError(
                            err,
                            'quotation conversion',
                          );
                          notify(
                            permMsg ||
                              (err instanceof Error
                                ? err.message
                                : 'Could not create client portal project from this quotation.'),
                          );
                        }
                      }}
                    />
                  )}

                  <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                            <th className="py-3 px-4">Reference</th>
                            <th className="py-3 px-4">Customer</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Total (KES)</th>
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                          {filteredQuotes.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 px-4 text-center text-[#475569] dark:text-[#AABBC7]">
                                No matching quotation requests found.
                              </td>
                            </tr>
                          ) : (
                            filteredQuotes.map((q) => (
                              <tr key={q.id} className="hover:bg-[#E7F1F3]/50 dark:hover:bg-[#16404A]/50">
                                <td className="py-3 px-4 font-mono text-xs text-[#091929] dark:text-[#F4F7FA] whitespace-nowrap">
                                  {q.referenceId}
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{q.fullName}</p>
                                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{q.email}</p>
                                </td>
                                <td className="py-3 px-4 text-xs font-medium text-[#091929] dark:text-[#F4F7FA] whitespace-nowrap">
                                  {q.status}
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums whitespace-nowrap">
                                  {formatKes(q.totalKes)}
                                </td>
                                <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                                  {formatDate(q.createdAt)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                                  <button
                                    type="button"
                                    onClick={() => setEditingQuote(q)}
                                    className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                                  >
                                    Review
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadQuotationPdf(q, settings)}
                                    className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] hover:underline cursor-pointer"
                                  >
                                    PDF
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'projects' && settings && (
                <AdminPortalPanel
                  settings={settings}
                  onNotify={notify}
                  initialClients={clients}
                  initialProjects={projects}
                  clientsComplete={portalCompleteness.clientsComplete}
                  projectsComplete={portalCompleteness.projectsComplete}
                  projectsHasMore={projectsHasMore}
                  loadingMoreProjects={loadingMoreProjects}
                  onLoadMoreProjects={async () => {
                    if (!projectsNextCursor || loadingMoreProjects) return;
                    setLoadingMoreProjects(true);
                    try {
                      const nextPage = await fetchProjectsPage({ cursor: projectsNextCursor });
                      if (nextPage.forbidden) {
                        notify('You do not have permission to load additional project records.');
                        return;
                      }
                      setProjects((prev) => mergeRecordsDeduped(prev, nextPage.projects));
                      setProjectsHasMore(nextPage.hasMore);
                      setProjectsNextCursor(nextPage.nextCursor);
                      setPortalCompleteness((prev) => ({
                        ...prev,
                        projectsComplete: !nextPage.hasMore,
                      }));
                    } catch (err) {
                      notify(
                        err instanceof Error
                          ? err.message
                          : 'Could not load more project records.',
                      );
                    } finally {
                      setLoadingMoreProjects(false);
                    }
                  }}
                  onReloadPortal={() => loadData(true)}
                  initialIssuedLink={portalInitialLink}
                  onClearInitialLink={() => setPortalInitialLink(null)}
                  initialOpenCreate={projectsOpenCreate}
                  onClearInitialCreate={() => setProjectsOpenCreate(false)}
                />
              )}

              {tab === 'links' && (
                <AdminLinksPanel
                  projects={projects}
                  freshLinks={freshLinks}
                  onFreshLink={(projectId, url) => setFreshLinks((prev) => ({ ...prev, [projectId]: url }))}
                  onReload={loadData}
                  onNotify={notify}
                />
              )}

              {tab === 'invoices' && settings && (
                <AdminInvoicesPanel
                  invoices={crossInvoices}
                  payments={crossPayments}
                  settings={settings}
                  onReload={loadData}
                  onNotify={notify}
                  onOpenProject={() => setTab('projects')}
                />
              )}

              {tab === 'payments' && (
                <AdminPaymentsPanel
                  invoices={crossInvoices}
                  payments={crossPayments}
                  onReload={loadData}
                  onNotify={notify}
                />
              )}

              {tab === 'homepage' && canAccessModule('homepage') && (
                settings ? (
                  <AdminHomepageCmsModule
                    settings={settings}
                    mediaAssets={mediaAssets}
                    services={services}
                    portfolio={portfolio}
                    blogPosts={blogPosts}
                    onReload={handleReloadAll}
                    onAssetsChanged={refreshMediaAssets}
                  />
                ) : (
                  <div role="alert" className="gd-admin-card border-amber-400/60 dark:border-amber-500/40 rounded-2xl p-6 text-sm text-[#091929] dark:text-[#F4F7FA] space-y-2">
                    <h2 className="text-lg font-semibold text-amber-800 dark:text-amber-200">Homepage CMS unavailable</h2>
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                      Website settings could not be loaded. Refresh the dashboard to retry loading Homepage CMS.
                    </p>
                  </div>
                )
              )}

              {tab === 'media' && (
                <AdminMediaLibraryModule
                  assets={mediaAssets}
                  mediaBlobConfigured={mediaBlobConfigured}
                  services={services}
                  portfolio={portfolio}
                  blogPosts={blogPosts}
                  settings={settings}
                  onReload={refreshMediaAssets}
                  onNotify={notify}
                />
              )}

              {tab === 'pricing' && settings && (
                <AdminPricingPackagesModule
                  settings={settings}
                  packages={pricingPackages}
                  services={services}
                  mediaAssets={mediaAssets}
                  quotes={quotes}
                  invoices={crossInvoices}
                  actorEmail={user?.email || adminUsername || 'admin'}
                  onReload={handleReloadAll}
                  onAssetsChanged={refreshMediaAssets}
                  onNotify={notify}
                />
              )}

              {tab === 'blog' && (
                <AdminBlogPanel
                  posts={blogPosts}
                  mediaAssets={mediaAssets}
                  onReload={handleReloadAll}
                  onAssetsChanged={refreshMediaAssets}
                />
              )}

              {tab === 'services' && (
                <AdminServicesModule
                  services={services}
                  mediaAssets={mediaAssets}
                  quotes={quotes}
                  projects={projects}
                  initialCategory={servicesInitialCategory}
                  onClearInitialCategory={() => setServicesInitialCategory(null)}
                  onAssetsChanged={refreshMediaAssets}
                  onCategoriesUpdated={onCatalogUpdated}
                  onReload={handleReloadAll}
                  onNotify={notify}
                />
              )}

              {tab === 'portfolio' && (
                <AdminPortfolioModule
                  portfolio={portfolio}
                  services={services}
                  mediaAssets={mediaAssets}
                  actorEmail={user?.email || adminUsername || undefined}
                  onAssetsChanged={refreshMediaAssets}
                  onReload={handleReloadAll}
                  onNotify={notify}
                />
              )}

              {tab === 'files' && (
                <AdminFilesPanel
                  files={crossFiles}
                  onReload={loadData}
                  onNotify={notify}
                  onOpenProject={() => setTab('projects')}
                />
              )}

              {tab === 'messages' && (
                <AdminMessagesPanel
                  messages={crossMessages}
                  handoffs={handoffs}
                  onReload={loadData}
                  onNotify={notify}
                />
              )}

              {tab === 'cyber' && !canAccessModule('cyber') && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-6 text-sm text-amber-900 dark:text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Cyber Services Access</p>
                  <p className="text-xs text-amber-800 dark:text-amber-200/90">
                    Your current role does not have the cyberServices permission required to manage defensive cybersecurity offerings or client requests. Contact an active Super Administrator to request access.
                  </p>
                </div>
              )}

              {tab === 'cyber' && canAccessModule('cyber') && settings && (
                <AdminCyberServicesModule
                  settings={settings}
                  clients={clients}
                  clientsComplete={portalCompleteness.clientsComplete}
                  projects={projects}
                  admins={admins}
                  auditLogs={auditLogs}
                  mediaAssets={mediaAssets}
                  legacyCyberRequests={cyberRequests}
                  onReloadDashboard={loadData}
                  onReloadAll={handleReloadAll}
                  onNotify={notify}
                  onEditLegacyCyberServices={() => {
                    setServicesInitialCategory('Online Cyber and Government Services');
                    setTab('services');
                  }}
                />
              )}

              {tab === 'analytics' && (
                <AdminAnalyticsPanel
                  clients={clients}
                  enquiries={enquiries}
                  quotes={quotes}
                  projects={projects}
                  invoices={crossInvoices}
                  payments={crossPayments}
                  cyberRequests={cyberRequests}
                  analyticsEvents={analyticsEvents}
                  liveVisitors={liveVisitors}
                  analyticsStorageMode={analyticsStorageMode}
                  emailConfigured={analyticsEmailConfigured}
                  notificationRecipients={analyticsNotificationRecipients}
                />
              )}

              {tab === 'content' && !canAccessModule('content') && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-6 text-sm text-amber-900 dark:text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Website Info Access</p>
                  <p className="text-xs text-amber-800 dark:text-amber-200/90">
                    Your current role does not have the websiteInfo permission required to manage company profile, About Us content, team profiles, or public documents. Contact an active Super Administrator to request access.
                  </p>
                </div>
              )}

              {tab === 'content' && canAccessModule('content') && settings && (
                <AdminWebsiteInfoModule
                  settings={settings}
                  mediaAssets={mediaAssets}
                  admins={admins}
                  canEditGlobalSettings={canAccessModule('settings')}
                  onReloadAll={handleReloadAll}
                  onNotify={notify}
                  onJumpServices={() => setTab('services')}
                  onJumpSettings={() => setTab('settings')}
                />
              )}

              {tab === 'settings' && !canAccessModule('settings') && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-6 text-sm text-amber-900 dark:text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Settings Access</p>
                  <p className="text-xs text-amber-800 dark:text-amber-200/90">
                    Your current role does not have permission to view or modify website settings and admin roles. Contact an active Super Administrator to request access.
                  </p>
                </div>
              )}

              {tab === 'settings' && canAccessModule('settings') && settings && (
                <AdminSettingsRolesModule
                  settings={settings}
                  mediaAssets={mediaAssets}
                  admins={admins}
                  auditLogs={auditLogs}
                  faqs={faqs}
                  handoffs={handoffs}
                  isSuperAdmin={isSuperAdmin}
                  isPermanentOwner={isOwner}
                  currentUserUid={user?.uid}
                  currentUserEmail={user?.email || undefined}
                  currentUserVerified={Boolean(user?.emailVerified)}
                  emailConfigured={emailConfigured}
                  onReloadAll={handleReloadAll}
                  onReloadDashboard={() => loadData(true)}
                  onReloadMedia={refreshMediaAssets}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function NewQuoteBuilderPanel({
  services,
  pricingPackages,
  settings,
  prefill,
  onClose,
  onCreated,
}: {
  services: ServiceItem[];
  pricingPackages: PricingPackageRecord[];
  settings: SiteSettings;
  prefill: {
    fullName: string;
    email: string;
    phone: string;
    projectTitle: string;
    description: string;
  } | null;
  onClose: () => void;
  onCreated: (refId: string) => Promise<void>;
}) {
  const [fullName, setFullName] = useState(prefill?.fullName || '');
  const [email, setEmail] = useState(prefill?.email || '');
  const [phone, setPhone] = useState(prefill?.phone || '+254 ');
  const [projectTitle, setProjectTitle] = useState(prefill?.projectTitle || '');
  const [description, setDescription] = useState(prefill?.description || '');
  const [selectedIds, setSelectedIds] = useState<string[]>(services[0] ? [services[0].id] : []);
  const [packageLines, setPackageLines] = useState<SelectedServiceLine[]>([]);
  const [addPackageId, setAddPackageId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const serviceLines: SelectedServiceLine[] = selectedIds
    .map((id) => services.find((s) => s.id === id))
    .filter((s): s is ServiceItem => Boolean(s))
    .map((s) => ({
      serviceId: s.id,
      title: s.title,
      unitLabel: s.unitLabel,
      unitPriceKes: s.startingPriceKes,
      quantity: 1,
      lineAmountKes: s.startingPriceKes,
    }));

  const lines: SelectedServiceLine[] = [...packageLines, ...serviceLines].slice(0, 12);
  const totals = computeQuoteTotals(lines, settings.taxRatePct);

  const handleAddPackageSnapshot = () => {
    const pkg = pricingPackages.find((p) => p.id === addPackageId);
    if (!pkg || lines.length >= 12) return;
    setPackageLines((prev) => [...prev, buildQuoteLineFromPackage(pkg, 1)]);
    if (!projectTitle.trim()) setProjectTitle(pkg.name);
    if (!description.trim() && (pkg.shortDescription || pkg.description)) {
      setDescription((pkg.shortDescription || pkg.description).slice(0, 400));
    }
    setAddPackageId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!lines.length) {
      setFormError('Select at least one service.');
      return;
    }
    if (fullName.trim().length < 2 || phone.trim().length < 6 || description.trim().length < 10) {
      setFormError('Enter a customer name, phone number (min 6 chars), and scope description (min 10 chars).');
      return;
    }
    setSaving(true);
    try {
      const refId = makeReferenceId('GD');
      await createAdminQuoteRecord({
        referenceId: refId,
        fullName,
        email,
        phone,
        projectTitle,
        description,
        preferredContact: 'WhatsApp',
        selectedServices: lines,
        ...totals,
        validityDays: settings.quoteValidityDays,
        privacyAccepted: true,
        status: 'Quote Prepared',
      });
      await onCreated(refId);
    } catch {
      setFormError('Could not save quotation. Check customer email, phone, and scope details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Create New Quotation</h3>
        <button type="button" onClick={onClose} className="text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer">Close</button>
      </div>
      {formError && (
        <div role="alert" className="bg-red-50 dark:bg-red-950/60 border border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-lg p-3">
          {formError}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input type="text" required placeholder="Customer name *" value={fullName} onChange={(e) => setFullName(e.target.value)} className="px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg" />
        <input type="email" required placeholder="Customer email *" value={email} onChange={(e) => setEmail(e.target.value)} className="px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg" />
        <input type="tel" required placeholder="Phone *" value={phone} onChange={(e) => setPhone(e.target.value)} className="px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg" />
        <input type="text" placeholder="Project title" value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className="px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg" />
      </div>
      <textarea rows={2} required minLength={10} placeholder="Scope description *" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg" />
      <div className="space-y-2">
        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Optional: Add snapshot from Pricing Package</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={addPackageId}
            onChange={(e) => setAddPackageId(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            <option value="">Select a pricing package snapshot…</option>
            {pricingPackages
              .filter((p) => getEffectivePricingStatus(p) !== 'archived')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatPackagePriceDisplay(p, true)} ({p.category})
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={!addPackageId || lines.length >= 12}
            onClick={handleAddPackageSnapshot}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] disabled:opacity-40 cursor-pointer"
          >
            + Add Package Snapshot
          </button>
        </div>
        {packageLines.length > 0 && (
          <div className="space-y-1.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#008975]/30 dark:border-[#00F6C5]/30 rounded-lg p-2.5">
            <p className="text-[11px] text-[#008975] dark:text-[#00F6C5]">Added package snapshots (isolated from future package edits):</p>
            {packageLines.map((pl, idx) => (
              <div key={`${pl.serviceId}-${idx}`} className="flex items-center justify-between gap-2 text-xs text-[#091929] dark:text-[#F4F7FA]">
                <span className="truncate">
                  {pl.title} <span className="text-[#475569] dark:text-[#AABBC7]">({pl.unitLabel})</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums">{formatKes(pl.unitPriceKes)}</span>
                  <button
                    type="button"
                    onClick={() => setPackageLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                    title="Remove package snapshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Select services (up to 12 total line items)</p>
        <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg p-3">
          {services.map((s) => {
            const checked = selectedIds.includes(s.id);
            return (
              <label key={s.id} className="flex items-center justify-between gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                <span className="flex items-center gap-2 truncate">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked && lines.length < 12) setSelectedIds([...selectedIds, s.id]);
                      if (!e.target.checked) setSelectedIds(selectedIds.filter((x) => x !== s.id));
                    }}
                    className="accent-[#00F6C5]"
                  />
                  <span className="truncate">{s.title}</span>
                </span>
                <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums shrink-0">{formatKes(s.startingPriceKes)}</span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">Total: {formatKes(totals.totalKes)}</p>
        <button type="submit" disabled={saving || lines.length === 0} className="px-5 py-2 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer">
          {saving ? 'Creating...' : 'Create Quotation'}
        </button>
      </div>
    </form>
  );
}

function EnquiryRowPanel({
  enquiry,
  admins,
  initialExpanded,
  onClearInitialExpand,
  onReload,
  onNotify,
  onConvertToQuote,
  matchedCustomer,
  canManageCustomers,
  onViewCustomer,
  onConvertToCustomer,
}: {
  enquiry: EnquiryRecord;
  admins: AdminMemberRecord[];
  initialExpanded?: boolean;
  onClearInitialExpand?: () => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onConvertToQuote: () => void;
  matchedCustomer?: ClientRecord | null;
  canManageCustomers?: boolean;
  onViewCustomer?: () => void;
  onConvertToCustomer?: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(Boolean(initialExpanded));
  const [notes, setNotes] = useState(enquiry.adminNotes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [convertingCustomer, setConvertingCustomer] = useState(false);
  const [history, setHistory] = useState<EnquiryHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyKind, setHistoryKind] = useState<EnquiryHistoryKind>('note');
  const [historyBody, setHistoryBody] = useState('');
  const [addingHistory, setAddingHistory] = useState(false);

  const staffOptions = useMemo(() => {
    const list: Array<{ uid: string; name: string }> = [{ uid: 'owner', name: 'Owner (Genius Digital)' }];
    for (const a of admins) {
      if (!list.some((x) => x.uid === a.uid)) {
        list.push({ uid: a.uid, name: a.displayName || a.email });
      }
    }
    return list;
  }, [admins]);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const items = await fetchEnquiryHistory(enquiry.id);
      setHistory(items);
    } catch {
      onNotify('Could not load communication history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (initialExpanded) {
      setExpanded(true);
      void loadHistory();
      onClearInitialExpand?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialExpanded]);

  const toggleExpand = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && history.length === 0) {
      void loadHistory();
    }
  };

  const handleStatusChange = async (nextStatus: EnquiryStatus) => {
    await updateEnquiryRecord(enquiry.id, enquiry.referenceId, nextStatus, notes, {
      assignedToUid: enquiry.assignedToUid || '',
      assignedToName: enquiry.assignedToName || '',
    });
    await addEnquiryHistoryEntry(enquiry.id, 'status', `Changed status from "${enquiry.status}" to "${nextStatus}".`).catch(() => undefined);
    await onReload();
    if (expanded) await loadHistory();
    onNotify(`Updated enquiry ${enquiry.referenceId} to ${nextStatus}.`);
  };

  const handleAssign = async (uid: string) => {
    const match = staffOptions.find((s) => s.uid === uid);
    await updateEnquiryRecord(enquiry.id, enquiry.referenceId, enquiry.status, notes, {
      assignedToUid: uid,
      assignedToName: match ? match.name : '',
    });
    await addEnquiryHistoryEntry(
      enquiry.id,
      'assignment',
      match ? `Assigned enquiry to ${match.name}.` : 'Cleared staff assignment.',
    ).catch(() => undefined);
    await onReload();
    if (expanded) await loadHistory();
    onNotify(match ? `Assigned ${enquiry.referenceId} to ${match.name}.` : `Unassigned ${enquiry.referenceId}.`);
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await updateEnquiryRecord(enquiry.id, enquiry.referenceId, enquiry.status, notes, {
        assignedToUid: enquiry.assignedToUid || '',
        assignedToName: enquiry.assignedToName || '',
      });
      await onReload();
      onNotify(`Saved internal notes for ${enquiry.referenceId}.`);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyBody.trim()) return;
    setAddingHistory(true);
    try {
      const entry = await addEnquiryHistoryEntry(enquiry.id, historyKind, historyBody.trim());
      setHistory((prev) => [entry, ...prev]);
      setHistoryBody('');
      onNotify('Added communication history entry.');
    } finally {
      setAddingHistory(false);
    }
  };

  return (
    <div className="p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <p className="text-xs font-mono text-[#008975] dark:text-[#00F6C5]">
            {enquiry.referenceId} · {formatDate(enquiry.createdAt)}
            {enquiry.assignedToName ? ` · Assigned: ${enquiry.assignedToName}` : ''}
          </p>
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] mt-0.5">{enquiry.subject}</h3>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
            {enquiry.fullName} · {enquiry.email}
            {enquiry.phone ? ` · ${enquiry.phone}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Assign staff"
            value={enquiry.assignedToUid || ''}
            onChange={(e) => void handleAssign(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            <option value="">Unassigned</option>
            {staffOptions.map((s) => (
              <option key={s.uid} value={s.uid}>{s.name}</option>
            ))}
          </select>
          <select
            aria-label="Enquiry status"
            value={enquiry.status}
            onChange={(e) => void handleStatusChange(e.target.value as EnquiryStatus)}
            className="px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            {ENQUIRY_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">{enquiry.message}</p>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={onConvertToQuote}
            className="px-3 py-1.5 rounded-lg bg-[#008975]/15 dark:bg-[#00F6C5]/15 border border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5] font-semibold cursor-pointer"
          >
            Convert to Quotation
          </button>
          {canManageCustomers && matchedCustomer && onViewCustomer && (
            <button
              type="button"
              onClick={onViewCustomer}
              className="px-3 py-1.5 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] font-semibold cursor-pointer"
            >
              View Customer ({deriveDisplayCustomerCode(matchedCustomer)})
            </button>
          )}
          {canManageCustomers && !matchedCustomer && onConvertToCustomer && (
            <button
              type="button"
              disabled={convertingCustomer}
              onClick={async () => {
                setConvertingCustomer(true);
                try {
                  await onConvertToCustomer();
                } catch (err) {
                  const permMsg = formatCustomerCreationPermissionError(err, 'enquiry conversion');
                  onNotify(
                    permMsg ||
                      (err instanceof Error
                        ? `Could not register customer: ${err.message}`
                        : 'Could not register customer.'),
                  );
                } finally {
                  setConvertingCustomer(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] font-semibold cursor-pointer disabled:opacity-60"
            >
              {convertingCustomer ? 'Converting...' : 'Convert to Customer'}
            </button>
          )}
          <a
            href={buildMailtoUrl(enquiry.email, `Re: ${enquiry.subject} (${enquiry.referenceId})`, '')}
            className="font-medium text-[#008975] dark:text-[#00F6C5] underline underline-offset-2"
          >
            Reply via Email
          </a>
          {enquiry.phone && (
            <a
              href={buildWhatsAppUrl(
                enquiry.phone,
                `Hello ${enquiry.fullName}, regarding your Genius Digital enquiry ${enquiry.referenceId}.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#091929] dark:text-[#F4F7FA] underline underline-offset-2"
            >
              WhatsApp
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={toggleExpand}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Hide Notes & History' : 'Notes & History'}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] block">Internal Notes</label>
            <textarea
              rows={3}
              maxLength={1200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Private notes visible only to admins…"
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            <button
              type="button"
              disabled={savingNotes}
              onClick={() => void handleSaveNotes()}
              className="px-3.5 py-1.5 text-xs gd-btn-secondary cursor-pointer disabled:opacity-50"
            >
              {savingNotes ? 'Saving…' : 'Save Internal Notes'}
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Communication History</p>
            <form onSubmit={handleAddHistory} className="flex flex-col sm:flex-row gap-2">
              <select
                value={historyKind}
                onChange={(e) => setHistoryKind(e.target.value as EnquiryHistoryKind)}
                className="px-2.5 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {ENQUIRY_HISTORY_KINDS.map((k) => (
                  <option key={k} value={k}>{k.charAt(0).toUpperCase() + k.slice(1)}</option>
                ))}
              </select>
              <input
                type="text"
                maxLength={1500}
                value={historyBody}
                onChange={(e) => setHistoryBody(e.target.value)}
                placeholder="Log a call, email, WhatsApp, or note…"
                className="flex-1 px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
              <button
                type="submit"
                disabled={addingHistory || !historyBody.trim()}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#00F6C5] text-[#091929] cursor-pointer disabled:opacity-50"
              >
                Add
              </button>
            </form>
            {historyLoading ? (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Loading history…</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No communication entries logged yet.</p>
            ) : (
              <ul className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {history.map((entry) => (
                  <li key={entry.id} className="rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="uppercase font-semibold text-[#008975] dark:text-[#00F6C5]">{entry.kind}</span>
                      <span className="text-[#475569] dark:text-[#AABBC7]">{formatDateTime(entry.createdAt)}</span>
                    </div>
                    <p className="text-[#091929] dark:text-[#F4F7FA]">{entry.body}</p>
                    <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">{entry.actorName}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function QuoteEditorPanel({
  quote,
  services,
  pricingPackages,
  settings,
  onClose,
  onSaved,
  onCreatePortal,
}: {
  quote: QuoteRecord;
  services: ServiceItem[];
  pricingPackages: PricingPackageRecord[];
  settings: SiteSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onCreatePortal: () => Promise<void>;
}) {
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [adminNotes, setAdminNotes] = useState(quote.adminNotes || '');
  const [discountKes, setDiscountKes] = useState(quote.discountKes || 0);
  const [discountLabel, setDiscountLabel] = useState(quote.discountLabel || '');
  const [clientDecisionNote, setClientDecisionNote] = useState(quote.clientDecisionNote || '');
  const [sentAt, setSentAt] = useState(quote.sentAt || '');
  const [taxRatePct, setTaxRatePct] = useState(quote.taxRatePct);
  const [validityDays, setValidityDays] = useState(quote.validityDays);
  const [lines, setLines] = useState<SelectedServiceLine[]>(quote.selectedServices);
  const [addServiceId, setAddServiceId] = useState('');
  const [addPackageId, setAddPackageId] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingPortal, setCreatingPortal] = useState(false);

  const totals = computeQuoteTotals(lines, taxRatePct, discountKes);

  const updateLine = (idx: number, field: 'unitPriceKes' | 'quantity', val: number) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const unit = field === 'unitPriceKes' ? Math.max(0, Math.round(val)) : l.unitPriceKes;
        const qty = field === 'quantity' ? Math.max(1, Math.min(50, Math.round(val))) : l.quantity;
        return { ...l, unitPriceKes: unit, quantity: qty, lineAmountKes: unit * qty };
      }),
    );
  };

  const handleAddLine = () => {
    const svc = services.find((s) => s.id === addServiceId);
    if (!svc || lines.length >= 12) return;
    setLines((prev) => [
      ...prev,
      {
        serviceId: svc.id,
        title: svc.title,
        unitLabel: svc.unitLabel,
        unitPriceKes: Math.round(svc.startingPriceKes),
        quantity: 1,
        lineAmountKes: Math.round(svc.startingPriceKes),
      },
    ]);
    setAddServiceId('');
  };

  const handleAddPackageLine = () => {
    const pkg = pricingPackages.find((p) => p.id === addPackageId);
    if (!pkg || lines.length >= 12) return;
    setLines((prev) => [...prev, buildQuoteLineFromPackage(pkg, 1)]);
    setAddPackageId('');
  };

  const handleSave = async (overrideStatus?: QuoteStatus, overrideSentAt?: string) => {
    setSaving(true);
    try {
      await updateQuoteRecord(quote.id, quote.referenceId, {
        status: overrideStatus || status,
        adminNotes,
        selectedServices: lines,
        subtotalKes: totals.subtotalKes,
        discountKes: totals.discountKes,
        discountLabel,
        taxRatePct: totals.taxRatePct,
        taxAmountKes: totals.taxAmountKes,
        totalKes: totals.totalKes,
        validityDays,
        sentAt: overrideSentAt || sentAt || undefined,
        clientDecisionNote,
      });
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  const shareMessage = `Hello ${quote.fullName}, please find your updated Genius Digital quotation ${quote.referenceId} (${status}). Estimated total: ${formatKes(totals.totalKes)}.`;

  return (
    <div className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
        <div>
          <p className="text-xs font-mono text-[#008975] dark:text-[#00F6C5]">
            {quote.referenceId}
            {sentAt ? ` · Sent ${formatDate(sentAt)}` : ''}
          </p>
          <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA] mt-0.5">
            {quote.projectTitle || 'Quotation Request'} — {quote.fullName}
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
            {quote.organisation ? `${quote.organisation} · ` : ''}
            {quote.email} · {quote.phone} · Preferred: {quote.preferredContact}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadQuotationPdf(
              {
                ...quote,
                status,
                selectedServices: lines,
                ...totals,
                discountLabel,
                validityDays,
              },
              settings,
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download A4 PDF
        </button>
      </div>

      <div className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed bg-[#F4F7FA] dark:bg-[#091929] rounded-lg p-4">
        <p className="font-medium text-[#091929] dark:text-[#F4F7FA] text-xs mb-1">Client Brief</p>
        <p>{quote.description}</p>
        {quote.estimatedBudget && (
          <p className="text-xs mt-2">Client budget note: {quote.estimatedBudget}</p>
        )}
        {quote.referenceLink && (
          <p className="text-xs mt-1 break-all">Reference: {quote.referenceLink}</p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="overflow-x-auto border border-[#DCE5EE] dark:border-[#16404A] rounded-lg">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#F4F7FA]/80 dark:bg-[#091929]/80 border-b border-[#DCE5EE] dark:border-[#16404A] font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-2.5 px-3">Service</th>
                <th className="py-2.5 px-3 w-20 text-right">Qty</th>
                <th className="py-2.5 px-3 w-32 text-right">Unit (KES)</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {lines.map((line, idx) => (
                <tr key={`${line.serviceId}-${idx}`}>
                  <td className="py-2.5 px-3 font-medium text-[#091929] dark:text-[#F4F7FA]">{line.title}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, 'quantity', Number(e.target.value) || 1)}
                      className="w-16 px-2 py-1 text-right bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded tabular-nums"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={line.unitPriceKes}
                      onChange={(e) => updateLine(idx, 'unitPriceKes', Number(e.target.value) || 0)}
                      className="w-28 px-2 py-1 text-right bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded tabular-nums"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                    {formatKes(line.lineAmountKes)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#475569] dark:text-[#AABBC7] hover:text-red-300 disabled:opacity-30 cursor-pointer"
                      title="Remove line item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {lines.length < 12 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={addServiceId}
                onChange={(e) => setAddServiceId(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="">+ Add a service line item…</option>
                {services
                  .filter((s) => !s.archived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({formatKes(s.startingPriceKes)})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!addServiceId}
                onClick={handleAddLine}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                Add Item
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={addPackageId}
                onChange={(e) => setAddPackageId(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="">+ Add a pricing package snapshot…</option>
                {pricingPackages
                  .filter((p) => getEffectivePricingStatus(p) !== 'archived')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatPackagePriceDisplay(p, true)}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!addPackageId}
                onClick={handleAddPackageLine}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                Add Package
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Workflow Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as QuoteStatus)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            {QUOTE_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Discount (KES)</span>
          <input
            type="number"
            min={0}
            max={totals.subtotalKes}
            step={100}
            value={discountKes}
            onChange={(e) => setDiscountKes(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Discount Label</span>
          <input
            type="text"
            maxLength={120}
            value={discountLabel}
            onChange={(e) => setDiscountLabel(e.target.value)}
            placeholder="e.g. Launch Offer"
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tax Rate (%)</span>
          <input
            type="number"
            min={0}
            max={35}
            step={0.5}
            value={taxRatePct}
            onChange={(e) => setTaxRatePct(Number(e.target.value) || 0)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Validity (days)</span>
          <input
            type="number"
            min={1}
            max={180}
            value={validityDays}
            onChange={(e) => setValidityDays(Number(e.target.value) || 30)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Internal admin notes</span>
          <textarea
            rows={2}
            maxLength={2000}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client acceptance / rejection note</span>
          <textarea
            rows={2}
            maxLength={800}
            value={clientDecisionNote}
            onChange={(e) => setClientDecisionNote(e.target.value)}
            placeholder="Record reason for acceptance, negotiation, or decline…"
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
      </div>

      {/* Quick Acceptance / Rejection / Sent Tracking */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#DCE5EE]/70 dark:border-[#16404A]/70 text-xs">
        <span className="text-[#475569] dark:text-[#AABBC7] mr-1">Quick track:</span>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            const now = new Date().toISOString();
            setStatus('Sent to Customer');
            setSentAt(now);
            void handleSave('Sent to Customer', now);
          }}
          className="px-2.5 py-1 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
        >
          Mark Sent
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setStatus('Accepted');
            void handleSave('Accepted');
          }}
          className="px-2.5 py-1 rounded-lg border border-[#00BFA5]/60 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
        >
          Record Accepted
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setStatus('Declined');
            void handleSave('Declined');
          }}
          className="px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 hover:border-red-400 cursor-pointer"
        >
          Record Declined
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <div className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums space-y-0.5">
          <p className="text-xs font-normal text-[#475569] dark:text-[#AABBC7]">
            Subtotal: {formatKes(totals.subtotalKes)}
            {totals.discountKes > 0 ? ` · Discount: -${formatKes(totals.discountKes)}` : ''}
            {` · Tax: ${formatKes(totals.taxAmountKes)}`}
          </p>
          <p className="text-[#008975] dark:text-[#00F6C5]">Total: {formatKes(totals.totalKes)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={buildWhatsAppUrl(quote.phone, shareMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 text-xs font-medium text-[#091929] dark:text-[#F4F7FA] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
          >
            Send via WhatsApp
          </a>
          <a
            href={buildMailtoUrl(quote.email, `Genius Digital Quotation ${quote.referenceId}`, shareMessage)}
            className="px-3.5 py-2 text-xs font-medium text-[#091929] dark:text-[#F4F7FA] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
          >
            Email Client
          </a>
          <button
            type="button"
            disabled={creatingPortal}
            onClick={async () => {
              setCreatingPortal(true);
              try {
                await onCreatePortal();
              } finally {
                setCreatingPortal(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-medium text-[#008975] dark:text-[#00F6C5] bg-[#00F6C5]/12 border border-[#008975]/35 dark:border-[#00F6C5]/35 hover:bg-[#00F6C5]/20 rounded-lg cursor-pointer disabled:opacity-60"
          >
            {creatingPortal ? 'Creating Portal...' : 'Open Client Portal'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-4 py-2 text-xs text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Quotation'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
