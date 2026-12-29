import React, { useEffect, useState } from 'react';
import {
  extractMediaAssetId,
  fetchMediaDataUrl,
  subscribeMediaCacheInvalidation,
} from '../lib/cmsRepository';
import { isValidSafeUrl } from '../lib/format';

interface CmsImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string;
  fallback?: React.ReactNode;
  priority?: boolean;
}

export function CmsImage({
  src,
  fallback = null,
  alt,
  className,
  priority = false,
  loading,
  decoding,
  fetchPriority,
  ...rest
}: CmsImageProps) {
  const [cacheRev, setCacheRev] = useState(0);
  const trimmed = (src || '').trim();
  const assetId = extractMediaAssetId(trimmed);
  const [resolved, setResolved] = useState<string | null>(() => {
    if (!trimmed) return null;
    if (assetId) return null;
    return isValidSafeUrl(trimmed) ? trimmed : null;
  });

  useEffect(() => {
    if (!assetId) return undefined;
    return subscribeMediaCacheInvalidation((invalidatedId) => {
      if (invalidatedId === assetId) {
        setCacheRev((rev) => rev + 1);
      }
    });
  }, [assetId]);

  useEffect(() => {
    let active = true;
    if (!trimmed) {
      setResolved(null);
      return undefined;
    }
    if (!assetId) {
      setResolved(isValidSafeUrl(trimmed) ? trimmed : null);
      return undefined;
    }
    fetchMediaDataUrl(trimmed).then((url) => {
      if (active) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [trimmed, assetId, cacheRev]);

  if (!resolved) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolved}
      alt={alt || ''}
      className={className}
      loading={loading ?? (priority ? 'eager' : 'lazy')}
      decoding={decoding ?? (priority ? 'sync' : 'async')}
      fetchPriority={fetchPriority ?? (priority ? 'high' : undefined)}
      {...rest}
    />
  );
}
