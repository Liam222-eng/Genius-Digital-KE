import React, { useEffect, useState } from 'react';
import { extractMediaAssetId, fetchMediaDataUrl } from '../lib/cmsRepository';
import { isValidSafeUrl } from '../lib/format';

interface CmsImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string;
  fallback?: React.ReactNode;
}

export function CmsImage({ src, fallback = null, alt, className, ...rest }: CmsImageProps) {
  const trimmed = (src || '').trim();
  const assetId = extractMediaAssetId(trimmed);
  const [resolved, setResolved] = useState<string | null>(() => {
    if (!trimmed) return null;
    if (assetId) return null;
    return isValidSafeUrl(trimmed) ? trimmed : null;
  });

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
    fetchMediaDataUrl(assetId).then((url) => {
      if (active) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [trimmed, assetId]);

  if (!resolved) {
    return <>{fallback}</>;
  }

  return <img src={resolved} alt={alt || ''} className={className} {...rest} />;
}
