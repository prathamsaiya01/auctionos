import test from 'node:test';
import assert from 'node:assert/strict';
import { APPROVED_GOKUL_MARQUEE_ROSTER } from '../modules/marqueeDraft/marqueeRosterHelper';
import { calculateSequentialRefundEntries, GokulCupSeason2ResetService } from '../modules/tournaments/gokulCupSeason2ResetService';

const EXPECTED = {
  MEN: { players: 104, teams: 10, limit: 10 },
  WOMEN: { players: 58, teams: 6, limit: 9 },
  LEGENDS: { players: 30, teams: 3, limit: 10 }
} as const;

test('refund ledger balances advance sequentially for mixed marquee and auction purchases by one franchise', () => {
  const soldAt = new Date('2026-12-01T00:00:00Z');
  const purchases = [
    { id: 'auction-later', teamId: 'franchise-1', purchasePrice: 12500n, acquisitionType: 'AUCTION', soldAt: new Date(soldAt.getTime() + 2000) },
    { id: 'marquee', teamId: 'franchise-1', purchasePrice: 30000n, acquisitionType: 'MARQUEE_DRAFT', soldAt },
    { id: 'auction-earlier', teamId: 'franchise-1', purchasePrice: 7500n, acquisitionType: 'AUCTION', soldAt: new Date(soldAt.getTime() + 1000) }
  ];
  const entries = calculateSequentialRefundEntries(purchases, new Map([['franchise-1', 150000n]]));

  assert.deepEqual(entries.map(({ purchase, balanceAfter }) => [purchase.id, balanceAfter]), [
    ['marquee', 180000n],
    ['auction-earlier', 187500n],
    ['auction-later', 200000n]
  ]);
  assert.equal(entries.at(-1)?.balanceAfter, 200000n);
});

function createReadOnlyResetFixture() {
  const mutationCalls: string[] = [];
  const categories: any[] = [];
  const teams: any[] = [];
  const players: any[] = [];
  const purchases: any[] = [];
  const bids: any[] = [];
  const ledgers: any[] = [];

  for (const categoryKey of ['MEN', 'WOMEN', 'LEGENDS'] as const) {
    const tournamentId = `t-${categoryKey.toLowerCase()}`;
    const expected = EXPECTED[categoryKey];
    const categoryTeams = Array.from({ length: expected.teams }, (_, i) => ({
      id: `team-${categoryKey}-${i + 1}`,
      tournamentId,
      name:
        categoryKey === 'MEN' && i === 0
          ? 'GCC Legends'
          : categoryKey === 'WOMEN' && i === 0
            ? 'Bhoomi United'
            : categoryKey === 'WOMEN' && i === 1
              ? 'Fearless Flames'
              : `${categoryKey} Franchise ${i + 1}`,
      initialPurse: 200000n,
      remainingPurse: 200000n
    }));
    teams.push(...categoryTeams);

    const approved = APPROVED_GOKUL_MARQUEE_ROSTER.filter((entry) => entry.category === categoryKey);
    const categoryPlayers: any[] = approved.map((entry, index) => ({
      id: `player-${categoryKey}-approved-${index + 1}`,
      tournamentId,
      playerNumber: entry.expectedPlayerNumber ?? index + 1,
      fullName: entry.dbPlayerName,
      isActive: true,
      isMarquee: categoryKey === 'MEN',
      marqueePrice: categoryKey === 'MEN' ? BigInt(entry.marqueePrice) : null,
      allocationStatus: 'SOLD',
      entry
    }));
    for (let i = categoryPlayers.length; i < expected.players; i += 1) {
      categoryPlayers.push({
        id: `player-${categoryKey}-regular-${i + 1}`,
        tournamentId,
        playerNumber: i + 1,
        fullName: `${categoryKey} Player ${i + 1}`,
        isActive: true,
        isMarquee: false,
        marqueePrice: null,
        allocationStatus: 'SOLD'
      });
    }
    players.push(...categoryPlayers);

    const auctionId = `auction-${categoryKey.toLowerCase()}`;
    const lots = categoryPlayers.map((player, index) => ({
      id: `lot-${categoryKey}-${index + 1}`,
      auctionId,
      playerId: player.id,
      player,
      status: 'SOLD',
      currentBid: 10000n,
      winningTeamId: categoryTeams[0].id
    }));
    const hidden = approved.filter((entry) => !entry.isDirectAllocation);
    const cards = hidden.map((entry, index) => ({
      id: `card-${categoryKey}-${index + 1}`,
      cardNumber: index + 1,
      playerId: categoryPlayers.find((p) => p.fullName === entry.dbPlayerName)!.id,
      marqueeFee: BigInt(entry.marqueePrice),
      status: 'REVEALED',
      selectedByTeamId: categoryTeams[0].id,
      selectedByUserId: 'test-owner',
      selectionPosition: index + 1,
      selectedAt: new Date(),
      revealedAt: new Date()
    }));
    const directs = approved.filter((entry) => entry.isDirectAllocation).map((entry, idx) => ({
      id: `direct-${categoryKey}-${idx + 1}`,
      playerId: categoryPlayers.find((p) => p.fullName === entry.dbPlayerName)!.id,
      teamId: categoryTeams.find((team) => team.name === entry.directTargetTeamName)?.id || null,
      targetTeamName: entry.directTargetTeamName,
      allocationFee: BigInt(entry.marqueePrice)
    }));
    const allocationRows = categoryKey === 'WOMEN'
      ? [{ id: 'marquee-allocation-test', playerId: categoryPlayers[0].id, teamId: categoryTeams[0].id, allocationFee: 30000n, purchaseId: 'purchase-marquee-test', status: 'MARQUEE_ALLOCATED' }]
      : [];
    const selectionOrders = categoryTeams.map((team, index) => ({ id: `order-${categoryKey}-${index + 1}`, teamId: team.id, position: index + 1 }));
    const draft = {
      id: `draft-${categoryKey.toLowerCase()}`,
      categoryKey,
      status: 'REVEALED',
      revealedAt: new Date(),
      finalizedAt: null,
      cards,
      directAllocations: directs,
      allocations: allocationRows,
      selectionOrders
    };
    const category = {
      id: tournamentId,
      parentTournamentId: 't-parent',
      name: `GOKUL CUP Season 2 ${categoryKey}`,
      categoryLabel: categoryKey,
      status: 'LIVE',
      scheduledAt: new Date('2026-12-20T04:30:00.000Z'),
      settings: { initialPurse: 200000n, minSquadLimit: expected.limit, maxSquadLimit: expected.limit },
      teams: categoryTeams,
      players: categoryPlayers,
      auctions: [{ id: auctionId, status: 'LIVE', isPaused: true, currentLotId: lots[0].id, lots, _count: { events: 4, auditLogs: 2 } }],
      marqueeDrafts: [draft]
    };
    categories.push(category);
  }

  const rajesh = players.find((p) => p.fullName === 'Rajesh Hirji Dedhia');
  const legendsTeam = teams.find((team) => team.name === 'LEGENDS Franchise 3');
  legendsTeam.remainingPurse = 190000n;
  purchases.push({
    id: 'purchase-rajesh-test',
    teamId: legendsTeam.id,
    playerId: rajesh.id,
    lotId: 'lot-LEGENDS-3',
    purchasePrice: 10000n,
    acquisitionType: 'AUCTION',
    isReversed: false,
    soldAt: new Date(),
    team: { id: legendsTeam.id, name: legendsTeam.name, tournamentId: legendsTeam.tournamentId },
    player: { id: rajesh.id, fullName: rajesh.fullName, tournamentId: rajesh.tournamentId }
  });
  ledgers.push({ id: 'ledger-rajesh-debit', teamId: legendsTeam.id, entryType: 'DEDUCTION', purchaseId: 'purchase-rajesh-test', amount: -10000n, balanceAfter: 190000n });

  const bhumi = players.find((p) => p.fullName === 'Bhumi Malay Shah');
  const womenTeam = teams.find((team) => team.name === 'Bhoomi United');
  womenTeam.remainingPurse = 170000n;
  purchases.push({
    id: 'purchase-marquee-test',
    teamId: womenTeam.id,
    playerId: bhumi.id,
    lotId: null,
    purchasePrice: 30000n,
    acquisitionType: 'MARQUEE_DRAFT',
    isReversed: false,
    soldAt: new Date(),
    team: { id: womenTeam.id, name: womenTeam.name, tournamentId: womenTeam.tournamentId },
    player: { id: bhumi.id, fullName: bhumi.fullName, tournamentId: bhumi.tournamentId }
  });
  ledgers.push({ id: 'ledger-marquee-debit', teamId: womenTeam.id, entryType: 'MARQUEE_ALLOCATION', purchaseId: 'purchase-marquee-test', amount: -30000n, balanceAfter: 170000n });
  const menLot = categories[0].auctions[0].lots[0];
  bids.push({
    id: 'bid-test-men',
    isReversed: false,
    bidAmount: 30000n,
    teamId: teams[0].id,
    team: { id: teams[0].id, name: teams[0].name, tournamentId: teams[0].tournamentId },
    lot: { id: menLot.id, auctionId: menLot.auctionId, player: { id: menLot.player.id, fullName: menLot.player.fullName } }
  });

  const parent = { id: 't-parent', name: 'GOKUL CUP Season 2', isEventSeries: true, status: 'LIVE', parentTournamentId: null };
  const db: any = {
    tournament: {
      findUnique: async ({ where }: any) => where.id === parent.id ? parent : null,
      findMany: async () => categories
    },
    purchase: { findMany: async () => purchases },
    bid: { findMany: async () => bids },
    purseLedger: { findMany: async ({ where }: any) => {
      const filtered = where?.entryType === 'ADJUSTMENT' ? [] : ledgers.filter((entry) => where?.teamId?.in?.includes(entry.teamId));
      if (where?.entryType) return filtered;
      return filtered.map((entry) => ({ ...entry, createdAt: new Date(entry.id.includes('marquee') ? '2026-01-02T00:00:00Z' : '2026-01-01T00:00:00Z') }));
    } }
  };
  return { db, categories, teams, players, purchases, bids, ledgers, mutationCalls };
}

test('coordinated Season 2 dry-run includes all categories and test purchases without mutating records', async () => {
  const fixture = createReadOnlyResetFixture();
  const before = JSON.stringify({
    teams: fixture.teams.map((team) => [team.id, String(team.remainingPurse)]),
    players: fixture.players.map((player) => [player.id, player.allocationStatus, player.isMarquee, player.marqueePrice === null ? null : String(player.marqueePrice)]),
    purchases: fixture.purchases.map((purchase) => [purchase.id, purchase.isReversed]),
    bids: fixture.bids.map((bid) => [bid.id, bid.isReversed])
  });

  const preview = await GokulCupSeason2ResetService.preview('t-parent', fixture.db);

  assert.equal(preview.safety.safeToExecute, true, preview.safety.blockers.join('\n'));
  assert.equal(preview.transactionCategories.length, 3);
  assert.deepEqual(preview.transactionCategories.map((c: any) => c.category), ['MEN', 'WOMEN', 'LEGENDS']);
  assert.equal(preview.counts.franchisesPreserved, 19);
  assert.equal(preview.counts.playersPreserved, 192);
  assert.equal(preview.counts.activePurchasesToReverse, 2);
  assert.equal(preview.counts.auctionPurchasesToReverse, 1);
  assert.equal(preview.counts.marqueePurchasesToReverse, 1);
  assert.equal(preview.counts.totalRefundAmount, 40000);
  assert.equal(preview.counts.activeBidsToReverse, 1);
  assert.equal(preview.counts.activeMarqueeAllocationsToReverse, 1);
  assert.equal(preview.counts.ledgerEntriesPreserved, 2);
  assert.equal(preview.approvedMarqueeRoster.length, 19);
  assert.equal(preview.categories.flatMap((c: any) => c.playersAfter).filter((p: any) => p.eligibilityAfter === 'LIVE_AUCTION_POOL').length, 173);
  assert.equal(preview.categories.flatMap((c: any) => c.playersAfter).filter((p: any) => p.eligibilityAfter === 'MARQUEE_DRAFT').length, 19);
  assert.equal(preview.categories.flatMap((c: any) => c.franchises).every((team: any) => team.expectedPurseAfterReset === 200000), true);
  assert.equal(preview.approvedMarqueeRoster.find((p: any) => p.name === 'Rajesh Hirji Dedhia').price, 30000);

  const after = JSON.stringify({
    teams: fixture.teams.map((team) => [team.id, String(team.remainingPurse)]),
    players: fixture.players.map((player) => [player.id, player.allocationStatus, player.isMarquee, player.marqueePrice === null ? null : String(player.marqueePrice)]),
    purchases: fixture.purchases.map((purchase) => [purchase.id, purchase.isReversed]),
    bids: fixture.bids.map((bid) => [bid.id, bid.isReversed])
  });
  assert.equal(after, before);
  assert.deepEqual(fixture.mutationCalls, []);
});
