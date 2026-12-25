import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Briefcase,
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
  Users,
  X,
} from 'lucide-react';
import {
  ENQUIRY_PRIMARY_STATUSES,
  ENQUIRY_STATUSES,
  QUOTE_STATUSES,
  type AdminMemberRecord,
  type AuditLogRecord,
  type BlogPostRecord,
  type ChatHandoffRecord,
  type ClientRecord,
  type CrossProjectFileItem,
  type CrossProjectInvoiceItem,
  type CrossProjectMessageItem,
  type CrossProjectPaymentItem,
  type CyberServiceRequestRecord,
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
import { auth, googleProvider, OWNER_EMAIL } from '../lib/firebase';
import {
  checkIsCurrentUserAdmin,
  createAdminQuoteRecord,
  fetchAdminDashboardData,
  publishSelectedStarterContent,
  saveSiteSettings,
  updateEnquiryRecord,
  updateQuoteRecord,
} from '../lib/repository';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  computeQuoteTotals,
  formatDate,
  formatKes,
  makeReferenceId,
} from '../lib/format';
import { downloadQuotationPdf } from '../lib/pdf';
import {
  AuditAndAdminsPanel,
  ChatbotAdminPanel,
  PortfolioAdminPanel,
  ServicesAdminPanel,
  SettingsAdminPanel,
} from '../components/admin/AdminCatalogPanels';
import { AdminPortalPanel } from '../components/admin/AdminPortalPanel';
import { AdminDocumentStudioPanel } from '../components/admin/AdminDocumentStudioPanel';
import {
  AdminAnalyticsPanel,
  AdminCustomersPanel,
  AdminCyberRequestsPanel,
  AdminFilesPanel,
  AdminInvoicesPanel,
  AdminLinksPanel,
  AdminMessagesPanel,
  AdminOverviewPanel,
  AdminPaymentsPanel,
  AdminWebsiteContentPanel,
} from '../components/admin/AdminBusinessPanels';
import { AdminBlogPanel, AdminHomepagePanel, AdminMediaLibraryPanel, AdminPricingPanel } from '../components/admin/AdminCmsPanels';
import { AdminStarterContentPanel } from '../components/admin/AdminStarterContentPanel';
import { fetchAllCmsAdminData } from '../lib/cmsRepository';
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
  if (parts[0] === 'admin' && parts[1] && parts[1] !== 'login' && ADMIN_TABS.has(parts[1] as AdminTab)) {
    return parts[1] as AdminTab;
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
  const [settingsSubTab, setSettingsSubTab] = useState<'general' | 'documents' | 'audit' | 'faqs'>('general');
  const [servicesInitialCategory, setServicesInitialCategory] = useState<string | null>(null);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [data, portalOverview, cmsData] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminPortalOverview(),
        fetchAllCmsAdminData(),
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
      const aggs = await fetchCrossProjectAdminAggregates(portalOverview.projects);
      setCrossInvoices(aggs.invoices);
      setCrossPayments(aggs.payments);
      setCrossFiles(aggs.files);
      setCrossMessages(aggs.messages);
    } catch (err) {
      console.error(err);
      notify('Could not load dashboard data. Verify your admin permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReloadAll = useCallback(async () => {
    await loadData();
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

  const isOwner = Boolean(user?.emailVerified && user.email === OWNER_EMAIL);
  const currentMember = useMemo(
    () => (user ? admins.find((m) => m.id === user.uid || m.email === user.email) : undefined),
    [admins, user],
  );
  const isSuperAdmin =
    isOwner || currentMember?.role === 'super_admin' || currentMember?.role === 'owner';

  const fullyAuthenticated = Boolean(sessionAuthenticated && user && isAdmin);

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
    (moduleKey: AdminTab): boolean => {
      if (isSuperAdmin) return true;
      const perms = currentMember?.permissions;
      if (!perms || perms.length === 0) return true;
      if (moduleKey === 'starter') {
        return perms.includes('settings') || perms.includes('services') || perms.includes('portfolio');
      }
      return perms.includes(moduleKey);
    },
    [isSuperAdmin, currentMember],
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
      <div className="min-h-screen flex flex-col bg-[#091929]">
        <header className="border-b border-[#16404A] bg-[#0F2532] px-6 h-16 flex items-center justify-between">
          <BrandMark inverted size="sm" />
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="text-xs font-medium text-[#AABBC7] hover:text-[#00F6C5] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Return to website
          </button>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-14">
          <div className="w-full max-w-md bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 space-y-6">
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
      <div className="max-w-lg mx-auto px-5 py-20">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 space-y-6 text-center">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#00F6C5]">
              Signed in as {adminUsername || 'Admin'}
            </p>
            <h1 className="text-2xl font-semibold text-[#F4F7FA]">
              Connect Google Account for Database Access
            </h1>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Your database rules protect customer quotations, enquiries, and chatbot follow-ups behind verified Google authentication. Connect your authorised account (<strong className="text-[#F4F7FA]">{OWNER_EMAIL}</strong>) to load and manage live records.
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
    <div className="min-h-screen flex flex-col bg-[#091929]">
      {/* Standalone Admin Portal Header */}
      <header className="sticky top-0 z-30 h-16 bg-[#0F2532] border-b border-[#16404A] px-4 sm:px-6 flex items-center justify-between gap-4">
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
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[#16404A] bg-[#0F2532] p-3 space-y-1 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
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
            <div className="w-64 bg-[#0F2532] border-r border-[#16404A] p-3 space-y-1 overflow-y-auto h-full">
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
          ) : (
            <>
              {tab === 'overview' && (
                <AdminOverviewPanel
                  clients={clients}
                  enquiries={enquiries}
                  quotes={quotes}
                  projects={projects}
                  invoices={crossInvoices}
                  payments={crossPayments}
                  cyberRequests={cyberRequests}
                  auditLogs={auditLogs}
                  settingsExists={settingsExists}
                  seeding={seeding}
                  onSeed={handleSeed}
                  onJumpTab={(next) => setTab(next as AdminTab)}
                />
              )}

              {tab === 'starter' && (
                <AdminStarterContentPanel
                  settings={settings || DEFAULT_SITE_SETTINGS}
                  settingsExists={settingsExists}
                  services={services}
                  portfolio={portfolio}
                  faqs={faqs}
                  handoffs={handoffs}
                  mediaAssets={mediaAssets}
                  onAssetsChanged={loadData}
                  onReload={handleReloadAll}
                  onNotify={notify}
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
                        <div key={enq.id} className="p-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-mono text-[#00F6C5]">
                                {enq.referenceId} · {formatDate(enq.createdAt)}
                              </p>
                              <h3 className="text-base font-semibold text-[#F4F7FA] mt-0.5">
                                {enq.subject}
                              </h3>
                              <p className="text-xs text-[#AABBC7]">
                                {enq.fullName} · {enq.email}
                                {enq.phone ? ` · ${enq.phone}` : ''}
                              </p>
                            </div>
                            <select
                              aria-label="Enquiry status"
                              value={enq.status}
                              onChange={async (e) => {
                                await updateEnquiryRecord(
                                  enq.id,
                                  enq.referenceId,
                                  e.target.value as EnquiryStatus,
                                  enq.adminNotes || '',
                                );
                                await loadData();
                                notify(`Updated enquiry ${enq.referenceId}.`);
                              }}
                              className="px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg shrink-0"
                            >
                              {ENQUIRY_STATUSES.map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </div>
                          <p className="text-sm text-[#AABBC7] leading-relaxed">{enq.message}</p>
                          <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                            <button
                              type="button"
                              onClick={() => {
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
                              className="px-3 py-1.5 rounded-lg bg-[#00F6C5]/15 border border-[#00F6C5]/40 text-[#00F6C5] font-semibold cursor-pointer"
                            >
                              Convert to Quotation
                            </button>
                            <a
                              href={buildMailtoUrl(enq.email, `Re: ${enq.subject} (${enq.referenceId})`, '')}
                              className="font-medium text-[#00F6C5] underline underline-offset-2"
                            >
                              Reply via Email
                            </a>
                            {enq.phone && (
                              <a
                                href={buildWhatsAppUrl(
                                  enq.phone,
                                  `Hello ${enq.fullName}, regarding your Genius Digital enquiry ${enq.referenceId}.`,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-[#F4F7FA] underline underline-offset-2"
                              >
                                WhatsApp
                              </a>
                            )}
                          </div>
                        </div>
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
                      settings={settings}
                      onClose={() => setEditingQuote(null)}
                      onSaved={async () => {
                        setEditingQuote(null);
                        await loadData();
                        notify(`Updated quotation ${editingQuote.referenceId}.`);
                      }}
                      onCreatePortal={async () => {
                        const res = await convertQuoteToPortalProject(editingQuote);
                        setEditingQuote(null);
                        setPortalInitialLink({
                          projectRef: res.project.projectRef,
                          url: res.accessUrl,
                        });
                        await loadData();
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
                <AdminHomepagePanel
                  settings={settings}
                  mediaAssets={mediaAssets}
                  onReload={handleReloadAll}
                  onAssetsChanged={loadData}
                />
              )}

              {tab === 'media' && (
                <AdminMediaLibraryPanel
                  assets={mediaAssets}
                  mediaBlobConfigured={mediaBlobConfigured}
                  onReload={loadData}
                />
              )}

              {tab === 'pricing' && settings && (
                <AdminPricingPanel
                  settings={settings}
                  services={services}
                  packages={pricingPackages}
                  onReload={handleReloadAll}
                />
              )}

              {tab === 'blog' && (
                <AdminBlogPanel
                  posts={blogPosts}
                  mediaAssets={mediaAssets}
                  onReload={handleReloadAll}
                  onAssetsChanged={loadData}
                />
              )}

              {tab === 'services' && (
                <ServicesAdminPanel
                  services={services}
                  mediaAssets={mediaAssets}
                  initialCategory={servicesInitialCategory}
                  onClearInitialCategory={() => setServicesInitialCategory(null)}
                  onAssetsChanged={loadData}
                  onReload={handleReloadAll}
                  onNotify={notify}
                />
              )}

              {tab === 'portfolio' && (
                <PortfolioAdminPanel
                  portfolio={portfolio}
                  mediaAssets={mediaAssets}
                  onAssetsChanged={loadData}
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

              {tab === 'cyber' && settings && (
                <AdminCyberRequestsPanel
                  requests={cyberRequests}
                  settings={settings}
                  onReload={loadData}
                  onNotify={notify}
                  onEditCyberServices={() => {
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
                />
              )}

              {tab === 'content' && settings && (
                <AdminWebsiteContentPanel
                  settings={settings}
                  onSaveSettings={async (next) => {
                    await saveSiteSettings(next);
                    await handleReloadAll();
                    notify('Updated website hero content.');
                  }}
                  onJumpServices={() => setTab('services')}
                />
              )}

              {tab === 'settings' && settings && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0F2532] border border-[#16404A] rounded-xl w-fit">
                    {[
                      { id: 'general', label: 'Business Settings' },
                      { id: 'documents', label: 'Document Studio' },
                      { id: 'faqs', label: 'Chatbot & FAQs' },
                      { id: 'audit', label: 'Admins & Audit Log' },
                    ].map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSettingsSubTab(sub.id as typeof settingsSubTab)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                          settingsSubTab === sub.id ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                  {settingsSubTab === 'general' && (
                    <SettingsAdminPanel settings={settings} onReload={handleReloadAll} onNotify={notify} />
                  )}
                  {settingsSubTab === 'documents' && (
                    <AdminDocumentStudioPanel settings={settings} onNotify={notify} />
                  )}
                  {settingsSubTab === 'faqs' && (
                    <ChatbotAdminPanel faqs={faqs} handoffs={handoffs} onReload={handleReloadAll} onNotify={notify} />
                  )}
                  {settingsSubTab === 'audit' && (
                    <AuditAndAdminsPanel auditLogs={auditLogs} admins={admins} isOwner={isSuperAdmin} onReload={loadData} onNotify={notify} />
                  )}
                </div>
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
  settings,
  prefill,
  onClose,
  onCreated,
}: {
  services: ServiceItem[];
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
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const lines: SelectedServiceLine[] = selectedIds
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

  const totals = computeQuoteTotals(lines, settings.taxRatePct);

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
        <p className="text-xs text-[#AABBC7]">Select services (up to 12)</p>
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
                      if (e.target.checked && selectedIds.length < 12) setSelectedIds([...selectedIds, s.id]);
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

function QuoteEditorPanel({
  quote,
  settings,
  onClose,
  onSaved,
  onCreatePortal,
}: {
  quote: QuoteRecord;
  settings: SiteSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onCreatePortal: () => Promise<void>;
}) {
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [adminNotes, setAdminNotes] = useState(quote.adminNotes || '');
  const [taxRatePct, setTaxRatePct] = useState(quote.taxRatePct);
  const [validityDays, setValidityDays] = useState(quote.validityDays);
  const [lines, setLines] = useState<SelectedServiceLine[]>(quote.selectedServices);
  const [saving, setSaving] = useState(false);
  const [creatingPortal, setCreatingPortal] = useState(false);

  const totals = computeQuoteTotals(lines, taxRatePct);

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

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateQuoteRecord(quote.id, quote.referenceId, {
        status,
        adminNotes,
        selectedServices: lines,
        subtotalKes: totals.subtotalKes,
        taxRatePct: totals.taxRatePct,
        taxAmountKes: totals.taxAmountKes,
        totalKes: totals.totalKes,
        validityDays,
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
          <p className="text-xs font-mono text-[#00F6C5]">{quote.referenceId}</p>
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
                validityDays,
              },
              settings,
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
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

      <div className="overflow-x-auto border border-[#16404A] rounded-lg">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="bg-[#091929]/80 border-b border-[#16404A] font-semibold text-[#F4F7FA]">
              <th className="py-2.5 px-3">Service</th>
              <th className="py-2.5 px-3 w-20 text-right">Qty</th>
              <th className="py-2.5 px-3 w-32 text-right">Unit (KES)</th>
              <th className="py-2.5 px-3 text-right">Amount</th>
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Workflow Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as QuoteStatus)}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          >
            {QUOTE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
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

      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#16404A]">
        <div className="text-sm font-semibold text-[#F4F7FA] tabular-nums">
          Subtotal: {formatKes(totals.subtotalKes)} · Total: {formatKes(totals.totalKes)}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={buildWhatsAppUrl(quote.phone, shareMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 text-xs font-medium text-[#F4F7FA] bg-[#091929] rounded-lg"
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
            className="px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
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
