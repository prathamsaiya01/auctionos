import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  clampPanOffset,
  clampZoomScale,
  computePinchZoom,
  computeStepZoom,
  getNextDoubleClickZoom
} from '../lib/imageZoom';
import { ZoomablePlayerPortrait } from '../components/ui/ZoomablePlayerPortrait';
import { PlayerSpotlight } from '../components/players/PlayerSpotlight';
import { buildPlayerImageIdentity } from '../lib/mediaUrl';

test('imageZoom helpers clamp scale, compute step/pinch/double-click zoom, and keep pan within container bounds', () => {
  assert.equal(clampZoomScale(0.2), ZOOM_MIN);
  assert.equal(clampZoomScale(10), ZOOM_MAX);
  assert.equal(clampZoomScale(Number.NaN), ZOOM_MIN);
  assert.equal(clampZoomScale(2.25), 2.25);

  assert.equal(computeStepZoom(1, 'in'), 1.5);
  assert.equal(computeStepZoom(4, 'in'), ZOOM_MAX);
  assert.equal(computeStepZoom(1, 'out'), ZOOM_MIN);
  assert.equal(computeStepZoom(2, 'out', 0.25), 1.75);

  assert.equal(computePinchZoom(1, 100, 180), 1.8);
  assert.equal(computePinchZoom(2, 100, 300), ZOOM_MAX);
  assert.equal(computePinchZoom(1.5, 0, 200), 1.5);

  assert.equal(getNextDoubleClickZoom(1), 2);
  assert.equal(getNextDoubleClickZoom(2), ZOOM_MIN);

  // At 1x scale, pan offset always resets to center
  assert.deepEqual(clampPanOffset({ x: 80, y: -60 }, 1, { width: 300, height: 400 }), {
    x: 0,
    y: 0
  });

  // At 2x on a 300x400 container, max pan is ±150 horizontally and ±200 vertically
  assert.deepEqual(clampPanOffset({ x: 240, y: -320 }, 2, { width: 300, height: 400 }), {
    x: 150,
    y: -200
  });
  assert.deepEqual(clampPanOffset({ x: 45, y: -90 }, 2, { width: 300, height: 400 }), {
    x: 45,
    y: -90
  });
});

test('ZoomablePlayerPortrait renders object-contain image, accessible zoom controls, and distinct player identities', () => {
  const html = renderToStaticMarkup(
    React.createElement(ZoomablePlayerPortrait, {
      imageId: 'player-men-1',
      src: 'https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w1000',
      alt: 'Arjun Patel',
      subtitle: 'MEN • BATSMAN'
    })
  );

  assert.match(html, /object-contain/);
  assert.match(html, /object-center/);
  assert.doesNotMatch(html, /object-cover/);
  assert.match(html, /aria-label="Zoom out"/);
  assert.match(html, /aria-label="Zoom in"/);
  assert.match(html, /aria-label="Reset zoom"/);
  assert.match(html, /100%/);
  assert.match(html, /data-image-id="player-men-1"/);

  // Switching players produces distinct identities so zoom state resets cleanly
  assert.notEqual(
    buildPlayerImageIdentity('player-men-1', 'https://example.com/a.jpg'),
    buildPlayerImageIdentity('player-women-2', 'https://example.com/b.jpg')
  );
});

test('PlayerSpotlight omits statistics grid across MEN, WOMEN, and LEGENDS and across all variants', () => {
  const categories = ['MEN', 'WOMEN', 'LEGENDS'] as const;
  const variants = ['auctioneer', 'owner', 'display'] as const;

  for (const category of categories) {
    for (const variant of variants) {
      const html = renderToStaticMarkup(
        React.createElement(PlayerSpotlight, {
          variant,
          player: {
            id: `player-${category.toLowerCase()}`,
            playerNumber: 7,
            fullName: `Sample ${category} Star`,
            category,
            role: 'ALL_ROUNDER',
            battingStyle: 'RIGHT_HAND',
            bowlingStyle: 'RIGHT_ARM_MEDIUM',
            city: 'Mumbai',
            age: 27,
            photoUrl: 'https://drive.google.com/thumbnail?id=1e6JrK8N0wD9kOsFuCCsy_8cHxkmY_W6n&sz=w1000'
          },
          lot: {
            sequenceOrder: 3,
            basePrice: 2000
          }
        })
      );

      assert.match(html, new RegExp(`Sample ${category} Star`));
      assert.match(html, /ALL ROUNDER/);
      assert.match(html, /RIGHT HAND/);
      assert.match(html, /RIGHT ARM MEDIUM/);
      assert.match(html, /₹2,000/);
      assert.match(html, /aria-label="Zoom in"/);
      assert.match(html, /aria-label="Zoom out"/);
      assert.match(html, /aria-label="Reset zoom"/);

      // No cricket match statistics labels should ever appear in PlayerSpotlight
      assert.doesNotMatch(html, />\s*Matches\s*</i);
      assert.doesNotMatch(html, />\s*Runs\s*</i);
      assert.doesNotMatch(html, />\s*Wickets\s*</i);
      assert.doesNotMatch(html, />\s*Average\s*</i);
      assert.doesNotMatch(html, />\s*Avg\s*</i);
      assert.doesNotMatch(html, />\s*Strike Rate\s*</i);
      assert.doesNotMatch(html, />\s*Economy\s*</i);
    }
  }
});

test('Public landing page matches GKUG typography to organizer title, removes sponsors bar, and PublicTournamentHub reuses ZoomablePlayerPortrait', () => {
  const pageSrc = fs.readFileSync(path.join(__dirname, '../app/page.tsx'), 'utf8');
  const hubSrc = fs.readFileSync(
    path.join(__dirname, '../components/public/PublicTournamentHub.tsx'),
    'utf8'
  );
  const spotlightSrc = fs.readFileSync(
    path.join(__dirname, '../components/players/PlayerSpotlight.tsx'),
    'utf8'
  );

  assert.match(pageSrc, /SHREE GOREGAON KVO JAIN PRAGATI MANDAL/);
  assert.match(
    pageSrc,
    /<h3 className="text-lg font-serif-royal font-bold text-royal-softCream">\s*SHREE GOREGAON KVO JAIN PRAGATI MANDAL\s*<\/h3>\s*<p className="text-lg font-serif-royal font-bold text-royal-softCream">\s*GKUG — Goregaon Kutchi United Group\s*<\/p>/
  );
  assert.doesNotMatch(pageSrc, /Official Sponsor/);
  assert.doesNotMatch(pageSrc, /Gokul Optics/);
  assert.doesNotMatch(pageSrc, /Gokul Bags/);
  assert.match(spotlightSrc, /<ZoomablePlayerPortrait/);
  assert.match(hubSrc, /<ZoomablePlayerPortrait/);
});
