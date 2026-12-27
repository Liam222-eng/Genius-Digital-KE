import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  User,
  X,
} from 'lucide-react';
import type { PageRoute, PortfolioItem } from '../types/models';
import { extractMediaAssetId, fetchMediaRawPayload } from '../lib/cmsRepository';
import { formatDate, isValidSafeUrl } from '../lib/format';
import { getProjectGallery } from '../lib/portfolioRepository';
import { SafeImage } from './SafeImage';

interface ProjectDetailModalProps {
  project: PortfolioItem | null;
  onClose: () => void;
  onNavigate: (route: PageRoute) => void;
  previewBadge?: string;
}

function isSafeExternalLink(url?: string): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) && isValidSafeUrl(trimmed);
}

export function ProjectDetailModal({
  project,
  onClose,
  onNavigate,
  previewBadge,
}: ProjectDetailModalProps) {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'gallery' | 'document' | 'video'>('gallery');
  const [inlineDocBlobUrl, setInlineDocBlobUrl] = useState<string | null>(null);
  const [inlineDocLoading, setInlineDocLoading] = useState(false);

  useEffect(() => {
    setActiveImageIdx(0);
    setViewMode('gallery');
  }, [project?.id]);

  useEffect(() => {
    if (!project) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [project, onClose]);

  useEffect(() => {
    let revokedUrl: string | null = null;
    let active = true;
    const rawDoc = project?.documentUrl?.trim() || '';
    const inlineId = extractMediaAssetId(rawDoc);

    if (!project || viewMode !== 'document' || !inlineId) {
      setInlineDocBlobUrl(null);
      setInlineDocLoading(false);
      return undefined;
    }

    setInlineDocLoading(true);
    fetchMediaRawPayload(inlineId)
      .then((payload) => {
        if (!active) return;
        if (!payload) {
          setInlineDocBlobUrl(null);
          return;
        }
        const binary = atob(payload.dataBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: payload.mimeType });
        revokedUrl = URL.createObjectURL(blob);
        setInlineDocBlobUrl(revokedUrl);
      })
      .catch(() => {
        if (active) setInlineDocBlobUrl(null);
      })
      .finally(() => {
        if (active) setInlineDocLoading(false);
      });

    return () => {
      active = false;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [project, viewMode]);

  if (!project) return null;

  const galleryItems = getProjectGallery(project);
  // Ensure main featured image is always included and displayed first when present
  const images = (() => {
    const out = [...galleryItems];
    if (project.coverImageUrl?.trim()) {
      const mainUrl = project.coverImageUrl.trim();
      const idx = out.findIndex((g) => g.url === mainUrl);
      if (idx > 0) {
        const [main] = out.splice(idx, 1);
        out.unshift(main);
      } else if (idx === -1) {
        out.unshift({ url: mainUrl, altText: project.title });
      }
    }
    return out;
  })();

  const safeIdx = Math.min(activeImageIdx, Math.max(0, images.length - 1));
  const currentImg = images[safeIdx];

  const hasDoc = Boolean(project.documentUrl && isValidSafeUrl(project.documentUrl));
  const isInlineDoc = Boolean(project.documentUrl && extractMediaAssetId(project.documentUrl));
  const resolvedDocSrc = isInlineDoc ? inlineDocBlobUrl : project.documentUrl;
  const hasVideo = Boolean(project.videoUrl && isValidSafeUrl(project.videoUrl));

  const servicesProvided = (project.servicesProvided || []).filter((s) => s.trim());
  const technologiesUsed = (project.technologiesUsed || []).filter((t) => t.trim());

  const hasLiveUrl = isSafeExternalLink(project.liveUrl);
  const hasExternalUrl = isSafeExternalLink(project.externalUrl);
  const hasCaseStudyUrl = isSafeExternalLink(project.caseStudyUrl);
  const hasAnyLink = hasLiveUrl || hasExternalUrl || hasCaseStudyUrl;

  const narrativeSections = [
    { label: 'Objectives', text: project.objectives?.trim() },
    { label: 'Challenges', text: project.challenges?.trim() },
    { label: 'Solution', text: project.solution?.trim() },
    { label: 'Results', text: project.results?.trim() },
  ].filter((sec): sec is { label: string; text: string } => Boolean(sec.text));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#091929]/75 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={onClose}
    >
      <div
        className="gd-dark-surface bg-[#0F2532] text-white w-full max-w-4xl rounded-2xl overflow-hidden border border-[#16404A] shadow-2xl shadow-[#091929]/45 my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#AABBC7]">
              <span className="text-[#00F6C5] font-medium">{project.category}</span>
              {project.projectType?.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{project.projectType.trim()}</span>
                </>
              )}
              {project.isSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Sample showcase</span>
                </>
              )}
              {previewBadge && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold">
                  {previewBadge}
                </span>
              )}
            </div>
            <h2 id="project-modal-title" className="text-xl sm:text-2xl font-semibold text-[#F4F7FA] mt-0.5">
              {project.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-[#16404A] bg-[#091929] flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] hover:border-[#00F6C5]/50 transition-colors shrink-0 cursor-pointer"
            aria-label="Close project detail"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          {/* Toggle between gallery, video, and embedded document viewer */}
          {(hasDoc || hasVideo) && (
            <div className="px-5 sm:px-6 pt-4 flex items-center justify-between gap-4 flex-wrap">
              <div className="inline-flex items-center gap-1 p-1 bg-[#091929] border border-[#16404A] rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    viewMode === 'gallery'
                      ? 'bg-[#00F6C5] text-[#091929]'
                      : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                  }`}
                >
                  Image Gallery ({images.length})
                </button>
                {hasVideo && (
                  <button
                    type="button"
                    onClick={() => setViewMode('video')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      viewMode === 'video'
                        ? 'bg-[#00F6C5] text-[#091929]'
                        : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                    }`}
                  >
                    Video Preview
                  </button>
                )}
                {hasDoc && (
                  <button
                    type="button"
                    onClick={() => setViewMode('document')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      viewMode === 'document'
                        ? 'bg-[#00F6C5] text-[#091929]'
                        : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    {project.documentLabel || 'Document Viewer'}
                  </button>
                )}
              </div>
              {hasDoc && resolvedDocSrc && (
                <a
                  href={resolvedDocSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] underline underline-offset-2"
                >
                  Open document
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          {/* Viewer body */}
          <div className="p-5 sm:p-6 space-y-6">
            {viewMode === 'gallery' ? (
              images.length > 0 ? (
                <div className="space-y-3">
                  <div className="relative aspect-[16/10] bg-[#091929] rounded-xl overflow-hidden border border-[#16404A]">
                    <SafeImage
                      src={currentImg?.url || ''}
                      alt={currentImg?.altText || `${project.title} — image ${safeIdx + 1}`}
                      className="w-full h-full object-cover"
                      fallbackLabel={project.title}
                    />
                    {images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveImageIdx((safeIdx - 1 + images.length) % images.length)}
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#091929]/85 text-[#F4F7FA] border border-[#16404A] flex items-center justify-center hover:border-[#00F6C5] hover:text-[#00F6C5] transition-colors cursor-pointer"
                          aria-label="Previous image"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveImageIdx((safeIdx + 1) % images.length)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#091929]/85 text-[#F4F7FA] border border-[#16404A] flex items-center justify-center hover:border-[#00F6C5] hover:text-[#00F6C5] transition-colors cursor-pointer"
                          aria-label="Next image"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>

                  {images.length > 1 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {images.map((g, idx) => (
                        <button
                          key={`${g.url}-${idx}`}
                          type="button"
                          onClick={() => setActiveImageIdx(idx)}
                          className={`w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-opacity ${
                            idx === safeIdx ? 'border-[#00F6C5] opacity-100' : 'border-[#16404A] opacity-60 hover:opacity-100'
                          }`}
                          aria-label={`View gallery image ${idx + 1}`}
                        >
                          <SafeImage
                            src={g.url}
                            alt={g.altText || ''}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="aspect-[16/9] bg-[#091929] rounded-xl border border-[#16404A] flex items-center justify-center text-sm text-[#AABBC7]">
                  No project images uploaded yet.
                </div>
              )
            ) : viewMode === 'video' && hasVideo ? (
              <div className="rounded-xl overflow-hidden border border-[#16404A] bg-[#091929]">
                <video
                  src={project.videoUrl}
                  controls
                  playsInline
                  className="w-full max-h-[460px] bg-black"
                >
                  Your browser does not support video playback.
                </video>
              </div>
            ) : (
              <div className="rounded-xl overflow-hidden border border-[#16404A] bg-[#091929] min-h-[260px] flex items-center justify-center">
                {inlineDocLoading ? (
                  <p className="text-xs text-[#AABBC7] p-6">Loading attached document...</p>
                ) : resolvedDocSrc ? (
                  <iframe
                    src={resolvedDocSrc}
                    title={project.documentLabel || `${project.title} document`}
                    className="w-full h-[460px] bg-white"
                  />
                ) : (
                  <p className="text-xs text-[#AABBC7] p-6">
                    Document preview is unavailable. Check access settings or attach a PDF.
                  </p>
                )}
              </div>
            )}

            {/* Metadata Row (only shown when actual values exist) */}
            {(project.clientName?.trim() || project.completionDate?.trim() || project.projectType?.trim()) && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 rounded-xl bg-[#091929] border border-[#16404A] text-xs text-[#AABBC7]">
                {project.clientName?.trim() && (
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#00F6C5]" aria-hidden="true" />
                    <span className="text-[#F4F7FA] font-medium">Client:</span> {project.clientName.trim()}
                  </span>
                )}
                {project.completionDate?.trim() && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#00F6C5]" aria-hidden="true" />
                    <span className="text-[#F4F7FA] font-medium">Completed:</span>{' '}
                    {formatDate(project.completionDate) !== '—'
                      ? formatDate(project.completionDate)
                      : project.completionDate.trim()}
                  </span>
                )}
                {project.projectType?.trim() && (
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#00F6C5]" aria-hidden="true" />
                    <span className="text-[#F4F7FA] font-medium">Type:</span> {project.projectType.trim()}
                  </span>
                )}
              </div>
            )}

            {/* Main details grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-2 border-t border-[#16404A]">
              <div className="md:col-span-8 space-y-5 pt-2">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#F4F7FA]">Project overview</h3>
                  <p className="text-sm text-[#AABBC7] leading-relaxed whitespace-pre-line">
                    {project.description || project.summary}
                  </p>
                </div>

                {narrativeSections.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    {narrativeSections.map((sec) => (
                      <div
                        key={sec.label}
                        className="rounded-xl bg-[#091929]/70 border border-[#16404A] p-4 space-y-1.5"
                      >
                        <h4 className="text-xs font-semibold text-[#00F6C5]">{sec.label}</h4>
                        <p className="text-xs text-[#AABBC7] leading-relaxed whitespace-pre-line">
                          {sec.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-4 space-y-4 pt-2">
                {servicesProvided.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-[#00F6C5] mb-1.5">Services provided</h3>
                    <ul className="space-y-1 text-xs text-[#AABBC7]">
                      {servicesProvided.map((svc) => (
                        <li key={svc} className="flex items-start gap-2">
                          <span className="w-1 h-1 rounded-full bg-[#00F6C5] mt-1.5 shrink-0" aria-hidden="true" />
                          <span>{svc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {technologiesUsed.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-[#00F6C5] mb-1.5">Technologies used</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {technologiesUsed.map((tech) => (
                        <span
                          key={tech}
                          className="px-2 py-0.5 text-[11px] rounded bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {project.deliverablesLabel?.trim() && (
                  <div>
                    <h3 className="text-xs font-semibold text-[#00F6C5]">Focus areas</h3>
                    <p className="text-xs text-[#AABBC7] mt-1">{project.deliverablesLabel.trim()}</p>
                  </div>
                )}

                {hasAnyLink && (
                  <div className="space-y-2 pt-1">
                    {hasLiveUrl && (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#00F6C5]/50 text-[#00F6C5] hover:bg-[#00F6C5]/10 transition-colors"
                      >
                        <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                        Visit Live Website
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {hasExternalUrl && (
                      <a
                        href={project.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#16404A] bg-[#091929] text-[#F4F7FA] hover:border-[#00F6C5]/50 hover:text-[#00F6C5] transition-colors"
                      >
                        View Project Link
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {hasCaseStudyUrl && (
                      <a
                        href={project.caseStudyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#16404A] bg-[#091929] text-[#F4F7FA] hover:border-[#00F6C5]/50 hover:text-[#00F6C5] transition-colors"
                      >
                        Read Case Study
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('quote');
                  }}
                  className="w-full px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
                >
                  Request a Similar Project
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
