import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BID_TIERS,
  DEFAULT_FIXED_BID_INCREMENT,
  OFFICIAL_CANVA_TEMPLATES,
  OFFICIAL_MARQUEE_CARD_CANVA_URL,
  OFFICIAL_SOLD_POSTER_CANVA_URL,
  OFFICIAL_SOLD_POSTER_RESOLVED_URL,
  AuctionStatus,
  LotStatus,
  resolvePosterTemplateMetadata
} from '@auctionos/shared';
import {
  calculateNextBid,
  resolveConfiguredBidIncrement,
  validateBid
} from '@auctionos/auction-engine';

test('Default bid increment is ₹2,000 across shared defaults and calculateNextBid', () => {
  assert.equal(DEFAULT_FIXED_BID_INCREMENT, 2000);
  assert.equal(DEFAULT_BID_TIERS[0].increment, 2000);

  // Opening bid when currentBid is 0 starts at basePrice
  const opening = calculateNextBid(0, 2000);
  assert.deepEqual(opening, { nextBid: 2000, increment: 0 });

  // Active bidding increments by exact ₹2,000
  assert.deepEqual(calculateNextBid(2000, 2000), { nextBid: 4000, increment: 2000 });
  assert.deepEqual(calculateNextBid(10000, 2000), { nextBid: 12000, increment: 2000 });
  assert.deepEqual(calculateNextBid(20000, 2000), { nextBid: 22000, increment: 2000 });
  assert.deepEqual(calculateNextBid(30000, 2000), { nextBid: 32000, increment: 2000 });

  assert.equal(resolveConfiguredBidIncrement(2000), 2000);
  assert.equal(resolveConfiguredBidIncrement(25000), 2000);
});

test('validateBid enforces ₹2,000 minimum default increment and rejects ₹100/₹500/₹1,000 underbids', () => {
  const baseCtx = {
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 10000,
    basePrice: 2000,
    highestBidderTeamId: 'team-a',
    teamId: 'team-b',
    teamRemainingPurse: 150000,
    totalKitty: 200000,
    amountSpent: 50000,
    teamSquadCount: 3,
    maxSquadLimit: 11,
    minSquadLimit: 9,
    minBasePrice: 2000
  };

  for (const invalidBid of [10100, 10500, 11000, 11999]) {
    const res = validateBid({ ...baseCtx, bidAmount: invalidBid });
    assert.equal(res.isValid, false, `Expected ₹${invalidBid} to be rejected`);
    assert.equal(res.errorCode, 'BID_TOO_LOW');
  }

  const validRes = validateBid({ ...baseCtx, bidAmount: 12000 });
  assert.equal(validRes.isValid, true);
});

test('Explicitly configured FIXED or custom PRICE_TIER tournament rules are preserved without overwriting', () => {
  const customTiers = [
    { minAmount: 0, maxAmount: 20000, increment: 500 },
    { minAmount: 20001, maxAmount: 100000, increment: 1000 }
  ];

  // Explicit custom PRICE_TIER remains intact
  assert.deepEqual(calculateNextBid(10000, 2000, customTiers), { nextBid: 10500, increment: 500 });
  assert.deepEqual(calculateNextBid(25000, 2000, customTiers), { nextBid: 26000, increment: 1000 });

  // Explicit FIXED increment remains intact
  assert.deepEqual(
    calculateNextBid(10000, 2000, undefined, { incrementType: 'FIXED', fixedIncrement: 5000 }),
    { nextBid: 15000, increment: 5000 }
  );

  // PRICE_TIER with null tiers (like seeded Gokul Cup defaults) uses ₹2,000 default regardless of legacy fixedIncrement=500
  assert.deepEqual(
    calculateNextBid(10000, 2000, undefined, { incrementType: 'PRICE_TIER', fixedIncrement: 500 }),
    { nextBid: 12000, increment: 2000 }
  );

  const customValid = validateBid({
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 10000,
    basePrice: 2000,
    bidAmount: 15000,
    highestBidderTeamId: 'team-a',
    teamId: 'team-b',
    teamRemainingPurse: 150000,
    totalKitty: 200000,
    amountSpent: 50000,
    teamSquadCount: 3,
    maxSquadLimit: 11,
    minSquadLimit: 9,
    minBasePrice: 2000,
    incrementType: 'FIXED',
    fixedIncrement: 5000
  });
  assert.equal(customValid.isValid, true);
});

test('resolvePosterTemplateMetadata handles new Canva link and legacy refs while keeping Marquee and Retained separate', () => {
  assert.equal(
    resolvePosterTemplateMetadata(OFFICIAL_SOLD_POSTER_CANVA_URL).officialUrl,
    OFFICIAL_SOLD_POSTER_CANVA_URL
  );
  assert.equal(
    resolvePosterTemplateMetadata('CANVA_DAHcZqenrLs_REF_V1').resolvedCanvaUrl,
    OFFICIAL_SOLD_POSTER_RESOLVED_URL
  );
  assert.equal(
    resolvePosterTemplateMetadata('CANVA_DAHcZqenrLs').canvaDesignId,
    'DAHcZqenrLs'
  );
  assert.equal(
    resolvePosterTemplateMetadata('CANVA_DAHdWFCWfXc').canvaDesignId,
    'DAHdWFCWfXc'
  );
  assert.equal(
    resolvePosterTemplateMetadata('CANVA_DAHdWFCWfXc').officialUrl,
    OFFICIAL_MARQUEE_CARD_CANVA_URL
  );
  assert.equal(
    resolvePosterTemplateMetadata(OFFICIAL_MARQUEE_CARD_CANVA_URL).canvaDesignId,
    'DAHdWFCWfXc'
  );
  assert.equal(OFFICIAL_MARQUEE_CARD_CANVA_URL, 'https://canva.link/pmvdnlxqglir1ft');
  assert.equal(OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.sharedWithSoldPoster, false);
  assert.equal(OFFICIAL_CANVA_TEMPLATES.RETAINED_PLAYER.canvaDesignId, null);
});
