import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OFFICIAL_CANVA_TEMPLATES, SOCKET_EVENTS } from '@auctionos/shared';
import { SoldPoster } from '../components/ui/SoldPoster';
import {
  OFFICIAL_MARQUEE_CARD_FRONT_URL,
  OFFICIAL_MYSTERY_CARD_BACK_URL
} from '../lib/marqueeAssets';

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

test('HostOwnerOnboardingPanel includes Edit Owner trigger and TeamsPage validates 120 chars & surfaces API errors', () => {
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
});
