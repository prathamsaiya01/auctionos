import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlayerShowcaseModal, resolvePhotoOrientation } from '../components/players/PlayerShowcaseModal';

test('resolvePhotoOrientation classifies portrait, square, and landscape photographs accurately', () => {
  assert.equal(resolvePhotoOrientation(600, 900), 'portrait');
  assert.equal(resolvePhotoOrientation(800, 1000), 'portrait');
  assert.equal(resolvePhotoOrientation(800, 800), 'square');
  assert.equal(resolvePhotoOrientation(1200, 720), 'landscape');
  assert.equal(resolvePhotoOrientation(undefined, undefined), 'portrait');
});

test('PlayerShowcaseModal displays uncropped photo framing and omits bottom optional-stats banner', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlayerShowcaseModal, {
      isOpen: true,
      onClose: () => {},
      player: {
        id: 'p1',
        fullName: 'Kaushal Vasanji Maru',
        playerCategory: 'LEGENDS',
        role: 'ALL_ROUNDER',
        city: 'Mumbai',
        age: 50,
        battingStyle: 'RIGHT_HAND',
        bowlingStyle: 'NONE',
        basePrice: 2000,
        isVerified: true,
        photoUrl: 'https://drive.google.com/thumbnail?id=test123&sz=w800',
        lots: [{ sequenceOrder: 2 }],
        stats: {}
      }
    })
  );

  assert.match(html, /object-contain/);
  assert.doesNotMatch(html, /object-cover/);
  assert.doesNotMatch(html, /Core player profile loaded cleanly/);
  assert.doesNotMatch(html, /Detailed match statistics were marked optional/);
  assert.match(html, /Kaushal Vasanji Maru/);
  assert.match(html, /Lot #2/);
  assert.match(html, /Verified/);
  assert.match(html, /₹2,000/);
});
