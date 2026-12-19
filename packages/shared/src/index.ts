export * from './enums';
export * from './constants';
export * from './types';
export * from './schemas';
export * from './reactions';
export * from './templates';

export function formatPlayerNumber(playerNumber?: number | null): string {
  if (!playerNumber || !Number.isFinite(playerNumber) || playerNumber <= 0) {
    return '#---';
  }
  return `#${String(Math.floor(playerNumber)).padStart(3, '0')}`;
}

export function formatPurseAmount(amount: number | bigint | null | undefined, currency = 'INR'): string {
  const numeric = Number(amount ?? 0);
  const safe = Number.isFinite(numeric) ? Math.round(numeric) : 0;
  if (currency === 'INR') {
    return `₹${safe.toLocaleString('en-IN')}`;
  }
  return `${currency} ${safe.toLocaleString('en-US')}`;
}

import { UnifiedAuctionLifecyclePhase } from './types';

export function formatSeasonLabel(season?: string | null): string {
  const trimmed = String(season ?? '').trim();
  if (!trimmed) return 'Season 1';
  if (/^season\b/i.test(trimmed)) return trimmed;
  return `Season ${trimmed}`;
}

export function formatAuctionDateIst(
  dateValue?: string | Date | null,
  options?: { includeTime?: boolean; longMonth?: boolean }
): string {
  if (!dateValue) return '';
  const dt = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: options?.longMonth ? 'long' : 'short',
    year: 'numeric',
    ...(options?.includeTime
      ? { hour: '2-digit', minute: '2-digit', hour12: true }
      : {}),
    timeZone: 'Asia/Kolkata'
  }).format(dt);
}

/**
 * Authoritative persisted lifecycle state resolver across Marquee and Live Auction.
 * Derived cleanly from persisted Tournament, Auction, and MarqueeDraft statuses without duplicating tables.
 */
export function resolveUnifiedLifecyclePhase(params: {
  tournamentStatus?: string | null;
  auctionStatus?: string | null;
  isAuctionPaused?: boolean | null;
  marqueeStatus?: string | null;
}): UnifiedAuctionLifecyclePhase {
  const tStat = String(params.tournamentStatus || '').toUpperCase();
  const aStat = String(params.auctionStatus || '').toUpperCase();
  const mStat = String(params.marqueeStatus || '').toUpperCase();

  if (aStat === 'COMPLETED' || tStat === 'COMPLETED' || tStat === 'AUCTION_COMPLETED') {
    return 'AUCTION_COMPLETED';
  }
  if (aStat === 'PAUSED' || (aStat === 'LIVE' && Boolean(params.isAuctionPaused)) || tStat === 'PAUSED') {
    return 'AUCTION_PAUSED';
  }
  if (aStat === 'LIVE' || tStat === 'LIVE' || tStat === 'AUCTION_LIVE') {
    return 'LIVE_AUCTION';
  }
  if (mStat === 'REVEALED' || mStat === 'COMPLETED') {
    return 'MARQUEE_REVEALED';
  }
  if (
    mStat === 'ORDER_DRAWN' ||
    mStat === 'SELECTION_IN_PROGRESS' ||
    mStat === 'READY_FOR_REVEAL' ||
    mStat === 'REVEAL_IN_PROGRESS'
  ) {
    return 'MARQUEE_IN_PROGRESS';
  }
  return 'MARQUEE_SETUP';
}

export interface ValidatePlayerBasePriceOptions {
  minBasePrice?: number | null;
}

export interface ValidatePlayerBasePriceResult {
  valid: boolean;
  value: number | null;
  error?: string;
}

/**
 * Shared frontend + backend validation rule for player base price.
 * Never rounds or mutates the entered value: rejects decimals, negatives, or values below tournament minimum.
 */
export function validatePlayerBasePrice(
  rawValue: number | string | null | undefined,
  options: ValidatePlayerBasePriceOptions = {},
): ValidatePlayerBasePriceResult {
  const minAllowed =
    typeof options.minBasePrice === 'number' && Number.isFinite(options.minBasePrice) && options.minBasePrice > 0
      ? Math.trunc(options.minBasePrice)
      : 0;

  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { valid: false, value: null, error: 'Base price is required.' };
  }

  const parsed = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim());
  if (!Number.isFinite(parsed)) {
    return { valid: false, value: null, error: 'Base price must be a valid number.' };
  }

  if (!Number.isInteger(parsed)) {
    return { valid: false, value: null, error: 'Base price must be a whole number (no decimals).' };
  }

  if (parsed < 0) {
    return { valid: false, value: null, error: 'Base price cannot be negative.' };
  }

  if (parsed < minAllowed) {
    return {
      valid: false,
      value: null,
      error: `Base price must be at least ₹${minAllowed.toLocaleString('en-IN')} under the current tournament rules.`,
    };
  }

  return { valid: true, value: parsed };
}

/**
 * Authoritative uploaded franchise logo assets keyed strictly by Franchise/Team ID
 * across Men, Women, and Legends (excludes franchises with PENDING logos).
 */
export const OFFICIAL_FRANCHISE_LOGO_ASSETS: Readonly<Record<string, string>> = {
  // MEN (all 10 uploaded)
  '317e468b-8275-4de9-878c-17e79c8b22e0': '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg', // GCC Legends
  '448fd573-a055-417b-97ba-50436de53dc2': '/images/franchises/448fd573-a055-417b-97ba-50436de53dc2.jpeg', // Solar Strikers
  '6f83a44b-f6c2-4d1a-ae8f-6fb60d452808': '/images/franchises/6f83a44b-f6c2-4d1a-ae8f-6fb60d452808.jpeg', // Shivam Royals
  '60cf585f-c55f-40cb-b041-ce7a78459fa6': '/images/franchises/60cf585f-c55f-40cb-b041-ce7a78459fa6.jpeg', // Shah K Khiladi
  'e5df0c3c-1a40-4e6e-8624-093417e02c31': '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg', // Chocovira Chargers
  '9a855c4b-6a49-4ff6-b56f-fdc4a1586245': '/images/franchises/9a855c4b-6a49-4ff6-b56f-fdc4a1586245.jpeg', // RG Strikers
  '7ac315bc-d0e2-40df-9a70-bfacb473075b': '/images/franchises/7ac315bc-d0e2-40df-9a70-bfacb473075b.jpeg', // Goregaon Titans
  '3eef50a2-43dc-464f-949c-22f1699df9a0': '/images/franchises/3eef50a2-43dc-464f-949c-22f1699df9a0.jpeg', // Goregaon Warriors
  '5fb6f810-72d3-4a77-a282-b4e43184d990': '/images/franchises/5fb6f810-72d3-4a77-a282-b4e43184d990.jpeg', // Mangal Jeevan Warriors
  '60a6703a-0653-4ec2-8992-05570ace7ebe': '/images/franchises/60a6703a-0653-4ec2-8992-05570ace7ebe.webp', // Tech Ninjas
  // WOMEN (6 uploaded)
  '60bd5f67-90cf-48df-bf01-c26d45dcf16f': '/images/franchises/60bd5f67-90cf-48df-bf01-c26d45dcf16f.jpeg', // Sapphire Superqueens
  'ab65868c-ba06-4d58-84db-6bb1754566b3': '/images/franchises/ab65868c-ba06-4d58-84db-6bb1754566b3.jpeg', // Pushti Vardhanam
  '98e365b9-5e61-4ae8-8afd-1f613d24a3e4': '/images/franchises/98e365b9-5e61-4ae8-8afd-1f613d24a3e4.jpeg', // Vora Super Queen
  '5d891ad7-0251-4d6a-81d2-bca8770d2408': '/images/franchises/5d891ad7-0251-4d6a-81d2-bca8770d2408.jpeg', // Bhoomi United
  'a4a95d58-4d8f-4d38-a029-a95d1a5593a7': '/images/franchises/a4a95d58-4d8f-4d38-a029-a95d1a5593a7.jpeg', // Fearless Flames
  'dabad6a4-f949-4045-9212-c88f245b6ce0': '/images/franchises/dabad6a4-f949-4045-9212-c88f245b6ce0.jpeg', // Rheo Rangers
  // LEGENDS (3 uploaded)
  '22e74b42-90ab-472f-bfa4-54fcc7a61a1d': '/images/franchises/22e74b42-90ab-472f-bfa4-54fcc7a61a1d.jpeg', // Arjun Avengers
  'a1e0cee4-43a3-4990-ac34-581040057593': '/images/franchises/a1e0cee4-43a3-4990-ac34-581040057593.jpeg', // Shahi Legends
  'b14af758-2756-472e-bfcd-30469d6cd47e': '/images/franchises/b14af758-2756-472e-bfcd-30469d6cd47e.jpeg' // Crown Warriors
};

/**
 * Dynamically resolves a franchise's logo URL from its DB `logoUrl` first,
 * falling back to its verified disk logo asset by `teamId` if present.
 */
export function resolveFranchiseLogoUrl(
  logoUrl?: string | null,
  teamId?: string | null
): string | null {
  const trimmed = typeof logoUrl === 'string' ? logoUrl.trim() : '';
  if (trimmed) return trimmed;
  if (teamId && OFFICIAL_FRANCHISE_LOGO_ASSETS[teamId]) {
    return OFFICIAL_FRANCHISE_LOGO_ASSETS[teamId];
  }
  return null;
}
