import test from 'node:test';
import assert from 'node:assert/strict';
import { AuctionStatus, LotStatus } from '@auctionos/shared';
import {
  calculatePurseState,
  aggregateAuthoritativePurchases,
  resolveMinBasePrice,
  validateBid
} from '../index';

test('1. Newly created franchise with zero purchases', () => {
  const purse = calculatePurseState({
    totalKitty: 200000,
    amountSpent: 0,
    playersPurchased: 0,
    maxSquadSize: 10,
    minBasePrice: 2000,
    minSquadSize: 5
  });

  assert.equal(purse.totalKitty, 200000);
  assert.equal(purse.amountSpent, 0);
  assert.equal(purse.playersPurchased, 0);
  assert.equal(purse.remainingSlots, 10);
  assert.equal(purse.onHold, 20000);
  assert.equal(purse.availableBalance, 200000);
  assert.equal(purse.maximumBid, 180000);
  assert.equal(purse.isSquadFull, false);
  assert.equal(purse.canBid, true);
  assert.equal(purse.utilizationPercent, 0);
});

test('2 & 3. Worked example: 5 players purchased for ₹55,000 out of ₹2,00,000', () => {
  const purse = calculatePurseState({
    totalKitty: 200000,
    amountSpent: 55000,
    playersPurchased: 5,
    maxSquadSize: 10,
    minBasePrice: 2000
  });

  assert.equal(purse.remainingSlots, 5);
  assert.equal(purse.onHold, 10000);
  assert.equal(purse.amountSpent, 55000);
  assert.equal(purse.availableBalance, 145000);
  assert.equal(purse.maximumBid, 135000);
  assert.equal(purse.utilizationPercent, 28);
});

test('4. Team reaching maximum squad size locks bidding and sets maximumBid to 0', () => {
  const purse = calculatePurseState({
    totalKitty: 200000,
    amountSpent: 160000,
    playersPurchased: 10,
    maxSquadSize: 10,
    minBasePrice: 2000
  });

  assert.equal(purse.remainingSlots, 0);
  assert.equal(purse.onHold, 0);
  assert.equal(purse.availableBalance, 40000);
  assert.equal(purse.maximumBid, 0);
  assert.equal(purse.isSquadFull, true);
  assert.equal(purse.canBid, false);

  const bidCheck = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 0,
    basePrice: 2000,
    bidAmount: 2000,
    teamId: 'team-1',
    teamRemainingPurse: 40000,
    totalKitty: 200000,
    amountSpent: 160000,
    teamSquadCount: 10,
    maxSquadLimit: 10,
    minSquadLimit: 5,
    minBasePrice: 2000
  });

  assert.equal(bidCheck.isValid, false);
  assert.equal(bidCheck.errorCode, 'MAX_SQUAD_REACHED');
});

test('5. Insufficient funds & exceeding calculated Maximum Bid is rejected while Maximum Bid never becomes negative', () => {
  // Available balance (145,000) > bidAmount (140,000), but bidAmount > Maximum Bid (135,000)
  const overMaxBid = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 137500,
    basePrice: 2000,
    bidAmount: 140000,
    teamId: 'team-1',
    teamRemainingPurse: 145000,
    totalKitty: 200000,
    amountSpent: 55000,
    teamSquadCount: 5,
    maxSquadLimit: 10,
    minSquadLimit: 5,
    minBasePrice: 2000
  });
  assert.equal(overMaxBid.isValid, false);
  assert.equal(overMaxBid.errorCode, 'MAX_BID_EXCEEDED');

  // Bid exactly equal to Maximum Bid (135,000) succeeds
  const exactMaxBid = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 132500,
    basePrice: 2000,
    bidAmount: 135000,
    teamId: 'team-1',
    teamRemainingPurse: 145000,
    totalKitty: 200000,
    amountSpent: 55000,
    teamSquadCount: 5,
    maxSquadLimit: 10,
    minSquadLimit: 5,
    minBasePrice: 2000
  });
  assert.equal(exactMaxBid.isValid, true);

  // Maximum Bid never becomes negative when availableBalance < onHold
  const deficitPurse = calculatePurseState({
    totalKitty: 10000,
    amountSpent: 6000,
    playersPurchased: 2,
    maxSquadSize: 10,
    minBasePrice: 2000
  });
  assert.equal(deficitPurse.availableBalance, 4000);
  assert.equal(deficitPurse.onHold, 16000);
  assert.equal(deficitPurse.maximumBid, 0);
});

test('6 & 7. Purchase aggregation ignores reversed purchases and never counts a player twice', () => {
  const agg = aggregateAuthoritativePurchases([
    { playerId: 'p1', purchasePrice: 10000, isReversed: false },
    { playerId: 'p1', purchasePrice: 10000, isReversed: false }, // duplicate guard
    { playerId: 'p2', purchasePrice: 25000, isReversed: true }, // reversed purchase excluded
    { playerId: 'p3', purchasePrice: 15000, isReversed: false }
  ]);

  assert.equal(agg.playersPurchased, 2);
  assert.equal(agg.amountSpent, 25000);
});

test('10. Different tournament configurations (Legends, Mens, Womens)', () => {
  const legends = calculatePurseState({
    totalKitty: 500000,
    amountSpent: 120000,
    playersPurchased: 4,
    maxSquadSize: 12,
    minBasePrice: 5000
  });
  assert.equal(legends.remainingSlots, 8);
  assert.equal(legends.onHold, 40000);
  assert.equal(legends.availableBalance, 380000);
  assert.equal(legends.maximumBid, 340000);

  const womens = calculatePurseState({
    totalKitty: 100000,
    amountSpent: 24000,
    playersPurchased: 3,
    maxSquadSize: 8,
    minBasePrice: 1500
  });
  assert.equal(womens.remainingSlots, 5);
  assert.equal(womens.onHold, 7500);
  assert.equal(womens.availableBalance, 76000);
  assert.equal(womens.maximumBid, 68500);

  assert.equal(
    resolveMinBasePrice({
      auctionRuleMinBasePrice: 3000,
      tournamentMinBasePrice: 2000,
      fallbackMinPlayerBasePrice: 1000
    }),
    3000
  );
  assert.equal(
    resolveMinBasePrice({
      auctionRuleMinBasePrice: null,
      tournamentMinBasePrice: 2500,
      fallbackMinPlayerBasePrice: 1000
    }),
    2500
  );
});
