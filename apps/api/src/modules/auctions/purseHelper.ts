import { prisma } from '@auctionos/database';
import {
  aggregateAuthoritativePurchases,
  calculatePurseState,
  resolveMinBasePrice
} from '@auctionos/auction-engine';
import { AuctionStatus, CricketRole, PurseSummary, RetainedPlayerDto, TeamPurseSnapshot } from '@auctionos/shared';

export interface RetainedPlayerInput {
  id?: string;
  tournamentId?: string;
  teamId?: string;
  playerId: string;
  retentionPrice: bigint | number;
  notes?: string | null;
  retainedAt?: Date | string;
  player?: {
    id: string;
    playerNumber?: number | null;
    fullName: string;
    displayName?: string | null;
    photoUrl?: string | null;
    role?: string;
    playerCategory?: string | null;
    basePrice?: bigint | number;
    city?: string | null;
  } | null;
}

export function formatRetainedPlayerDto(
  row: RetainedPlayerInput,
  fallbackTeamId?: string,
  fallbackTournamentId?: string
): RetainedPlayerDto {
  const fullName = row.player?.fullName?.trim() || row.player?.displayName?.trim() || 'Retained Player';
  const role = (row.player?.role as CricketRole) || CricketRole.ALL_ROUNDER;
  const playerCategory = row.player?.playerCategory ?? null;
  const photoUrl = row.player?.photoUrl ?? null;
  const playerNumber = row.player?.playerNumber ?? null;

  return {
    id: row.id || `ret-${row.playerId}`,
    tournamentId: row.tournamentId || fallbackTournamentId || '',
    teamId: row.teamId || fallbackTeamId || '',
    playerId: row.playerId,
    retentionPrice: Number(row.retentionPrice ?? 0),
    acquisitionType: 'RETAINED',
    notes: row.notes ?? null,
    retainedAt:
      row.retainedAt instanceof Date
        ? row.retainedAt.toISOString()
        : row.retainedAt
          ? String(row.retainedAt)
          : new Date().toISOString(),
    isRetained: true,
    playerName: fullName,
    playerPhotoUrl: photoUrl,
    playerRole: role,
    playerCategory,
    playerNumber,
    player: {
      id: row.player?.id || row.playerId,
      playerNumber,
      fullName,
      name: fullName,
      displayName: row.player?.displayName ?? null,
      photoUrl,
      role,
      playerCategory,
      category: playerCategory,
      basePrice: Number(row.player?.basePrice ?? row.retentionPrice ?? 0),
      city: row.player?.city ?? null
    }
  };
}

export interface TeamPurseConfigInput {
  team: {
    id: string;
    tournamentId?: string;
    name: string;
    abbreviation: string;
    ownerName?: string | null;
    logoUrl?: string | null;
    logoStatus?: string | null;
    color?: string | null;
    initialPurse: bigint | number;
    remainingPurse?: bigint | number;
    minSquadSize?: number | null;
    maxSquadSize?: number | null;
    purchases: Array<{
      playerId: string;
      purchasePrice: bigint | number;
      isReversed?: boolean;
    }>;
    retainedPlayers?: RetainedPlayerInput[];
  };
  auctionStatus?: AuctionStatus | string;
  isPaused?: boolean;
  auctionMinSquadLimit?: number | null;
  auctionMaxSquadLimit?: number | null;
  tournamentMinSquadLimit?: number | null;
  tournamentMaxSquadLimit?: number | null;
  minBasePrice: number;
  requiredNextBidAmount?: number;
}

/**
 * Resolves the authoritative squad limits for a franchise inside an auction/tournament.
 */
export function resolveTeamSquadLimits(params: {
  teamMinSquadSize?: number | null;
  teamMaxSquadSize?: number | null;
  auctionMinSquadLimit?: number | null;
  auctionMaxSquadLimit?: number | null;
  tournamentMinSquadLimit?: number | null;
  tournamentMaxSquadLimit?: number | null;
}): { minSquadSize: number; maxSquadSize: number } {
  const maxSquadSize = Math.max(
    1,
    params.teamMaxSquadSize ??
      params.auctionMaxSquadLimit ??
      params.tournamentMaxSquadLimit ??
      15
  );
  const minSquadSize = Math.max(
    0,
    Math.min(
      maxSquadSize,
      params.teamMinSquadSize ??
        params.auctionMinSquadLimit ??
        params.tournamentMinSquadLimit ??
        5
    )
  );
  return { minSquadSize, maxSquadSize };
}

/**
 * Resolves the tournament/auction minimum base price from explicit settings or active player pool.
 */
export async function resolveTournamentMinBasePrice(
  client: typeof prisma | any,
  params: {
    tournamentId: string;
    auctionRuleMinBasePrice?: bigint | number | null;
    tournamentMinBasePrice?: bigint | number | null;
    basePriceRulesJson?: unknown;
    candidateLotBasePrices?: Array<bigint | number>;
  }
): Promise<number> {
  const explicit = resolveMinBasePrice({
    auctionRuleMinBasePrice: params.auctionRuleMinBasePrice,
    tournamentMinBasePrice: params.tournamentMinBasePrice,
    basePriceRulesJson: params.basePriceRulesJson
  });

  if (
    params.auctionRuleMinBasePrice !== null &&
    params.auctionRuleMinBasePrice !== undefined
  ) {
    return explicit;
  }
  if (
    params.tournamentMinBasePrice !== null &&
    params.tournamentMinBasePrice !== undefined
  ) {
    return explicit;
  }
  if (
    typeof params.basePriceRulesJson === 'object' &&
    params.basePriceRulesJson !== null &&
    (params.basePriceRulesJson as Record<string, unknown>).minBasePrice !== undefined &&
    (params.basePriceRulesJson as Record<string, unknown>).minBasePrice !== null
  ) {
    return explicit;
  }

  // Fallback to minimum active lot/player basePrice in this tournament
  const candidatePrices = (params.candidateLotBasePrices || [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 0);

  if (candidatePrices.length > 0) {
    return Math.round(Math.min(...candidatePrices));
  }

  const minPlayerAgg = await client.player.aggregate({
    where: { tournamentId: params.tournamentId, isActive: true },
    _min: { basePrice: true }
  });

  if (minPlayerAgg?._min?.basePrice !== null && minPlayerAgg?._min?.basePrice !== undefined) {
    return Math.max(0, Math.round(Number(minPlayerAgg._min.basePrice)));
  }

  return 0;
}

/**
 * Computes authoritative PurseSummary from non-reversed Purchase records.
 */
export function computeTeamPurseSummary(input: TeamPurseConfigInput): PurseSummary {
  const { team } = input;
  const { minSquadSize, maxSquadSize } = resolveTeamSquadLimits({
    teamMinSquadSize: team.minSquadSize,
    teamMaxSquadSize: team.maxSquadSize,
    auctionMinSquadLimit: input.auctionMinSquadLimit,
    auctionMaxSquadLimit: input.auctionMaxSquadLimit,
    tournamentMinSquadLimit: input.tournamentMinSquadLimit,
    tournamentMaxSquadLimit: input.tournamentMaxSquadLimit
  });

  const {
    amountSpent,
    playersPurchased,
    auctionSpent,
    auctionCount,
    retainedSpent,
    retainedCount
  } = aggregateAuthoritativePurchases(team.purchases, team.retainedPlayers || []);

  const purse = calculatePurseState({
    totalKitty: Number(team.initialPurse),
    amountSpent,
    playersPurchased,
    maxSquadSize,
    minBasePrice: input.minBasePrice,
    minSquadSize,
    retainedCount,
    retainedSpent,
    auctionCount,
    auctionSpent
  });

  const requiredNext = Math.max(0, input.requiredNextBidAmount ?? input.minBasePrice);
  const auctionIsLive =
    input.auctionStatus === undefined ||
    (input.auctionStatus === AuctionStatus.LIVE && !input.isPaused);

  return {
    ...purse,
    canBid: auctionIsLive && !purse.isSquadFull && purse.maximumBid >= requiredNext && purse.maximumBid > 0
  };
}

/**
 * Builds an authoritative TeamPurseSnapshot for Socket.IO & API snapshot payloads.
 */
export function buildTeamPurseSnapshot(input: TeamPurseConfigInput): TeamPurseSnapshot {
  const purse = computeTeamPurseSummary(input);
  const { team } = input;

  return {
    teamId: team.id,
    name: team.name,
    abbreviation: team.abbreviation,
    ownerName: team.ownerName ?? null,
    logoUrl: team.logoUrl ?? null,
    logoStatus: team.logoUrl ? (team.logoStatus || 'UPLOADED') : 'PENDING',
    color: team.color ?? null,
    initialPurse: purse.totalKitty,
    remainingPurse: purse.availableBalance,
    spentPurse: purse.amountSpent,
    squadCount: purse.playersPurchased,
    maxSquadLimit: purse.maxSquadSize,
    minSquadLimit: purse.minSquadSize,
    totalKitty: purse.totalKitty,
    amountSpent: purse.amountSpent,
    onHold: purse.onHold,
    maximumBid: purse.maximumBid,
    availableBalance: purse.availableBalance,
    remainingSlots: purse.remainingSlots,
    minBasePrice: purse.minBasePrice,
    utilizationPercent: purse.utilizationPercent,
    isSquadFull: purse.isSquadFull,
    canBid: purse.canBid,
    retainedCount: purse.retainedCount ?? 0,
    retainedSpent: purse.retainedSpent ?? 0,
    auctionCount: purse.auctionCount ?? 0,
    auctionSpent: purse.auctionSpent ?? 0,
    ...(Array.isArray(team.retainedPlayers)
      ? {
          retainedPlayers: team.retainedPlayers.map((r) =>
            formatRetainedPlayerDto(r, team.id, team.tournamentId)
          )
        }
      : {})
  };
}
