import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Lock,
  MessageSquare,
  Receipt,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import {
  DEFAULT_PORTAL_VISIBILITY,
  PORTAL_FILE_CATEGORIES,
  type PortalDashboardBundle,
  type PortalFileCategory,
  type PortalFileRecord,
  type PortalInvoiceRecord,
  type PortalQuotationRecord,
  type ProjectStatus,
  type QuoteRecord,
  type SiteSettings,
} from '../types/models';
import {
  clientRespondToQuotation,
  clientSendMessage,
  fetchPortalFileInlineContent,
  loadClientPortalByRawToken,
} from '../lib/portalRepository';
import {
  base64ToBlobUrl,
  formatFileSize,
  isValidRawPortalToken,
  triggerBlobDownload,
} from '../lib/portalToken';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatDate,
  formatDateTime,
  formatKes,
  isValidSafeUrl,
} from '../lib/format';
import { downloadInvoicePdf, downloadQuotationPdf, downloadReceiptPdf } from '../lib/pdf';
import { DocumentLetterhead } from '../components/DocumentLetterhead';

type PortalTab = 'overview' | 'timeline' | 'quotations' | 'billing' | 'files' | 'messages';

interface ClientPortalPageProps {
  rawToken: string;
  settings: SiteSettings;
}

function statusClasses(status: ProjectStatus | string): string {
  switch (status) {
    case 'Completed':
    case 'Accepted':
    case 'Paid':
    case 'Verified':
      return 'bg-[#00F6C5]/12 text-[#00F6C5] border-[#00F6C5]/40';
    case 'In Progress':
    case 'Confirmed':
    case 'Partially Paid':
      return 'bg-[#00BFA5]/15 text-[#00F6C5] border-[#00BFA5]/40';
    case 'Under Review':
    case 'Awaiting Client Feedback':
    case 'Sent to Customer':
    case 'Pending Verification':
      return 'bg-[#091929] text-[#F4F7FA] border-[#16404A]';
    case 'On Hold':
    case 'Overdue':
    case 'Declined':
    case 'Cancelled':
    case 'Failed':
    case 'Reversed':
      return 'bg-red-950/60 text-red-200 border-red-500/40';
    default:
      return 'bg-[#091929] text-[#AABBC7] border-[#16404A]';
  }
}

export function ClientPortalPage({ rawToken, settings }: ClientPortalPageProps) {
  const [state, setState] = useState<'loading' | 'ok' | 'invalid' | 'revoked' | 'expired' | 'error'>('loading');
  const [expiredOn, setExpiredOn] = useState('');
  const [tokenHash, setTokenHash] = useState('');
  const [bundle, setBundle] = useState<PortalDashboardBundle | null>(null);
  const [tab, setTab] = useState<PortalTab>('overview');
  const [notice, setNotice] = useState('');

  // Quotations UI state
  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decidingQuoteId, setDecidingQuoteId] = useState<string | null>(null);

  // Invoices preview state
  const [previewInvoice, setPreviewInvoice] = useState<PortalInvoiceRecord | null>(null);

  // Files UI state
  const [fileCategory, setFileCategory] = useState<'All' | PortalFileCategory>('All');
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{
    file: PortalFileRecord;
    blobUrl: string;
  } | null>(null);

  // Messages UI state
  const [msgKind, setMsgKind] = useState<'message' | 'revision' | 'feedback'>('message');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const notify = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((prev) => (prev === text ? '' : prev)), 4500);
  };

  const loadPortal = useCallback(async () => {
    if (!rawToken || !isValidRawPortalToken(rawToken)) {
      setState('invalid');
      return;
    }
    setState('loading');
    try {
      const res = await loadClientPortalByRawToken(rawToken);
      if (res.status === 'ok' && res.bundle && res.tokenHash) {
        setTokenHash(res.tokenHash);
        setBundle(res.bundle);
        setState('ok');
      } else if (res.status === 'expired') {
        setExpiredOn(res.expiresAt || '');
        setState('expired');
      } else if (res.status === 'revoked') {
        setState('revoked');
      } else {
        setState('invalid');
      }
    } catch {
      setState('error');
    }
  }, [rawToken]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  useEffect(() => {
    return () => {
      if (previewFile?.blobUrl) {
        URL.revokeObjectURL(previewFile.blobUrl);
      }
    };
  }, [previewFile]);

  const filteredFiles = useMemo(() => {
    if (!bundle) return [];
    if (fileCategory === 'All') return bundle.files;
    return bundle.files.filter((f) => f.category === fileCategory);
  }, [bundle, fileCategory]);

  if (state === 'loading') {
    return (
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-24 text-center space-y-3">
        <RefreshCw className="w-6 h-6 text-[#00F6C5] animate-spin mx-auto" />
        <p className="text-sm text-[#AABBC7]">Opening your private project workspace...</p>
      </div>
    );
  }

  if (state === 'invalid' || state === 'revoked' || state === 'expired' || state === 'error' || !bundle) {
    return (
      <div className="max-w-lg mx-auto px-5 py-20">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-[#0F2532] border border-[#16404A] text-[#00F6C5] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-[#F4F7FA]">
              {state === 'expired'
                ? 'Access Link Expired'
                : state === 'revoked'
                  ? 'Access Link Expired or Revoked'
                  : state === 'error'
                    ? 'Unable to Load Project Portal'
                    : 'Private Link Not Recognised'}
            </h1>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              {state === 'expired'
                ? `This private client link expired${expiredOn ? ` on ${formatDate(expiredOn)}` : ''}. Please contact Genius Digital to receive a fresh access link for your project.`
                : state === 'revoked'
                  ? 'This private client link is no longer active. Please contact Genius Digital if you need a fresh access link for your project.'
                  : state === 'error'
                    ? 'There was a temporary issue reaching your workspace. Please try refreshing in a moment.'
                    : 'Double-check that you copied the full private project link shared by Genius Digital.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href={buildWhatsAppUrl(
                settings.whatsappDigits,
                'Hello Genius Digital, please share a fresh private access link for my project.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg transition-colors"
            >
              Request Link via WhatsApp
            </a>
            <a
              href={buildMailtoUrl(settings.email, 'Client Portal Access Link Request', '')}
              className="px-4 py-2.5 text-sm font-medium text-[#F4F7FA] border border-[#16404A] hover:bg-[#091929] rounded-lg transition-colors"
            >
              Email Support
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { space, milestones, updates, quotations, invoices, payments, files, messages } = bundle;
  const vis = { ...DEFAULT_PORTAL_VISIBILITY, ...(space.visibility || {}) };
  const completedMilestones = milestones.filter((m) => m.status === 'Completed').length;
  const openQuotesCount = quotations.filter((q) => q.status === 'Sent to Customer').length;
  const totalBalanceKes = invoices
    .filter((i) => !['Draft', 'Void', 'Cancelled'].includes(i.paymentStatus))
    .reduce((sum, i) => sum + i.balanceKes, 0);

  const handleQuoteDecision = async (
    quote: PortalQuotationRecord,
    decision: 'Accepted' | 'Declined',
  ) => {
    setDecidingQuoteId(quote.id);
    try {
      await clientRespondToQuotation(tokenHash, quote.id, decision, decisionNote);
      setDecisionNote('');
      await loadPortal();
      notify(`Quotation ${quote.referenceId} marked as ${decision}.`);
    } catch {
      notify('Could not record your response. Please try again.');
    } finally {
      setDecidingQuoteId(null);
    }
  };

  const handleDownloadQuotePdf = async (quote: PortalQuotationRecord) => {
    const pdfRecord: QuoteRecord = {
      id: quote.id,
      referenceId: quote.referenceId,
      fullName: quote.clientName || space.clientName,
      organisation: quote.businessName || space.businessName,
      email: quote.clientEmail || '',
      phone: quote.clientPhone || '',
      projectTitle: quote.title,
      projectType: space.serviceCategory,
      description: quote.description || space.description,
      preferredContact: 'WhatsApp',
      selectedServices: quote.selectedServices,
      currency: 'KES',
      subtotalKes: quote.subtotalKes,
      taxRatePct: quote.taxRatePct,
      taxAmountKes: quote.taxAmountKes,
      totalKes: quote.totalKes,
      validityDays: quote.validityDays,
      status: quote.status as QuoteRecord['status'],
      privacyAccepted: true,
      createdAt: quote.issueDate || quote.createdAt,
    };
    await downloadQuotationPdf(pdfRecord, settings);
  };

  const handleFileAction = async (file: PortalFileRecord, mode: 'preview' | 'download') => {
    if (file.storageType === 'external' && file.externalUrl && isValidSafeUrl(file.externalUrl)) {
      window.open(file.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setLoadingFileId(file.id);
    try {
      const content = await fetchPortalFileInlineContent(tokenHash, file.id);
      if (!content) {
        notify('File content is unavailable right now.');
        return;
      }
      const blobUrl = base64ToBlobUrl(content.dataBase64, content.mimeType);
      if (mode === 'download') {
        triggerBlobDownload(blobUrl, file.fileName);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } else {
        if (previewFile?.blobUrl) URL.revokeObjectURL(previewFile.blobUrl);
        setPreviewFile({ file, blobUrl });
      }
    } catch {
      notify('Could not open file. Ensure your link is still active.');
    } finally {
      setLoadingFileId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setSendingMsg(true);
    try {
      await clientSendMessage(tokenHash, space.clientName, msgKind, msgBody);
      setMsgBody('');
      await loadPortal();
      notify('Your message has been sent to Genius Digital.');
    } catch {
      notify('Could not send your message. Please try again.');
    } finally {
      setSendingMsg(false);
    }
  };

  const tabs: Array<{ id: PortalTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <CheckCircle2 className="w-4 h-4" /> },
    ...(vis.showTimeline || vis.showUpdates
      ? [{ id: 'timeline' as PortalTab, label: vis.showTimeline ? `Timeline (${milestones.length})` : `Updates (${updates.length})`, icon: <Clock className="w-4 h-4" /> }]
      : []),
    ...(vis.showQuotations
      ? [{ id: 'quotations' as PortalTab, label: `Quotations (${quotations.length})`, icon: <FileText className="w-4 h-4" /> }]
      : []),
    ...(vis.showInvoices || vis.showPayments
      ? [{ id: 'billing' as PortalTab, label: vis.showInvoices ? `Invoices (${invoices.length})` : `Payments (${payments.length})`, icon: <Receipt className="w-4 h-4" /> }]
      : []),
    ...(vis.showFiles
      ? [{ id: 'files' as PortalTab, label: `Files (${files.length})`, icon: <FolderOpen className="w-4 h-4" /> }]
      : []),
    ...(vis.showMessages
      ? [{ id: 'messages' as PortalTab, label: `Messages (${messages.length})`, icon: <MessageSquare className="w-4 h-4" /> }]
      : []),
  ];
  const activeTab: PortalTab = tabs.some((t) => t.id === tab) ? tab : 'overview';

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-8">
      {/* Private Project Header Card */}
      <section className="gd-ambient-cta border border-[#16404A] text-[#F4F7FA] rounded-2xl p-6 sm:p-9 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono text-[#00F6C5]">{space.projectRef}</span>
              <span className="text-[#AABBC7]/50">·</span>
              <span className="text-[#AABBC7]">{space.serviceCategory}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#00F6C5]/12 border border-[#00F6C5]/35 text-[#00F6C5] font-medium">
                {space.status}
              </span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">{space.title}</h1>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Prepared for <strong className="text-[#F4F7FA]">{space.clientName}</strong>
              {space.businessName ? ` · ${space.businessName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadPortal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-secondary cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <a
              href={buildWhatsAppUrl(
                settings.whatsappDigits,
                `Hello Genius Digital, regarding project ${space.projectRef} (${space.title}).`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-primary"
            >
              WhatsApp Team
            </a>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2 pt-4 border-t border-[#16404A]">
          {vis.showProgress && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#AABBC7]">
                <span>Overall Project Progress</span>
                <span className="font-mono font-semibold text-[#00F6C5] tabular-nums">
                  {space.progressPct}%
                </span>
              </div>
              <div className="h-2.5 w-full bg-[#091929] border border-[#16404A] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#00F6C5] rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(0, Math.min(100, space.progressPct))}%` }}
                />
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#AABBC7] pt-1">
            <span>Start date: <strong className="text-[#F4F7FA]">{formatDate(space.startDate)}</strong></span>
            <span>Expected completion: <strong className="text-[#F4F7FA]">{formatDate(space.expectedCompletionDate)}</strong></span>
            <span>Last updated: <strong className="text-[#F4F7FA]">{formatDate(space.updatedAt)}</strong></span>
            {space.expiresAt && (
              <span>Link valid until: <strong className="text-[#00F6C5]">{formatDate(space.expiresAt)}</strong></span>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="bg-[#0F2532] border border-[#00F6C5]/45 text-[#F4F7FA] text-sm font-medium rounded-xl px-4 py-3"
        >
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <nav
        aria-label="Client portal sections"
        className="flex gap-1.5 overflow-x-auto pb-2 border-b border-[#16404A]"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === t.id
                ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                : 'text-[#AABBC7] hover:bg-[#091929] hover:text-[#00F6C5]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {vis.showProgress && (
              <div className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 gd-card-hover">
                <p className="text-xs text-[#AABBC7]">Progress</p>
                <p className="text-3xl font-semibold text-[#F4F7FA] tabular-nums mt-2">
                  {space.progressPct}%
                </p>
              </div>
            )}
            {vis.showTimeline && (
              <div className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 gd-card-hover">
                <p className="text-xs text-[#AABBC7]">Milestones Completed</p>
                <p className="text-3xl font-semibold text-[#F4F7FA] tabular-nums mt-2">
                  {completedMilestones}/{milestones.length}
                </p>
              </div>
            )}
            {vis.showQuotations && (
              <div className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 gd-card-hover">
                <p className="text-xs text-[#AABBC7]">Awaiting Your Decision</p>
                <p className="text-3xl font-semibold text-[#F4F7FA] tabular-nums mt-2">
                  {openQuotesCount}
                </p>
              </div>
            )}
            {vis.showInvoices && (
              <div className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 gd-card-hover">
                <p className="text-xs text-[#AABBC7]">Outstanding Balance</p>
                <p className="text-2xl font-semibold text-[#F4F7FA] tabular-nums mt-2">
                  {formatKes(totalBalanceKes)}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className={`${vis.showUpdates ? 'lg:col-span-7' : 'lg:col-span-12'} bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4`}>
              <h2 className="text-lg font-semibold text-[#F4F7FA]">Project Scope & Overview</h2>
              {vis.showDescription ? (
                <p className="text-sm text-[#AABBC7] leading-relaxed whitespace-pre-line">
                  {space.description}
                </p>
              ) : (
                <p className="text-sm text-[#AABBC7]">
                  Detailed scope notes are hidden on this view. Contact Genius Digital if you have questions about your deliverables.
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#16404A] text-sm">
                <div>
                  <p className="text-xs text-[#AABBC7]">Client Name</p>
                  <p className="font-medium text-[#F4F7FA]">{space.clientName}</p>
                </div>
                {space.businessName && (
                  <div>
                    <p className="text-xs text-[#AABBC7]">Business / Organisation</p>
                    <p className="font-medium text-[#F4F7FA]">{space.businessName}</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-[#AABBC7]">Service Category</p>
                  <p className="font-medium text-[#F4F7FA]">{space.serviceCategory}</p>
                </div>
                <div>
                  <p className="text-xs text-[#AABBC7]">Project Reference</p>
                  <p className="font-mono text-xs text-[#F4F7FA] mt-0.5">{space.projectRef}</p>
                </div>
              </div>
            </div>

            {vis.showUpdates && (
              <div className="lg:col-span-5 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#F4F7FA]">Latest Updates</h2>
                  <button
                    type="button"
                    onClick={() => setTab('timeline')}
                    className="text-xs font-medium text-[#00F6C5] hover:text-[#00F6C5] cursor-pointer"
                  >
                    View Timeline
                  </button>
                </div>
                {updates.length === 0 ? (
                  <p className="text-sm text-[#AABBC7]">
                    No updates posted yet. Check back here as work progresses.
                  </p>
                ) : (
                  <ul className="space-y-4">
                    {updates.slice(0, 4).map((u) => (
                      <li key={u.id} className="border-l-2 border-[#00F6C5] pl-3.5 space-y-1">
                        <p className="text-sm font-semibold text-[#F4F7FA]">{u.title}</p>
                        <p className="text-xs text-[#AABBC7] leading-relaxed">{u.body}</p>
                        <p className="text-[11px] text-[#AABBC7]/75">
                          {formatDateTime(u.createdAt)}
                          {u.statusSnapshot ? ` · ${u.statusSnapshot}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TIMELINE */}
      {activeTab === 'timeline' && (vis.showTimeline || vis.showUpdates) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {vis.showTimeline && (
          <div className={`${vis.showUpdates ? 'lg:col-span-7' : 'lg:col-span-12'} bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-5`}>
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-[#F4F7FA]">Project Milestones</h2>
              <p className="text-xs text-[#AABBC7]">
                Managed by Genius Digital. Contact us in Messages if you have feedback on any stage.
              </p>
            </div>
            {milestones.length === 0 ? (
              <p className="text-sm text-[#AABBC7] py-4">
                Milestones will appear here once your project schedule is published.
              </p>
            ) : (
              <ol className="relative border-l-2 border-[#16404A] ml-3 space-y-6 pl-6">
                {milestones.map((m) => (
                  <li key={m.id} className="relative">
                    <span
                      className={`absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full border-2 ${
                        m.status === 'Completed'
                          ? 'bg-[#00F6C5] border-[#00F6C5]'
                          : m.status === 'In Progress'
                            ? 'bg-[#00BFA5] border-[#00F6C5]'
                            : 'bg-[#091929] border-[#AABBC7]'
                      }`}
                    />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#F4F7FA]">{m.title}</h3>
                        <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusClasses(m.status)}`}>
                          {m.status}
                        </span>
                      </div>
                      {m.description && (
                        <p className="text-sm text-[#AABBC7] leading-relaxed">{m.description}</p>
                      )}
                      <div className="flex flex-wrap gap-4 text-xs text-[#AABBC7]">
                        {m.dueDate && <span>Target: {formatDate(m.dueDate)}</span>}
                        {m.completedDate && <span>Completed: {formatDate(m.completedDate)}</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
          )}

          {vis.showUpdates && (
          <div className={`${vis.showTimeline ? 'lg:col-span-5' : 'lg:col-span-12'} bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4`}>
            <h2 className="text-lg font-semibold text-[#F4F7FA]">Progress Update Log</h2>
            {updates.length === 0 ? (
              <p className="text-sm text-[#AABBC7]">No progress updates logged yet.</p>
            ) : (
              <ul className="divide-y divide-[#16404A]">
                {updates.map((u) => (
                  <li key={u.id} className="py-4 first:pt-0 last:pb-0 space-y-1">
                    <p className="text-sm font-semibold text-[#F4F7FA]">{u.title}</p>
                    <p className="text-xs text-[#AABBC7] leading-relaxed whitespace-pre-line">
                      {u.body}
                    </p>
                    <p className="text-[11px] text-[#AABBC7]/75">
                      {formatDateTime(u.createdAt)}
                      {typeof u.progressPctSnapshot === 'number' ? ` · ${u.progressPctSnapshot}% complete` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          )}
        </div>
      )}

      {/* QUOTATIONS */}
      {activeTab === 'quotations' && vis.showQuotations && (
        <div className="space-y-4">
          {quotations.length === 0 ? (
            <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-10 text-center text-sm text-[#AABBC7]">
              No quotations have been shared for this project yet.
            </div>
          ) : (
            quotations.map((q) => {
              const isExpanded = expandedQuoteId === q.id;
              return (
                <article
                  key={q.id}
                  className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[#00F6C5]">{q.referenceId}</span>
                        <span className={`px-2.5 py-0.5 text-[11px] font-medium border rounded-full ${statusClasses(q.status)}`}>
                          {q.status}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-[#F4F7FA]">{q.title}</h3>
                      <p className="text-xs text-[#AABBC7]">
                        Issued: {formatDate(q.issueDate || q.createdAt)} · Valid until:{' '}
                        {q.expiryDate ? formatDate(q.expiryDate) : `${q.validityDays} days from issue`}
                      </p>
                    </div>
                    <div className="sm:text-right space-y-2 shrink-0">
                      <p className="text-2xl font-semibold text-[#F4F7FA] tabular-nums">
                        {formatKes(q.totalKes)}
                      </p>
                      <div className="flex flex-wrap sm:justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedQuoteId(isExpanded ? null : q.id)}
                          className="px-3 py-1.5 text-xs font-medium text-[#F4F7FA] bg-[#091929] border border-[#16404A] hover:border-[#00F6C5]/55 hover:text-[#00F6C5] rounded-lg cursor-pointer"
                        >
                          {isExpanded ? 'Hide Details' : 'Open Details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadQuotePdf(q)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-4 border-t border-[#16404A] space-y-4">
                      {q.description && (
                        <p className="text-sm text-[#AABBC7] leading-relaxed">{q.description}</p>
                      )}
                      <div className="overflow-x-auto border border-[#16404A] rounded-lg">
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="bg-[#091929]/80 border-b border-[#16404A] font-semibold text-[#F4F7FA]">
                              <th className="py-2.5 px-3">Service</th>
                              <th className="py-2.5 px-3 text-right">Qty</th>
                              <th className="py-2.5 px-3 text-right">Unit (KES)</th>
                              <th className="py-2.5 px-3 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#16404A]">
                            {q.selectedServices.map((line, i) => (
                              <tr key={`${line.serviceId}-${i}`}>
                                <td className="py-2.5 px-3 font-medium text-[#F4F7FA]">
                                  {line.title}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">{line.quantity}</td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  {formatKes(line.unitPriceKes)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                                  {formatKes(line.lineAmountKes)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="text-sm text-right space-y-1 text-[#AABBC7] tabular-nums">
                        <p>Subtotal: <strong className="text-[#F4F7FA]">{formatKes(q.subtotalKes)}</strong></p>
                        <p>Tax ({q.taxRatePct}%): <strong className="text-[#F4F7FA]">{formatKes(q.taxAmountKes)}</strong></p>
                        <p className="text-base text-[#F4F7FA]">Total: <strong>{formatKes(q.totalKes)}</strong></p>
                      </div>

                      {q.clientDecisionAt && (
                        <div className="bg-[#091929] rounded-lg p-3 text-xs text-[#F4F7FA]">
                          <strong>Your response ({q.status}):</strong> recorded on{' '}
                          {formatDateTime(q.clientDecisionAt)}
                          {q.clientDecisionNote ? ` — "${q.clientDecisionNote}"` : ''}
                        </div>
                      )}

                      {q.status === 'Sent to Customer' && (
                        <div className="bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-xl p-4 space-y-3">
                          <p className="text-xs font-semibold text-[#F4F7FA]">
                            Respond to this quotation
                          </p>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={decisionNote}
                            onChange={(e) => setDecisionNote(e.target.value)}
                            placeholder="Optional comment or note for Genius Digital..."
                            className="w-full px-3 py-2 text-sm bg-[#0F2532] border border-[#16404A] rounded-lg"
                          />
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              disabled={decidingQuoteId === q.id}
                              onClick={() => void handleQuoteDecision(q, 'Accepted')}
                              className="px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-60"
                            >
                              Accept Quotation
                            </button>
                            <button
                              type="button"
                              disabled={decidingQuoteId === q.id}
                              onClick={() => void handleQuoteDecision(q, 'Declined')}
                              className="px-4 py-2 text-xs font-medium text-red-200 bg-red-950/60 border border-red-500/40 hover:bg-red-900/60 rounded-lg cursor-pointer disabled:opacity-60"
                            >
                              Decline Quotation
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* BILLING / INVOICES & PAYMENTS */}
      {activeTab === 'billing' && (vis.showInvoices || vis.showPayments) && (
        <div className="space-y-6">
          {vis.showInvoices && (
          <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
            <div className="p-6 border-b border-[#16404A]">
              <h2 className="text-xl font-semibold text-[#F4F7FA]">Invoices</h2>
              <p className="text-xs text-[#AABBC7] mt-1">
                Only verified payments confirmed by Genius Digital reduce your balance.
              </p>
            </div>
            {invoices.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#AABBC7]">
                No invoices have been issued for this project yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="bg-[#091929]/80 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                      <th className="py-3 px-4">Invoice #</th>
                      <th className="py-3 px-4">Issued / Due</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Balance</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#16404A]">
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[#16404A]/60">
                        <td className="py-3 px-4 font-mono text-xs text-[#F4F7FA] whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#AABBC7] whitespace-nowrap">
                          {formatDate(inv.issueDate)} → {formatDate(inv.dueDate)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          {formatKes(inv.totalKes)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#00F6C5] whitespace-nowrap">
                          {formatKes(inv.amountPaidKes)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#F4F7FA] tabular-nums whitespace-nowrap">
                          {formatKes(inv.balanceKes)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 text-[11px] font-medium border rounded-full ${statusClasses(inv.paymentStatus)}`}>
                            {inv.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="text-xs font-medium text-[#00F6C5] hover:text-[#00F6C5] cursor-pointer"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadInvoicePdf(inv, payments, settings)}
                            className="text-xs font-medium text-[#F4F7FA] hover:underline cursor-pointer"
                          >
                            PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}

          {vis.showPayments && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#F4F7FA]">Payment History</h2>
              {payments.length === 0 ? (
                <p className="text-sm text-[#AABBC7]">No payments recorded yet.</p>
              ) : (
                <ul className="divide-y divide-[#16404A] text-sm">
                  {payments.map((p) => (
                    <li key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#F4F7FA]">
                          {p.invoiceNumber} · {p.method}
                        </p>
                        <p className="text-xs text-[#AABBC7]">
                          Ref: {p.mpesaReceiptNumber || p.reference} · {formatDate(p.paidAt || p.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-[#F4F7FA] tabular-nums">
                          {formatKes(p.amountKes)}
                        </p>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 text-[10px] font-medium border rounded-full ${statusClasses(p.status)}`}>
                          {p.status}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="lg:col-span-5 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-[#F4F7FA]">
                M-Pesa & Verified Payments
              </h3>
              <p className="text-xs text-[#AABBC7] leading-relaxed">
                Automated M-Pesa STK Push checkout will be enabled here once connected to our verified Safaricom Daraja merchant credentials. Until then, contact Genius Digital for official payment instructions. Payments are only shown as paid after confirmed verification.
              </p>
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappDigits,
                  `Hello Genius Digital, I would like payment instructions for project ${space.projectRef}.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg transition-colors"
              >
                Request Payment Instructions
              </a>
            </div>
          </div>
          )}
        </div>
      )}

      {/* FILES & DELIVERABLES */}
      {activeTab === 'files' && vis.showFiles && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {(['All', ...PORTAL_FILE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFileCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                  fileCategory === cat
                    ? 'bg-[#00F6C5] text-[#091929] border-[#00F6C5] font-semibold'
                    : 'bg-[#0F2532] text-[#AABBC7] border-[#16404A] hover:bg-[#091929]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredFiles.length === 0 ? (
            <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-10 text-center text-sm text-[#AABBC7]">
              No approved deliverables available in this category yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredFiles.map((file) => {
                const isExternal = file.storageType === 'external';
                const canInlinePreview =
                  !isExternal &&
                  (file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf');
                return (
                  <div
                    key={file.id}
                    className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 flex flex-col justify-between gap-4 gd-card-hover"
                  >
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-[#00F6C5]">{file.category}</p>
                      <h3 className="text-base font-semibold text-[#F4F7FA] leading-snug">
                        {file.title}
                      </h3>
                      <p className="text-xs text-[#AABBC7] truncate">{file.fileName}</p>
                      {file.description && (
                        <p className="text-xs text-[#AABBC7] leading-relaxed pt-1">
                          {file.description}
                        </p>
                      )}
                      <p className="text-[11px] text-[#AABBC7]/75 pt-1">
                        {isExternal ? 'Secure cloud file' : formatFileSize(file.sizeBytes)} ·{' '}
                        {formatDate(file.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-3 border-t border-[#16404A]">
                      {canInlinePreview && (
                        <button
                          type="button"
                          disabled={loadingFileId === file.id}
                          onClick={() => void handleFileAction(file, 'preview')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F4F7FA] bg-[#091929] border border-[#16404A] hover:border-[#00F6C5]/55 hover:text-[#00F6C5] rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loadingFileId === file.id}
                        onClick={() => void handleFileAction(file, 'download')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
                      >
                        {isExternal ? <ExternalLink className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                        {loadingFileId === file.id
                          ? 'Loading...'
                          : isExternal
                            ? 'Open File'
                            : 'Download'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MESSAGES */}
      {activeTab === 'messages' && vis.showMessages && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#F4F7FA]">Project Conversation</h2>
            {messages.length === 0 ? (
              <p className="text-sm text-[#AABBC7] py-6 text-center">
                No messages yet. Use the form to send feedback or ask a question about your project.
              </p>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {messages.map((m) => {
                  const isClient = m.sender === 'client';
                  return (
                    <div
                      key={m.id}
                      className={`p-4 rounded-xl border text-sm space-y-1.5 ${
                        isClient
                          ? 'bg-[#00F6C5] text-[#091929] border-[#00F6C5] font-semibold ml-6 sm:ml-12'
                          : 'bg-[#091929] text-[#F4F7FA] border-[#16404A] mr-6 sm:mr-12'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className={isClient ? 'text-[#091929] font-semibold' : 'text-[#00F6C5] font-medium'}>
                          {m.senderName} · {m.kind}
                        </span>
                        <span className={isClient ? 'text-[#091929]/75 font-normal' : 'text-[#AABBC7]'}>
                          {formatDateTime(m.createdAt)}
                        </span>
                      </div>
                      <p className={`leading-relaxed whitespace-pre-line ${isClient ? 'font-medium text-[#091929]' : ''}`}>{m.body}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendMessage}
            className="lg:col-span-5 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#F4F7FA]">Send Message or Feedback</h3>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#F4F7FA]">Message type</span>
              <select
                value={msgKind}
                onChange={(e) => setMsgKind(e.target.value as 'message' | 'revision' | 'feedback')}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              >
                <option value="message">General Message</option>
                <option value="revision">Revision Request</option>
                <option value="feedback">Project Feedback</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#F4F7FA]">Your message</span>
              <textarea
                rows={4}
                required
                maxLength={2500}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Share feedback, request a revision, or ask a question..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg focus:bg-[#091929]"
              />
            </label>
            <button
              type="submit"
              disabled={sendingMsg || !msgBody.trim()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {sendingMsg ? 'Sending...' : 'Send to Genius Digital'}
            </button>
          </form>
        </div>
      )}

      {/* Invoice Preview Modal */}
      {previewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-3xl w-full my-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0F2532] border border-[#16404A] rounded-xl px-4 py-3 no-print">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadInvoicePdf(previewInvoice, payments, settings)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-primary cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download A4 Invoice PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-secondary cursor-pointer"
                >
                  Print Invoice
                </button>
                {payments
                  .filter((p) => p.invoiceId === previewInvoice.id)
                  .slice(0, 1)
                  .map((latestPay) => (
                    <button
                      key={latestPay.id}
                      type="button"
                      onClick={() => void downloadReceiptPdf(latestPay, previewInvoice, settings)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-secondary cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Receipt PDF
                    </button>
                  ))}
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="p-2 text-[#AABBC7] hover:text-[#00F6C5] hover:bg-[#091929] rounded-lg cursor-pointer"
                aria-label="Close invoice preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <DocumentLetterhead
              title="INVOICE"
              reference={previewInvoice.invoiceNumber}
              statusLabel={previewInvoice.paymentStatus}
              settings={settings}
            >
              <div className="space-y-5 text-sm">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#EEF6F8] border border-[#CADBE2] rounded-xl p-4 text-xs">
                  <div>
                    <p className="text-[10px] font-medium text-[#4E6472] uppercase">Issue Date</p>
                    <p className="font-semibold text-[#091929] mt-0.5">{formatDate(previewInvoice.issueDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium text-[#4E6472] uppercase">Due Date</p>
                    <p className="font-semibold text-[#091929] mt-0.5">{formatDate(previewInvoice.dueDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium text-[#4E6472] uppercase">Paid</p>
                    <p className="font-semibold text-[#00A68F] tabular-nums mt-0.5">{formatKes(previewInvoice.amountPaidKes)}</p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-[10px] font-medium text-[#4E6472] uppercase">Balance Due</p>
                    <p className="font-bold text-[#091929] tabular-nums mt-0.5">{formatKes(previewInvoice.balanceKes)}</p>
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold text-[#00A68F] uppercase">Project</p>
                  <p className="text-base font-bold text-[#091929]">{previewInvoice.projectName}</p>
                </div>

                <div className="overflow-x-auto border border-[#CADBE2] rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[#091929] text-[#F4F7FA] border-b-2 border-[#00F6C5]">
                        <th className="py-2.5 px-3 font-semibold">Item</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Qty</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Unit</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CADBE2] bg-white">
                      {previewInvoice.lineItems.map((l, idx) => (
                        <tr key={idx}>
                          <td className="py-2.5 px-3 text-[#091929] font-medium">{l.description}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#091929]">{l.quantity}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#4E6472]">{formatKes(l.unitPriceKes)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[#091929]">{formatKes(l.lineAmountKes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <div className="w-full sm:w-64 space-y-1 text-xs tabular-nums">
                    <div className="flex justify-between text-[#4E6472]">
                      <span>Subtotal</span>
                      <span className="text-[#091929]">{formatKes(previewInvoice.subtotalKes)}</span>
                    </div>
                    <div className="flex justify-between text-[#4E6472]">
                      <span>Tax ({previewInvoice.taxRatePct}%)</span>
                      <span className="text-[#091929]">{formatKes(previewInvoice.taxAmountKes)}</span>
                    </div>
                    <div className="flex justify-between text-[#4E6472]">
                      <span>Total</span>
                      <span className="font-semibold text-[#091929]">{formatKes(previewInvoice.totalKes)}</span>
                    </div>
                    <div className="flex justify-between text-[#00A68F]">
                      <span>Verified Paid</span>
                      <span>- {formatKes(previewInvoice.amountPaidKes)}</span>
                    </div>
                    <div className="flex justify-between items-center px-3 py-2 rounded-lg bg-[#091929] text-[#F4F7FA] font-bold text-sm mt-1">
                      <span>Balance Due</span>
                      <span className="text-[#00F6C5]">{formatKes(previewInvoice.balanceKes)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </DocumentLetterhead>
          </div>
        </div>
      )}

      {/* Inline File Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#16404A]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7FA] truncate">{previewFile.file.title}</p>
                <p className="text-xs text-[#AABBC7] truncate">{previewFile.file.fileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(previewFile.blobUrl, previewFile.file.fileName)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewFile.blobUrl);
                    setPreviewFile(null);
                  }}
                  className="p-1.5 text-[#AABBC7] hover:bg-[#091929] rounded-lg cursor-pointer"
                  aria-label="Close file preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#091929] p-4 flex items-center justify-center overflow-auto min-h-[360px]">
              {previewFile.file.mimeType.startsWith('image/') ? (
                <img
                  src={previewFile.blobUrl}
                  alt={previewFile.file.title}
                  className="max-h-[75vh] w-auto object-contain rounded-lg"
                />
              ) : (
                <iframe
                  title={previewFile.file.title}
                  src={previewFile.blobUrl}
                  className="w-full h-[75vh] border border-[#16404A] rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
