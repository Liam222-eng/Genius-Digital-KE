import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CYBER_DOCUMENT_TYPES,
  CYBER_ENGAGEMENT_STATUSES,
  CYBER_SERVICE_CATEGORIES,
  CYBER_SERVICE_PRICING_VISIBILITIES,
  CYBER_SERVICE_PUBLICATION_STATUSES,
  type AdminMemberRecord,
  type AuditLogRecord,
  type ClientRecord,
  type CyberDocumentType,
  type CyberEngagementRequestRecord,
  type CyberEngagementStatus,
  type CyberRequestDocumentRecord,
  type CyberServiceCatalogItem,
  type CyberServiceCategory,
  type CyberServicePricingVisibility,
  type CyberServicePublicationStatus,
  type CyberServiceRequestRecord,
  type MediaAssetRecord,
  type PortalProjectRecord,
  type QuoteStatus,
  type SelectedServiceLine,
  type SiteSettings,
} from '../../types/models';
import {
  attachFileToLinkedProjectDeliverables,
  convertCyberRequestToProject,
  createQuoteFromCyberRequest,
  deleteCyberEngagementRequest,
  deleteCyberRequestDocument,
  deleteCyberServiceItem,
  fetchAllCyberEngagementRequestsAdmin,
  fetchAllCyberServicesAdmin,
  fetchCyberRequestDocumentContent,
  fetchCyberRequestDocuments,
  saveCyberServiceItem,
  setCyberServicePublicationStatus,
  updateCyberEngagementRequest,
  uploadCyberRequestDocument,
} from '../../lib/cyberServicesRepository';
import {
  buildCyberRequestsCsv,
  bytesToReadableSize,
  canTransitionCyberRequestStatus,
  computeCyberReportMetrics,
  CYBER_PENDING_STATUSES,
  decodeBase64ToBlob,
  formatCyberPricingLabel,
  formatProcessingDuration,
  slugifyCyberTitle,
} from '../../lib/cyberServicesUtils';
import { formatDate, formatDateTime, formatKes } from '../../lib/format';
import { MediaPickerModal } from './AdminCmsPanels';
import { AdminCyberRequestsPanel } from './AdminBusinessPanels';
import {
  DEFENSIVE_CYBER_SERVICE_TEMPLATES,
  findMatchingMediaImageUrl,
} from '../../data/defensiveCyberServices';

type SubTab = 'dashboard' | 'catalog' | 'requests' | 'reports' | 'assistance';

const STATUS_BADGE_STYLES: Record<CyberEngagementStatus, string> = {
  New: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
  'Under Review': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  'Awaiting Client Information': 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  'Awaiting Authorization': 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  'Quotation Required': 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  'Quotation Sent': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  Approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  'In Progress': 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40',
  Completed: 'bg-emerald-600/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/50',
  Declined: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  Cancelled: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
};

const PUB_BADGE_STYLES: Record<CyberServicePublicationStatus, string> = {
  draft: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  published: 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40',
  unpublished: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
  archived: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
};

interface CatalogDraft {
  id?: string;
  title: string;
  slug: string;
  category: CyberServiceCategory;
  shortDescription: string;
  fullDescription: string;
  imageUrl: string;
  featuresText: string;
  clientRequirementsText: string;
  estimatedDelivery: string;
  pricingVisibility: CyberServicePricingVisibility;
  priceKes: string;
  requiresAuthorization: boolean;
  featured: boolean;
  publicationStatus: CyberServicePublicationStatus;
  seoTitle: string;
  seoDescription: string;
}

function emptyCatalogDraft(): CatalogDraft {
  return {
    title: '',
    slug: '',
    category: CYBER_SERVICE_CATEGORIES[0],
    shortDescription: '',
    fullDescription: '',
    imageUrl: '',
    featuresText: '',
    clientRequirementsText: '',
    estimatedDelivery: '',
    pricingVisibility: 'quote',
    priceKes: '',
    requiresAuthorization: true,
    featured: false,
    publicationStatus: 'draft',
    seoTitle: '',
    seoDescription: '',
  };
}

function draftFromItem(item: CyberServiceCatalogItem): CatalogDraft {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    category: item.category,
    shortDescription: item.shortDescription,
    fullDescription: item.fullDescription,
    imageUrl: item.imageUrl || '',
    featuresText: (item.features || []).join('\n'),
    clientRequirementsText: (item.clientRequirements || []).join('\n'),
    estimatedDelivery: item.estimatedDelivery || '',
    pricingVisibility: item.pricingVisibility,
    priceKes: typeof item.priceKes === 'number' ? String(item.priceKes) : '',
    requiresAuthorization: item.requiresAuthorization,
    featured: item.featured,
    publicationStatus: item.publicationStatus,
    seoTitle: item.seoTitle || '',
    seoDescription: item.seoDescription || '',
  };
}

export interface AdminCyberServicesModuleProps {
  settings: SiteSettings;
  clients: ClientRecord[];
  clientsComplete?: boolean;
  projects: PortalProjectRecord[];
  admins: AdminMemberRecord[];
  auditLogs: AuditLogRecord[];
  mediaAssets: MediaAssetRecord[];
  legacyCyberRequests: CyberServiceRequestRecord[];
  onReloadDashboard: () => Promise<void>;
  onReloadAll: () => Promise<void>;
  onNotify: (msg: string) => void;
  onEditLegacyCyberServices?: () => void;
}

export function AdminCyberServicesModule({
  settings,
  clients,
  clientsComplete = false,
  projects,
  admins,
  auditLogs,
  mediaAssets,
  legacyCyberRequests,
  onReloadDashboard,
  onReloadAll,
  onNotify,
  onEditLegacyCyberServices,
}: AdminCyberServicesModuleProps) {
  const [subTab, setSubTab] = useState<SubTab>('dashboard');
  const [services, setServices] = useState<CyberServiceCatalogItem[]>([]);
  const [requests, setRequests] = useState<CyberEngagementRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Catalog filters & editor
  const [catSearch, setCatSearch] = useState('');
  const [catCategoryFilter, setCatCategoryFilter] = useState('All');
  const [catStatusFilter, setCatStatusFilter] = useState('All');
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogDraft, setCatalogDraft] = useState<CatalogDraft>(emptyCatalogDraft());
  const [slugTouched, setSlugTouched] = useState(false);
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [catalogFormError, setCatalogFormError] = useState<string | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [deletingService, setDeletingService] = useState<CyberServiceCatalogItem | null>(null);
  const [loadingStarterDrafts, setLoadingStarterDrafts] = useState(false);
  const [starterFeedback, setStarterFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Requests filters & detail drawer
  const [reqSearch, setReqSearch] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('All');
  const [reqCategoryFilter, setReqCategoryFilter] = useState('All');
  const [selectedReq, setSelectedReq] = useState<CyberEngagementRequestRecord | null>(null);
  const [reqDraft, setReqDraft] = useState<CyberEngagementRequestRecord | null>(null);
  const [savingReq, setSavingReq] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [deletingReq, setDeletingReq] = useState<CyberEngagementRequestRecord | null>(null);

  // Private documents state
  const [reqDocs, setReqDocs] = useState<CyberRequestDocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<CyberDocumentType>('Authorization Document');
  const [docDescription, setDocDescription] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [linkAsAuthDoc, setLinkAsAuthDoc] = useState(true);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [copyingDocId, setCopyingDocId] = useState<string | null>(null);

  // Quotation modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteLines, setQuoteLines] = useState<SelectedServiceLine[]>([]);
  const [quoteTaxPct, setQuoteTaxPct] = useState(settings.taxRatePct ?? 0);
  const [quoteValidityDays, setQuoteValidityDays] = useState(30);
  const [quoteScope, setQuoteScope] = useState('');
  const [quoteDelivery, setQuoteDelivery] = useState('');
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>('Quote Prepared');
  const [creatingQuote, setCreatingQuote] = useState(false);

  // Project conversion modal state
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projStartDate, setProjStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [projExpectedDate, setProjExpectedDate] = useState('');
  const [convertingProject, setConvertingProject] = useState(false);
  const [createdPortalUrl, setCreatedPortalUrl] = useState<string | null>(null);

  // Reports filters
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');

  const loadModuleData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [catalogList, requestList] = await Promise.all([
        fetchAllCyberServicesAdmin(),
        fetchAllCyberEngagementRequestsAdmin(),
      ]);
      setServices(catalogList);
      setRequests(requestList);
      setSelectedReq((prev) => {
        if (!prev) return null;
        const fresh = requestList.find((r) => r.id === prev.id);
        return fresh || null;
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load Cyber Services data. Check your permissions and try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModuleData();
  }, [loadModuleData]);

  const loadRequestDocs = useCallback(async (requestId: string) => {
    setLoadingDocs(true);
    try {
      const docs = await fetchCyberRequestDocuments(requestId);
      setReqDocs(docs);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load private documents.');
      setReqDocs([]);
    } finally {
      setLoadingDocs(false);
    }
  }, [onNotify]);

  const openRequestDetail = useCallback(
    (req: CyberEngagementRequestRecord) => {
      setSelectedReq(req);
      setReqDraft({ ...req });
      setReqError(null);
      setCreatedPortalUrl(null);
      setDocTitle('');
      setDocDescription('');
      setDocFile(null);
      setLinkAsAuthDoc(!req.authorizationDocumentId);
      void loadRequestDocs(req.id);
    },
    [loadRequestDocs],
  );

  // Real Firestore KPI calculations
  const kpis = useMemo(() => {
    const totalServices = services.length;
    const publishedServices = services.filter((s) => s.publicationStatus === 'published').length;
    const draftServices = services.filter((s) => s.publicationStatus === 'draft').length;
    const activeServices = services.filter((s) => s.publicationStatus !== 'archived').length;

    const totalRequests = requests.length;
    const pendingRequests = requests.filter((r) => CYBER_PENDING_STATUSES.has(r.status)).length;
    const inProgressRequests = requests.filter((r) => r.status === 'In Progress').length;
    const completedRequests = requests.filter((r) => r.status === 'Completed').length;

    return {
      totalServices,
      activeServices,
      draftServices,
      publishedServices,
      totalRequests,
      pendingRequests,
      inProgressRequests,
      completedRequests,
    };
  }, [services, requests]);

  const cyberAuditActivity = useMemo(
    () =>
      auditLogs
        .filter(
          (log) =>
            log.entityType === 'cyberServiceCatalog' ||
            log.entityType === 'cyberServiceRequests' ||
            log.action.toLowerCase().includes('cyber'),
        )
        .slice(0, 12),
    [auditLogs],
  );

  const visibleServices = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (catCategoryFilter !== 'All' && s.category !== catCategoryFilter) return false;
      if (catStatusFilter !== 'All' && s.publicationStatus !== catStatusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.shortDescription.toLowerCase().includes(q)
      );
    });
  }, [services, catSearch, catCategoryFilter, catStatusFilter]);

  const visibleRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (reqStatusFilter !== 'All' && r.status !== reqStatusFilter) return false;
      if (reqCategoryFilter !== 'All' && (r.serviceCategory || '') !== reqCategoryFilter) return false;
      if (!q) return true;
      return (
        r.referenceId.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.clientEmail.toLowerCase().includes(q) ||
        (r.organisation || '').toLowerCase().includes(q) ||
        r.serviceTitle.toLowerCase().includes(q)
      );
    });
  }, [requests, reqSearch, reqStatusFilter, reqCategoryFilter]);

  const reportMetrics = useMemo(
    () => computeCyberReportMetrics(requests, reportFrom || undefined, reportTo || undefined),
    [requests, reportFrom, reportTo],
  );

  const linkedProject = useMemo(
    () => (selectedReq?.linkedProjectId ? projects.find((p) => p.id === selectedReq.linkedProjectId) || null : null),
    [projects, selectedReq?.linkedProjectId],
  );

  const matchingClient = useMemo(() => {
    if (!selectedReq) return null;
    const emailLower = selectedReq.clientEmail.trim().toLowerCase();
    return (
      (selectedReq.clientId && clients.find((c) => c.id === selectedReq.clientId)) ||
      clients.find((c) => c.email.trim().toLowerCase() === emailLower) ||
      null
    );
  }, [clients, selectedReq]);

  const activeAdminOptions = useMemo(
    () => admins.filter((a) => a.active),
    [admins],
  );

  // ---- Catalogue Handlers ----

  const openCreateService = () => {
    setCatalogDraft(emptyCatalogDraft());
    setSlugTouched(false);
    setCatalogFormError(null);
    setCatalogModalOpen(true);
  };

  const openEditService = (item: CyberServiceCatalogItem) => {
    setCatalogDraft(draftFromItem(item));
    setSlugTouched(true);
    setCatalogFormError(null);
    setCatalogModalOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatalogFormError(null);
    setSavingCatalog(true);
    try {
      const features = catalogDraft.featuresText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const clientRequirements = catalogDraft.clientRequirementsText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const parsedPrice =
        catalogDraft.priceKes.trim() === '' ? undefined : Number(catalogDraft.priceKes.trim());

      await saveCyberServiceItem(
        {
          id: catalogDraft.id,
          title: catalogDraft.title,
          slug: catalogDraft.slug || slugifyCyberTitle(catalogDraft.title),
          category: catalogDraft.category,
          shortDescription: catalogDraft.shortDescription,
          fullDescription: catalogDraft.fullDescription,
          imageUrl: catalogDraft.imageUrl.trim() || undefined,
          features,
          clientRequirements,
          estimatedDelivery: catalogDraft.estimatedDelivery.trim() || undefined,
          pricingVisibility: catalogDraft.pricingVisibility,
          priceKes: parsedPrice,
          requiresAuthorization: catalogDraft.requiresAuthorization,
          featured: catalogDraft.featured,
          publicationStatus: catalogDraft.publicationStatus,
          seoTitle: catalogDraft.seoTitle.trim() || undefined,
          seoDescription: catalogDraft.seoDescription.trim() || undefined,
        },
        services,
      );
      setCatalogModalOpen(false);
      await loadModuleData();
      onNotify(
        catalogDraft.id
          ? `Updated cyber service "${catalogDraft.title.trim()}".`
          : `Created cyber service "${catalogDraft.title.trim()}".`,
      );
    } catch (err) {
      setCatalogFormError(err instanceof Error ? err.message : 'Could not save cyber service.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleChangeServiceStatus = async (
    item: CyberServiceCatalogItem,
    nextStatus: CyberServicePublicationStatus,
  ) => {
    try {
      await setCyberServicePublicationStatus(item, nextStatus);
      await loadModuleData();
      onNotify(`Set "${item.title}" to ${nextStatus}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update service publication status.');
    }
  };

  const handleConfirmDeleteService = async () => {
    if (!deletingService) return;
    try {
      await deleteCyberServiceItem(deletingService.id, deletingService.title);
      setDeletingService(null);
      await loadModuleData();
      onNotify(`Deleted cyber service "${deletingService.title}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete cyber service.');
    }
  };

  const missingDefensiveDrafts = useMemo(() => {
    const existingSlugs = new Set(services.map((s) => s.slug.trim().toLowerCase()));
    return DEFENSIVE_CYBER_SERVICE_TEMPLATES.filter(
      (tpl) => !existingSlugs.has(tpl.slug.toLowerCase()),
    );
  }, [services]);

  const handleLoadDefensiveDrafts = async () => {
    if (loadingStarterDrafts) return;
    if (missingDefensiveDrafts.length === 0) {
      const msg = 'All 10 defensive cybersecurity offerings already exist in the catalogue.';
      setStarterFeedback({ type: 'success', message: msg });
      onNotify(msg);
      return;
    }

    setLoadingStarterDrafts(true);
    setStarterFeedback(null);
    const runningList = [...services];
    let createdCount = 0;
    const failedTitles: string[] = [];

    for (const tpl of missingDefensiveDrafts) {
      try {
        const matchedImage = findMatchingMediaImageUrl(tpl, mediaAssets);
        const saved = await saveCyberServiceItem(
          {
            title: tpl.title,
            slug: tpl.slug,
            category: tpl.category,
            shortDescription: tpl.shortDescription,
            fullDescription: tpl.fullDescription,
            imageUrl: matchedImage,
            features: [...tpl.features],
            clientRequirements: [...tpl.clientRequirements],
            pricingVisibility: 'quote',
            requiresAuthorization: tpl.requiresAuthorization,
            featured: false,
            publicationStatus: 'draft',
            seoTitle: tpl.seoTitle,
            seoDescription: tpl.seoDescription,
          },
          runningList,
        );
        runningList.push(saved);
        createdCount += 1;
      } catch (err) {
        console.error(`Could not create defensive draft "${tpl.title}":`, err);
        failedTitles.push(tpl.title);
      }
    }

    const skippedCount = DEFENSIVE_CYBER_SERVICE_TEMPLATES.length - missingDefensiveDrafts.length;
    await loadModuleData();
    setLoadingStarterDrafts(false);

    if (failedTitles.length > 0) {
      const msg = `Created ${createdCount} draft(s) (${skippedCount} already existed). Failed for: ${failedTitles.join(', ')}.`;
      setStarterFeedback({ type: 'error', message: msg });
      onNotify(msg);
      return;
    }

    const msg = `Created ${createdCount} defensive cybersecurity draft offering(s)${
      skippedCount > 0 ? ` (${skippedCount} already existed)` : ''
    } with Request a Quote pricing. Review and publish each individually when ready.`;
    setStarterFeedback({ type: 'success', message: msg });
    onNotify(msg);
  };

  // ---- Request Handlers ----

  const handleSaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq || !reqDraft) return;
    setReqError(null);

    const check = canTransitionCyberRequestStatus(reqDraft, reqDraft.status);
    if (!check.allowed) {
      setReqError(check.reason || 'Authorization and scope must be approved first.');
      return;
    }

    setSavingReq(true);
    try {
      await updateCyberEngagementRequest(selectedReq.id, selectedReq.referenceId, reqDraft, selectedReq);
      await loadModuleData();
      setReqDraft((prev) => (prev ? { ...prev } : null));
      onNotify(`Saved updates for ${selectedReq.referenceId}.`);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Could not update cyber request.');
    } finally {
      setSavingReq(false);
    }
  };

  const handleConfirmDeleteRequest = async () => {
    if (!deletingReq) return;
    try {
      await deleteCyberEngagementRequest(deletingReq.id, deletingReq.referenceId);
      if (selectedReq?.id === deletingReq.id) {
        setSelectedReq(null);
        setReqDraft(null);
      }
      setDeletingReq(null);
      await loadModuleData();
      onNotify(`Deleted request ${deletingReq.referenceId}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete request.');
    }
  };

  // ---- Private Documents Handlers ----

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq || !docFile) return;
    if (!docTitle.trim()) {
      setReqError('Provide a document title before uploading.');
      return;
    }
    setUploadingDoc(true);
    setReqError(null);
    try {
      const uploaded = await uploadCyberRequestDocument(selectedReq.id, selectedReq.referenceId, {
        title: docTitle.trim(),
        docType,
        description: docDescription.trim() || undefined,
        file: docFile,
        linkAsAuthorizationDoc: linkAsAuthDoc && docType === 'Authorization Document',
      });
      setDocTitle('');
      setDocDescription('');
      setDocFile(null);
      await loadRequestDocs(selectedReq.id);
      if (linkAsAuthDoc && docType === 'Authorization Document') {
        await loadModuleData();
        setReqDraft((prev) =>
          prev
            ? {
                ...prev,
                authorizationDocumentId: uploaded.id,
                authorizationDocumentName: uploaded.fileName,
              }
            : null,
        );
      }
      onNotify(`Uploaded confidential document "${uploaded.title}".`);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Could not upload confidential document.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDownloadDoc = async (docMeta: CyberRequestDocumentRecord) => {
    if (!selectedReq) return;
    try {
      const payload = await fetchCyberRequestDocumentContent(selectedReq.id, docMeta.id);
      const blob = decodeBase64ToBlob(payload.dataBase64, payload.mimeType);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not download document.');
    }
  };

  const handleDeleteDoc = async (docMeta: CyberRequestDocumentRecord) => {
    if (!selectedReq) return;
    try {
      await deleteCyberRequestDocument(selectedReq.id, selectedReq.referenceId, docMeta.id, docMeta.title);
      await loadRequestDocs(selectedReq.id);
      onNotify(`Removed document "${docMeta.title}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete document.');
    }
  };

  const handleCopyDocToProject = async (docMeta: CyberRequestDocumentRecord, approveForClient: boolean) => {
    if (!selectedReq || !linkedProject) return;
    setCopyingDocId(docMeta.id);
    try {
      const payload = await fetchCyberRequestDocumentContent(selectedReq.id, docMeta.id);
      const blob = decodeBase64ToBlob(payload.dataBase64, payload.mimeType);
      const file = new File([blob], payload.fileName, { type: payload.mimeType });
      await attachFileToLinkedProjectDeliverables(linkedProject, {
        title: docMeta.title,
        docType: docMeta.docType,
        description: docMeta.description,
        file,
        approvedForClient: approveForClient,
      });
      await onReloadDashboard();
      onNotify(
        `Attached "${docMeta.title}" to project ${linkedProject.projectRef} (${
          approveForClient ? 'visible to client' : 'admin-only internal'
        }).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not attach document to project.');
    } finally {
      setCopyingDocId(null);
    }
  };

  // ---- Quotation & Project Integrations ----

  const openQuoteModal = (req: CyberEngagementRequestRecord) => {
    const matchedService = req.serviceId ? services.find((s) => s.id === req.serviceId) : undefined;
    const defaultPrice =
      matchedService &&
      (matchedService.pricingVisibility === 'starting' || matchedService.pricingVisibility === 'fixed') &&
      typeof matchedService.priceKes === 'number'
        ? matchedService.priceKes
        : 0;
    setQuoteLines([
      {
        serviceId: req.serviceId || `cyber-${req.referenceId}`,
        title: req.serviceTitle || 'Cybersecurity Consultation',
        unitLabel: matchedService?.pricingVisibility === 'starting' ? 'Starting from' : 'Engagement',
        quantity: 1,
        unitPriceKes: defaultPrice,
        lineAmountKes: defaultPrice,
      },
    ]);
    setQuoteTaxPct(settings.taxRatePct ?? 0);
    setQuoteValidityDays(30);
    setQuoteScope(
      [
        req.assessmentScope ? `Scope:\n${req.assessmentScope}` : '',
        req.excludedSystems ? `Exclusions:\n${req.excludedSystems}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    );
    setQuoteDelivery(matchedService?.estimatedDelivery || req.preferredTimeframe || '');
    setQuoteStatus('Quote Prepared');
    setQuoteModalOpen(true);
  };

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq) return;
    setCreatingQuote(true);
    setReqError(null);
    try {
      const quoteId = await createQuoteFromCyberRequest(selectedReq, {
        lineItems: quoteLines,
        taxRatePct: quoteTaxPct,
        validityDays: quoteValidityDays,
        scopeAndExclusions: quoteScope,
        estimatedDelivery: quoteDelivery,
        status: quoteStatus,
      });
      setQuoteModalOpen(false);
      await Promise.all([loadModuleData(), onReloadDashboard()]);
      setReqDraft((prev) =>
        prev
          ? {
              ...prev,
              linkedQuoteId: quoteId,
              status: quoteStatus === 'Sent to Customer' ? 'Quotation Sent' : 'Quotation Required',
            }
          : null,
      );
      onNotify(`Created quotation ${quoteId} from ${selectedReq.referenceId}.`);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Could not create quotation.');
    } finally {
      setCreatingQuote(false);
    }
  };

  const handleConvertProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq) return;
    setConvertingProject(true);
    setReqError(null);
    try {
      const res = await convertCyberRequestToProject(selectedReq, clients, {
        startDate: projStartDate || undefined,
        expectedCompletionDate: projExpectedDate || undefined,
        existingClientsComplete: clientsComplete,
      });
      setCreatedPortalUrl(res.accessUrl);
      setProjectModalOpen(false);
      await Promise.all([loadModuleData(), onReloadAll()]);
      setReqDraft((prev) =>
        prev
          ? {
              ...prev,
              clientId: res.clientId,
              linkedProjectId: res.project.id,
              status: prev.status === 'Approved' ? 'In Progress' : prev.status,
            }
          : null,
      );
      onNotify(`Converted ${selectedReq.referenceId} to project ${res.project.projectRef}.`);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Could not convert request to project.');
    } finally {
      setConvertingProject(false);
    }
  };

  const handleExportCsv = () => {
    const filtered = requests.filter((r) => {
      if (reportFrom) {
        const ms = r.createdAt ? Date.parse(r.createdAt) : Number.NaN;
        if (Number.isNaN(ms) || ms < Date.parse(`${reportFrom}T00:00:00.000Z`)) return false;
      }
      if (reportTo) {
        const ms = r.createdAt ? Date.parse(r.createdAt) : Number.NaN;
        if (Number.isNaN(ms) || ms > Date.parse(`${reportTo}T23:59:59.999Z`)) return false;
      }
      return true;
    });
    const csv = buildCyberRequestsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `genius-digital-cyber-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify(`Exported ${filtered.length} cyber request record(s) to CSV.`);
  };

  const quoteSubtotal = quoteLines.reduce(
    (sum, li) => sum + Math.max(1, Number(li.quantity) || 1) * Math.max(0, Number(li.unitPriceKes) || 0),
    0,
  );
  const quoteTaxAmt = Math.round((quoteSubtotal * Math.max(0, Number(quoteTaxPct) || 0)) / 100);
  const quoteTotal = quoteSubtotal + quoteTaxAmt;

  const tabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'catalog', label: 'Service Catalogue', icon: Layers, badge: services.length },
    { id: 'requests', label: 'Client Requests', icon: ClipboardList, badge: requests.length },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'assistance', label: 'Online Assistance Queue', icon: ShieldAlert, badge: legacyCyberRequests.length },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#008975]/10 dark:bg-[#00F6C5]/10 border border-[#008975]/35 dark:border-[#00F6C5]/35 flex items-center justify-center text-[#008975] dark:text-[#00F6C5]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Cyber Services</h2>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Defensive cybersecurity offerings, authorized client engagements, confidential docs, quotations &amp; project conversion.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/cyber-services"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 hover:text-[#007564] dark:hover:text-[#00F6C5] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Public Page
          </a>
          <button
            type="button"
            onClick={() => void loadModuleData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('catalog');
              openCreateService();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Cyber Service
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#DCE5EE] dark:border-[#16404A] pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                active
                  ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 border-[#008975]/50 dark:border-[#00F6C5]/50 text-[#008975] dark:text-[#00F6C5]'
                  : 'bg-white dark:bg-[#0F2532] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] hover:border-[#16404A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof t.badge === 'number' && (
                <span className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${active ? 'bg-[#008975]/20 dark:bg-[#00F6C5]/20 text-[#008975] dark:text-[#00F6C5]' : 'bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7]'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadModuleData()} className="underline cursor-pointer shrink-0">
            Retry
          </button>
        </div>
      )}

      {/* ==================== 1. DASHBOARD ==================== */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Total Offerings', value: kpis.totalServices, accent: 'text-[#091929] dark:text-[#F4F7FA]' },
              { label: 'Active Offerings', value: kpis.activeServices, accent: 'text-[#008975] dark:text-[#00F6C5]' },
              { label: 'Draft Offerings', value: kpis.draftServices, accent: 'text-amber-700 dark:text-amber-300' },
              { label: 'Published Offerings', value: kpis.publishedServices, accent: 'text-emerald-700 dark:text-emerald-300' },
              { label: 'Total Client Requests', value: kpis.totalRequests, accent: 'text-[#091929] dark:text-[#F4F7FA]' },
              { label: 'Pending Requests', value: kpis.pendingRequests, accent: 'text-amber-700 dark:text-amber-300' },
              { label: 'In-Progress Engagements', value: kpis.inProgressRequests, accent: 'text-[#008975] dark:text-[#00F6C5]' },
              { label: 'Completed Engagements', value: kpis.completedRequests, accent: 'text-emerald-700 dark:text-emerald-300' },
            ].map((card) => (
              <div key={card.label} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-1">
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{card.label}</p>
                <p className={`text-2xl font-semibold tabular-nums ${card.accent}`}>
                  {loading ? '—' : card.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Recent Client Requests</h3>
                <button
                  type="button"
                  onClick={() => setSubTab('requests')}
                  className="text-xs text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              {requests.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] py-6 text-center">
                  No cybersecurity consultation requests yet.
                </p>
              ) : (
                <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                  {requests.slice(0, 6).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSubTab('requests');
                        openRequestDetail(r);
                      }}
                      className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-[#EEF3F7]/50 dark:hover:bg-[#091929]/50 px-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">
                          {r.serviceTitle} <span className="text-[#475569] dark:text-[#AABBC7] font-normal">· {r.referenceId}</span>
                        </p>
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">
                          {r.clientName}{r.organisation ? ` (${r.organisation})` : ''} · {r.createdAt ? formatDate(r.createdAt) : '—'}
                        </p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 text-[10px] font-medium rounded-full border ${STATUS_BADGE_STYLES[r.status]}`}>
                        {r.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Recent Cyber Activity</h3>
              {cyberAuditActivity.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] py-6 text-center">
                  No cyber module activity recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                  {cyberAuditActivity.map((log) => (
                    <div key={log.id} className="py-2.5 space-y-0.5">
                      <p className="text-xs text-[#091929] dark:text-[#F4F7FA]">{log.summary || log.action}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                        {log.actorEmail || 'admin'} · {log.createdAt ? formatDateTime(log.createdAt) : '—'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2. SERVICE CATALOGUE ==================== */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Search title, slug, or category…"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] placeholder:text-[#AABBC7]/60"
              />
            </div>
            <select
              value={catCategoryFilter}
              onChange={(e) => setCatCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            >
              <option value="All">All categories</option>
              {CYBER_SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={catStatusFilter}
              onChange={(e) => setCatStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            >
              <option value="All">All statuses</option>
              {CYBER_SERVICE_PUBLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
              ))}
            </select>
            {missingDefensiveDrafts.length > 0 && (
              <button
                type="button"
                onClick={() => void handleLoadDefensiveDrafts()}
                disabled={loadingStarterDrafts || loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#007564] dark:text-[#00F6C5] hover:bg-[#008975]/20 dark:hover:bg-[#00F6C5]/20 disabled:opacity-50 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {loadingStarterDrafts
                  ? 'Saving Defensive Drafts…'
                  : `Load Defensive Drafts (${missingDefensiveDrafts.length})`}
              </button>
            )}
          </div>

          {starterFeedback && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${
                starterFeedback.type === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                  : 'border-[#008975]/35 dark:border-[#00F6C5]/35 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#091929] dark:text-[#F4F7FA]'
              }`}
            >
              <span>{starterFeedback.message}</span>
              <button
                type="button"
                onClick={() => setStarterFeedback(null)}
                aria-label="Dismiss status message"
                className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {visibleServices.length === 0 ? (
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-10 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-[#008975] dark:text-[#00F6C5]/60 mx-auto" />
              <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">No cyber services found</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
                Create a defensive cybersecurity offering manually, or load the 10 prepared defensive service drafts (saved as Draft with Request a Quote pricing so you can review and publish each individually).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {missingDefensiveDrafts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleLoadDefensiveDrafts()}
                    disabled={loadingStarterDrafts || loading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#007564] dark:text-[#00F6C5] hover:bg-[#008975]/20 dark:hover:bg-[#00F6C5]/20 disabled:opacity-50 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    {loadingStarterDrafts
                      ? 'Saving Defensive Drafts…'
                      : `Load ${missingDefensiveDrafts.length} Defensive Drafts`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={openCreateService}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Cyber Service
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleServices.map((item) => {
                const priceLabel = formatCyberPricingLabel(item);
                return (
                  <div key={item.id} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden flex flex-col">
                    {item.imageUrl ? (
                      <div className="h-36 bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden border-b border-[#DCE5EE] dark:border-[#16404A]">
                        <img src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="h-24 bg-[#F4F7FA] dark:bg-[#091929] border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-center text-[#16404A]">
                        <ShieldCheck className="w-8 h-8 text-[#008975] dark:text-[#00F6C5]/40" />
                      </div>
                    )}
                    <div className="p-4 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-[#008975] dark:text-[#00F6C5] truncate">{item.category}</p>
                          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] mt-0.5 line-clamp-2">{item.title}</h3>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 text-[10px] font-medium rounded-full border capitalize ${PUB_BADGE_STYLES[item.publicationStatus]}`}>
                          {item.publicationStatus}
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2">{item.shortDescription}</p>
                      <div className="flex flex-wrap gap-2 text-[10px] text-[#475569] dark:text-[#AABBC7]">
                        {priceLabel && (
                          <span className="px-2 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
                            {priceLabel}
                          </span>
                        )}
                        {item.requiresAuthorization && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                            Auth Required
                          </span>
                        )}
                        {item.featured && (
                          <span className="px-2 py-0.5 rounded bg-[#008975]/10 dark:bg-[#00F6C5]/10 border border-[#008975]/30 dark:border-[#00F6C5]/30 text-[#008975] dark:text-[#00F6C5]">
                            Featured
                          </span>
                        )}
                      </div>
                      <div className="pt-3 mt-auto border-t border-[#DCE5EE] dark:border-[#16404A] flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditService(item)}
                          className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                        >
                          Edit
                        </button>
                        {item.publicationStatus !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => void handleChangeServiceStatus(item, 'published')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-[#008975]/15 dark:bg-[#00F6C5]/15 border border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/25 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleChangeServiceStatus(item, 'unpublished')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                          >
                            <EyeOff className="w-3 h-3" />
                            Unpublish
                          </button>
                        )}
                        {item.publicationStatus !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => void handleChangeServiceStatus(item, 'archived')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-amber-300 cursor-pointer"
                          >
                            <Archive className="w-3 h-3" />
                            Archive
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeletingService(item)}
                          className="ml-auto inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          aria-label={`Delete ${item.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. CLIENT REQUESTS ==================== */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                placeholder="Search reference ID, client, org, or service…"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] placeholder:text-[#AABBC7]/60"
              />
            </div>
            <select
              value={reqStatusFilter}
              onChange={(e) => setReqStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            >
              <option value="All">All statuses</option>
              {CYBER_ENGAGEMENT_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={reqCategoryFilter}
              onChange={(e) => setReqCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            >
              <option value="All">All categories</option>
              {CYBER_SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {visibleRequests.length === 0 ? (
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-10 text-center text-xs text-[#475569] dark:text-[#AABBC7]">
              No client cybersecurity requests match the current filter.
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Auth / Scope</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A] text-xs">
                  {visibleRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#EEF3F7]/50 dark:hover:bg-[#091929]/50 transition-colors">
                      <td className="px-4 py-3 font-mono text-[#008975] dark:text-[#00F6C5] whitespace-nowrap">{r.referenceId}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{r.clientName}</p>
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{r.organisation || r.clientEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#091929] dark:text-[#F4F7FA]">{r.serviceTitle}</p>
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{r.serviceCategory || 'Consultation'}</p>
                      </td>
                      <td className="px-4 py-3">
                        {!r.requiresAuthorization ? (
                          <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Not required</span>
                        ) : r.authorizationApproved ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                            <Lock className="w-3.5 h-3.5" />
                            Pending approval
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${STATUS_BADGE_STYLES[r.status]}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                        {r.createdAt ? formatDate(r.createdAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openRequestDetail(r)}
                          className="px-3 py-1.5 text-[11px] font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
                        >
                          Manage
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

      {/* ==================== 4. REPORTS ==================== */}
      {subTab === 'reports' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">From date</span>
                <input
                  type="date"
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">To date</span>
                <input
                  type="date"
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              {(reportFrom || reportTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setReportFrom('');
                    setReportTo('');
                  }}
                  className="px-3 py-2 text-xs text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                >
                  Clear dates
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-1">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Requests in Period</p>
              <p className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{reportMetrics.totalRequests}</p>
            </div>
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-1">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Completed Engagements</p>
              <p className="text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">{reportMetrics.completedCount}</p>
            </div>
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-1">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Average Processing Time</p>
              <p className="text-base font-semibold text-[#008975] dark:text-[#00F6C5]">
                {formatProcessingDuration(reportMetrics.avgProcessingHours)}
              </p>
              {reportMetrics.processingSampleCount > 0 && (
                <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">
                  Based on {reportMetrics.processingSampleCount} completed request(s)
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              { title: 'Requests by Category', rows: reportMetrics.byCategory },
              { title: 'Status Distribution', rows: reportMetrics.byStatus },
              { title: 'Most Requested Services', rows: reportMetrics.mostRequestedServices },
            ].map((panel) => {
              const max = Math.max(1, ...panel.rows.map((r) => r.count));
              return (
                <div key={panel.title} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{panel.title}</h3>
                  {panel.rows.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7] py-4">No records in selected range.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {panel.rows.map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#091929] dark:text-[#F4F7FA] truncate">{row.label}</span>
                            <span className="text-[#008975] dark:text-[#00F6C5] font-semibold tabular-nums shrink-0">{row.count}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#00F6C5]"
                              style={{ width: `${Math.max(4, Math.round((row.count / max) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 5. LEGACY ONLINE ASSISTANCE QUEUE ==================== */}
      {subTab === 'assistance' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5 text-xs text-[#475569] dark:text-[#AABBC7]">
            Legacy online cyber &amp; government portal assistance requests (KRA, eCitizen, NTSA, etc.) submitted from the main Services page are preserved here without modifying existing records.
          </div>
          <AdminCyberRequestsPanel
            requests={legacyCyberRequests}
            settings={settings}
            onReload={onReloadDashboard}
            onNotify={onNotify}
            onEditCyberServices={onEditLegacyCyberServices}
          />
        </div>
      )}

      {/* ==================== CREATE / EDIT SERVICE MODAL ==================== */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#F4F7FA]/80 dark:bg-[#091929]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-3xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  {catalogDraft.id ? 'Edit Cyber Service' : 'Create Cyber Service'}
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Defensive cybersecurity service listing only. Do not list unauthorized or offensive services.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {catalogFormError && (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-800 dark:text-rose-200">
                {catalogFormError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Service Title *</span>
                <input
                  type="text"
                  required
                  value={catalogDraft.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setCatalogDraft((prev) => ({
                      ...prev,
                      title: nextTitle,
                      slug: slugTouched ? prev.slug : slugifyCyberTitle(nextTitle),
                    }));
                  }}
                  placeholder="e.g. Website Security Review"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Unique Slug *</span>
                <input
                  type="text"
                  required
                  value={catalogDraft.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setCatalogDraft((prev) => ({ ...prev, slug: slugifyCyberTitle(e.target.value) }));
                  }}
                  placeholder="website-security-review"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Category *</span>
                <select
                  value={catalogDraft.category}
                  onChange={(e) =>
                    setCatalogDraft((prev) => ({ ...prev, category: e.target.value as CyberServiceCategory }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {CYBER_SERVICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Publication Status</span>
                <select
                  value={catalogDraft.publicationStatus}
                  onChange={(e) =>
                    setCatalogDraft((prev) => ({
                      ...prev,
                      publicationStatus: e.target.value as CyberServicePublicationStatus,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {CYBER_SERVICE_PUBLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Short Description *</span>
              <input
                type="text"
                required
                maxLength={320}
                value={catalogDraft.shortDescription}
                onChange={(e) => setCatalogDraft((prev) => ({ ...prev, shortDescription: e.target.value }))}
                placeholder="Clear one-line summary shown on cards"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Full Description *</span>
              <textarea
                required
                rows={4}
                value={catalogDraft.fullDescription}
                onChange={(e) => setCatalogDraft((prev) => ({ ...prev, fullDescription: e.target.value }))}
                placeholder="Detailed defensive scope, methodology overview, and outcomes without guarantees."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Cover Image URL (optional)</span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={catalogDraft.imageUrl}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, imageUrl: e.target.value }))}
                  placeholder="https://... or choose from Media Library"
                  className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/15 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Media Library
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Features &amp; Deliverables (one per line)</span>
                <textarea
                  rows={4}
                  value={catalogDraft.featuresText}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, featuresText: e.target.value }))}
                  placeholder="Written findings summary&#10;Prioritized remediation checklist"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Client Requirements (one per line)</span>
                <textarea
                  rows={4}
                  value={catalogDraft.clientRequirementsText}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, clientRequirementsText: e.target.value }))}
                  placeholder="Signed authorization letter&#10;Primary technical contact"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Estimated Delivery</span>
                <input
                  type="text"
                  value={catalogDraft.estimatedDelivery}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, estimatedDelivery: e.target.value }))}
                  placeholder="e.g. 5–7 business days"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Pricing Visibility</span>
                <select
                  value={catalogDraft.pricingVisibility}
                  onChange={(e) =>
                    setCatalogDraft((prev) => ({
                      ...prev,
                      pricingVisibility: e.target.value as CyberServicePricingVisibility,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {CYBER_SERVICE_PRICING_VISIBILITIES.map((pv) => (
                    <option key={pv} value={pv}>
                      {pv === 'hidden'
                        ? 'Hidden'
                        : pv === 'starting'
                          ? 'Starting Price (KES)'
                          : pv === 'fixed'
                            ? 'Fixed Price (KES)'
                            : 'Request a Quote'}
                    </option>
                  ))}
                </select>
              </label>
              {(catalogDraft.pricingVisibility === 'starting' || catalogDraft.pricingVisibility === 'fixed') && (
                <label className="block space-y-1">
                  <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Price (KES) *</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={catalogDraft.priceKes}
                    onChange={(e) => setCatalogDraft((prev) => ({ ...prev, priceKes: e.target.value }))}
                    placeholder="e.g. 25000"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                  />
                </label>
              )}
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={catalogDraft.requiresAuthorization}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, requiresAuthorization: e.target.checked }))}
                  className="accent-[#00F6C5]"
                />
                Requires written client authorization &amp; approved scope
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={catalogDraft.featured}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, featured: e.target.checked }))}
                  className="accent-[#00F6C5]"
                />
                Featured offering
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO Title (optional)</span>
                <input
                  type="text"
                  maxLength={120}
                  value={catalogDraft.seoTitle}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, seoTitle: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO Description (optional)</span>
                <input
                  type="text"
                  maxLength={300}
                  value={catalogDraft.seoDescription}
                  onChange={(e) => setCatalogDraft((prev) => ({ ...prev, seoDescription: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCatalog}
                className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                {savingCatalog ? 'Saving…' : catalogDraft.id ? 'Save Changes' : 'Create Service'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MEDIA PICKER ==================== */}
      <MediaPickerModal
        open={mediaPickerOpen}
        assets={mediaAssets}
        defaultFolder="Services"
        acceptKinds={['image']}
        title="Choose Cyber Service Cover Image"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url) => {
          setCatalogDraft((prev) => ({ ...prev, imageUrl: url }));
          setMediaPickerOpen(false);
        }}
        onAssetsChanged={onReloadAll}
      />

      {/* ==================== REQUEST DETAIL MODAL ==================== */}
      {selectedReq && reqDraft && (
        <div className="fixed inset-0 z-50 bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-6 my-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-[#008975] dark:text-[#00F6C5]">{selectedReq.referenceId}</span>
                  <span className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${STATUS_BADGE_STYLES[selectedReq.status]}`}>
                    {selectedReq.status}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">{selectedReq.serviceTitle}</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  {selectedReq.clientName}{selectedReq.organisation ? ` · ${selectedReq.organisation}` : ''} · {selectedReq.clientEmail} · {selectedReq.clientPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReq(null);
                  setReqDraft(null);
                  setCreatedPortalUrl(null);
                }}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                aria-label="Close request modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reqError && (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-800 dark:text-rose-200">
                {reqError}
              </div>
            )}

            {/* Quick Integration Badges & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5">
              <div className="flex flex-wrap gap-2 text-[11px]">
                {selectedReq.linkedEnquiryId && (
                  <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                    Enquiry: <span className="text-[#091929] dark:text-[#F4F7FA] font-mono">{selectedReq.linkedEnquiryId}</span>
                  </span>
                )}
                {selectedReq.linkedQuoteId && (
                  <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                    Quote: <span className="text-[#008975] dark:text-[#00F6C5] font-mono">{selectedReq.linkedQuoteId}</span>
                  </span>
                )}
                {selectedReq.linkedProjectId && (
                  <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5]">
                    Project: <span className="font-mono">{linkedProject?.projectRef || selectedReq.linkedProjectId}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openQuoteModal(selectedReq)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/15 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Create Quotation
                </button>
                {!selectedReq.linkedProjectId && (
                  <button
                    type="button"
                    onClick={() => setProjectModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Convert to Project
                  </button>
                )}
              </div>
            </div>

            {createdPortalUrl && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                <p className="font-semibold">Project created and client linked successfully.</p>
                <p className="break-all font-mono text-[11px]">{createdPortalUrl}</p>
              </div>
            )}

            {/* Client Request Details */}
            <div className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-2 text-xs">
              <p className="text-[11px] font-semibold text-[#008975] dark:text-[#00F6C5]">Client Needs Description</p>
              <p className="text-[#091929] dark:text-[#F4F7FA] whitespace-pre-wrap">{selectedReq.needsDescription}</p>
              <div className="flex flex-wrap gap-x-6 gap-y-1 pt-2 text-[11px] text-[#475569] dark:text-[#AABBC7]">
                {selectedReq.targetUrl && (
                  <span>
                    Target URL: <span className="text-[#091929] dark:text-[#F4F7FA] break-all">{selectedReq.targetUrl}</span>
                  </span>
                )}
                {selectedReq.preferredTimeframe && (
                  <span>
                    Preferred Timeframe: <span className="text-[#091929] dark:text-[#F4F7FA]">{selectedReq.preferredTimeframe}</span>
                  </span>
                )}
                <span>
                  Submitted: <span className="text-[#091929] dark:text-[#F4F7FA]">{selectedReq.createdAt ? formatDateTime(selectedReq.createdAt) : '—'}</span>
                </span>
              </div>
            </div>

            {/* Authorization, Scope & Workflow Form */}
            <form onSubmit={handleSaveRequest} className="space-y-5">
              <div className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                    <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Client Authorization &amp; Scope</h4>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reqDraft.requiresAuthorization}
                      onChange={(e) => setReqDraft({ ...reqDraft, requiresAuthorization: e.target.checked })}
                      className="accent-[#00F6C5]"
                    />
                    Authorization required
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Authorized Organization / Individual</span>
                    <input
                      type="text"
                      value={reqDraft.authorizedEntity || ''}
                      onChange={(e) => setReqDraft({ ...reqDraft, authorizedEntity: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Approved Domain / System</span>
                    <input
                      type="text"
                      value={reqDraft.approvedDomainOrSystem || ''}
                      onChange={(e) => setReqDraft({ ...reqDraft, approvedDomainOrSystem: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Validity From</span>
                    <input
                      type="date"
                      value={reqDraft.authorizationValidFrom || ''}
                      onChange={(e) => setReqDraft({ ...reqDraft, authorizationValidFrom: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Validity Until</span>
                    <input
                      type="date"
                      value={reqDraft.authorizationValidUntil || ''}
                      onChange={(e) => setReqDraft({ ...reqDraft, authorizationValidUntil: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Assessment Scope (required min 10 chars before In Progress / Completed)</span>
                  <textarea
                    rows={3}
                    value={reqDraft.assessmentScope || ''}
                    onChange={(e) => setReqDraft({ ...reqDraft, assessmentScope: e.target.value })}
                    placeholder="List the exact approved domains, pages, or systems and review boundaries."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Excluded Systems</span>
                  <textarea
                    rows={2}
                    value={reqDraft.excludedSystems || ''}
                    onChange={(e) => setReqDraft({ ...reqDraft, excludedSystems: e.target.value })}
                    placeholder="Third-party SaaS platforms, payment processors, out-of-scope subdomains, etc."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                      Client self-confirmation: <span className={reqDraft.authorizationConfirmed ? 'text-emerald-700 dark:text-emerald-300 font-medium' : 'text-amber-700 dark:text-amber-300 font-medium'}>{reqDraft.authorizationConfirmed ? 'Confirmed' : 'Not confirmed'}</span>
                      {reqDraft.authorizationDocumentName && (
                        <> · Doc: <span className="text-[#091929] dark:text-[#F4F7FA]">{reqDraft.authorizationDocumentName}</span></>
                      )}
                    </p>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#008975] dark:text-[#00F6C5] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reqDraft.authorizationApproved}
                        onChange={(e) => setReqDraft({ ...reqDraft, authorizationApproved: e.target.checked })}
                        className="accent-[#00F6C5]"
                      />
                      Admin approves authorization &amp; scope
                    </label>
                    {selectedReq.authorizationApproved && selectedReq.authorizationReviewedByEmail && (
                      <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">
                        Approved by {selectedReq.authorizationReviewedByEmail} {selectedReq.authorizationApprovedAt ? `on ${formatDateTime(selectedReq.authorizationApprovedAt)}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Request Status</span>
                  <select
                    value={reqDraft.status}
                    onChange={(e) => setReqDraft({ ...reqDraft, status: e.target.value as CyberEngagementStatus })}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  >
                    {CYBER_ENGAGEMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Assigned Administrator</span>
                  <select
                    value={reqDraft.assignedAdminUid || ''}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const admin = activeAdminOptions.find((a) => a.uid === uid);
                      setReqDraft({
                        ...reqDraft,
                        assignedAdminUid: uid,
                        assignedAdminName: admin?.displayName || admin?.email || '',
                      });
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  >
                    <option value="">Unassigned</option>
                    {activeAdminOptions.map((a) => (
                      <option key={a.uid} value={a.uid}>
                        {a.displayName || a.email}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Internal Notes (admin-only)</span>
                <textarea
                  rows={3}
                  value={reqDraft.internalNotes || ''}
                  onChange={(e) => setReqDraft({ ...reqDraft, internalNotes: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <button
                  type="button"
                  onClick={() => setDeletingReq(selectedReq)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/35 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Request
                </button>
                <button
                  type="submit"
                  disabled={savingReq}
                  className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
                >
                  {savingReq ? 'Saving…' : 'Save Request Updates'}
                </button>
              </div>
            </form>

            {/* Private Documents Subcollection */}
            <div className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Private Engagement Documents</h4>
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                    Stored strictly inside admin-only Firestore subcollection (no public URLs). Max 600 KB per file.
                  </p>
                </div>
              </div>

              <form onSubmit={handleUploadDoc} className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5">
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document title (e.g. Signed Authorization)"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as CyberDocumentType)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {CYBER_DOCUMENT_TYPES.map((dt) => (
                    <option key={dt} value={dt}>{dt}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={docDescription}
                  onChange={(e) => setDocDescription(e.target.value)}
                  placeholder="Optional note / description"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <input
                  type="file"
                  required
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="text-[11px] text-[#475569] dark:text-[#AABBC7] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#00F6C5]/15 file:text-[#00F6C5] file:font-medium cursor-pointer"
                />
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2">
                  {docType === 'Authorization Document' ? (
                    <label className="inline-flex items-center gap-2 text-[11px] text-[#475569] dark:text-[#AABBC7] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linkAsAuthDoc}
                        onChange={(e) => setLinkAsAuthDoc(e.target.checked)}
                        className="accent-[#00F6C5]"
                      />
                      Link as primary Authorization Document for this request
                    </label>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={uploadingDoc || !docFile}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingDoc ? 'Uploading…' : 'Upload Secure Doc'}
                  </button>
                </div>
              </form>

              {loadingDocs ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Loading documents…</p>
              ) : reqDocs.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No confidential documents attached yet.</p>
              ) : (
                <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                  {reqDocs.map((d) => (
                    <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                          {d.title}{' '}
                          <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5]">
                            {d.docType}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">
                          {d.fileName} · {bytesToReadableSize(d.sizeBytes)} · {d.uploadedByEmail}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDownloadDoc(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                        {linkedProject && (
                          <button
                            type="button"
                            disabled={copyingDocId === d.id}
                            onClick={() => void handleCopyDocToProject(d, false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/15 disabled:opacity-50 cursor-pointer"
                          >
                            <Briefcase className="w-3 h-3" />
                            {copyingDocId === d.id ? 'Copying…' : 'Copy to Project'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteDoc(d)}
                          className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          aria-label={`Delete ${d.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CREATE QUOTATION MODAL ==================== */}
      {quoteModalOpen && selectedReq && (
        <div className="fixed inset-0 z-[60] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateQuote}
            className="w-full max-w-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4 my-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Create Quotation for {selectedReq.referenceId}
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Uses the existing Quotations system (`quotes` collection). No duplicate quote engine is created.
                </p>
              </div>
              <button type="button" onClick={() => setQuoteModalOpen(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {quoteLines.map((li, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={li.title}
                    onChange={(e) =>
                      setQuoteLines((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row)),
                      )
                    }
                    placeholder="Line item description"
                    className="col-span-6 px-2.5 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={li.quantity}
                    onChange={(e) => {
                      const nextQty = Math.max(1, Number(e.target.value) || 1);
                      setQuoteLines((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, quantity: nextQty, lineAmountKes: nextQty * row.unitPriceKes }
                            : row,
                        ),
                      );
                    }}
                    className="col-span-2 px-2.5 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={li.unitPriceKes}
                    onChange={(e) => {
                      const nextPrice = Math.max(0, Number(e.target.value) || 0);
                      setQuoteLines((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, unitPriceKes: nextPrice, lineAmountKes: row.quantity * nextPrice }
                            : row,
                        ),
                      );
                    }}
                    placeholder="KES"
                    className="col-span-3 px-2.5 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={quoteLines.length === 1}
                    onClick={() => setQuoteLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1.5 text-rose-700 dark:text-rose-300 disabled:opacity-30 cursor-pointer"
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setQuoteLines((prev) => [
                    ...prev,
                    {
                      serviceId: `line-${Date.now()}`,
                      title: '',
                      unitLabel: 'Engagement',
                      quantity: 1,
                      unitPriceKes: 0,
                      lineAmountKes: 0,
                    },
                  ])
                }
                className="text-xs text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
              >
                + Add line item
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Tax Rate (%)</span>
                <input
                  type="number"
                  min={0}
                  max={35}
                  value={quoteTaxPct}
                  onChange={(e) => setQuoteTaxPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Validity (Days)</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={quoteValidityDays}
                  onChange={(e) => setQuoteValidityDays(Number(e.target.value) || 30)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Initial Quote Status</span>
                <select
                  value={quoteStatus}
                  onChange={(e) => setQuoteStatus(e.target.value as QuoteStatus)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value="Quote Prepared">Quote Prepared</option>
                  <option value="Sent to Customer">Sent to Customer</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Scope &amp; Exclusions</span>
              <textarea
                rows={3}
                value={quoteScope}
                onChange={(e) => setQuoteScope(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Estimated Delivery Timeframe</span>
              <input
                type="text"
                value={quoteDelivery}
                onChange={(e) => setQuoteDelivery(e.target.value)}
                placeholder="e.g. 7 business days"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>

            <div className="bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3 flex flex-wrap justify-between gap-2 text-xs">
              <span className="text-[#475569] dark:text-[#AABBC7]">Subtotal: {formatKes(quoteSubtotal)} · Tax: {formatKes(quoteTaxAmt)}</span>
              <span className="font-semibold text-[#008975] dark:text-[#00F6C5]">Total: {formatKes(quoteTotal)}</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingQuote}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {creatingQuote ? 'Creating…' : 'Create Quotation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== CONVERT TO PROJECT MODAL ==================== */}
      {projectModalOpen && selectedReq && (
        <div className="fixed inset-0 z-[60] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConvertProject}
            className="w-full max-w-md bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Convert to Active Project</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              {matchingClient
                ? `Existing customer found (${matchingClient.fullName} · ${matchingClient.email}). No duplicate customer record will be created.`
                : `No existing customer found for ${selectedReq.clientEmail}. A customer record will be created automatically in Clients.`}
            </p>
            {selectedReq.requiresAuthorization && (!selectedReq.authorizationApproved || !(selectedReq.assessmentScope || '').trim()) && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-200">
                Warning: This request requires approved client authorization and a defined assessment scope before conversion.
              </div>
            )}
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Start Date</span>
              <input
                type="date"
                value={projStartDate}
                onChange={(e) => setProjStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Expected Completion Date</span>
              <input
                type="date"
                value={projExpectedDate}
                onChange={(e) => setProjExpectedDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={convertingProject}
                className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                {convertingProject ? 'Converting…' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== CONFIRM DELETE MODALS ==================== */}
      {deletingService && (
        <div className="fixed inset-0 z-[70] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Delete cyber service?</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Permanently remove <strong className="text-[#091929] dark:text-[#F4F7FA]">{deletingService.title}</strong> from the catalogue? Existing client requests will remain intact.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingService(null)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteService()}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingReq && (
        <div className="fixed inset-0 z-[70] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Delete request {deletingReq.referenceId}?</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              This removes the request record from Firestore. Linked enquiries, quotes, or projects are not deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingReq(null)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteRequest()}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
