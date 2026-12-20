import { OFFICIAL_CANVA_TEMPLATES } from '@auctionos/shared';
import type { SoldPosterData } from '@/components/ui/SoldPoster';

/**
 * Maps public tournament team payloads (`/teams/tournament/:id/public`) into
 * unified SoldPosterData entries covering Regular Auction, Marquee Draft,
 * and Retained players without creating duplicates.
 */
export function buildPublicLeaguePosterRecords(
  teams: any[],
  tournamentName?: string | null
): SoldPosterData[] {
  const items: SoldPosterData[] = [];
  const seenPlayerIds = new Set<string>();
  const resolvedTournamentName = tournamentName || 'AuctionOS';

  for (const team of teams || []) {
    for (const pur of team.purchases || []) {
      if (!pur.player) continue;
      if (pur.player.id) {
        seenPlayerIds.add(pur.player.id);
      }
      const isMarquee = pur.acquisitionType === 'MARQUEE_DRAFT';
      items.push({
        playerId: pur.player.id,
        purchaseId: pur.id,
        playerName: pur.player.fullName,
        playerRole: pur.player.role,
        playerPhotoUrl: pur.player.photoUrl,
        playerCategory: pur.player.playerCategory,
        acquisitionType: pur.acquisitionType || 'AUCTION',
        posterTemplateRef:
          pur.posterTemplateRef ||
          (isMarquee
            ? OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef
            : OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef),
        winningTeamId: team.id,
        winningTeamName: team.name,
        winningTeamAbbr: team.abbreviation,
        winningTeamOwnerName: team.ownerName ?? null,
        winningTeamColor: team.color,
        winningTeamLogoUrl: team.logoUrl,
        finalPrice: Number(pur.purchasePrice),
        lotNumber: pur.lotId?.slice(-4) || '',
        tournamentName: resolvedTournamentName
      });
    }

    for (const ret of team.retainedPlayers || []) {
      const playerId = ret.playerId || ret.player?.id;
      if (playerId && seenPlayerIds.has(playerId)) continue;
      if (playerId) seenPlayerIds.add(playerId);

      const playerName =
        ret.player?.fullName || ret.playerName || ret.player?.displayName || 'Retained Player';
      const playerRole = ret.player?.role || ret.playerRole || 'ALL_ROUNDER';
      const playerPhotoUrl = ret.player?.photoUrl ?? ret.playerPhotoUrl ?? null;

      items.push({
        playerId,
        purchaseId: `retained-${ret.id || playerId || playerName}`,
        playerName,
        playerRole,
        playerPhotoUrl,
        playerCategory: 'RETAINED',
        acquisitionType: 'RETAINED',
        posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef,
        winningTeamId: team.id,
        winningTeamName: team.name,
        winningTeamAbbr: team.abbreviation,
        winningTeamOwnerName: team.ownerName ?? null,
        winningTeamColor: team.color,
        winningTeamLogoUrl: team.logoUrl,
        finalPrice: Number(ret.retentionPrice ?? 0),
        lotNumber: '',
        tournamentName: resolvedTournamentName
      });
    }
  }

  return items.sort(
    (a, b) => b.finalPrice - a.finalPrice || a.playerName.localeCompare(b.playerName)
  );
}
