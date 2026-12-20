import { getRuntimeApiOrigin } from './runtimeUrls';

/**
 * Extracts a Google Drive file ID from common Drive share/view/thumbnail URLs.
 */
export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (!['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(host)) {
      return null;
    }
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return idParam;
    }
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (fileMatch?.[1]) {
      return fileMatch[1];
    }
    const dMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    if (dMatch?.[1]) {
      return dMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Normalizes player/team image URLs across relative uploads and Google Drive thumbnails.
 */
export function normalizeRemoteImageUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  // Web public static assets stay relative to the web origin
  if (trimmed.startsWith('/images/')) {
    return trimmed;
  }

  // API-hosted uploads resolve against the runtime API origin
  if (trimmed.startsWith('/')) {
    return `${getRuntimeApiOrigin()}${trimmed}`;
  }

  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w1000`;
  }

  return trimmed;
}

export function isRemoteHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
}

/**
 * Returns a same-origin proxied image URL for remote HTTP(S) images so desktop,
 * iOS Safari, Android Chrome, and <canvas> downloads avoid CORS/referer/redirect failures.
 */
export function buildProxiedImageUrl(rawUrl?: string | null, imageId?: string | null): string | null {
  const normalized = normalizeRemoteImageUrl(rawUrl);
  if (!normalized) return null;
  if (!isRemoteHttpUrl(normalized)) {
    return normalized;
  }
  return buildPlayerImageProxyPath(normalized, imageId);
}

/** Builds a stable React/cache identity from the immutable player ID and source URL. */
export function buildPlayerImageIdentity(imageId: string, rawUrl?: string | null): string {
  return `${String(imageId).trim()}:${normalizeRemoteImageUrl(rawUrl) || 'missing'}`;
}

function buildPlayerImageProxyPath(normalizedUrl: string, imageId?: string | null): string {
  const query = new URLSearchParams({ url: normalizedUrl });
  if (imageId?.trim()) query.set('identity', imageId.trim());
  return `/api/media-proxy?${query.toString()}`;
}

/**
 * Returns candidate URLs ordered cleanly for reliable browser display.
 */
export function getImageSourceCandidates(
  rawUrl?: string | null,
  preferProxy = true,
  imageId?: string | null
): string[] {
  const normalized = normalizeRemoteImageUrl(rawUrl);
  if (!normalized) return [];
  if (!isRemoteHttpUrl(normalized)) {
    return [normalized];
  }
  const proxied = buildPlayerImageProxyPath(normalized, imageId);
  return preferProxy ? [proxied, normalized] : [normalized, proxied];
}
