import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '@auctionos/database';
import { validateBid, calculatePurseState } from '@auctionos/auction-engine';
import { AuctionStatus, LotStatus, formatSeasonLabel } from '@auctionos/shared';
import {
  resolveTeamSquadLimits,
  computeTeamPurseSummary,
  buildTeamPurseSnapshot
} from '../modules/auctions/purseHelper';
import { AuctionService } from '../modules/auctions/auctionService';
import { ChatService } from '../modules/chat/chatService';

function makePurchases(count: number, price = 2000) {
  return Array.from({ length: count }, (_, idx) => ({
    playerId: `player-${idx + 1}`,
    purchasePrice: BigInt(price),
    isReversed: false
  }));
}

test('Men squad limit (11): 11th player allowed, 12th player rejected', () => {
  const limits = resolveTeamSquadLimits({
    tournamentMinSquadLimit: 11,
    tournamentMaxSquadLimit: 11,
    auctionMinSquadLimit: 11,
    auctionMaxSquadLimit: 11
  });
  assert.equal(limits.maxSquadSize, 11);
  assert.equal(limits.minSquadSize, 11);

  const at10 = computeTeamPurseSummary({
    team: {
      id: 'men-team',
      name: 'GCC Legends',
      abbreviation: 'GCCL',
      initialPurse: BigInt(200000),
      purchases: makePurchases(10, 2000)
    },
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    tournamentMinSquadLimit: 11,
    tournamentMaxSquadLimit: 11,
    minBasePrice: 2000
  });
  assert.equal(at10.playersPurchased, 10);
  assert.equal(at10.maxSquadSize, 11);
  assert.equal(at10.remainingSlots, 1);
  assert.equal(at10.isSquadFull, false);
  assert.equal(at10.canBid, true);

  const bid11 = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 0,
    basePrice: 2000,
    bidAmount: 2000,
    teamId: 'men-team',
    teamRemainingPurse: 180000,
    totalKitty: 200000,
    amountSpent: 20000,
    teamSquadCount: 10,
    maxSquadLimit: 11,
    minSquadLimit: 11,
    minBasePrice: 2000
  });
  assert.equal(bid11.isValid, true);

  const at11 = computeTeamPurseSummary({
    team: {
      id: 'men-team',
      name: 'GCC Legends',
      abbreviation: 'GCCL',
      initialPurse: BigInt(200000),
      purchases: makePurchases(11, 2000)
    },
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    tournamentMinSquadLimit: 11,
    tournamentMaxSquadLimit: 11,
    minBasePrice: 2000
  });
  assert.equal(at11.playersPurchased, 11);
  assert.equal(at11.remainingSlots, 0);
  assert.equal(at11.isSquadFull, true);
  assert.equal(at11.canBid, false);

  const bid12 = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 0,
    basePrice: 2000,
    bidAmount: 2000,
    teamId: 'men-team',
    teamRemainingPurse: 178000,
    totalKitty: 200000,
    amountSpent: 22000,
    teamSquadCount: 11,
    maxSquadLimit: 11,
    minSquadLimit: 11,
    minBasePrice: 2000
  });
  assert.equal(bid12.isValid, false);
  assert.equal(bid12.errorCode, 'MAX_SQUAD_REACHED');
});

test('Women and Legends squad limit (10): 10th player allowed, 11th player rejected', () => {
  for (const label of ['WOMEN', 'LEGENDS']) {
    const at9 = validateBid({
      auctionStatus: AuctionStatus.LIVE,
      isPaused: false,
      lotStatus: LotStatus.ACTIVE,
      currentBid: 0,
      basePrice: 2000,
      bidAmount: 2000,
      teamId: `${label}-team`,
      teamRemainingPurse: 182000,
      totalKitty: 200000,
      amountSpent: 18000,
      teamSquadCount: 9,
      maxSquadLimit: 10,
      minSquadLimit: 10,
      minBasePrice: 2000
    });
    assert.equal(at9.isValid, true, `${label} 10th player must be allowed`);

    const at10 = validateBid({
      auctionStatus: AuctionStatus.LIVE,
      isPaused: false,
      lotStatus: LotStatus.ACTIVE,
      currentBid: 0,
      basePrice: 2000,
      bidAmount: 2000,
      teamId: `${label}-team`,
      teamRemainingPurse: 180000,
      totalKitty: 200000,
      amountSpent: 20000,
      teamSquadCount: 10,
      maxSquadLimit: 10,
      minSquadLimit: 10,
      minBasePrice: 2000
    });
    assert.equal(at10.isValid, false, `${label} 11th player must be rejected`);
    assert.equal(at10.errorCode, 'MAX_SQUAD_REACHED');
  }
});

test('Tournament squad limits remain independent across Men (11), Women (10), Legends (10) and include ownerName/logoStatus', () => {
  const menSnap = buildTeamPurseSnapshot({
    team: {
      id: 'men-1',
      name: 'GCC Legends',
      abbreviation: 'GCCL',
      ownerName: 'Ankur',
      logoUrl: null,
      logoStatus: 'PENDING',
      initialPurse: BigInt(200000),
      purchases: makePurchases(10, 2000)
    },
    tournamentMinSquadLimit: 11,
    tournamentMaxSquadLimit: 11,
    minBasePrice: 2000
  });

  const womenSnap = buildTeamPurseSnapshot({
    team: {
      id: 'women-1',
      name: 'Bhoomi United',
      abbreviation: 'BMU',
      ownerName: 'Ritesh Shah',
      logoUrl: null,
      logoStatus: 'PENDING',
      initialPurse: BigInt(200000),
      purchases: makePurchases(10, 2000)
    },
    tournamentMinSquadLimit: 10,
    tournamentMaxSquadLimit: 10,
    minBasePrice: 2000
  });

  const legendsSnap = buildTeamPurseSnapshot({
    team: {
      id: 'legends-1',
      name: 'Arjun Avengers',
      abbreviation: 'AJA',
      ownerName: 'Ashish',
      logoUrl: 'https://example.com/aja.png',
      logoStatus: 'UPLOADED',
      initialPurse: BigInt(200000),
      purchases: makePurchases(9, 2000)
    },
    tournamentMinSquadLimit: 10,
    tournamentMaxSquadLimit: 10,
    minBasePrice: 2000
  });

  assert.equal(menSnap.maxSquadLimit, 11);
  assert.equal(menSnap.isSquadFull, false);
  assert.equal(menSnap.remainingSlots, 1);
  assert.equal(menSnap.ownerName, 'Ankur');
  assert.equal(menSnap.logoStatus, 'PENDING');

  assert.equal(womenSnap.maxSquadLimit, 10);
  assert.equal(womenSnap.isSquadFull, true);
  assert.equal(womenSnap.remainingSlots, 0);
  assert.equal(womenSnap.ownerName, 'Ritesh Shah');
  assert.equal(womenSnap.logoStatus, 'PENDING');

  assert.equal(legendsSnap.maxSquadLimit, 10);
  assert.equal(legendsSnap.isSquadFull, false);
  assert.equal(legendsSnap.remainingSlots, 1);
  assert.equal(legendsSnap.ownerName, 'Ashish');
  assert.equal(legendsSnap.logoStatus, 'UPLOADED');

  // Re-evaluating Men after Women/Legends preserves 11
  const menState = calculatePurseState({
    totalKitty: 200000,
    amountSpent: 20000,
    playersPurchased: 10,
    maxSquadSize: menSnap.maxSquadLimit,
    minBasePrice: 2000,
    minSquadSize: menSnap.minSquadLimit
  });
  assert.equal(menState.maxSquadSize, 11);
  assert.equal(menState.remainingSlots, 1);
});

test('Concurrent AuctionService.markSold calls cannot exceed tournament maxSquadLimit', async () => {
  const origTx = prisma.$transaction;
  const origBroadcast = AuctionService.broadcastSnapshot;
  const origStopTimer = AuctionService.stopTimer;
  const origChatEmit = ChatService.emitSystemEvent;
  (ChatService as any).emitSystemEvent = async () => null;

  for (const scenario of [
    { label: 'MEN', maxLimit: 11, initialPurchasesCount: 10 },
    { label: 'WOMEN', maxLimit: 10, initialPurchasesCount: 9 },
    { label: 'LEGENDS', maxLimit: 10, initialPurchasesCount: 9 }
  ]) {
    const purchases = makePurchases(scenario.initialPurchasesCount, 2000);
    const lotsState: Record<string, any> = {
      'lot-1': {
        id: 'lot-1',
        auctionId: 'auc-1',
        playerId: 'new-player-1',
        status: LotStatus.ACTIVE,
        basePrice: BigInt(2000),
        currentBid: BigInt(2000),
        player: { id: 'new-player-1', fullName: 'Player A' },
        bids: [{ teamId: 'team-1', bidAmount: BigInt(2000) }]
      },
      'lot-2': {
        id: 'lot-2',
        auctionId: 'auc-1',
        playerId: 'new-player-2',
        status: LotStatus.ACTIVE,
        basePrice: BigInt(2000),
        currentBid: BigInt(2000),
        player: { id: 'new-player-2', fullName: 'Player B' },
        bids: [{ teamId: 'team-1', bidAmount: BigInt(2000) }]
      }
    };

    // Serialize row-locked transactions like PostgreSQL SELECT ... FOR UPDATE on Team row
    let lockChain = Promise.resolve();
    (prisma as any).$transaction = (fn: (tx: any) => Promise<any>) => {
      const run = async () => {
        const tx = {
          $queryRaw: async () => [],
          auctionLot: {
            findUnique: async ({ where }: any) => lotsState[where.id],
            update: async ({ where, data }: any) => {
              lotsState[where.id] = { ...lotsState[where.id], ...data };
              return lotsState[where.id];
            }
          },
          auction: {
            findUnique: async () => ({
              id: 'auc-1',
              tournamentId: 'tour-1',
              soldAudioCursorSeconds: 0,
              soldAudioDurationSeconds: 10,
              soldAudioPlayCount: 0,
              rules: {
                minSquadLimit: scenario.maxLimit,
                maxSquadLimit: scenario.maxLimit,
                minBasePrice: BigInt(2000)
              },
              tournament: {
                id: 'tour-1',
                settings: {
                  minSquadLimit: scenario.maxLimit,
                  maxSquadLimit: scenario.maxLimit,
                  minBasePrice: BigInt(2000)
                }
              }
            }),
            update: async () => ({})
          },
          purchase: {
            findFirst: async ({ where }: any) =>
              purchases.find((p) => p.playerId === where.playerId && !p.isReversed) || null,
            create: async ({ data }: any) => {
              const row = { id: `pur-${purchases.length + 1}`, ...data, isReversed: false };
              purchases.push(row);
              return row;
            }
          },
          team: {
            findUnique: async () => ({
              id: 'team-1',
              name: `${scenario.label} Team`,
              tournamentId: 'tour-1',
              initialPurse: BigInt(200000),
              minSquadSize: null,
              maxSquadSize: null,
              purchases: purchases.map((p) => ({
                playerId: p.playerId,
                purchasePrice: p.purchasePrice
              }))
            }),
            update: async () => ({})
          },
          purseLedger: { create: async () => ({}) },
          outboxEvent: { create: async () => ({}) }
        };
        return fn(tx);
      };
      const next = lockChain.then(run, run);
      lockChain = next.catch(() => {});
      return next;
    };
    (AuctionService as any).broadcastSnapshot = async () => ({});
    (AuctionService as any).stopTimer = () => {};

    const results = await Promise.allSettled([
      AuctionService.markSold('auc-1', 'lot-1', 'team-1', 2000),
      AuctionService.markSold('auc-1', 'lot-2', 'team-1', 2000)
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    assert.equal(fulfilled.length, 1, `${scenario.label}: exactly 1 concurrent sale should succeed`);
    assert.equal(rejected.length, 1, `${scenario.label}: second concurrent sale must be rejected`);
    assert.match(
      rejected[0].reason.message,
      new RegExp(`maximum squad size \\(${scenario.maxLimit}\\)`),
      `${scenario.label}: rejection must cite authoritative limit ${scenario.maxLimit}`
    );
    assert.equal(purchases.length, scenario.maxLimit);
  }

  (prisma as any).$transaction = origTx;
  (AuctionService as any).broadcastSnapshot = origBroadcast;
  (AuctionService as any).stopTimer = origStopTimer;
  (ChatService as any).emitSystemEvent = origChatEmit;
});

test('formatSeasonLabel avoids duplicate Season wording', () => {
  assert.equal(formatSeasonLabel('Season 2'), 'Season 2');
  assert.equal(formatSeasonLabel('season 3'), 'season 3');
  assert.equal(formatSeasonLabel('2027'), 'Season 2027');
  assert.equal(formatSeasonLabel(''), 'Season 1');
});
