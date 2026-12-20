import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_BID_TIERS,
  DEFAULT_FIXED_BID_INCREMENT,
  OFFICIAL_CANVA_TEMPLATES,
  SOCKET_EVENTS
} from '@auctionos/shared';
import { SoldPoster } from '../components/ui/SoldPoster';
import {
  OFFICIAL_MARQUEE_CARD_FRONT_URL,
  OFFICIAL_MYSTERY_CARD_BACK_URL
} from '../lib/marqueeAssets';
import { buildSoldPosterFilename } from '../lib/soldPosterRenderer';
import { buildPublicLeaguePosterRecords } from '../lib/publicPosterRecords';
import { createZipBytes } from '../lib/zipExport';

test('Admin Teams page includes Admin-only Edit Owner trigger, modal fields, validation, and PATCH /teams/:id/owner call', () => {
  const teamsPageSrc = fs.readFileSync(
    path.join(__dirname, '../app/tournaments/[id]/teams/page.tsx'),
    'utf8'
  );

  assert.match(teamsPageSrc, /canEditOwner\s*=\s*\['SUPER_ADMIN',\s*'ORG_ADMIN',\s*'TOURNAMENT_ADMIN'\]/);
  assert.match(teamsPageSrc, /data-testid=\{`edit-owner-btn-\$\{team\.id\}`\}/);
  assert.match(teamsPageSrc, /Edit Owner/);
  assert.match(teamsPageSrc, /title="Edit Franchise Owner"/);
  assert.match(teamsPageSrc, /Franchise Name/);
  assert.match(teamsPageSrc, /Current Owner Name/);
  assert.match(teamsPageSrc, /label="New Owner Name"/);
  assert.match(teamsPageSrc, /Save Changes/);
  assert.match(teamsPageSrc, /Cancel/);
  assert.match(teamsPageSrc, /New owner name cannot be empty\./);
  assert.match(teamsPageSrc, /api\.patch\(`\/teams\/\$\{editOwnerTeam\.id\}\/owner`/);
});

test('All spectator, auctioneer, owner, and poster views subscribe to TEAM_OWNER_UPDATED and surface updated owner names', () => {
  const files = [
    path.join(__dirname, '../app/auctions/[id]/owner/page.tsx'),
    path.join(__dirname, '../app/auctions/[id]/auctioneer/page.tsx'),
    path.join(__dirname, '../app/leagues/[id]/posters/page.tsx'),
    path.join(__dirname, '../components/public/PublicTournamentHub.tsx'),
    path.join(__dirname, '../app/page.tsx')
  ];

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.match(
      src,
      /SOCKET_EVENTS\.TEAM_OWNER_UPDATED/,
      `${path.basename(file)} must listen to SOCKET_EVENTS.TEAM_OWNER_UPDATED`
    );
  }

  assert.equal(SOCKET_EVENTS.TEAM_OWNER_UPDATED, 'team:owner:updated');
  const leagueSquadsSrc = fs.readFileSync(
    path.join(__dirname, '../components/owner/LeagueSquadsSection.tsx'),
    'utf8'
  );
  assert.match(leagueSquadsSrc, /Owner:\s*\{team\.ownerName\}/);
});

test('SoldPoster, soldPosterRenderer, and marqueeAssets read from centralized OFFICIAL_CANVA_TEMPLATES and preserve separate artworks', () => {
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.officialUrl,
    'https://canva.link/n3z1yc4aqewaim7'
  );
  assert.equal(
    OFFICIAL_MARQUEE_CARD_FRONT_URL,
    '/images/marquee/marquee-player-card-front-base.png'
  );
  assert.equal(
    OFFICIAL_MYSTERY_CARD_BACK_URL,
    '/images/marquee/mystery-marquee-card-back.jpg'
  );
  assert.notEqual(
    OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath,
    OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath
  );

  const rendererSrc = fs.readFileSync(
    path.join(__dirname, '../lib/soldPosterRenderer.ts'),
    'utf8'
  );
  assert.match(rendererSrc, /OFFICIAL_CANVA_TEMPLATES\.REGULAR_SOLD_POSTER\.baseAssetPath/);

  const html = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p-1',
        purchaseId: 'pur-1',
        playerName: 'Shashank Chheda',
        playerRole: 'ALL_ROUNDER',
        playerCategory: 'MEN',
        winningTeamName: 'GCC Legends',
        winningTeamId: '317e468b-8275-4de9-878c-17e79c8b22e0',
        winningTeamAbbr: 'GCCL',
        winningTeamOwnerName: 'Ankur',
        finalPrice: 30000
      }
    })
  );
  assert.match(html, /\/images\/posters\/canva-sold-master-base\.png/);
  assert.match(html, /GCC Legends/);
  assert.match(html, /DOWNLOAD OFFICIAL POSTER \(PNG\)/);
});

test('HostOwnerOnboardingPanel includes Edit Owner trigger, TeamsPage shows API error banner, and bid increment defaults are ₹2,000', () => {
  const onboardingSrc = fs.readFileSync(
    path.join(__dirname, '../components/host/HostOwnerOnboardingPanel.tsx'),
    'utf8'
  );
  assert.match(onboardingSrc, /data-testid=\{`onboarding-edit-owner-btn-\$\{team\.id\}`\}/);
  assert.match(onboardingSrc, /Edit Owner/);
  assert.match(onboardingSrc, /Owner name must not exceed 120 characters\./);

  const teamsPageSrc = fs.readFileSync(
    path.join(__dirname, '../app/tournaments/[id]/teams/page.tsx'),
    'utf8'
  );
  assert.match(teamsPageSrc, /Unable to Load Franchise Teams/);
  assert.match(teamsPageSrc, /trimmed\.length > 120/);

  assert.equal(DEFAULT_FIXED_BID_INCREMENT, 2000);
  assert.equal(DEFAULT_BID_TIERS[0].increment, 2000);

  const wizardSrc = fs.readFileSync(
    path.join(__dirname, '../components/tournaments/TournamentWizard.tsx'),
    'utf8'
  );
  assert.match(wizardSrc, /DEFAULT_FIXED_BID_INCREMENT/);
  assert.doesNotMatch(wizardSrc, /rules\?\.fixedIncrement \|\| 500/);

  const auctioneerSrc = fs.readFileSync(
    path.join(__dirname, '../app/auctions/[id]/auctioneer/page.tsx'),
    'utf8'
  );
  assert.match(auctioneerSrc, /DEFAULT_FIXED_BID_INCREMENT/);
});

test('Auctioneer POSTERS section exposes separate Official Marquee Player Card and Regular Sold Poster Canva links', () => {
  const auctioneerSrc = fs.readFileSync(
    path.join(__dirname, '../app/auctions/[id]/auctioneer/page.tsx'),
    'utf8'
  );
  assert.match(auctioneerSrc, /OFFICIAL_CANVA_TEMPLATES\.REGULAR_SOLD_POSTER\.officialUrl/);
  assert.match(auctioneerSrc, /OFFICIAL_CANVA_TEMPLATES\.MARQUEE_PLAYER_CARD\.officialUrl/);
  assert.match(auctioneerSrc, /Edit Marquee Player Card in Canva/);

  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.officialUrl,
    'https://canva.link/n3z1yc4aqewaim7'
  );
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.officialUrl,
    'https://canva.link/pmvdnlxqglir1ft'
  );
  assert.equal(OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.canvaDesignId, 'DAHdWFCWfXc');
});

test('SoldPoster renders RETAINED on Regular Sold plate and MARQUEE_DRAFT on Marquee Player Card plate', () => {
  const retainedHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'ret-p-1',
        purchaseId: 'retained-ret-1',
        playerName: 'Jinesh Gala',
        playerRole: 'BATSMAN',
        playerCategory: 'RETAINED',
        acquisitionType: 'RETAINED',
        winningTeamName: 'GCC Legends',
        winningTeamId: '317e468b-8275-4de9-878c-17e79c8b22e0',
        winningTeamAbbr: 'GCCL',
        finalPrice: 20000
      }
    })
  );
  assert.match(retainedHtml, /\/images\/posters\/canva-sold-master-base\.png/);
  assert.match(retainedHtml, /RETAINED/);
  assert.match(retainedHtml, /Jinesh Gala/);

  const marqueeHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'mq-p-1',
        purchaseId: 'pur-mq-1',
        playerName: 'Bhumi Malay Shah',
        playerRole: 'ALL_ROUNDER',
        playerCategory: 'WOMEN',
        acquisitionType: 'MARQUEE_DRAFT',
        posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef,
        winningTeamName: 'Sapphire Superqueens',
        winningTeamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
        winningTeamAbbr: 'SSQ',
        finalPrice: 30000
      }
    })
  );
  assert.match(marqueeHtml, /\/images\/marquee\/marquee-player-card-front-base\.png/);
  assert.match(marqueeHtml, /Bhumi Malay Shah/);
  assert.doesNotMatch(marqueeHtml, /\/images\/posters\/canva-sold-master-base\.png/);

  // Verify ZIP export & distinct filenames include Regular Sold, Marquee, and Retained posters
  const zipBytes = createZipBytes([
    {
      name: buildSoldPosterFilename({
        playerName: 'Aarav Patel',
        playerRole: 'BATSMAN',
        playerCategory: 'MEN',
        acquisitionType: 'AUCTION',
        winningTeamName: 'GCC Legends',
        winningTeamAbbr: 'GCCL',
        finalPrice: 12000
      }),
      data: new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    },
    {
      name: buildSoldPosterFilename({
        playerName: 'Bhumi Malay Shah',
        playerRole: 'ALL_ROUNDER',
        playerCategory: 'WOMEN',
        acquisitionType: 'MARQUEE_DRAFT',
        winningTeamName: 'Sapphire Superqueens',
        winningTeamAbbr: 'SSQ',
        finalPrice: 30000
      }),
      data: new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    },
    {
      name: buildSoldPosterFilename({
        playerName: 'Jinesh Gala',
        playerRole: 'BATSMAN',
        playerCategory: 'RETAINED',
        acquisitionType: 'RETAINED',
        winningTeamName: 'GCC Legends',
        winningTeamAbbr: 'GCCL',
        finalPrice: 20000
      }),
      data: new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    }
  ]);
  const zipText = Buffer.from(zipBytes).toString('utf8');
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.match(zipText, /Aarav_Patel_SOLD_GCCL\.png/);
  assert.match(zipText, /Bhumi_Malay_Shah_MARQUEE_SSQ\.png/);
  assert.match(zipText, /Jinesh_Gala_RETAINED_GCCL\.png/);
});

test('buildPublicLeaguePosterRecords includes Retained, Marquee, and Regular Sold players without duplicates', () => {
  const sampleTeams = [
    {
      id: 'tm-1',
      name: 'Chocovira Chargers',
      abbreviation: 'CHV',
      ownerName: 'Viveq Chheda',
      color: '#7C3AED',
      logoUrl: '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg',
      purchases: [
        {
          id: 'pur-reg-1',
          lotId: 'lot-1',
          acquisitionType: 'AUCTION',
          purchasePrice: 14000,
          player: {
            id: 'pl-reg-1',
            fullName: 'Aarav Patel',
            role: 'BATSMAN',
            playerCategory: 'MEN',
            photoUrl: null
          }
        },
        {
          id: 'pur-mq-1',
          lotId: null,
          acquisitionType: 'MARQUEE_DRAFT',
          purchasePrice: 30000,
          player: {
            id: 'pl-mq-1',
            fullName: 'Ankur Chheda',
            role: 'ALL_ROUNDER',
            playerCategory: 'MEN',
            photoUrl: null
          }
        }
      ],
      retainedPlayers: [
        {
          id: 'ret-1',
          playerId: 'pl-ret-1',
          retentionPrice: 10000,
          acquisitionType: 'RETAINED',
          playerName: 'Viveq Tusharrkant Chheda',
          playerRole: 'BOWLER',
          playerCategory: 'MEN',
          playerPhotoUrl: 'https://drive.google.com/thumbnail?id=1zOBwHeb514940JVWKYuh-CQ7_ov-ncGr&sz=w800',
          player: {
            id: 'pl-ret-1',
            fullName: 'Viveq Tusharrkant Chheda',
            role: 'BOWLER',
            playerCategory: 'MEN',
            photoUrl: 'https://drive.google.com/thumbnail?id=1zOBwHeb514940JVWKYuh-CQ7_ov-ncGr&sz=w800'
          }
        }
      ]
    }
  ];

  const records = buildPublicLeaguePosterRecords(sampleTeams, 'GOKUL CUP – MEN');
  assert.equal(records.length, 3);

  const mq = records.find((r) => r.purchaseId === 'pur-mq-1')!;
  assert.equal(mq.acquisitionType, 'MARQUEE_DRAFT');
  assert.equal(mq.posterTemplateRef, OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef);

  const ret = records.find((r) => r.purchaseId === 'retained-ret-1')!;
  assert.equal(ret.acquisitionType, 'RETAINED');
  assert.equal(ret.playerCategory, 'RETAINED');
  assert.equal(ret.posterTemplateRef, OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef);
  assert.equal(ret.finalPrice, 10000);
  assert.equal(ret.playerName, 'Viveq Tusharrkant Chheda');

  const reg = records.find((r) => r.purchaseId === 'pur-reg-1')!;
  assert.equal(reg.acquisitionType, 'AUCTION');
  assert.equal(reg.playerCategory, 'MEN');

  // Pre-auction state with only retainedPlayers (purchases: []) must NOT show 0 posters
  const preAuctionOnly = buildPublicLeaguePosterRecords(
    [{ ...sampleTeams[0], purchases: [] }],
    'GOKUL CUP – MEN'
  );
  assert.equal(preAuctionOnly.length, 1);
  assert.equal(preAuctionOnly[0].playerCategory, 'RETAINED');
});
