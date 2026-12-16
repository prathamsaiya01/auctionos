export * from './enums';
export * from './constants';
export * from './types';
export * from './schemas';
export * from './reactions';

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
