import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Briefcase,
  CreditCard,
  Download,
  FileText,
  FolderOpen,
  Globe,
  Inbox,
  LayoutDashboard,
  Layers,
  Link2,
  LogOut,
  MessageSquare,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ENQUIRY_PRIMARY_STATUSES,
  ENQUIRY_STATUSES,
  QUOTE_STATUSES,
  type AdminMemberRecord,
  type AuditLogRecord,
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
  type PortfolioItem,
  type PortalProjectRecord,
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
  publishStarterContentToFirestore,
  saveSiteSettings,
  updateEnquiryRecord,
  updateQuoteRecord,
} from '../lib/repository';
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
import {
  convertQuoteToPortalProject,
  fetchAdminPortalOverview,
  fetchCrossProjectAdminAggregates,
} from '../lib/portalRepository';

type AdminTab =
  | 'overview'
  | 'customers'
  | 'enquiries'
  | 'quotes'
  | 'projects'
  | 'links'
  | 'invoices'
  | 'payments'
  | 'services'
  | 'portfolio'
  | 'files'
  | 'messages'
  | 'cyber'
  | 'analytics'
  | 'content'
  | 'settings';

interface AdminPageProps {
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

export function AdminPage({ onCatalogUpdated }: AdminPageProps) {
  const [serverMode, setServerMode] = useState<ServerAuthMode>('loading');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginConfirmPassword, setLoginConfirmPassword] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const [seeding, setSeeding] = useState(false);

  const [settingsExists, setSettingsExists] = useState(false);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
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

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4000);
  };

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status', {
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data) {
        setServerMode('unreachable');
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
      if (data.authenticated && typeof data.username === 'string') {
        setAdminUsername(data.username);
      } else if (adminToken) {
        setAdminToken(null);
        setAdminUsername(null);
      }
    } catch {
      setServerMode('unreachable');
    }
  }, [adminToken]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [data, portalOverview] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminPortalOverview(),
      ]);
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
        if (ok) {
          void loadData();
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadData]);

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      setAdminToken(String(data.token || ''));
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
        headers: { 'Content-Type': 'application/json' },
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
      setAdminToken(String(data.token || ''));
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

  const handleSignOutAll = async () => {
    try {
      if (adminToken) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      }
    } catch {
      // Clear local session regardless
    }
    setAdminToken(null);
    setAdminUsername(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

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

  if (serverMode === 'loading' || !authReady) {
    return (
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 text-center text-sm text-[#AABBC7]">
        Checking admin session...
      </div>
    );
  }

  // Step 1: Username & Password gate (verified strictly on server)
  if (!adminToken) {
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
      <div className="max-w-md mx-auto px-5 py-20">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 space-y-6">
          <div className="space-y-2 text-center">
            <p className="text-sm font-medium text-[#00F6C5]">Genius Digital</p>
            <h1 className="text-2xl font-semibold text-[#F4F7FA]">
              {isSetup ? 'Set Up Admin Login' : 'Admin Portal Sign In'}
            </h1>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              {isSetup
                ? 'Choose your admin username and password for this preview session. For permanent production login, set ADMIN_USERNAME and ADMIN_PASSWORD in your environment variables.'
                : 'Enter your administrator username and password to access the Genius Digital workspace.'}
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              className="bg-red-950/60 border border-red-500/40 text-red-200 text-xs rounded-lg p-3"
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
                className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg focus:bg-[#091929]"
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
                className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg focus:bg-[#091929]"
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
                  className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg focus:bg-[#091929]"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={loginSubmitting}
              className="w-full py-3 px-4 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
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

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'enquiries', label: 'Enquiries', icon: Inbox },
    { id: 'quotes', label: 'Quotations', icon: FileText },
    { id: 'projects', label: 'Projects', icon: Briefcase },
    { id: 'links', label: 'Client Access Links', icon: Link2 },
    { id: 'invoices', label: 'Invoices', icon: Receipt },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'services', label: 'Services', icon: Layers },
    { id: 'portfolio', label: 'Portfolio', icon: FolderOpen },
    { id: 'files', label: 'Files and Deliverables', icon: Download },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'cyber', label: 'Cyber Service Requests', icon: ShieldCheck },
    { id: 'analytics', label: 'Analytics and Reports', icon: BarChart3 },
    { id: 'content', label: 'Website Content', icon: Globe },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await publishStarterContentToFirestore();
      await handleReloadAll();
      notify('Published starter settings, all 44 services, 4 portfolio previews, and 8 FAQs to Firestore.');
    } catch {
      notify('Could not publish starter content.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#16404A] mb-8">
        <div>
          <p className="text-xs text-[#00F6C5] font-medium">Admin Dashboard</p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#F4F7FA]">
            Genius Digital Workspace
          </h1>
          <p className="text-xs text-[#AABBC7] mt-1">
            Signed in as {adminUsername ? `${adminUsername} · ` : ''}{user.email}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {toast && (
            <span className="text-xs font-medium text-[#F4F7FA] bg-[#091929] px-3 py-2 rounded-lg">
              {toast}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSignOutAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#F4F7FA] border border-[#16404A] bg-[#0F2532] hover:bg-[#091929] rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>

      {(!settingsExists || services.length === 0) && !loading && (
        <div className="mb-8 bg-[#0F2532] border border-[#00BFA5]/50 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#F4F7FA]">Database starter content ready</p>
            <p className="text-xs text-[#AABBC7] mt-0.5">
              Your Firestore database is live and empty. Publish the approved starter settings, 8 services, 4 sample portfolio previews, and 6 FAQs so you can edit them online.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="px-4 py-2.5 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {seeding ? 'Publishing...' : 'Publish Starter Content'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 16-Item Business Sidebar Navigation */}
        <nav
          aria-label="Admin navigation"
          className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto p-2.5 bg-[#0F2532] border border-[#16404A] rounded-2xl lg:sticky lg:top-24"
        >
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
        </nav>

        {/* Main Content */}
        <div className="lg:col-span-9 min-w-0 space-y-6">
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

              {tab === 'services' && (
                <ServicesAdminPanel
                  services={services}
                  onReload={handleReloadAll}
                  onNotify={notify}
                />
              )}

              {tab === 'portfolio' && (
                <PortfolioAdminPanel
                  portfolio={portfolio}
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
                    <AuditAndAdminsPanel auditLogs={auditLogs} admins={admins} isOwner={isOwner} onReload={loadData} onNotify={notify} />
                  )}
                </div>
              )}
            </>
          )}
        </div>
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
    if (!lines.length || !fullName.trim() || !email.trim() || !phone.trim() || !description.trim()) return;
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
