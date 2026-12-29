import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import {
  extractMediaAssetId,
  fetchMediaDataUrl,
  subscribeMediaCacheInvalidation,
} from '../lib/cmsRepository';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  priority = false,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const [cacheRev, setCacheRev] = useState(0);
  const trimmed = (src || '').trim();
  const assetId = extractMediaAssetId(trimmed);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => (assetId ? '' : trimmed));

  useEffect(() => {
    if (!assetId) return undefined;
    return subscribeMediaCacheInvalidation((invalidatedId) => {
      if (invalidatedId === assetId) {
        setCacheRev((rev) => rev + 1);
      }
    });
  }, [assetId]);

  useEffect(() => {
    setFailed(false);
    if (!trimmed) {
      setResolvedSrc('');
      return undefined;
    }
    if (!assetId) {
      setResolvedSrc(trimmed);
      return undefined;
    }
    setResolvedSrc('');
    let active = true;
    fetchMediaDataUrl(trimmed).then((dataUrl) => {
      if (active) {
        if (dataUrl) setResolvedSrc(dataUrl);
        else setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [trimmed, assetId, cacheRev]);

  if (!trimmed || failed || (!resolvedSrc && !assetId)) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#0F2532] text-[#AABBC7] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 mb-2 text-[#00F6C5]" aria-hidden="true" />
        <span className="text-xs font-medium">{fallbackLabel || alt}</span>
      </div>
    );
  }

  if (!resolvedSrc) {
    return <div className={`bg-[#0F2532] animate-pulse ${className}`} aria-label={alt} />;
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : undefined}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
