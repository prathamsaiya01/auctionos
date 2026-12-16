import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublicBudgetComparison } from '../components/public/PublicBudgetComparison';
import { PublicAuctionResults } from '../components/public/PublicAuctionResults';
import { PublicTeamSquadModal } from '../components/public/PublicTeamSquadModal';
import { TeamShield } from '../components/ui/TeamShield';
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
