export interface SquadPlayerDetails {
  id: string;
  name: string;
  initials: string;
  photoUrl: string | null;
  role: string;
  roleLabel: string;
  category: string | null;
  playerNumber: number | null;
  acquisitionType: 'RETAINED' | 'MARQUEE_DRAFT' | 'DIRECT_ALLOCATION' | 'AUCTION';
  acquisitionBadgeLabel: string;
}

/**
 * Generates clean 1–2 character initials from a real player name without falling back to a misleading "P".
 */
export function getPlayerInitials(name?: string | null): string {
  const cleaned = String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return 'PL';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function resolveAcquisitionMetadata(
  entry: any,
  player: any
): {
  acquisitionType: SquadPlayerDetails['acquisitionType'];
  acquisitionBadgeLabel: string;
} {
  const rawType = String(entry?.acquisitionType || '')
    .trim()
    .toUpperCase();
  if (
    entry?.isRetained ||
    rawType === 'RETAINED' ||
    entry?.retentionPrice !== undefined
  ) {
    return { acquisitionType: 'RETAINED', acquisitionBadgeLabel: 'RETAINED' };
  }
  if (
    rawType === 'MARQUEE_DRAFT' ||
    rawType === 'MARQUEE' ||
    Boolean(player?.isMarquee) ||
    String(player?.playerCategory || entry?.playerCategory || '')
      .trim()
      .toUpperCase() === 'MARQUEE'
  ) {
    return { acquisitionType: 'MARQUEE_DRAFT', acquisitionBadgeLabel: 'MARQUEE' };
  }
  if (rawType === 'DIRECT_ALLOCATION' || rawType === 'DIRECT') {
    return { acquisitionType: 'DIRECT_ALLOCATION', acquisitionBadgeLabel: 'DIRECT' };
  }
  return { acquisitionType: 'AUCTION', acquisitionBadgeLabel: 'AUCTION' };
}

/**
 * Normalizes retained, auction-purchased, marquee, and direct-allocated squad entries
 * regardless of whether player fields are nested (`entry.player.*`) or flattened (`entry.playerName`).
 */
export function resolveSquadPlayerDetails(
  entry: any,
  fallbackCategory?: string | null
): SquadPlayerDetails {
  const p = entry?.player || {};
  const joinedFirstLast = [p.firstName ?? entry?.firstName, p.lastName ?? entry?.lastName]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .trim();

  const resolvedName =
    String(
      p.fullName ||
        p.name ||
        joinedFirstLast ||
        entry?.playerName ||
        entry?.fullName ||
        entry?.name ||
        p.displayName ||
        ''
    ).trim() || 'Unknown Player';

  const resolvedPhotoUrl =
    p.photoUrl || p.imageUrl || entry?.playerPhotoUrl || entry?.photoUrl || entry?.imageUrl || null;

  const resolvedRole = String(
    p.role || p.playingRole || entry?.playerRole || entry?.role || entry?.playingRole || ''
  ).trim();

  const resolvedRoleLabel = resolvedRole
    ? resolvedRole.replace(/_/g, ' ')
    : 'PLAYER';

  const resolvedCategory =
    p.playerCategory ||
    p.category ||
    entry?.playerCategory ||
    entry?.category ||
    fallbackCategory ||
    null;

  const rawNum = p.playerNumber ?? entry?.playerNumber ?? null;
  const resolvedNumber =
    typeof rawNum === 'number' && Number.isFinite(rawNum) && rawNum > 0
      ? rawNum
      : null;

  const resolvedId = String(p.id || entry?.playerId || entry?.id || resolvedName);
  const { acquisitionType, acquisitionBadgeLabel } = resolveAcquisitionMetadata(entry, p);

  return {
    id: resolvedId,
    name: resolvedName,
    initials: getPlayerInitials(resolvedName),
    photoUrl: resolvedPhotoUrl ? String(resolvedPhotoUrl) : null,
    role: resolvedRole,
    roleLabel: resolvedRoleLabel,
    category: resolvedCategory ? String(resolvedCategory) : null,
    playerNumber: resolvedNumber,
    acquisitionType,
    acquisitionBadgeLabel
  };
}
