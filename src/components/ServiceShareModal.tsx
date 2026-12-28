import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalBehavior } from '../lib/useModalBehavior';
import {
  Check,
  Copy,
  ExternalLink,
  Instagram,
  Link2,
  MessageCircle,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildPlatformShareUrls,
  copyShareLink,
  getServiceOgImageUrl,
  isNativeShareSupported,
  triggerNativeShare,
  type ShareableService,
} from '../lib/share';

interface ServiceShareModalProps {
  service: ShareableService | null;
  onClose: () => void;
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.84c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.48H15.2c-1.24 0-1.63.77-1.63 1.56v1.89h2.78l-.44 2.9h-2.34V22C18.34 21.24 22 17.08 22 12.06z" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

export function ServiceShareModal({ service, onClose }: ServiceShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [platformNotice, setPlatformNotice] = useState<string | null>(null);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNativeAvailable(isNativeShareSupported());
  }, []);

  useEffect(() => {
    if (!service) return;
    setCopied(false);
    setPlatformNotice(null);
  }, [service]);

  useModalBehavior({
    isOpen: Boolean(service),
    onClose,
    scrollContainerRef: bodyScrollRef,
    resetKey: service?.slug || service?.id || null,
  });

  if (!service) return null;

  const { url, message, whatsapp, facebook, x } = buildPlatformShareUrls(service);
  const previewImg = getServiceOgImageUrl(service);

  const handleCopy = async (notice?: string) => {
    const ok = await copyShareLink(url);
    if (ok) {
      setCopied(true);
      setPlatformNotice(notice || 'Service link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2600);
    } else {
      setPlatformNotice('Could not copy automatically. Please copy the URL from the box below.');
    }
  };

  const handleNativePlatform = async (platformName: 'Instagram' | 'TikTok' | 'More apps') => {
    if (nativeAvailable) {
      const result = await triggerNativeShare(service);
      if (result === 'shared') {
        setPlatformNotice(`Opened your device share sheet for ${platformName}.`);
        return;
      }
      if (result === 'cancelled') {
        return;
      }
    }
    await handleCopy(
      `${platformName} does not support direct web link sharing on desktop. The link has been copied — paste it into ${platformName} or open this page on your phone to use the native share sheet.`,
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] bg-[#091929]/55 gd-modal-backdrop flex items-center justify-center p-3 sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-service-modal-title"
      onClick={onClose}
    >
      <div
        className="gd-dark-surface gd-modal-panel w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col bg-[#0F2532] text-white border border-[#16404A] rounded-2xl shadow-2xl shadow-[#091929]/45 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4 bg-[#091929] shrink-0">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00F6C5] inline-flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              Share Service
            </p>
            <h2
              id="share-service-modal-title"
              className="text-lg font-semibold text-white truncate"
            >
              {service.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] hover:border-[#00F6C5]/60 transition-colors cursor-pointer shrink-0"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={bodyScrollRef}
          className="p-5 sm:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto overscroll-contain"
        >
          {/* Social Link Preview Card */}
          <div className="rounded-xl border border-[#16404A] bg-[#091929] overflow-hidden">
            <div className="aspect-[1200/630] bg-[#091929] overflow-hidden border-b border-[#16404A]">
              <img
                src={previewImg}
                alt={`${service.title} social preview card`}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-3.5 space-y-1">
              <p className="text-[11px] font-mono text-[#00F6C5] truncate">
                {url.replace(/^https?:\/\//i, '')}
              </p>
              <p className="text-sm font-semibold text-white leading-snug">
                {service.title} | Genius Digital
              </p>
              <p className="text-xs text-[#AABBC7] line-clamp-2 leading-relaxed">
                {service.shortSummary}
              </p>
            </div>
          </div>

          {/* Share Message Preview */}
          <div className="rounded-xl border border-[#16404A] bg-[#091929]/70 px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#00F6C5] mb-1">
              Message Preview
            </p>
            <p className="text-xs text-[#CBD5E1] leading-relaxed break-words">{message}</p>
          </div>

          {/* Platform Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:bg-[#00F6C5]/10 text-white transition-colors text-xs font-semibold"
            >
              <MessageCircle className="w-5 h-5 text-[#00F6C5]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1">
                WhatsApp
                <ExternalLink className="w-3 h-3 opacity-60" aria-hidden="true" />
              </span>
            </a>

            <a
              href={facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:bg-[#00F6C5]/10 text-white transition-colors text-xs font-semibold"
            >
              <FacebookIcon className="w-5 h-5 text-[#00F6C5]" />
              <span className="inline-flex items-center gap-1">
                Facebook
                <ExternalLink className="w-3 h-3 opacity-60" aria-hidden="true" />
              </span>
            </a>

            <a
              href={x}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:bg-[#00F6C5]/10 text-white transition-colors text-xs font-semibold"
            >
              <XIcon className="w-5 h-5 text-[#00F6C5]" />
              <span className="inline-flex items-center gap-1">
                X (Twitter)
                <ExternalLink className="w-3 h-3 opacity-60" aria-hidden="true" />
              </span>
            </a>

            <button
              type="button"
              onClick={() => void handleNativePlatform('Instagram')}
              className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:bg-[#00F6C5]/10 text-white transition-colors text-xs font-semibold cursor-pointer"
            >
              <Instagram className="w-5 h-5 text-[#00F6C5]" aria-hidden="true" />
              <span>Instagram</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNativePlatform('TikTok')}
              className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5] hover:bg-[#00F6C5]/10 text-white transition-colors text-xs font-semibold cursor-pointer"
            >
              <TikTokIcon className="w-5 h-5 text-[#00F6C5]" />
              <span>TikTok</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                copied
                  ? 'border-[#00F6C5] bg-[#00F6C5] text-[#091929]'
                  : 'border-[#00BFA5]/60 bg-[#00BFA5]/15 hover:bg-[#00F6C5] hover:text-[#091929] text-[#00F6C5]'
              }`}
            >
              {copied ? (
                <Check className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Copy className="w-5 h-5" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied!' : 'Copy Link'}</span>
            </button>
          </div>

          {/* Native device share sheet shortcut on supported devices */}
          {nativeAvailable && (
            <button
              type="button"
              onClick={() => void handleNativePlatform('More apps')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#00F6C5]/50 bg-[#00F6C5]/10 hover:bg-[#00F6C5]/20 text-[#00F6C5] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4" aria-hidden="true" />
              Share via device apps (Instagram, TikTok, Messages &amp; more)
            </button>
          )}

          {/* Direct Copy URL Row */}
          <div className="flex items-center gap-2 p-2 rounded-xl border border-[#16404A] bg-[#091929]">
            <Link2 className="w-4 h-4 text-[#00F6C5] shrink-0 ml-1.5" aria-hidden="true" />
            <input
              type="text"
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Service share URL"
              className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[#F4F7FA] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                copied
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'bg-[#0F2532] border border-[#16404A] text-white hover:border-[#00F6C5] hover:text-[#00F6C5]'
              }`}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Live confirmation / fallback instructions */}
          {platformNotice && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#00BFA5]/50 bg-[#00BFA5]/12 px-3.5 py-2.5 text-xs text-[#E2FFF8] leading-relaxed"
            >
              {platformNotice}
            </div>
          )}

          {!nativeAvailable && !platformNotice && (
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              Instagram and TikTok use your phone&apos;s native share menu when available. On desktop browsers, clicking Instagram or TikTok copies the exact service link so you can paste it directly into your bio, story, or message.
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
