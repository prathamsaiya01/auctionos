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

export function formatSeasonLabel(season?: string | null): string {
  const trimmed = String(season ?? '').trim();
  if (!trimmed) return 'Season 1';
  if (/^season\b/i.test(trimmed)) return trimmed;
  return `Season ${trimmed}`;
}
