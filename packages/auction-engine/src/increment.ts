import { DEFAULT_BID_TIERS, DEFAULT_FIXED_BID_INCREMENT } from '@auctionos/shared';

export interface BidTierRule {
  minAmount: number;
  maxAmount: number;
  increment: number;
}

export interface BidIncrementOptions {
  incrementType?: string | null;
  fixedIncrement?: number | null;
}

const LEGACY_DEFAULT_TIERS: BidTierRule[] = [
  { minAmount: 500, maxAmount: 2000, increment: 100 },
  { minAmount: 2001, maxAmount: 5000, increment: 250 },
  { minAmount: 5001, maxAmount: 10000, increment: 500 },
  { minAmount: 10001, maxAmount: 50000, increment: 1000 },
  { minAmount: 50001, maxAmount: 10000000, increment: 2500 }
];

function isLegacyDefaultBidTiers(tiers?: BidTierRule[]): boolean {
  if (!Array.isArray(tiers) || tiers.length !== LEGACY_DEFAULT_TIERS.length) {
    return false;
  }
  return LEGACY_DEFAULT_TIERS.every((legacy, idx) => {
    const candidate = tiers[idx];
    return (
      Number(candidate?.minAmount) === legacy.minAmount &&
      Number(candidate?.maxAmount) === legacy.maxAmount &&
      Number(candidate?.increment) === legacy.increment
    );
  });
}

/**
 * Resolves the authoritative raise increment for a given reference bid amount.
 * Respects explicit FIXED or custom PRICE_TIER rules when configured, otherwise defaults to ₹2,000.
 */
export function resolveConfiguredBidIncrement(
  referenceAmount: number,
  customTiers?: BidTierRule[],
  options?: BidIncrementOptions
): number {
  const fixedStep = Number(options?.fixedIncrement);
  if (
    options?.incrementType === 'FIXED' &&
    Number.isFinite(fixedStep) &&
    fixedStep > 0
  ) {
    return fixedStep;
  }

  const tiers =
    customTiers && customTiers.length > 0 && !isLegacyDefaultBidTiers(customTiers)
      ? customTiers
      : DEFAULT_BID_TIERS;
  const matchedTier = tiers.find(
    (t) => referenceAmount >= t.minAmount && referenceAmount <= t.maxAmount
  );

  const increment = matchedTier
    ? matchedTier.increment
    : tiers[tiers.length - 1]?.increment ?? DEFAULT_FIXED_BID_INCREMENT;

  return increment > 0 ? increment : DEFAULT_FIXED_BID_INCREMENT;
}

export function calculateNextBid(
  currentBid: number,
  basePrice: number,
  customTiers?: BidTierRule[],
  options?: BidIncrementOptions
): { nextBid: number; increment: number } {
  // If no bids placed yet, next bid is the base price!
  if (currentBid <= 0) {
    return {
      nextBid: basePrice,
      increment: 0
    };
  }

  const increment = resolveConfiguredBidIncrement(currentBid, customTiers, options);

  return {
    nextBid: currentBid + increment,
    increment
  };
}
