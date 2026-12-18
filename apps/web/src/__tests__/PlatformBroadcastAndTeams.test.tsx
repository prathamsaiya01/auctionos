import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  OFFICIAL_FRANCHISE_LOGO_ASSETS,
  createTeamSchema,
  resolveFranchiseLogoUrl,
  updateTeamSchema
} from '@auctionos/shared';
import { SoldCelebrationOverlay } from '../components/ui/SoldCelebrationOverlay';
import { PublicBudgetComparison } from '../components/public/PublicBudgetComparison';
import { PublicAuctionResults } from '../components/public/PublicAuctionResults';
import { PublicTeamSquadModal } from '../components/public/PublicTeamSquadModal';
import { TeamShield } from '../components/ui/TeamShield';
import { getSocket, disconnectSocket } from '../lib/socket';

test('SoldCelebrationOverlay renders unified SOLD popup with Image 4 structure and role-aware actions', () => {
  const adminHtml = renderToStaticMarkup(
    React.createElement(SoldCelebrationOverlay, {
      sale: {
        outcome: 'SOLD',
        purchaseId: 'pur-100',
        lotId: 'lot-100',
        playerId: 'player-100',
        lotNumber: 7,
        playerName: 'Mitesh Kantilal Keniya',
        playerRole: 'ALL_ROUNDER',
        finalPrice: 6000,
        winningTeamId: '60a6703a-0653-4ec2-8992-05570ace7ebe',
        winningTeamName: 'Tech Ninjas',
        winningTeamAbbr: 'TN',
        winningTeamColor: '#0F172A',
        winningTeamLogoUrl: null
      },
      showAdminActions: true,
      onNextPlayer: () => {},
      onDismiss: () => {}
    })
  );

  assert.match(adminHtml, /data-testid="auction-sold-overlay"/);
  assert.match(adminHtml, /PLAYER OFFICIALLY SOLD/);
  assert.match(adminHtml, /Mitesh Kantilal Keniya/);
  assert.match(adminHtml, /ACQUIRED BY/);
  assert.match(adminHtml, /Tech Ninjas/);
  assert.match(adminHtml, /FINAL PRICE/);
  assert.match(adminHtml, /₹6,000/);
  assert.match(adminHtml, /60a6703a-0653-4ec2-8992-05570ace7ebe\.webp/);
  assert.match(adminHtml, /NEXT PLAYER \[N\]/);
  assert.match(adminHtml, />Close</);

  const spectatorHtml = renderToStaticMarkup(
    React.createElement(SoldCelebrationOverlay, {
      sale: {
        outcome: 'SOLD',
        purchaseId: 'pur-100',
        lotId: 'lot-100',
        playerName: 'Mitesh Kantilal Keniya',
        finalPrice: 6000,
        winningTeamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
        winningTeamName: 'Chocovira Chargers',
        winningTeamAbbr: 'CHV',
        winningTeamLogoUrl: '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg'
      },
      showAdminActions: false,
      onDismiss: () => {}
    })
  );

  assert.match(spectatorHtml, /PLAYER OFFICIALLY SOLD/);
  assert.match(spectatorHtml, /Chocovira Chargers/);
  assert.match(spectatorHtml, />Close</);
  assert.doesNotMatch(spectatorHtml, /NEXT PLAYER \[N\]/);
});

test('SoldCelebrationOverlay renders distinct UNSOLD broadcast visual treatment without admin actions for owner/spectator', () => {
  const unsoldSpectatorHtml = renderToStaticMarkup(
    React.createElement(SoldCelebrationOverlay, {
      sale: {
        outcome: 'UNSOLD',
        eventId: 'unsold_lot-99_v5',
        purchaseId: 'unsold_lot-99_v5',
        lotId: 'lot-99',
        lotNumber: 9,
        playerName: 'Virat Tester',
        playerRole: 'BATSMAN',
        playerCategory: 'WOMEN',
        finalPrice: 2000,
        basePrice: 2000,
        winningTeamId: '',
        winningTeamName: 'UNSOLD',
        winningTeamAbbr: 'UNSOLD'
      },
      showAdminActions: false,
      onDismiss: () => {}
    })
  );

  assert.match(unsoldSpectatorHtml, /data-testid="auction-unsold-overlay"/);
  assert.match(unsoldSpectatorHtml, /PLAYER UNSOLD/);
  assert.match(unsoldSpectatorHtml, /Virat Tester/);
  assert.match(unsoldSpectatorHtml, /No Winning Bid/);
  assert.match(unsoldSpectatorHtml, /Base Price/);
  assert.match(unsoldSpectatorHtml, /₹2,000/);
  assert.doesNotMatch(unsoldSpectatorHtml, /ACQUIRED BY/);
  assert.doesNotMatch(unsoldSpectatorHtml, /PLAYER OFFICIALLY SOLD/);
  assert.doesNotMatch(unsoldSpectatorHtml, /NEXT PLAYER \[N\]/);
});

test('Tech Ninjas MEN logo asset is mapped cleanly and media asset path validation passes', () => {
  const tnId = '60a6703a-0653-4ec2-8992-05570ace7ebe';
  const expectedPath = `/images/franchises/${tnId}.webp`;
  assert.equal(OFFICIAL_FRANCHISE_LOGO_ASSETS[tnId], expectedPath);
  assert.equal(resolveFranchiseLogoUrl(null, tnId), expectedPath);

  assert.equal(
    updateTeamSchema.safeParse({
      name: 'Tech Ninjas',
      abbreviation: 'TN',
      ownerName: 'Bharat Chheda',
      logoUrl: expectedPath
    }).success,
    true
  );
  assert.equal(
    createTeamSchema.safeParse({
      tournamentId: '11111111-1111-4111-8111-111111111111',
      name: 'Tech Ninjas',
      abbreviation: 'TN',
      ownerName: 'Bharat Chheda',
      logoUrl: expectedPath
    }).success,
    true
  );
  assert.equal(
    updateTeamSchema.safeParse({ logoUrl: '/images/../secret.png' }).success,
    false
  );

  const tnTeam = {
    id: tnId,
    tournamentId: '06b06c32-c7da-4391-b57d-c039fc3d4703',
    name: 'Tech Ninjas',
    abbreviation: 'TN',
    ownerName: 'Bharat Chheda',
    color: '#475569',
    logoUrl: expectedPath,
    logoStatus: 'UPLOADED',
    initialPurse: 200000,
    remainingPurse: 190000,
    spentPurse: 10000,
    retainedCount: 1,
    retainedSpent: 10000,
    retainedPlayers: [
      {
        retentionId: 'ret-dhairav',
        playerId: 'p-dhairav',
        fullName: 'Dhairav B Chheda',
        playerNumber: 104,
        role: 'ALL_ROUNDER',
        playerCategory: 'Regular',
        retentionPrice: 10000
      }
    ],
    purchases: []
  };

  const shieldHtml = renderToStaticMarkup(
    <TeamShield
      abbreviation="TN"
      name="Tech Ninjas"
      teamId={tnId}
      logoUrl={expectedPath}
      size="lg"
    />
  );
  assert.match(shieldHtml, /60a6703a-0653-4ec2-8992-05570ace7ebe\.webp/);

  const budgetHtml = renderToStaticMarkup(
    <PublicBudgetComparison
      teams={[tnTeam as any]}
      maxSquadLimit={10}
      onSelectTeam={() => {}}
    />
  );
  assert.match(budgetHtml, /Tech Ninjas/);
  assert.match(budgetHtml, /Owner: Bharat Chheda/);
  assert.match(budgetHtml, /60a6703a-0653-4ec2-8992-05570ace7ebe\.webp/);

  const resultsHtml = renderToStaticMarkup(
    <PublicAuctionResults
      teams={[tnTeam as any]}
      players={[]}
      maxSquadLimit={10}
      onSelectTeam={() => {}}
    />
  );
  assert.match(resultsHtml, /Bharat Chheda/);
  assert.match(resultsHtml, /60a6703a-0653-4ec2-8992-05570ace7ebe\.webp/);

  const modalHtml = renderToStaticMarkup(
    <PublicTeamSquadModal
      team={tnTeam as any}
      allTeams={[tnTeam as any]}
      maxSquadLimit={10}
      onSelectTeam={() => {}}
      onClose={() => {}}
    />
  );
  assert.match(modalHtml, /Owner: Bharat Chheda/);
  assert.match(modalHtml, /60a6703a-0653-4ec2-8992-05570ace7ebe\.webp/);
});

test('Landing page (apps/web/src/app/page.tsx) preserves 5 core sections and omits removed intermediate sections', () => {
  const pageFile = path.resolve(
    process.cwd(),
    fs.existsSync(path.join(process.cwd(), 'src/app/page.tsx'))
      ? 'src/app/page.tsx'
      : 'apps/web/src/app/page.tsx'
  );
  const src = fs.readFileSync(pageFile, 'utf8');

  assert.match(src, /TOP NAVIGATION BAR/);
  assert.match(src, /HERO SECTION/);
  assert.match(src, /LIVE STATISTICS BAR/);
  assert.match(src, /LIVE AUCTION SECTION/);
  assert.match(src, /SHREE GOREGAON KVO JAIN PRAGATI MANDAL/);
  assert.match(src, /GKUG — Goregaon Kutchi United Group/);

  assert.doesNotMatch(src, /PublicBudgetComparison/);
  assert.doesNotMatch(src, /PublicAuctionResults/);
  assert.doesNotMatch(src, /SharedLiveChat/);
  assert.doesNotMatch(src, /Active Spotlight Card/);
  assert.doesNotMatch(src, /Official SOLD Gallery/);
});

test('getSocket preserves active teamId socket instance when secondary callers omit teamId', () => {
  disconnectSocket();
  const s1 = getSocket('tok-owner-1', 'team-chv');
  const s2 = getSocket('tok-owner-1');
  const s3 = getSocket('tok-owner-1', 'team-chv');
  assert.equal(s1, s2);
  assert.equal(s1, s3);

  const sDifferentTeam = getSocket('tok-owner-1', 'team-tn');
  assert.notEqual(s1, sDifferentTeam);
  disconnectSocket();
});
