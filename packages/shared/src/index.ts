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
