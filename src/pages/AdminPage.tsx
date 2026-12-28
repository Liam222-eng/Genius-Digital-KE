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
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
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
import { auth, googleProvider, isPermanentOwnerAccount, OWNER_EMAILS } from '../lib/firebase';
import {
  addEnquiryHistoryEntry,
  checkIsCurrentUserAdmin,
  createAdminQuoteRecord,
  fetchAdminDashboardData,
  fetchEnquiryHistory,
  publishSelectedStarterContent,
  saveSiteSettings,
  updateEnquiryRecord,
  updateQuoteRecord,
} from '../lib/repository';
import { fetchAnalyticsEvents } from '../lib/analytics';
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
  fetchAdminPortalOverview,
  fetchCrossProjectAdminAggregates,
} from '../lib/portalRepository';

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
  const [authError, setAuthError] = useState('');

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
  const [projects, setProjects] = useState<PortalProjectRecord[]>([]);
  const [crossInvoices, setCrossInvoices] = useState<CrossProjectInvoiceItem[]>([]);
  const [crossPayments, setCrossPayments] = useState<CrossProjectPaymentItem[]>([]);
  const [crossFiles, setCrossFiles] = useState<CrossProjectFileItem[]>([]);
  const [crossMessages, setCrossMessages] = useState<CrossProjectMessageItem[]>([]);
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEventRecord[]>([]);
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
        setAdminUsername(typeof data.username === 'string' ? data.username : null);
      } else {
        serverExpiresAtRef.current = null;
        setIdleWarningSeconds(null);
        setSessionAuthenticated(false);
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
      setAdminUsername(null);
    } finally {
      setSessionChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  // Silent media refresh: updates mediaAssets without setting global loading=true,
  // preventing active Service/Portfolio/Blog/Homepage edit forms from unmounting mid-upload.
  const refreshMediaAssets = useCallback(async () => {
    try {
      const cmsData = await fetchAllCmsAdminData();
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
      const [data, portalOverview, cmsData, events] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminPortalOverview(),
        fetchAllCmsAdminData(),
        fetchAnalyticsEvents(365),
      ]);
      setSettingsExists(data.settingsExists);
      setSettings(data.settings);
      setServices(data.services);
      setPortfolio(data.portfolio);
      setFaqs(data.faqs);
      setMediaAssets(cmsData.mediaAssets);
      setPricingPackages(cmsData.pricingPackages);
      setBlogPosts(cmsData.blogPosts);
      setQuotes(data.quotes);
      setEnquiries(data.enquiries);
      setCyberRequests(data.cyberRequests);
      setHandoffs(data.handoffs);
      setAuditLogs(data.auditLogs);
      setAdmins(data.admins);
      setClients(portalOverview.clients);
      setProjects(portalOverview.projects);
      setAnalyticsEvents(events);
      const aggs = await fetchCrossProjectAdminAggregates(portalOverview.projects);
      setCrossInvoices(aggs.invoices);
      setCrossPayments(aggs.payments);
      setCrossFiles(aggs.files);
      setCrossMessages(aggs.messages);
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
        const ok = await checkIsCurrentUserAdmin();
        setIsAdmin(ok);
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (sessionAuthenticated && user && isAdmin) {
      void loadData();
    }
  }, [sessionAuthenticated, user, isAdmin, loadData]);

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
      setAdminUsername(null);
      setIsAdmin(false);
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
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.',
      );
    }
  };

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
    if (!user.email) return undefined;
    const targetEmail = user.email.toLowerCase();
    return admins.find(
      (m) => typeof m.email === 'string' && m.email.toLowerCase() === targetEmail,
    );
  }, [admins, user]);
  const isSuperAdmin = isEffectiveSuperAdmin({
    emailVerified: Boolean(user?.emailVerified),
    isOwnerEmail: isOwner,
    member: currentMember,
  });

  const fullyAuthenticated = Boolean(sessionAuthenticated && user && user.emailVerified && isAdmin);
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

  if (!sessionChecked || serverMode === 'loading' || !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#091929] px-5 text-sm text-[#AABBC7]">
        Checking admin session...
      </div>
    );
  }

  // Step 1: Username & Password gate (verified strictly on server via HttpOnly session cookie)
  if (!sessionAuthenticated) {
    if (serverMode === 'env-missing' || serverMode === 'unreachable') {
      const isEnvMissing = serverMode === 'env-missing';
      return (
        <div className="max-w-lg mx-auto px-5 py-20">
          <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 space-y-5 text-center">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#00F6C5]">Genius Digital</p>
              <h1 className="text-2xl font-semibold text-[#F4F7FA]">
                {isEnvMissing
                  ? 'Admin Environment Variables Needed'
                  : 'Authentication Server Unreachable'}
              </h1>
              <p className="text-sm text-[#AABBC7] leading-relaxed">
                {isEnvMissing
                  ? 'The admin login backend is live, but ADMIN_USERNAME and ADMIN_PASSWORD are not configured yet. Add them in Vercel Project Settings → Environment Variables (or your host secrets), then redeploy.'
                  : 'Could not reach the /api authentication backend. If you deployed on Vercel via GitHub, push the latest serverless API files (api/index.js, server/api.mjs, vercel.json) so Vercel can build and serve /api routes.'}
              </p>
            </div>
            <div className="bg-[#091929] border border-[#16404A] rounded-lg p-4 text-left text-xs text-[#AABBC7] space-y-1.5">
              <p className="font-semibold text-[#F4F7FA]">Quick deployment checklist:</p>
              {isEnvMissing ? (
                <>
                  <p>1. Open Vercel → Project Settings → Environment Variables.</p>
                  <p>2. Add ADMIN_USERNAME, ADMIN_PASSWORD, and GEMINI_API_KEY.</p>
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
              className="w-full py-3 px-4 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg transition-colors cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        </div>
      );
    }

    const isSetup = serverMode === 'setup-required';
    return (
      <div className="min-h-screen flex flex-col gd-admin-shell">
        <header className="border-b border-[#00F6C5]/14 gd-admin-surface px-6 h-16 flex items-center justify-between">
          <BrandMark inverted size="sm" />
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="text-xs font-medium text-[#CBD5E1] hover:text-[#00F6C5] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Return to website
          </button>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-14">
          <div className="w-full max-w-md gd-glass-card p-8 space-y-6">
            <div className="space-y-2 text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#00F6C5]">Administrator Access</p>
              <h1 className="text-2xl font-bold text-[#F4F7FA]">
                {isSetup ? 'Set Up Admin Login' : 'Admin Portal Sign In'}
              </h1>
              <p className="text-sm text-[#AABBC7] leading-relaxed">
                {isSetup
                  ? 'Choose your admin username and password for this preview session. For permanent production login, set ADMIN_USERNAME and ADMIN_PASSWORD in your environment variables.'
                  : 'Enter your administrator credentials to manage Genius Digital.'}
              </p>
            </div>

            {idleNotice && !loginError && (
              <div
                role="status"
                className="bg-[#091929] border border-[#00BFA5]/60 text-[#00F6C5] text-xs rounded-lg p-3"
              >
                {idleNotice}
              </div>
            )}

            {loginError && (
              <div
                role="alert"
                className="bg-[#091929] border border-[#00F6C5]/60 text-[#F4F7FA] text-xs rounded-lg p-3"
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
                <span className="text-xs font-medium text-[#F4F7FA]">Username</span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#F4F7FA]">Password</span>
                <input
                  type="password"
                  required
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>

              {isSetup && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#F4F7FA]">Confirm password</span>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={loginConfirmPassword}
                    onChange={(e) => setLoginConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={loginSubmitting}
                className="w-full py-3 px-4 text-sm font-semibold text-[#091929] bg-[#00F6C5] hover:bg-[#00BFA5] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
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

            <p className="text-[11px] text-[#AABBC7] text-center leading-relaxed border-t border-[#16404A] pt-4">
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
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen gd-admin-shell flex items-center justify-center px-5 py-20">
        <div className="max-w-lg w-full gd-glass-card p-8 space-y-6 text-center">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#00F6C5]">
              Signed in as {adminUsername || 'Admin'}
            </p>
            <h1 className="text-2xl font-semibold text-[#F4F7FA]">
              Connect Google Account for Database Access
            </h1>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Your database rules protect customer quotations, enquiries, and chatbot follow-ups behind verified Google authentication. Connect an authorised administrator account (<strong className="text-[#F4F7FA]">{OWNER_EMAILS.join(' or ')}</strong>) to load and manage live records.
            </p>
          </div>
          {user && !isAdmin && (
            <div className="bg-red-950/60 border border-red-500/40 text-red-200 text-xs rounded-lg p-3 text-left">
              The account <strong>{user.email}</strong> is not authorised to read protected admin records.
            </div>
          )}
          {idleWarningSeconds !== null && (
            <div
              role="status"
              className="bg-[#091929] border border-[#00F6C5]/60 text-[#F4F7FA] text-xs rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left"
            >
              <span>
                Signing out in <strong>{idleWarningSeconds}s</strong> due to inactivity.
              </span>
              <button
                type="button"
                onClick={() => void touchSession()}
                className="px-3 py-1.5 rounded-md bg-[#00F6C5] text-[#091929] font-semibold cursor-pointer shrink-0"
              >
                Stay Signed In
              </button>
            </div>
          )}
          {authError && (
            <div className="bg-red-950/60 border border-red-500/40 text-red-200 text-xs rounded-lg p-3 text-left">
              {authError}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => void handleSignInGoogle()}
              className="flex-1 py-3 px-4 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg transition-colors cursor-pointer"
            >
              {user && !isAdmin ? 'Switch Google Account' : 'Connect Google Account'}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOutAll()}
              className="py-3 px-4 text-sm font-medium text-[#F4F7FA] bg-transparent border border-[#16404A] hover:border-[#00F6C5]/55 hover:text-[#00F6C5] rounded-lg transition-colors cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allNavItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'starter', label: 'Starter Content', icon: Database },
    { id: 'homepage', label: 'Homepage CMS', icon: Home },
    { id: 'services', label: 'Services', icon: Layers },
    { id: 'media', label: 'Media Library', icon: ImageIcon },
    { id: 'portfolio', label: 'Portfolio', icon: FolderOpen },
    { id: 'pricing', label: 'Pricing Packages', icon: Tag },
    { id: 'blog', label: 'Blog', icon: BookOpen },
    { id: 'content', label: 'Website Info', icon: Globe },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'enquiries', label: 'Enquiries', icon: Inbox },
    { id: 'quotes', label: 'Quotations', icon: FileText },
    { id: 'projects', label: 'Projects', icon: Briefcase },
    { id: 'links', label: 'Client Access Links', icon: Link2 },
    { id: 'invoices', label: 'Invoices', icon: Receipt },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'cyber', label: 'Cyber Services', icon: ShieldCheck },
    { id: 'files', label: 'Files & Deliverables', icon: Download },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings & Roles', icon: Settings },
  ];
  const navItems = allNavItems.filter((item) => canAccessModule(item.id));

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

  return (
    <div className="min-h-screen flex flex-col gd-admin-shell">
      {/* Standalone Admin Portal Header */}
      <header className="sticky top-0 z-30 h-16 gd-admin-surface border-b border-[#00F6C5]/14 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#16404A] bg-[#091929] text-[#F4F7FA] cursor-pointer"
            aria-label="Toggle admin sidebar"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <BrandMark inverted size="sm" />
          <span className="hidden sm:inline-block h-5 w-px bg-[#16404A]" />
          <span className="hidden sm:inline-block text-xs font-semibold uppercase tracking-widest text-[#00F6C5]">
            Admin Portal
          </span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {toast && (
            <span className="hidden md:inline-block text-xs font-medium text-[#00F6C5] bg-[#091929] border border-[#16404A] px-3 py-1.5 rounded-lg max-w-xs truncate">
              {toast}
            </span>
          )}
          <span className="hidden md:inline-block text-xs text-[#AABBC7] truncate max-w-[200px]">
            {adminUsername ? `${adminUsername} · ` : ''}{user.email}
          </span>
          {(() => {
            const alertCount =
              quotes.filter((q) => q.status === 'New').length +
              enquiries.filter((e) => e.status === 'New').length +
              crossMessages.filter((m) => m.message.sender === 'client' && !m.message.readByAdmin).length +
              crossInvoices.filter((i) => i.invoice.paymentStatus === 'Overdue').length;
            return (
              <button
                type="button"
                onClick={() => setTab('overview')}
                title="View notifications on Overview"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#16404A] bg-[#091929] text-[#AABBC7] hover:text-[#00F6C5] hover:border-[#00F6C5]/60 cursor-pointer"
                aria-label={`${alertCount} notifications`}
              >
                <Bell className="w-4 h-4" />
                {alertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00F6C5] text-[#091929] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {alertCount > 99 ? '99+' : alertCount}
                  </span>
                )}
              </button>
            );
          })()}
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#AABBC7] border border-[#16404A] bg-[#091929] hover:text-[#00F6C5] rounded-lg cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Live Site
          </button>
          <button
            type="button"
            onClick={() => void handleSignOutAll()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F4F7FA] border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:text-[#00F6C5] rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[#00F6C5]/12 gd-admin-surface p-3 space-y-1 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                    : 'text-[#AABBC7] font-medium hover:bg-[#16404A] hover:text-[#F4F7FA]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex">
            <div className="w-64 gd-glass-panel !rounded-none !border-y-0 !border-l-0 p-3 space-y-1 overflow-y-auto h-full">
              <div className="flex items-center justify-between px-2 pb-2 mb-2 border-b border-[#16404A]">
                <span className="text-xs font-semibold uppercase tracking-widest text-[#00F6C5]">Menu</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-[#AABBC7] hover:text-[#F4F7FA] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-[13px] cursor-pointer ${
                      active
                        ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                        : 'text-[#AABBC7] font-medium hover:bg-[#16404A] hover:text-[#F4F7FA]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {idleWarningSeconds !== null && (
            <div
              role="status"
              className="bg-[#0F2532] border border-[#00F6C5]/60 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#F4F7FA]"
            >
              <span>
                Inactive session detected — you will be asked to sign in again in{' '}
                <strong className="text-[#00F6C5]">{idleWarningSeconds}s</strong>.
              </span>
              <button
                type="button"
                onClick={() => void touchSession()}
                className="px-3.5 py-1.5 rounded-lg bg-[#00F6C5] hover:bg-[#00BFA5] text-[#091929] font-semibold cursor-pointer shrink-0"
              >
                Stay Signed In
              </button>
            </div>
          )}

          {toast && (
            <div className="md:hidden text-xs font-medium text-[#00F6C5] bg-[#0F2532] border border-[#16404A] px-3.5 py-2.5 rounded-lg">
              {toast}
            </div>
          )}

          {(!settingsExists || services.length === 0) && !loading && tab !== 'starter' && (
            <div className="bg-[#0F2532] border border-[#00BFA5]/50 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#F4F7FA]">Database starter content ready</p>
                <p className="text-xs text-[#AABBC7] mt-0.5">
                  Add, manage, edit, or publish the approved starter settings, services, portfolio previews, and FAQs live.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('starter')}
                  className="px-4 py-2.5 text-sm font-semibold rounded-lg border border-[#00F6C5]/60 bg-[#091929] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Add, Manage &amp; Edit
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeed()}
                  className="px-4 py-2.5 text-sm font-semibold text-[#091929] bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {seeding ? 'Publishing...' : 'Publish Starter Content'}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="bg-[#0F2532] border border-[#16404A] rounded-xl p-10 text-center text-sm text-[#AABBC7]">
              Loading workspace records...
            </div>
          ) : !canAccessModule(tab) ? (
            <div role="alert" className="bg-[#0F2532] border border-amber-500/40 rounded-xl p-6 text-sm text-[#F4F7FA] space-y-2">
              <h2 className="text-lg font-semibold text-amber-200">Access Restricted</h2>
              <p className="text-xs text-[#AABBC7]">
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
                  files={crossFiles}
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
                      <Search className="w-4 h-4 text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={enquirySearch}
                        onChange={(e) => setEnquirySearch(e.target.value)}
                        placeholder="Search enquiries..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[#0F2532] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                      />
                    </div>
                    <select
                      aria-label="Filter enquiries by status"
                      value={enquiryStatusFilter}
                      onChange={(e) => setEnquiryStatusFilter(e.target.value)}
                      className="px-3 py-2 text-sm bg-[#0F2532] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                    >
                      <option value="All">All statuses</option>
                      {ENQUIRY_PRIMARY_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl divide-y divide-[#16404A]">
                    {filteredEnquiries.length === 0 ? (
                      <p className="py-10 px-6 text-center text-sm text-[#AABBC7]">
                        No matching contact enquiries found.
                      </p>
                    ) : (
                      filteredEnquiries.map((enq) => (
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
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'quotes' && settings && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-4 h-4 text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={quoteSearch}
                        onChange={(e) => setQuoteSearch(e.target.value)}
                        placeholder="Search ref, name, email, or project..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[#0F2532] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        aria-label="Filter quotations by status"
                        value={quoteStatusFilter}
                        onChange={(e) => setQuoteStatusFilter(e.target.value)}
                        className="px-3 py-2 text-sm bg-[#0F2532] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
                        const res = await convertQuoteToPortalProject(editingQuote);
                        setEditingQuote(null);
                        setPortalInitialLink({
                          projectRef: res.project.projectRef,
                          url: res.accessUrl,
                        });
                        await loadData(true);
                        setTab('projects');
                        notify(`Created Project ${res.project.projectRef} from ${editingQuote.referenceId}.`);
                      }}
                    />
                  )}

                  <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead>
                          <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                            <th className="py-3 px-4">Reference</th>
                            <th className="py-3 px-4">Customer</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Total (KES)</th>
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#16404A]">
                          {filteredQuotes.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 px-4 text-center text-[#AABBC7]">
                                No matching quotation requests found.
                              </td>
                            </tr>
                          ) : (
                            filteredQuotes.map((q) => (
                              <tr key={q.id} className="hover:bg-[#16404A]/50">
                                <td className="py-3 px-4 font-mono text-xs text-[#F4F7FA] whitespace-nowrap">
                                  {q.referenceId}
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-medium text-[#F4F7FA]">{q.fullName}</p>
                                  <p className="text-xs text-[#AABBC7]">{q.email}</p>
                                </td>
                                <td className="py-3 px-4 text-xs font-medium text-[#F4F7FA] whitespace-nowrap">
                                  {q.status}
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-[#F4F7FA] tabular-nums whitespace-nowrap">
                                  {formatKes(q.totalKes)}
                                </td>
                                <td className="py-3 px-4 text-xs text-[#AABBC7] whitespace-nowrap">
                                  {formatDate(q.createdAt)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                                  <button
                                    type="button"
                                    onClick={() => setEditingQuote(q)}
                                    className="text-xs font-medium text-[#00F6C5] cursor-pointer"
                                  >
                                    Review
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadQuotationPdf(q, settings)}
                                    className="text-xs font-medium text-[#F4F7FA] hover:underline cursor-pointer"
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

              {tab === 'homepage' && settings && (
                <AdminHomepageCmsModule
                  settings={settings}
                  mediaAssets={mediaAssets}
                  services={services}
                  portfolio={portfolio}
                  blogPosts={blogPosts}
                  onReload={handleReloadAll}
                  onAssetsChanged={refreshMediaAssets}
                />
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
                  className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-6 text-sm text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Cyber Services Access</p>
                  <p className="text-xs text-amber-200/90">
                    Your current role does not have the cyberServices permission required to manage defensive cybersecurity offerings or client requests. Contact an active Super Administrator to request access.
                  </p>
                </div>
              )}

              {tab === 'cyber' && canAccessModule('cyber') && settings && (
                <AdminCyberServicesModule
                  settings={settings}
                  clients={clients}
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
                />
              )}

              {tab === 'content' && !canAccessModule('content') && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-6 text-sm text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Website Info Access</p>
                  <p className="text-xs text-amber-200/90">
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
                  className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-6 text-sm text-amber-100 space-y-1.5"
                >
                  <p className="font-semibold">Restricted Settings Access</p>
                  <p className="text-xs text-amber-200/90">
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
    <form onSubmit={handleSubmit} className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[#F4F7FA]">Create New Quotation</h3>
        <button type="button" onClick={onClose} className="text-xs text-[#AABBC7] cursor-pointer">Close</button>
      </div>
      {formError && (
        <div role="alert" className="bg-red-950/60 border border-red-500/40 text-red-200 text-xs rounded-lg p-3">
          {formError}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input type="text" required placeholder="Customer name *" value={fullName} onChange={(e) => setFullName(e.target.value)} className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg" />
        <input type="email" required placeholder="Customer email *" value={email} onChange={(e) => setEmail(e.target.value)} className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg" />
        <input type="tel" required placeholder="Phone *" value={phone} onChange={(e) => setPhone(e.target.value)} className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg" />
        <input type="text" placeholder="Project title" value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg" />
      </div>
      <textarea rows={2} required minLength={10} placeholder="Scope description *" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg" />
      <div className="space-y-2">
        <p className="text-xs text-[#AABBC7]">Optional: Add snapshot from Pricing Package</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={addPackageId}
            onChange={(e) => setAddPackageId(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-[#00F6C5]/40 bg-[#091929] text-[#00F6C5] hover:border-[#00F6C5] disabled:opacity-40 cursor-pointer"
          >
            + Add Package Snapshot
          </button>
        </div>
        {packageLines.length > 0 && (
          <div className="space-y-1.5 bg-[#091929] border border-[#00F6C5]/30 rounded-lg p-2.5">
            <p className="text-[11px] text-[#00F6C5]">Added package snapshots (isolated from future package edits):</p>
            {packageLines.map((pl, idx) => (
              <div key={`${pl.serviceId}-${idx}`} className="flex items-center justify-between gap-2 text-xs text-[#F4F7FA]">
                <span className="truncate">
                  {pl.title} <span className="text-[#AABBC7]">({pl.unitLabel})</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[#00BFA5] tabular-nums">{formatKes(pl.unitPriceKes)}</span>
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
        <p className="text-xs text-[#AABBC7]">Select services (up to 12 total line items)</p>
        <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-[#091929] border border-[#16404A] rounded-lg p-3">
          {services.map((s) => {
            const checked = selectedIds.includes(s.id);
            return (
              <label key={s.id} className="flex items-center justify-between gap-2 text-xs text-[#F4F7FA] cursor-pointer">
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
                <span className="text-[#00BFA5] tabular-nums shrink-0">{formatKes(s.startingPriceKes)}</span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#16404A]">
        <p className="text-sm font-semibold text-[#F4F7FA] tabular-nums">Total: {formatKes(totals.totalKes)}</p>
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
}: {
  enquiry: EnquiryRecord;
  admins: AdminMemberRecord[];
  initialExpanded?: boolean;
  onClearInitialExpand?: () => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onConvertToQuote: () => void;
}) {
  const [expanded, setExpanded] = useState(Boolean(initialExpanded));
  const [notes, setNotes] = useState(enquiry.adminNotes || '');
  const [savingNotes, setSavingNotes] = useState(false);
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
          <p className="text-xs font-mono text-[#00F6C5]">
            {enquiry.referenceId} · {formatDate(enquiry.createdAt)}
            {enquiry.assignedToName ? ` · Assigned: ${enquiry.assignedToName}` : ''}
          </p>
          <h3 className="text-base font-semibold text-[#F4F7FA] mt-0.5">{enquiry.subject}</h3>
          <p className="text-xs text-[#AABBC7]">
            {enquiry.fullName} · {enquiry.email}
            {enquiry.phone ? ` · ${enquiry.phone}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Assign staff"
            value={enquiry.assignedToUid || ''}
            onChange={(e) => void handleAssign(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
            className="px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          >
            {ENQUIRY_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-sm text-[#AABBC7] leading-relaxed">{enquiry.message}</p>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={onConvertToQuote}
            className="px-3 py-1.5 rounded-lg bg-[#00F6C5]/15 border border-[#00F6C5]/40 text-[#00F6C5] font-semibold cursor-pointer"
          >
            Convert to Quotation
          </button>
          <a
            href={buildMailtoUrl(enquiry.email, `Re: ${enquiry.subject} (${enquiry.referenceId})`, '')}
            className="font-medium text-[#00F6C5] underline underline-offset-2"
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
              className="font-medium text-[#F4F7FA] underline underline-offset-2"
            >
              WhatsApp
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={toggleExpand}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Hide Notes & History' : 'Notes & History'}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 pt-4 border-t border-[#16404A] grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#F4F7FA] block">Internal Notes</label>
            <textarea
              rows={3}
              maxLength={1200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Private notes visible only to admins…"
              className="w-full px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
            <p className="text-xs font-semibold text-[#F4F7FA]">Communication History</p>
            <form onSubmit={handleAddHistory} className="flex flex-col sm:flex-row gap-2">
              <select
                value={historyKind}
                onChange={(e) => setHistoryKind(e.target.value as EnquiryHistoryKind)}
                className="px-2.5 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
                className="flex-1 px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
              <p className="text-xs text-[#AABBC7]">Loading history…</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-[#AABBC7]">No communication entries logged yet.</p>
            ) : (
              <ul className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {history.map((entry) => (
                  <li key={entry.id} className="rounded-lg bg-[#091929] border border-[#16404A] p-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="uppercase font-semibold text-[#00F6C5]">{entry.kind}</span>
                      <span className="text-[#AABBC7]">{formatDateTime(entry.createdAt)}</span>
                    </div>
                    <p className="text-[#F4F7FA]">{entry.body}</p>
                    <p className="text-[10px] text-[#AABBC7]">{entry.actorName}</p>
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
    <div className="bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#16404A] pb-4">
        <div>
          <p className="text-xs font-mono text-[#00F6C5]">
            {quote.referenceId}
            {sentAt ? ` · Sent ${formatDate(sentAt)}` : ''}
          </p>
          <h3 className="text-lg font-semibold text-[#F4F7FA] mt-0.5">
            {quote.projectTitle || 'Quotation Request'} — {quote.fullName}
          </h3>
          <p className="text-xs text-[#AABBC7]">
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

      <div className="text-sm text-[#AABBC7] leading-relaxed bg-[#091929] rounded-lg p-4">
        <p className="font-medium text-[#F4F7FA] text-xs mb-1">Client Brief</p>
        <p>{quote.description}</p>
        {quote.estimatedBudget && (
          <p className="text-xs mt-2">Client budget note: {quote.estimatedBudget}</p>
        )}
        {quote.referenceLink && (
          <p className="text-xs mt-1 break-all">Reference: {quote.referenceLink}</p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="overflow-x-auto border border-[#16404A] rounded-lg">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#091929]/80 border-b border-[#16404A] font-semibold text-[#F4F7FA]">
                <th className="py-2.5 px-3">Service</th>
                <th className="py-2.5 px-3 w-20 text-right">Qty</th>
                <th className="py-2.5 px-3 w-32 text-right">Unit (KES)</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {lines.map((line, idx) => (
                <tr key={`${line.serviceId}-${idx}`}>
                  <td className="py-2.5 px-3 font-medium text-[#F4F7FA]">{line.title}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, 'quantity', Number(e.target.value) || 1)}
                      className="w-16 px-2 py-1 text-right bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded tabular-nums"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={line.unitPriceKes}
                      onChange={(e) => updateLine(idx, 'unitPriceKes', Number(e.target.value) || 0)}
                      className="w-28 px-2 py-1 text-right bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded tabular-nums"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-[#F4F7FA] tabular-nums">
                    {formatKes(line.lineAmountKes)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#AABBC7] hover:text-red-300 disabled:opacity-30 cursor-pointer"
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
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#16404A] bg-[#091929] text-[#00F6C5] hover:border-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                Add Item
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={addPackageId}
                onChange={(e) => setAddPackageId(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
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
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#00F6C5]/40 bg-[#091929] text-[#00F6C5] hover:border-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                Add Package
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Workflow Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as QuoteStatus)}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          >
            {QUOTE_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Discount (KES)</span>
          <input
            type="number"
            min={0}
            max={totals.subtotalKes}
            step={100}
            value={discountKes}
            onChange={(e) => setDiscountKes(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Discount Label</span>
          <input
            type="text"
            maxLength={120}
            value={discountLabel}
            onChange={(e) => setDiscountLabel(e.target.value)}
            placeholder="e.g. Launch Offer"
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Tax Rate (%)</span>
          <input
            type="number"
            min={0}
            max={35}
            step={0.5}
            value={taxRatePct}
            onChange={(e) => setTaxRatePct(Number(e.target.value) || 0)}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Validity (days)</span>
          <input
            type="number"
            min={1}
            max={180}
            value={validityDays}
            onChange={(e) => setValidityDays(Number(e.target.value) || 30)}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Internal admin notes</span>
          <textarea
            rows={2}
            maxLength={2000}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Client acceptance / rejection note</span>
          <textarea
            rows={2}
            maxLength={800}
            value={clientDecisionNote}
            onChange={(e) => setClientDecisionNote(e.target.value)}
            placeholder="Record reason for acceptance, negotiation, or decline…"
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
      </div>

      {/* Quick Acceptance / Rejection / Sent Tracking */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#16404A]/70 text-xs">
        <span className="text-[#AABBC7] mr-1">Quick track:</span>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            const now = new Date().toISOString();
            setStatus('Sent to Customer');
            setSentAt(now);
            void handleSave('Sent to Customer', now);
          }}
          className="px-2.5 py-1 rounded-lg border border-[#16404A] bg-[#091929] text-[#F4F7FA] hover:border-[#00F6C5] cursor-pointer"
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
          className="px-2.5 py-1 rounded-lg border border-[#00BFA5]/60 bg-[#00F6C5]/10 text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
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
          className="px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-950/30 text-red-200 hover:border-red-400 cursor-pointer"
        >
          Record Declined
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#16404A]">
        <div className="text-sm font-semibold text-[#F4F7FA] tabular-nums space-y-0.5">
          <p className="text-xs font-normal text-[#AABBC7]">
            Subtotal: {formatKes(totals.subtotalKes)}
            {totals.discountKes > 0 ? ` · Discount: -${formatKes(totals.discountKes)}` : ''}
            {` · Tax: ${formatKes(totals.taxAmountKes)}`}
          </p>
          <p className="text-[#00F6C5]">Total: {formatKes(totals.totalKes)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={buildWhatsAppUrl(quote.phone, shareMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 text-xs font-medium text-[#F4F7FA] bg-[#091929] border border-[#16404A] rounded-lg"
          >
            Send via WhatsApp
          </a>
          <a
            href={buildMailtoUrl(quote.email, `Genius Digital Quotation ${quote.referenceId}`, shareMessage)}
            className="px-3.5 py-2 text-xs font-medium text-[#F4F7FA] border border-[#16404A] rounded-lg"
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
            className="px-3.5 py-2 text-xs font-medium text-[#00F6C5] bg-[#00F6C5]/12 border border-[#00F6C5]/35 hover:bg-[#00F6C5]/20 rounded-lg cursor-pointer disabled:opacity-60"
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
            className="px-3 py-2 text-xs text-[#AABBC7] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
