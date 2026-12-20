import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublicBudgetComparison } from '../components/public/PublicBudgetComparison';
import { PublicAuctionResults } from '../components/public/PublicAuctionResults';
import { PublicTeamSquadModal } from '../components/public/PublicTeamSquadModal';
import { TeamShield } from '../components/ui/TeamShield';
import { SoldPoster } from '../components/ui/SoldPoster';
import { formatSeasonLabel } from '@auctionos/shared';

test('PublicBudgetComparison, PublicAuctionResults, and PublicTeamSquadModal display tournament-specific limits (0/10 Men, 0/9 Women, 0/10 Legends), ownerName, and Logo: Pending', () => {
  const menTeam = {
    id: 'm1',
    name: 'GCC Legends',
    abbreviation: 'GCCL',
    ownerName: 'Ankur',
    logoUrl: null,
    logoStatus: 'PENDING',
    color: '#8D1619',
    initialPurse: 200000,
    remainingPurse: 200000,
    spentPurse: 0,
    squadCount: 0,
    maxSquadLimit: 10,
    purchases: []
  };

  const womenTeam = {
    id: 'w1',
    name: 'Bhoomi United',
    abbreviation: 'BMU',
    ownerName: 'Ritesh Shah',
    logoUrl: null,
    logoStatus: 'PENDING',
    color: '#8D1619',
    initialPurse: 200000,
    remainingPurse: 200000,
    spentPurse: 0,
    squadCount: 0,
    maxSquadLimit: 9,
    purchases: []
  };

  const legendsTeam = {
    id: 'l1',
    name: 'Arjun Avengers',
    abbreviation: 'AJA',
    ownerName: 'Ashish',
    logoUrl: null,
    logoStatus: 'PENDING',
    color: '#8D1619',
    initialPurse: 200000,
    remainingPurse: 200000,
    spentPurse: 0,
    squadCount: 0,
    maxSquadLimit: 10,
    purchases: []
  };

  const menBudgetHtml = renderToStaticMarkup(
    React.createElement(PublicBudgetComparison, {
      teams: [menTeam],
      maxSquadLimit: 10,
      onSelectTeam: () => {}
    })
  );
  assert.match(menBudgetHtml, /0 \/ 10 Players/);
  assert.match(menBudgetHtml, /10 Slots Open/);
  assert.match(menBudgetHtml, /Owner: Ankur/);
  assert.match(menBudgetHtml, /Logo: Pending/);
  assert.doesNotMatch(menBudgetHtml, /0 \/ 15/);

  const womenResultsHtml = renderToStaticMarkup(
    React.createElement(PublicAuctionResults, {
      teams: [womenTeam],
      players: [],
      maxSquadLimit: 9,
      onSelectTeam: () => {}
    })
  );
  assert.match(womenResultsHtml, /0 \/ 9/);
  assert.match(womenResultsHtml, /Ritesh Shah/);
  assert.doesNotMatch(womenResultsHtml, /0 \/ 15/);

  const legendsModalHtml = renderToStaticMarkup(
    React.createElement(PublicTeamSquadModal, {
      team: legendsTeam,
      allTeams: [legendsTeam],
      maxSquadLimit: 10,
      onSelectTeam: () => {},
      onClose: () => {}
    })
  );
  assert.match(legendsModalHtml, /0 \/ 10 Players/);
  assert.match(legendsModalHtml, /Owner: Ashish/);
  assert.match(legendsModalHtml, /Logo: Pending/);
  assert.doesNotMatch(legendsModalHtml, /0 \/ 15/);
});

test('TeamShield displays full 4-letter GCCL abbreviation and formatSeasonLabel avoids duplicate Season', () => {
  const shieldHtml = renderToStaticMarkup(
    React.createElement(TeamShield, {
      abbreviation: 'GCCL',
      name: 'GCC Legends',
      color: '#8D1619',
      size: 'md'
    })
  );
  assert.match(shieldHtml, />GCCL</);
  assert.equal(formatSeasonLabel('Season 2'), 'Season 2');
  assert.equal(formatSeasonLabel('2027'), 'Season 2027');
});

test('TeamShield and SoldPoster render official franchise logoUrl when provided and fall back cleanly when null', () => {
  const withLogoHtml = renderToStaticMarkup(
    React.createElement(TeamShield, {
      abbreviation: 'GCCL',
      name: 'GCC Legends',
      color: '#8D1619',
      logoUrl: '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg',
      size: 'md'
    })
  );
  assert.match(withLogoHtml, /data-team-logo="true"/);
  assert.match(withLogoHtml, /\/images\/franchises\/317e468b-8275-4de9-878c-17e79c8b22e0\.jpeg/);
  assert.doesNotMatch(withLogoHtml, /<svg/);

  const posterHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p1',
        purchaseId: 'pur1',
        playerName: 'Ankur Gala',
        playerRole: 'ALL_ROUNDER',
        winningTeamName: 'GCC Legends',
        winningTeamAbbr: 'GCCL',
        winningTeamColor: '#8D1619',
        winningTeamLogoUrl: '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg',
        finalPrice: 30000,
        lotNumber: 1,
        tournamentName: 'GOKUL CUP SEASON 2 - MEN'
      }
    })
  );
  assert.match(posterHtml, /data-team-logo="true"/);
  assert.match(posterHtml, /\/images\/franchises\/317e468b-8275-4de9-878c-17e79c8b22e0\.jpeg/);

  const pendingShieldHtml = renderToStaticMarkup(
    React.createElement(TeamShield, {
      abbreviation: 'PND',
      name: 'Pending',
      color: '#6E3B1F',
      logoUrl: null,
      size: 'sm'
    })
  );
  assert.doesNotMatch(pendingShieldHtml, /data-team-logo="true"/);
  assert.match(pendingShieldHtml, />PND</);
});

test('All 19 GOKUL CUP S2 franchise logo assets exist on disk keyed strictly by Neon Team ID', () => {
  const matchedAssets: Array<{ id: string; ext: 'jpeg' | 'webp' }> = [
    // MEN (all 10 including Tech Ninjas)
    { id: '317e468b-8275-4de9-878c-17e79c8b22e0', ext: 'jpeg' },
    { id: '448fd573-a055-417b-97ba-50436de53dc2', ext: 'jpeg' },
    { id: '6f83a44b-f6c2-4d1a-ae8f-6fb60d452808', ext: 'jpeg' },
    { id: '60cf585f-c55f-40cb-b041-ce7a78459fa6', ext: 'jpeg' },
    { id: 'e5df0c3c-1a40-4e6e-8624-093417e02c31', ext: 'jpeg' },
    { id: '9a855c4b-6a49-4ff6-b56f-fdc4a1586245', ext: 'jpeg' },
    { id: '7ac315bc-d0e2-40df-9a70-bfacb473075b', ext: 'jpeg' },
    { id: '3eef50a2-43dc-464f-949c-22f1699df9a0', ext: 'jpeg' },
    { id: '5fb6f810-72d3-4a77-a282-b4e43184d990', ext: 'jpeg' },
    { id: '60a6703a-0653-4ec2-8992-05570ace7ebe', ext: 'webp' }, // Tech Ninjas
    // WOMEN (6)
    { id: '60bd5f67-90cf-48df-bf01-c26d45dcf16f', ext: 'jpeg' },
    { id: 'ab65868c-ba06-4d58-84db-6bb1754566b3', ext: 'jpeg' },
    { id: '98e365b9-5e61-4ae8-8afd-1f613d24a3e4', ext: 'jpeg' },
    { id: '5d891ad7-0251-4d6a-81d2-bca8770d2408', ext: 'jpeg' },
    { id: 'a4a95d58-4d8f-4d38-a029-a95d1a5593a7', ext: 'jpeg' },
    { id: 'dabad6a4-f949-4045-9212-c88f245b6ce0', ext: 'jpeg' },
    // LEGENDS (3)
    { id: '22e74b42-90ab-472f-bfa4-54fcc7a61a1d', ext: 'jpeg' },
    { id: 'a1e0cee4-43a3-4990-ac34-581040057593', ext: 'jpeg' },
    { id: 'b14af758-2756-472e-bfcd-30469d6cd47e', ext: 'jpeg' }
  ];
  const cwd = process.cwd();
  const baseDir = fs.existsSync(path.join(cwd, 'public/images/franchises'))
    ? path.join(cwd, 'public/images/franchises')
    : path.join(cwd, 'apps/web/public/images/franchises');
  for (const { id, ext } of matchedAssets) {
    const fp = path.join(baseDir, `${id}.${ext}`);
    assert.ok(fs.existsSync(fp), `Missing franchise logo file for ${id}: ${fp}`);
    assert.ok(fs.statSync(fp).size > 1000, `Empty/corrupt franchise logo file for ${id}`);
  }
});

test('PublicBudgetComparison displays backend Hold Bid and Max Bid when provided', () => {
  const html = renderToStaticMarkup(
    React.createElement(PublicBudgetComparison, {
      teams: [
        {
          id: 't-gcc',
          name: 'GCC Legends',
          abbreviation: 'GCCL',
          ownerName: 'Ankur',
          logoUrl: '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg',
          logoStatus: 'UPLOADED',
          color: '#8D1619',
          initialPurse: 200000,
          remainingPurse: 170000,
          spentPurse: 30000,
          onHold: 18000,
          maximumBid: 152000,
          squadCount: 1,
          maxSquadLimit: 10,
          isSquadFull: false,
          purchases: []
        }
      ],
      maxSquadLimit: 10,
      onSelectTeam: () => {}
    })
  );
  assert.match(html, /Hold Bid/);
  assert.match(html, /18,000/);
  assert.match(html, /Max Bid/);
  assert.match(html, /1,52,000/);
});

test('SoldPoster & TeamShield dynamically resolve original franchise logos across MEN, WOMEN, LEGENDS instead of fallback CHV shield', () => {
  const chvPosterHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p-chv-1',
        purchaseId: 'pur-chv-1',
        playerName: 'Aarav Mehta',
        playerRole: 'BATSMAN',
        playerCategory: 'MEN',
        winningTeamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
        winningTeamName: 'Chocovira Chargers',
        winningTeamAbbr: 'CHV',
        winningTeamColor: '#6D28D9',
        winningTeamLogoUrl: null,
        finalPrice: 12000,
        lotNumber: 1,
        tournamentName: 'GOKUL CUP SEASON 2 - MEN'
      }
    })
  );
  assert.match(chvPosterHtml, /data-team-logo="true"/);
  assert.match(chvPosterHtml, /\/images\/franchises\/e5df0c3c-1a40-4e6e-8624-093417e02c31\.jpeg/);
  assert.doesNotMatch(chvPosterHtml, /viewBox="0 0 100 115"/);
  assert.doesNotMatch(chvPosterHtml, />CHV</);

  const womenPosterHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p-w-1',
        purchaseId: 'pur-w-1',
        playerName: 'Kavya Shah',
        playerRole: 'ALL_ROUNDER',
        playerCategory: 'WOMEN',
        winningTeamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
        winningTeamName: 'Sapphire Superqueens',
        winningTeamAbbr: 'SSQ',
        winningTeamColor: '#0EA5E9',
        winningTeamLogoUrl: null,
        finalPrice: 14000,
        lotNumber: 2,
        tournamentName: 'GOKUL CUP SEASON 2 - WOMEN'
      }
    })
  );
  assert.match(womenPosterHtml, /\/images\/franchises\/60bd5f67-90cf-48df-bf01-c26d45dcf16f\.jpeg/);

  const legendsPosterHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p-l-1',
        purchaseId: 'pur-l-1',
        playerName: 'Rajesh Gala',
        playerRole: 'BOWLER',
        playerCategory: 'LEGENDS',
        winningTeamId: 'b14af758-2756-472e-bfcd-30469d6cd47e',
        winningTeamName: 'Crown Warriors',
        winningTeamAbbr: 'CRW',
        winningTeamColor: '#D97706',
        winningTeamLogoUrl: null,
        finalPrice: 20000,
        lotNumber: 3,
        tournamentName: 'GOKUL CUP SEASON 2 - LEGENDS'
      }
    })
  );
  assert.match(legendsPosterHtml, /\/images\/franchises\/b14af758-2756-472e-bfcd-30469d6cd47e\.jpeg/);

  const noLogoFallbackHtml = renderToStaticMarkup(
    React.createElement(SoldPoster, {
      data: {
        playerId: 'p-custom-1',
        purchaseId: 'pur-custom-1',
        playerName: 'Custom Player',
        playerRole: 'BATSMAN',
        winningTeamId: 'custom-team-no-logo',
        winningTeamName: 'Pending Squad',
        winningTeamAbbr: 'PND',
        winningTeamColor: '#452016',
        winningTeamLogoUrl: null,
        finalPrice: 5000
      }
    })
  );
  assert.doesNotMatch(noLogoFallbackHtml, /data-team-logo="true"/);
  assert.match(noLogoFallbackHtml, />PND</);
});
