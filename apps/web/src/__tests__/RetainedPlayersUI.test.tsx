import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculatePurseState } from '@auctionos/auction-engine';
import { PublicTeamSquadModal } from '../components/public/PublicTeamSquadModal';
import { PublicBudgetComparison } from '../components/public/PublicBudgetComparison';
import { PublicAuctionResults } from '../components/public/PublicAuctionResults';
import { PurseOverviewPanel } from '../components/owner/PurseOverviewPanel';
import { LeagueSquadsSection } from '../components/owner/LeagueSquadsSection';
import { CompletePlayerPoolSection } from '../components/owner/CompletePlayerPoolSection';

const SAMPLE_TEAM = {
  id: 'team-men-1',
  name: 'GCC Legends',
  abbreviation: 'GCCL',
  color: '#8D1619',
  logoUrl: null,
  initialPurse: 200000,
  remainingPurse: 165000,
  spentPurse: 35000,
  spendingPercent: 18,
  retainedCount: 1,
  retainedSpent: 20000,
  auctionCount: 1,
  auctionSpent: 15000,
  squadCount: 2,
  maxSquadLimit: 10,
  minSquadLimit: 8,
  remainingSlots: 8,
  squadComposition: {
    batsmen: 1,
    bowlers: 1,
    allRounders: 0,
    wicketKeepers: 0
  },
  retainedPlayers: [
    {
      id: 'ret-1',
      tournamentId: 't-men',
      teamId: 'team-men-1',
      playerId: 'p-ret-1',
      playerName: 'Jinesh Ketan Gala',
      playerNumber: 14,
      playerRole: 'BATSMAN',
      playerCategory: 'A-Grade',
      playerPhotoUrl: null,
      retentionPrice: 20000,
      retainedAt: '2026-12-18T10:00:00.000Z'
    }
  ],
  purchases: [
    {
      id: 'pur-1',
      purchasePrice: 15000,
      player: {
        id: 'p-auc-1',
        fullName: 'Auction Bowler One',
        role: 'BOWLER',
        playerCategory: 'Regular',
        photoUrl: null
      }
    }
  ]
};

test('Spectator PublicTeamSquadModal, PublicBudgetComparison and PublicAuctionResults display retained players distinctly', () => {
  const modalHtml = renderToStaticMarkup(
    React.createElement(PublicTeamSquadModal, {
      team: SAMPLE_TEAM,
      allTeams: [SAMPLE_TEAM],
      maxSquadLimit: 10,
      onSelectTeam: () => {},
      onClose: () => {}
    })
  );

  assert.match(modalHtml, /Retained Players \(1\)/);
  assert.match(modalHtml, /Jinesh Ketan Gala/);
  assert.match(modalHtml, /RETAINED/);
  assert.match(modalHtml, /20,000/);
  assert.match(modalHtml, /Auction Acquisitions \(1\)/);
  assert.match(modalHtml, /Auction Bowler One/);

  const budgetHtml = renderToStaticMarkup(
    React.createElement(PublicBudgetComparison, {
      teams: [SAMPLE_TEAM],
      maxSquadLimit: 10,
      onSelectTeam: () => {}
    })
  );

  assert.match(budgetHtml, /Retained: 1 \(₹20,000\)/);
  assert.match(budgetHtml, /2 \/ 10/);

  const resultsHtml = renderToStaticMarkup(
    React.createElement(PublicAuctionResults, {
      teams: [SAMPLE_TEAM],
      players: [
        { id: 'p-ret-1', fullName: 'Jinesh Ketan Gala', auctionStatus: 'RETAINED', soldPrice: 20000 },
        { id: 'p-auc-1', fullName: 'Auction Bowler One', auctionStatus: 'SOLD', soldPrice: 15000 },
        { id: 'p-un-1', fullName: 'Unsold Batter', auctionStatus: 'UNSOLD', basePrice: 2000 },
        { id: 'p-av-1', fullName: 'Available Batter', auctionStatus: 'AVAILABLE', basePrice: 2000 }
      ],
      maxSquadLimit: 10,
      onSelectTeam: () => {}
    })
  );

  assert.match(resultsHtml, /1\s*<span[^>]*>Sold<\/span>/);
  assert.match(resultsHtml, /1 Retained/);
  assert.match(resultsHtml, /1 Unsold/);
  assert.match(resultsHtml, /1 Left/);
});

test('Owner PurseOverviewPanel, LeagueSquadsSection and CompletePlayerPoolSection surface retained spend and status', () => {
  const purse = calculatePurseState({
    totalKitty: 200000,
    amountSpent: 35000,
    playersPurchased: 2,
    maxSquadSize: 10,
    minBasePrice: 1000,
    minSquadSize: 8,
    retainedCount: 1,
    retainedSpent: 20000,
    auctionCount: 1,
    auctionSpent: 15000
  });

  const purseHtml = renderToStaticMarkup(
    React.createElement(PurseOverviewPanel, {
      purse,
      currency: 'INR',
      teamColor: '#8D1619'
    })
  );

  assert.match(purseHtml, /Retained: ₹20,000 \(1\)/);
  assert.match(purseHtml, /Auction: ₹15,000/);

  const leagueSquadsHtml = renderToStaticMarkup(
    React.createElement(LeagueSquadsSection, {
      teams: [SAMPLE_TEAM as any],
      myTeamId: SAMPLE_TEAM.id,
      selectedTeamModal: SAMPLE_TEAM as any,
      onOpenTeamModal: () => {}
    })
  );

  assert.match(leagueSquadsHtml, /1 Retained/);
  assert.match(leagueSquadsHtml, /Retained Players \(1\)/);
  assert.match(leagueSquadsHtml, /Jinesh Ketan Gala/);

  const poolHtml = renderToStaticMarkup(
    React.createElement(CompletePlayerPoolSection, {
      players: [
        {
          playerId: 'p-ret-1',
          playerNumber: 14,
          lotId: null,
          lotNumber: 0,
          fullName: 'Jinesh Ketan Gala',
          role: 'BATSMAN',
          playerCategory: 'A-Grade',
          basePrice: 20000,
          currentBid: 20000,
          auctionStatus: 'RETAINED',
          soldPrice: 20000,
          winningTeam: {
            id: SAMPLE_TEAM.id,
            name: SAMPLE_TEAM.name,
            abbreviation: SAMPLE_TEAM.abbreviation,
            color: SAMPLE_TEAM.color,
            logoUrl: null
          }
        },
        {
          playerId: 'p-av-1',
          playerNumber: 15,
          lotId: 'lot-2',
          lotNumber: 2,
          fullName: 'Available Batter',
          role: 'BATSMAN',
          playerCategory: 'Regular',
          basePrice: 2000,
          currentBid: 2000,
          auctionStatus: 'AVAILABLE'
        }
      ],
      privateShortlists: [],
      shortlistNotes: {},
      savingShortlistId: null,
      onChangeNote: () => {},
      onToggleShortlist: () => {},
      onSaveNote: () => {}
    })
  );

  assert.match(poolHtml, /Retained \(1\)/);
  assert.match(poolHtml, /Remaining Pool \(1\)/);
});

test('Admin teams, owner, auctioneer, and player directory pages wire retained player state cleanly', () => {
  const teamsPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/tournaments/[id]/teams/page.tsx'),
    'utf8'
  );
  const ownerPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/auctions/[id]/owner/page.tsx'),
    'utf8'
  );
  const auctioneerPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/auctions/[id]/auctioneer/page.tsx'),
    'utf8'
  );
  const publicPlayersSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/leagues/[id]/players/page.tsx'),
    'utf8'
  );
  const adminPlayersSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/tournaments/[id]/players/page.tsx'),
    'utf8'
  );

  assert.match(teamsPageSrc, /\/teams\/\$\{retentionTeam\.id\}\/retentions/);
  assert.match(teamsPageSrc, /Manage Retained Players/);
  assert.match(teamsPageSrc, /Confirm Remove/);

  assert.match(ownerPageSrc, /myRetainedRoster/);
  assert.match(ownerPageSrc, /RETAINED PLAYERS/);

  assert.match(auctioneerPageSrc, /squadRetained/);
  assert.match(auctioneerPageSrc, /Retained Players/);

  assert.match(publicPlayersSrc, /RETAINED/);
  assert.match(adminPlayersSrc, /RETAINED:/);
});
