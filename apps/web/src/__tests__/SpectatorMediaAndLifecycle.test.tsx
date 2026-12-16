import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import {
  extractGoogleDriveFileId,
  normalizeRemoteImageUrl,
  getImageSourceCandidates
} from '../lib/mediaUrl';
import { GET as mediaProxyGet } from '../app/api/media-proxy/route';
import { createZipBytes, crc32 } from '../lib/zipExport';
import { ResponsivePlayerImage } from '../components/ui/ResponsivePlayerImage';
import { ImageZoomViewerModal } from '../components/ui/ImageZoomViewerModal';
import { renderSoldPosterBlob } from '../lib/soldPosterRenderer';
import { resolveUnifiedLifecyclePhase } from '@auctionos/shared';

test('mediaUrl normalizes Google Drive links cleanly and prioritizes same-origin proxy', () => {
  const driveShare = 'https://drive.google.com/file/d/1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n/view?usp=sharing';
  assert.equal(extractGoogleDriveFileId(driveShare), '1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n');

  const normalized = normalizeRemoteImageUrl(driveShare);
  assert.equal(
    normalized,
    'https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w1000'
  );

  const candidates = getImageSourceCandidates(driveShare, true);
  assert.equal(candidates.length, 2);
  assert.match(candidates[0], /^\/api\/media-proxy\?url=/);
  assert.equal(candidates[1], normalized);

  const localStatic = getImageSourceCandidates('/images/posters/canva-sold-master-base.png', true);
  assert.deepEqual(localStatic, ['/images/posters/canva-sold-master-base.png']);
});

test('/api/media-proxy blocks SSRF targets, rejects HTML, and proxies valid image bytes with CORS', async () => {
  for (const blockedUrl of [
    'http://127.0.0.1:4000/uploads/secret.png',
    'http://192.168.1.10/test.jpg',
    'http://localhost:3000/icon.png',
    'ftp://example.com/file.png'
  ]) {
    const req = new NextRequest(`http://localhost/api/media-proxy?url=${encodeURIComponent(blockedUrl)}`);
    const res = await mediaProxyGet(req);
    assert.equal(res.status, 400, `Expected 400 for blocked URL ${blockedUrl}`);
  }

  const origFetch = globalThis.fetch;
  try {
    // Reject non-image HTML response cleanly
    globalThis.fetch = async () =>
      new Response('<html>Not an image</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      });
    const htmlReq = new NextRequest(
      `http://localhost/api/media-proxy?url=${encodeURIComponent('https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w800')}`
    );
    const htmlRes = await mediaProxyGet(htmlReq);
    assert.equal(htmlRes.status, 415);

    // Valid PNG image payload succeeds with permissive CORS headers
    const samplePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    globalThis.fetch = async () =>
      new Response(samplePng, {
        status: 200,
        headers: { 'content-type': 'image/png' }
      });
    const okRes = await mediaProxyGet(htmlReq);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('access-control-allow-origin'), '*');
    assert.equal(okRes.headers.get('content-type'), 'image/png');
    const body = new Uint8Array(await okRes.arrayBuffer());
    assert.deepEqual(body, samplePng);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('createZipBytes outputs valid PKZIP archive with verified CRC-32 and filenames', () => {
  const fileA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 10, 20, 30, 40]);
  const fileB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 50, 60, 70, 80]);
  const zip = createZipBytes([
    { name: 'Dhairya_Chheda_SOLD_GCCL.png', data: fileA },
    { name: 'Bharat_Chheda_SOLD_AA.png', data: fileB }
  ]);

  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // First Local File Header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(14, true), crc32(fileA));
  // EOCD signature PK\x05\x06 in last 22 bytes
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 12, true), 2);
});

test('ResponsivePlayerImage & ImageZoomViewerModal render accessible lazy-loaded and zoomable UI', () => {
  const html = renderToStaticMarkup(
    <ResponsivePlayerImage
      src="https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w800"
      alt="Dhairya Chheda"
      subtitle="Regular • ALL ROUNDER"
      zoomable={true}
      className="w-24 h-28"
    />
  );
  assert.match(html, /loading="lazy"/);
  assert.match(html, /decoding="async"/);
  assert.match(html, /object-cover/);
  assert.match(html, /object-top/);
  assert.match(html, /\/api\/media-proxy\?url=/);
  assert.match(html, /View full-size photograph of Dhairya Chheda/);

  const fallbackHtml = renderToStaticMarkup(
    <ResponsivePlayerImage src={null} alt="Pending Player" className="w-12 h-12" />
  );
  assert.equal(fallbackHtml.includes('<img'), false);
  assert.match(fallbackHtml, />PP</);

  const zoomHtml = renderToStaticMarkup(
    <ImageZoomViewerModal
      isOpen={true}
      onClose={() => {}}
      src="https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w800"
      alt="Dhairya Chheda"
      title="Dhairya Chheda"
    />
  );
  assert.match(zoomHtml, /Zoom in/);
  assert.match(zoomHtml, /Zoom out/);
  assert.match(zoomHtml, /Reset zoom to fit/);
  assert.match(zoomHtml, /Close image viewer/);
  assert.match(zoomHtml, /100%/);
});

test('renderSoldPosterBlob strictly throws instead of silently omitting a failed player photograph', async () => {
  const origDocument = (globalThis as any).document;
  const origFetch = globalThis.fetch;

  (globalThis as any).document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillStyle: '',
        fillRect: () => {}
      })
    })
  };
  globalThis.fetch = async () => new Response('Forbidden', { status: 403 });

  try {
    await assert.rejects(
      () =>
        renderSoldPosterBlob({
          playerName: 'Dhairya Chheda',
          playerRole: 'ALL_ROUNDER',
          playerPhotoUrl: 'https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w800',
          winningTeamName: 'GCC Legends',
          winningTeamAbbr: 'GCCL',
          finalPrice: 12000
        }),
      /Unable to embed player photograph for Dhairya Chheda/i
    );
  } finally {
    (globalThis as any).document = origDocument;
    globalThis.fetch = origFetch;
  }
});

test('Unified lifecycle phases drive mutually exclusive Marquee vs Live Auction spectator states', () => {
  const marqueeSetup = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'UPCOMING',
    auctionStatus: 'READY',
    marqueeStatus: 'CONFIGURATION_IN_PROGRESS'
  });
  const marqueeProgress = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'UPCOMING',
    auctionStatus: 'READY',
    marqueeStatus: 'SELECTION_IN_PROGRESS'
  });
  const marqueeRevealed = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'UPCOMING',
    auctionStatus: 'READY',
    marqueeStatus: 'REVEALED'
  });
  const liveAuction = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'LIVE',
    auctionStatus: 'LIVE',
    isAuctionPaused: false,
    marqueeStatus: 'COMPLETED'
  });
  const pausedAuction = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'LIVE',
    auctionStatus: 'PAUSED',
    isAuctionPaused: true,
    marqueeStatus: 'COMPLETED'
  });
  const completedAuction = resolveUnifiedLifecyclePhase({
    tournamentStatus: 'COMPLETED',
    auctionStatus: 'COMPLETED',
    marqueeStatus: 'COMPLETED'
  });

  assert.equal(marqueeSetup, 'MARQUEE_SETUP');
  assert.equal(marqueeProgress, 'MARQUEE_IN_PROGRESS');
  assert.equal(marqueeRevealed, 'MARQUEE_REVEALED');
  assert.equal(liveAuction, 'LIVE_AUCTION');
  assert.equal(pausedAuction, 'AUCTION_PAUSED');
  assert.equal(completedAuction, 'AUCTION_COMPLETED');
});
