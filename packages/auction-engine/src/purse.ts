import { PurseSummary } from '@auctionos/shared';

export interface PurseCalculationInput {
  totalKitty: number;
  amountSpent: number;
  playersPurchased: number;
  maxSquadSize: number;
  minBasePrice: number;
  minSquadSize?: number;
  retainedCount?: number;
  retainedSpent?: number;
  auctionCount?: number;
  auctionSpent?: number;
}

export interface MinBasePriceSources {
  auctionRuleMinBasePrice?: number | bigint | null;
  tournamentMinBasePrice?: number | bigint | null;
  basePriceRulesJson?: unknown;
  fallbackMinPlayerBasePrice?: number | bigint | null;
}

/**
 * Resolves the authoritative minimum base price from auction/tournament configuration
 * without hardcoding tournament-specific amounts.
 */
export function resolveMinBasePrice(sources: MinBasePriceSources): number {
  const candidates = [
    sources.auctionRuleMinBasePrice,
    sources.tournamentMinBasePrice,
    typeof sources.basePriceRulesJson === 'object' && sources.basePriceRulesJson !== null
      ? (sources.basePriceRulesJson as Record<string, unknown>).minBasePrice
      : undefined,
    sources.fallbackMinPlayerBasePrice
  ];

  for (const raw of candidates) {
    if (raw === null || raw === undefined || raw === '') continue;
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0) {
      return Math.round(val);
    }
  }

  return 0;
}

/**
 * Pure, authoritative purse calculation engine shared across all AuctionOS tournaments
 * (Legends, Men's, Women's, etc.) and across backend + frontend.
 *
 * Formulas:
 * - Amount Spent = Sum of all purchased players' final auction prices
 * - Remaining Slots = max(0, Maximum Squad Size - Players Purchased)
 * - On Hold = Remaining Slots * Minimum Base Price
 * - Available Balance = max(0, Total Kitty - Amount Spent)
 * - Maximum Bid = 0 if squad full else max(0, Total Kitty - Amount Spent - On Hold)
 */
export function calculatePurseState(input: PurseCalculationInput): PurseSummary {
  const totalKitty = Math.max(0, Math.round(Number(input.totalKitty) || 0));
  const amountSpent = Math.max(0, Math.round(Number(input.amountSpent) || 0));
  const playersPurchased = Math.max(0, Math.floor(Number(input.playersPurchased) || 0));
  const maxSquadSize = Math.max(1, Math.floor(Number(input.maxSquadSize) || 1));
  const minSquadSize = Math.max(0, Math.floor(Number(input.minSquadSize ?? 0) || 0));
  const minBasePrice = Math.max(0, Math.round(Number(input.minBasePrice) || 0));

  const remainingSlots = Math.max(0, maxSquadSize - playersPurchased);
  const onHold = remainingSlots * minBasePrice;
  const availableBalance = Math.max(0, totalKitty - amountSpent);
  const isSquadFull = remainingSlots <= 0;
  const maximumBid = isSquadFull ? 0 : Math.max(0, totalKitty - amountSpent - onHold);
  const utilizationPercent =
    totalKitty > 0 ? Math.min(100, Math.round((amountSpent / totalKitty) * 100)) : 0;

  const retainedCount = Math.max(0, Math.floor(Number(input.retainedCount ?? 0) || 0));
  const retainedSpent = Math.max(0, Math.round(Number(input.retainedSpent ?? 0) || 0));
  const auctionCount = Math.max(
    0,
    Math.floor(Number(input.auctionCount ?? Math.max(0, playersPurchased - retainedCount)) || 0)
  );
  const auctionSpent = Math.max(
    0,
    Math.round(Number(input.auctionSpent ?? Math.max(0, amountSpent - retainedSpent)) || 0)
  );

  return {
    totalKitty,
    amountSpent,
    onHold,
    maximumBid,
    availableBalance,
    playersPurchased,
    maxSquadSize,
    minSquadSize,
    remainingSlots,
    minBasePrice,
    utilizationPercent,
    isSquadFull,
    canBid: !isSquadFull && maximumBid > 0,
    retainedCount,
    retainedSpent,
    auctionCount,
    auctionSpent
  };
}

/**
 * Aggregates active (non-reversed) purchase rows and permanent retained players defensively,
 * ensuring each playerId is never counted twice even if duplicate records were ever passed in.
 */
export function aggregateAuthoritativePurchases(
  purchases: Array<{ playerId: string; purchasePrice: number | bigint; isReversed?: boolean }>,
  retainedPlayers: Array<{ playerId: string; retentionPrice: number | bigint }> = []
): {
  amountSpent: number;
  playersPurchased: number;
  auctionSpent: number;
  auctionCount: number;
  retainedSpent: number;
  retainedCount: number;
} {
  const seenPlayerIds = new Set<string>();
  let auctionSpent = 0;
  let auctionCount = 0;
  let retainedSpent = 0;
  let retainedCount = 0;

  for (const r of retainedPlayers || []) {
    if (!r.playerId || seenPlayerIds.has(r.playerId)) continue;
    seenPlayerIds.add(r.playerId);
    retainedCount += 1;
    const price = Number(r.retentionPrice ?? 0);
    if (Number.isFinite(price) && price > 0) {
      retainedSpent += Math.round(price);
    }
  }

  for (const p of purchases || []) {
    if (p.isReversed) continue;
    if (!p.playerId || seenPlayerIds.has(p.playerId)) continue;
    seenPlayerIds.add(p.playerId);
    auctionCount += 1;
    const price = Number(p.purchasePrice ?? 0);
    if (Number.isFinite(price) && price > 0) {
      auctionSpent += Math.round(price);
    }
  }

  return {
    amountSpent: auctionSpent + retainedSpent,
    playersPurchased: seenPlayerIds.size,
    auctionSpent,
    auctionCount,
    retainedSpent,
    retainedCount
  };
}

export interface PurseAlertThresholds {
  /** Fraction of maximumBid at or above which an amber near-limit warning triggers (default 0.85) */
  nearMaxBidRatio: number;
  /** Fraction of totalKitty below which spare purse triggers an amber warning (default 0.12) */
  lowSpareKittyRatio: number;
}

export const DEFAULT_PURSE_ALERT_THRESHOLDS: PurseAlertThresholds = {
  nearMaxBidRatio: 0.85,
  lowSpareKittyRatio: 0.12
};

export type PurseAlertLevel =
  | 'SAFE'
  | 'NEAR_MAX_BID'
  | 'MAX_BID_REACHED'
  | 'BID_EXCEEDS_MAX'
  | 'INSUFFICIENT_SPARE_PURSE'
  | 'SQUAD_FULL';

export interface PurseAlertStatus {
  level: PurseAlertLevel;
  tone: 'green' | 'amber' | 'red';
  label: string;
  message: string;
  canPlaceCandidateBid: boolean;
  sparePurse: number;
}

/**
 * Evaluates real-time auctioneer purse/spare alerts using the existing authoritative
 * PurseSummary without altering the maximum-bid or reserve formulas.
 */
export function evaluateTeamPurseAlert(
  purse: PurseSummary,
  candidateBidAmount: number = 0,
  thresholds: Partial<PurseAlertThresholds> = {}
): PurseAlertStatus {
  const nearMaxBidRatio =
    typeof thresholds.nearMaxBidRatio === 'number' && thresholds.nearMaxBidRatio > 0 && thresholds.nearMaxBidRatio <= 1
      ? thresholds.nearMaxBidRatio
      : DEFAULT_PURSE_ALERT_THRESHOLDS.nearMaxBidRatio;
  const lowSpareKittyRatio =
    typeof thresholds.lowSpareKittyRatio === 'number' && thresholds.lowSpareKittyRatio >= 0 && thresholds.lowSpareKittyRatio <= 1
      ? thresholds.lowSpareKittyRatio
      : DEFAULT_PURSE_ALERT_THRESHOLDS.lowSpareKittyRatio;

  const sparePurse = Math.max(0, purse.availableBalance - purse.onHold);
  const bid = Math.max(0, Math.round(Number(candidateBidAmount) || 0));

  if (purse.isSquadFull) {
    return {
      level: 'SQUAD_FULL',
      tone: 'red',
      label: 'SQUAD FULL',
      message: `Squad full (${purse.playersPurchased}/${purse.maxSquadSize}). Further bidding blocked.`,
      canPlaceCandidateBid: false,
      sparePurse
    };
  }

  if (purse.availableBalance < purse.onHold || purse.maximumBid <= 0) {
    return {
      level: 'INSUFFICIENT_SPARE_PURSE',
      tone: 'red',
      label: 'INSUFFICIENT SPARE PURSE',
      message: `Insufficient spare purse above reserve (On Hold: ₹${purse.onHold.toLocaleString('en-IN')}).`,
      canPlaceCandidateBid: false,
      sparePurse
    };
  }

  if (bid > 0 && bid > purse.maximumBid) {
    return {
      level: 'BID_EXCEEDS_MAX',
      tone: 'red',
      label: 'OVER MAX BID',
      message: `Bid ₹${bid.toLocaleString('en-IN')} exceeds Max Bid ₹${purse.maximumBid.toLocaleString('en-IN')}.`,
      canPlaceCandidateBid: false,
      sparePurse
    };
  }

  if ((bid > 0 && bid === purse.maximumBid) || (purse.maximumBid <= purse.minBasePrice && purse.remainingSlots > 1)) {
    return {
      level: 'MAX_BID_REACHED',
      tone: 'red',
      label: 'MAX BID LIMIT',
      message: `At maximum permissible bid limit (₹${purse.maximumBid.toLocaleString('en-IN')}).`,
      canPlaceCandidateBid: bid <= purse.maximumBid,
      sparePurse
    };
  }

  const nearMaxThreshold = purse.maximumBid * nearMaxBidRatio;
  const lowSpareThreshold = purse.totalKitty * lowSpareKittyRatio;
  if ((bid > 0 && bid >= nearMaxThreshold) || (purse.totalKitty > 0 && sparePurse <= lowSpareThreshold)) {
    return {
      level: 'NEAR_MAX_BID',
      tone: 'amber',
      label: 'NEAR LIMIT',
      message: `Approaching reserve limit — Max Bid ₹${purse.maximumBid.toLocaleString('en-IN')}.`,
      canPlaceCandidateBid: true,
      sparePurse
    };
  }

  return {
    level: 'SAFE',
    tone: 'green',
    label: 'SAFE CAPACITY',
    message: `Safe bidding capacity up to ₹${purse.maximumBid.toLocaleString('en-IN')}.`,
    canPlaceCandidateBid: true,
    sparePurse
  };
}
