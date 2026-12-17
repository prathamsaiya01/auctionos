import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MysteryMarqueeCard } from '../components/marquee/MysteryMarqueeCard';
import {
  getMarqueeAssetConfig,
  OFFICIAL_MYSTERY_CARD_BACK_URL
} from '../lib/marqueeAssets';

const defaultAssets = getMarqueeAssetConfig(null);

test('getMarqueeAssetConfig defaults cardBackImageUrl to official GKUG x AuctionOS asset', () => {
  assert.equal(defaultAssets.cardBackImageUrl, OFFICIAL_MYSTERY_CARD_BACK_URL);
  assert.equal(defaultAssets.cardBackImageUrl, '/images/marquee/mystery-marquee-card-back.jpg');
  assert.equal(defaultAssets.isCustomCardBack, false);
});

test('MysteryMarqueeCard renders official card back with object-contain and separate card numbers without leaking identity', () => {
  const availableHtml = renderToStaticMarkup(
    React.createElement(MysteryMarqueeCard, {
      card: {
        id: 'c1',
        cardNumber: 3,
        status: 'AVAILABLE',
        player: null,
        playerId: null
      },
      categoryLabel: "Men's",
      assets: defaultAssets,
      canSelect: true
    })
  );

  assert.match(availableHtml, /\/images\/marquee\/mystery-marquee-card-back\.jpg/);
  assert.match(availableHtml, /object-contain/);
  assert.match(availableHtml, /aspect-\[3\/4\]/);
  assert.match(availableHtml, /CARD 03/);
  assert.match(availableHtml, /SELECT CARD/);
  assert.doesNotMatch(availableHtml, /MARQUEE PLAYER/);

  const selectedHtml = renderToStaticMarkup(
    React.createElement(MysteryMarqueeCard, {
      card: {
        id: 'c2',
        cardNumber: 5,
        status: 'SELECTED',
        selectedByTeamId: 't1',
        selectedByTeam: {
          id: 't1',
          name: 'Mumbai Warriors',
          abbreviation: 'MBW',
          color: '#D99A27',
          logoUrl: null
        },
        selectionPosition: 1,
        player: null,
        playerId: null
      },
      categoryLabel: "Men's",
      assets: defaultAssets,
      canSelect: false,
      isMySelection: true
    })
  );

  assert.match(selectedHtml, /\/images\/marquee\/mystery-marquee-card-back\.jpg/);
  assert.match(selectedHtml, /Mumbai Warriors/);
  assert.match(selectedHtml, /Pick #1/);
  assert.match(selectedHtml, /YOUR PICK/);
  assert.match(selectedHtml, /CARD 05/);
  assert.doesNotMatch(selectedHtml, /MARQUEE PLAYER/);
});

test('MysteryMarqueeCard renders REVEALED player identity and franchise allocation', () => {
  const revealedHtml = renderToStaticMarkup(
    React.createElement(MysteryMarqueeCard, {
      card: {
        id: 'c3',
        cardNumber: 2,
        status: 'REVEALED',
        selectedByTeamId: 't2',
        selectedByTeam: {
          id: 't2',
          name: 'Royal Strikers',
          abbreviation: 'RST',
          color: '#B51E22',
          logoUrl: null
        },
        selectionPosition: 2,
        playerId: 'p1',
        player: {
          id: 'p1',
          playerNumber: 7,
          fullName: 'Virat Marquee',
          role: 'BATSMAN',
          playerCategory: "Men's Marquee",
          basePrice: 5000,
          allocationStatus: 'MARQUEE_ALLOCATED',
          photoUrl: 'https://example.com/player.jpg'
        }
      },
      categoryLabel: "Men's",
      assets: defaultAssets,
      canSelect: false
    })
  );

  assert.match(revealedHtml, /MARQUEE PLAYER/);
  assert.match(revealedHtml, /Virat Marquee/);
  assert.match(revealedHtml, /Royal Strikers/);
  assert.match(revealedHtml, /BATSMAN/);
  assert.match(revealedHtml, /CARD 02/);
});

test('MysteryMarqueeCard displays assigned player photo, name, number, and category in DIRECT_ONLY showcase mode', () => {
  const showcaseHtml = renderToStaticMarkup(
    React.createElement(MysteryMarqueeCard, {
      card: {
        id: 'c4',
        cardNumber: 1,
        status: 'AVAILABLE',
        playerId: 'p2',
        marqueeFee: 30000,
        player: {
          id: 'p2',
          playerNumber: 18,
          fullName: 'Smriti Showcase',
          role: 'BATSMAN',
          playerCategory: 'WOMEN',
          basePrice: 2000,
          allocationStatus: 'AVAILABLE',
          photoUrl: 'https://example.com/smriti.jpg'
        }
      },
      categoryLabel: 'WOMEN',
      assets: defaultAssets,
      showAssignedPlayer: true,
      canSelect: false
    })
  );

  assert.match(showcaseHtml, /MARQUEE PLAYER/);
  assert.match(showcaseHtml, /WOMEN/);
  assert.match(showcaseHtml, /#018/);
  assert.match(showcaseHtml, /Smriti Showcase/);
  assert.match(showcaseHtml, /smriti\.jpg/);
  assert.match(showcaseHtml, /ASSIGNED/);
});

test('MysteryMarqueeCard displays obvious UNASSIGNED state when showcase card has no player', () => {
  const unassignedHtml = renderToStaticMarkup(
    React.createElement(MysteryMarqueeCard, {
      card: {
        id: 'c5',
        cardNumber: 4,
        status: 'AVAILABLE',
        playerId: null,
        player: null
      },
      categoryLabel: 'LEGENDS',
      assets: defaultAssets,
      showAssignedPlayer: true,
      canSelect: false
    })
  );

  assert.match(unassignedHtml, /UNASSIGNED/);
  assert.match(unassignedHtml, /No Player Assigned/);
  assert.match(unassignedHtml, /CARD 04/);
});
