import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X } from 'lucide-react';
import type { PageRoute, PortfolioItem } from '../types/models';
import { isValidSafeUrl } from '../lib/format';
import { SafeImage } from './SafeImage';

interface ProjectDetailModalProps {
  project: PortfolioItem | null;
  onClose: () => void;
  onNavigate: (route: PageRoute) => void;
}

export function ProjectDetailModal({ project, onClose, onNavigate }: ProjectDetailModalProps) {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'gallery' | 'document' | 'video'>('gallery');

  useEffect(() => {
    setActiveImageIdx(0);
    setViewMode('gallery');
  }, [project?.id]);

  useEffect(() => {
    if (!project) return;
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

  if (!project) return null;

  const images =
    project.galleryUrls && project.galleryUrls.length > 0
      ? project.galleryUrls
      : [project.coverImageUrl];
  const safeIdx = Math.min(activeImageIdx, Math.max(0, images.length - 1));
  const hasDoc = Boolean(project.documentUrl && isValidSafeUrl(project.documentUrl));
  const hasVideo = Boolean(project.videoUrl && isValidSafeUrl(project.videoUrl));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#0F2532] w-full max-w-4xl rounded-2xl overflow-hidden border border-[#16404A] shadow-2xl shadow-black/50 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#AABBC7]">
              <span className="text-[#00F6C5]">{project.category}</span>
              {project.isSample && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>Sample showcase</span>
                </>
              )}
            </p>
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

        {/* Toggle between gallery, video, and embedded document viewer */}
        {(hasDoc || hasVideo) && (
          <div className="px-6 pt-4 flex items-center justify-between gap-4 flex-wrap">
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
            {hasDoc && (
              <a
                href={project.documentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] underline underline-offset-2"
              >
                Open document in new tab
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {/* Viewer body */}
        <div className="p-6 space-y-6">
          {viewMode === 'gallery' ? (
            <div className="space-y-3">
              <div className="relative aspect-[16/10] bg-[#091929] rounded-xl overflow-hidden border border-[#16404A]">
                <SafeImage
                  src={images[safeIdx]}
                  alt={`${project.title} — image ${safeIdx + 1}`}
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
                  {images.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-opacity ${
                        idx === safeIdx ? 'border-[#00F6C5] opacity-100' : 'border-[#16404A] opacity-60 hover:opacity-100'
                      }`}
                      aria-label={`View gallery image ${idx + 1}`}
                    >
                      <SafeImage src={url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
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
            <div className="rounded-xl overflow-hidden border border-[#16404A] bg-[#091929]">
              <iframe
                src={project.documentUrl}
                title={project.documentLabel || `${project.title} document`}
                className="w-full h-[460px] bg-white"
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-4 border-t border-[#16404A]">
            <div className="md:col-span-8 space-y-2">
              <h3 className="text-sm font-semibold text-[#F4F7FA]">Project overview</h3>
              <p className="text-sm text-[#AABBC7] leading-relaxed">{project.description}</p>
            </div>
            <div className="md:col-span-4 space-y-4">
              {project.deliverablesLabel && (
                <div>
                  <h3 className="text-xs font-semibold text-[#00F6C5]">Focus areas</h3>
                  <p className="text-xs text-[#AABBC7] mt-1">{project.deliverablesLabel}</p>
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
  );
}
