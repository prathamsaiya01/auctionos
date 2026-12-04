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
