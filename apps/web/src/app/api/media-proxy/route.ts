import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { extractGoogleDriveFileId } from '@/lib/mediaUrl';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '::1' ||
    lower === '[::1]'
  ) {
    return true;
  }

  // Strip IPv6 brackets if any
  const bare = lower.replace(/^\[|\]$/g, '');
  if (/^(fc|fd|fe80):/i.test(bare)) {
    return true;
  }

  // Block private IPv4 ranges
  const ipv4Match = bare.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  return false;
}

function buildUpstreamCandidates(rawUrl: string): URL[] {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return [];
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return [];
  }
  if (isPrivateOrBlockedHost(target.hostname)) {
    return [];
  }

  const driveId = extractGoogleDriveFileId(target.toString());
  if (driveId) {
    const encodedId = encodeURIComponent(driveId);
    return [
      new URL(`https://drive.google.com/thumbnail?id=${encodedId}&sz=w1000`),
      new URL(`https://lh3.googleusercontent.com/d/${encodedId}=w1000`),
      new URL(`https://drive.usercontent.google.com/download?id=${encodedId}&export=view`)
    ];
  }

  return [target];
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('url');
  if (!raw) {
    return NextResponse.json({ error: 'Missing image url query parameter.' }, { status: 400 });
  }
  const identity = request.nextUrl.searchParams.get('identity')?.trim() || '';
  const etag = `"${crypto.createHash('sha256').update(`${identity}:${raw}`).digest('hex').slice(0, 16)}"`;

  const candidates = buildUpstreamCandidates(raw);
  if (candidates.length === 0) {
    return NextResponse.json({ error: 'Disallowed or invalid image url.' }, { status: 400 });
  }

  let lastStatus = 502;
  let lastError = 'Unable to proxy remote image.';

  for (const targetUrl of candidates) {
    try {
      const upstream = await fetch(targetUrl.toString(), {
        redirect: 'follow',
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.9,*/*;q=0.5',
          'User-Agent': 'AuctionOS-MediaProxy/1.0'
        },
        signal: AbortSignal.timeout(12000)
      });

      if (!upstream.ok) {
        lastStatus = 502;
        lastError = `Upstream image request failed (${upstream.status}).`;
        continue;
      }

      // Also guard final redirected URL against SSRF
      if (upstream.url) {
        try {
          const finalHost = new URL(upstream.url).hostname;
          if (isPrivateOrBlockedHost(finalHost)) {
            return NextResponse.json({ error: 'Blocked redirect target.' }, { status: 403 });
          }
        } catch {
          // Ignore unparseable synthetic URLs in mocks
        }
      }

      const contentType = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType.startsWith('image/')) {
        lastStatus = 415;
        lastError = `Upstream response is not an image (${contentType || 'unknown'}).`;
        continue;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
        lastStatus = 413;
        lastError = 'Invalid or oversized image payload.';
        continue;
      }

      return new NextResponse(Buffer.from(arrayBuf), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          // Never allow shared CDN/Netlify Edge caches to collapse different ?url=... queries into one object
          'Cache-Control': 'private, max-age=3600, no-transform',
          'CDN-Cache-Control': 'no-store',
          'Netlify-CDN-Cache-Control': 'no-store',
          'Netlify-Vary': 'query=url|identity',
          Vary: 'Origin',
          ETag: etag,
          ...(identity ? { 'X-Media-Identity': identity.replace(/[^\w.:-]/g, '_') } : {}),
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    } catch (err: any) {
      lastStatus = 502;
      lastError = err?.message || 'Unable to proxy remote image.';
    }
  }

  return NextResponse.json({ error: lastError }, { status: lastStatus });
}
