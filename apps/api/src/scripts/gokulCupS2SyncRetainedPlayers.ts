import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient } from '@auctionos/database';
import { APPROVED_GOKUL_MARQUEE_ROSTER } from '../modules/marqueeDraft/marqueeRosterHelper';

export type RetentionCategory = 'MEN' | 'WOMEN' | 'LEGENDS';

export interface RetainedPlayerSpec {
  category: RetentionCategory;
  franchiseName: string;
  acceptedTeamAliases?: string[];
  /** Supplied label / requested player name */
  playerName: string;
  /** Authoritative existing DB fullName when different from supplied shorthand (e.g. Vasant Shah -> Vasant Khimji Furia) */
  dbPlayerName?: string;
  expectedPlayerNumber?: number;
  retentionPrice: number;
  /** True when the retained player transitions directly from an approved Marquee Draft card into Direct Franchise Retention */
  isDirectMarqueeTransition?: boolean;
}

export const GOKUL_S2_DEFAULT_TOURNAMENT_IDS: Record<RetentionCategory, string> = {
  MEN: '06b06c32-c7da-4391-b57d-c039fc3d4703',
  WOMEN: '53ef1834-b8a1-4129-868b-10e73370d0ec',
  LEGENDS: 'a6ad38db-c5a8-4eeb-9a25-f3934b0c31a2'
};

export const GOKUL_S2_RETAINED_PLAYER_SPECS: RetainedPlayerSpec[] = [
  // MEN (7)
  { category: 'MEN', franchiseName: 'GCC LEGENDS', playerName: 'Jinesh Gala', retentionPrice: 20000 },
  { category: 'MEN', franchiseName: 'Solar Strikers', playerName: 'Varun Shah', retentionPrice: 10000 },
  { category: 'MEN', franchiseName: 'Goregaon Titans', playerName: 'Pratham Saiya', retentionPrice: 10000 },
  { category: 'MEN', franchiseName: 'Goregaon Titans', playerName: 'Tarachand Gosar', retentionPrice: 2000 },
  { category: 'MEN', franchiseName: 'Chocovira Chargers', playerName: 'Viveq Chheda', retentionPrice: 10000 },
  { category: 'MEN', franchiseName: 'Tech Ninjas', playerName: 'Dhairav B Chheda', retentionPrice: 10000 },
  { category: 'MEN', franchiseName: 'RG Strikers', playerName: 'Vishal Gala', retentionPrice: 10000 },
  // WOMEN (6) — includes 2 directly allocated Women Marquee Retained players (Shriya & Jiah)
  {
    category: 'WOMEN',
    franchiseName: 'Vora Super Queens',
    acceptedTeamAliases: ['Vora Super Queen'],
    playerName: 'Shweta Vora',
    retentionPrice: 10000
  },
  {
    category: 'WOMEN',
    franchiseName: 'Bhoomi United',
    playerName: 'Shriya Ritesh Shah',
    dbPlayerName: 'Shriya Ritesh Shah',
    expectedPlayerNumber: 21,
    retentionPrice: 30000,
    isDirectMarqueeTransition: true
  },
  {
    category: 'WOMEN',
    franchiseName: 'Fearless Flames',
    playerName: 'Jiah Ajay Shah',
    dbPlayerName: 'Jiah Ajay Shah',
    expectedPlayerNumber: 2,
    retentionPrice: 30000,
    isDirectMarqueeTransition: true
  },
  { category: 'WOMEN', franchiseName: 'Fearless Flames', playerName: 'Kinjal Bahua', retentionPrice: 20000 },
  { category: 'WOMEN', franchiseName: 'Rheo Rangers', playerName: 'Niti Gala', retentionPrice: 20000 },
  { category: 'WOMEN', franchiseName: 'Sapphire Superqueens', playerName: 'Vibha Arpit Dedhia', retentionPrice: 10000 },
  // LEGENDS (2) — "Vasant Shah" explicitly resolved to existing DB player Vasant Khimji Furia (#16)
  {
    category: 'LEGENDS',
    franchiseName: 'Crown Warriors',
    playerName: 'Vasant Shah',
    dbPlayerName: 'Vasant Khimji Furia',
    expectedPlayerNumber: 16,
    retentionPrice: 20000
  },
  { category: 'LEGENDS', franchiseName: 'Arjun Avengers', playerName: 'Ashish Gala', retentionPrice: 20000 }
];

export function normalizeNameTokens(name: string): string[] {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function normalizeNameString(name: string): string {
  return normalizeNameTokens(name).join(' ');
}

export interface PlayerCandidate {
  id: string;
  fullName: string;
  playerNumber?: number | null;
  playerCategory?: string | null;
  allocationStatus?: string | null;
  isMarquee?: boolean;
  marqueePrice?: bigint | number | null;
}

export function matchRetentionPlayer<T extends PlayerCandidate>(
  targetName: string,
  candidates: T[]
): {
  status: 'MATCHED' | 'MISSING' | 'AMBIGUOUS';
  matchType?: 'EXACT' | 'FIRST_AND_LAST';
  player?: T;
  matches: T[];
  nearMatches: T[];
} {
  const targetTokens = normalizeNameTokens(targetName);
  const targetNorm = targetTokens.join(' ');
  const targetFirst = targetTokens[0] || '';
  const targetLast = targetTokens[targetTokens.length - 1] || '';

  const exactMatches = candidates.filter((c) => normalizeNameString(c.fullName) === targetNorm);
  if (exactMatches.length === 1) {
    return {
      status: 'MATCHED',
      matchType: 'EXACT',
      player: exactMatches[0],
      matches: exactMatches,
      nearMatches: []
    };
  }
  if (exactMatches.length > 1) {
    return { status: 'AMBIGUOUS', matches: exactMatches, nearMatches: exactMatches };
  }

  const firstLastMatches = candidates.filter((c) => {
    const tokens = normalizeNameTokens(c.fullName);
    if (tokens.length < 2 || targetTokens.length < 2) return false;
    if (tokens[0] !== targetFirst || tokens[tokens.length - 1] !== targetLast) return false;
    if (targetTokens.length === 2) return true;
    const midSpec = targetTokens.slice(1, -1);
    const midCand = tokens.slice(1, -1);
    return midSpec.every(
      (mt, idx) => idx < midCand.length && (midCand[idx] === mt || midCand[idx].startsWith(mt))
    );
  });

  if (firstLastMatches.length === 1) {
    return {
      status: 'MATCHED',
      matchType: 'FIRST_AND_LAST',
      player: firstLastMatches[0],
      matches: firstLastMatches,
      nearMatches: []
    };
  }
  if (firstLastMatches.length > 1) {
    return { status: 'AMBIGUOUS', matches: firstLastMatches, nearMatches: firstLastMatches };
  }

  const nearMatches = candidates.filter((c) => {
    const tokens = normalizeNameTokens(c.fullName);
    return (
      (targetFirst && tokens.includes(targetFirst)) ||
      (targetLast && tokens[tokens.length - 1] === targetLast)
    );
  });

  return { status: 'MISSING', matches: [], nearMatches };
}

function isMissingRetainedTableError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === 'P2021' ||
    code === '42P01' ||
    (msg.includes('retainedplayer') && msg.includes('does not exist'))
  );
}

export interface SyncRetainedPlayersOptions {
  apply?: boolean;
  skipConflicts?: boolean;
  prisma?: PrismaClient;
  databaseUrl?: string;
  specs?: RetainedPlayerSpec[];
  tournamentIdsByCategory?: Partial<Record<RetentionCategory, string>>;
}

export interface RetainedPlanItem extends RetainedPlayerSpec {
  tournamentId?: string;
  teamId?: string;
  dbTeamName?: string;
  playerId?: string;
  dbPlayerName?: string;
  playerNumber?: number | null;
  matchType?: 'EXACT' | 'FIRST_AND_LAST';
  currentIsMarquee?: boolean;
  currentMarqueePrice?: number | null;
  currentAllocationStatus?: string | null;
  activeLotStatuses?: string[];
  marqueeTransitionAction?: string | null;
  status: string;
  reason: string;
  needsApply: boolean;
  nearMatches?: Array<{ playerId: string; playerNumber?: number | null; fullName: string }>;
  candidatePlayers?: Array<{ playerId: string; playerNumber?: number | null; fullName: string }>;
  marqueeCards?: Array<{ id: string; cardNumber: number; marqueeFee: number; status: string }>;
}

export async function syncGokulCupS2RetainedPlayers(options: SyncRetainedPlayersOptions = {}) {
  const apply = Boolean(options.apply);
  const skipConflicts = Boolean(options.skipConflicts);
  const specs = options.specs || GOKUL_S2_RETAINED_PLAYER_SPECS;

  const effectiveUrl = options.databaseUrl || process.env.DATABASE_URL;
  const ownsClient = !options.prisma;
  const client =
    options.prisma ||
    new PrismaClient(
      effectiveUrl ? { datasources: { db: { url: effectiveUrl } } } : undefined
    );

  let dbHostname = 'unknown';
  try {
    dbHostname = effectiveUrl ? new URL(effectiveUrl).hostname : 'unset';
  } catch {
    dbHostname = 'invalid-url';
  }

  try {
    let schemaMigrationPending = false;
    try {
      await client.$queryRawUnsafe('SELECT 1 FROM "RetainedPlayer" LIMIT 1');
    } catch (err) {
      if (isMissingRetainedTableError(err)) {
        schemaMigrationPending = true;
      } else {
        throw err;
      }
    }

    if (apply && schemaMigrationPending) {
      throw new Error(
        'Cannot --apply: RetainedPlayer table does not exist in target database. Run npx prisma migrate deploy first.'
      );
    }

    const allTournaments = await client.tournament.findMany({
      where: { isEventSeries: false },
      select: { id: true, name: true, categoryLabel: true, parentTournamentId: true }
    });

    const tournamentIdByCategory: Partial<Record<RetentionCategory, string>> = {
      ...options.tournamentIdsByCategory
    };

    (['MEN', 'WOMEN', 'LEGENDS'] as RetentionCategory[]).forEach((cat) => {
      if (tournamentIdByCategory[cat]) return;
      const explicitId = GOKUL_S2_DEFAULT_TOURNAMENT_IDS[cat];
      if (allTournaments.some((t) => t.id === explicitId)) {
        tournamentIdByCategory[cat] = explicitId;
        return;
      }
      const matched = allTournaments.filter((t) => {
        const lbl = `${t.categoryLabel || ''} ${t.name || ''}`.toUpperCase();
        if (cat === 'MEN') return lbl.includes('MEN') && !lbl.includes('WOMEN');
        if (cat === 'WOMEN') return lbl.includes('WOMEN');
        return lbl.includes('LEGEND');
      });
      if (matched.length === 1) {
        tournamentIdByCategory[cat] = matched[0].id;
      }
    });

    const resolvedIds = Object.values(tournamentIdByCategory).filter((v): v is string => Boolean(v));
    const [teams, playersRaw, draftsRaw, existingRetentions] = await Promise.all([
      client.team.findMany({
        where: { tournamentId: { in: resolvedIds } },
        select: {
          id: true,
          name: true,
          abbreviation: true,
          tournamentId: true,
          initialPurse: true,
          remainingPurse: true
        },
        orderBy: { name: 'asc' }
      }),
      (client.player as any).findMany({
        where: { tournamentId: { in: resolvedIds } },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true, teamId: true, purchasePrice: true, acquisitionType: true } },
          lots: { select: { id: true, status: true } },
          marqueeCards: {
            where: { status: { in: ['AVAILABLE', 'SELECTED', 'REVEALED'] } },
            select: { id: true, draftId: true, cardNumber: true, marqueeFee: true, status: true, selectedByTeamId: true }
          },
          marqueeDirectAllocations: { select: { id: true, draftId: true, teamId: true, targetTeamName: true, allocationFee: true } },
          marqueeAllocations: { where: { status: 'MARQUEE_ALLOCATED' }, select: { id: true, draftId: true, teamId: true, purchaseId: true } }
        }
      }) as Promise<
        Array<
          PlayerCandidate & {
            tournamentId: string;
            purchases: Array<{ id: string; teamId: string; purchasePrice: bigint | number; acquisitionType?: string }>;
            lots?: Array<{ id: string; status: string }>;
            marqueeCards: Array<{
              id: string;
              draftId?: string;
              cardNumber: number;
              marqueeFee: bigint | number | null;
              status: string;
              selectedByTeamId?: string | null;
            }>;
            marqueeDirectAllocations: Array<{
              id: string;
              draftId?: string;
              teamId: string | null;
              targetTeamName?: string | null;
              allocationFee: bigint | number;
            }>;
            marqueeAllocations?: Array<{ id: string; draftId: string; teamId: string; purchaseId: string | null }>;
          }
        >
      >,
      (client as any).marqueeDraft?.findMany
        ? (client as any).marqueeDraft.findMany({
            where: { tournamentId: { in: resolvedIds } },
            include: {
              cards: {
                orderBy: { cardNumber: 'asc' },
                include: {
                  player: { select: { id: true, fullName: true, playerNumber: true, isMarquee: true, marqueePrice: true } }
                }
              },
              directAllocations: {
                include: {
                  player: { select: { id: true, fullName: true, playerNumber: true } },
                  team: { select: { id: true, name: true } }
                }
              },
              allocations: { where: { status: 'MARQUEE_ALLOCATED' } }
            }
          })
        : Promise.resolve([]),
      schemaMigrationPending
        ? Promise.resolve([] as Array<{ id: string; teamId: string; playerId: string; retentionPrice: bigint | number }>)
        : client.retainedPlayer.findMany({
            where: { tournamentId: { in: resolvedIds } },
            select: { id: true, teamId: true, playerId: true, retentionPrice: true }
          })
    ]);

    const players = playersRaw;
    const drafts: any[] = Array.isArray(draftsRaw) ? draftsRaw : [];
    const retByPlayerId = new Map(existingRetentions.map((r) => [r.playerId, r]));
    const specSeenPlayerIds = new Map<string, string>();
    const teamExtraSpend = new Map<string, number>();

    const approvedDirectByPlayerName = new Map(
      APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.isDirectAllocation).map((s) => [
        `${s.category}:${normalizeNameString(s.dbPlayerName)}`,
        s
      ])
    );

    const plan: RetainedPlanItem[] = specs.map((spec): RetainedPlanItem => {
      const tournamentId = tournamentIdByCategory[spec.category];
      if (!tournamentId) {
        return {
          ...spec,
          status: 'MISSING_TOURNAMENT',
          reason: `Could not resolve tournament for category ${spec.category}.`,
          needsApply: false
        };
      }

      const acceptedNames = new Set(
        [spec.franchiseName, ...(spec.acceptedTeamAliases || [])].map((n) => normalizeNameString(n))
      );
      const matchingTeams = teams.filter(
        (t) => t.tournamentId === tournamentId && acceptedNames.has(normalizeNameString(t.name))
      );

      if (matchingTeams.length === 0) {
        return {
          ...spec,
          tournamentId,
          status: 'MISSING_FRANCHISE',
          reason: `Franchise "${spec.franchiseName}" not found in ${spec.category}.`,
          needsApply: false
        };
      }
      if (matchingTeams.length > 1) {
        return {
          ...spec,
          tournamentId,
          status: 'AMBIGUOUS_FRANCHISE',
          reason: `Multiple teams matched "${spec.franchiseName}" in ${spec.category}.`,
          needsApply: false
        };
      }

      const team = matchingTeams[0];
      const categoryPlayers = players.filter((p) => p.tournamentId === tournamentId);
      const lookupName = spec.dbPlayerName || spec.playerName;
      const playerMatch = matchRetentionPlayer(lookupName, categoryPlayers);

      if (playerMatch.status === 'MISSING') {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          status: 'MISSING_PLAYER',
          reason: `No player matching "${lookupName}" found in ${spec.category} player pool.`,
          nearMatches: playerMatch.nearMatches.map((m) => ({
            playerId: m.id,
            playerNumber: m.playerNumber,
            fullName: m.fullName
          })),
          needsApply: false
        };
      }

      if (playerMatch.status === 'AMBIGUOUS') {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          status: 'AMBIGUOUS_PLAYER',
          reason: `Multiple players matched "${lookupName}" in ${spec.category}.`,
          candidatePlayers: playerMatch.matches.map((m) => ({
            playerId: m.id,
            playerNumber: m.playerNumber,
            fullName: m.fullName
          })),
          needsApply: false
        };
      }

      const player = playerMatch.player!;
      if (
        spec.expectedPlayerNumber !== undefined &&
        player.playerNumber !== spec.expectedPlayerNumber
      ) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          status: 'CONFLICT_PLAYER_NUMBER_MISMATCH',
          reason: `Matched ${player.fullName} with playerNumber=${player.playerNumber}, expected #${spec.expectedPlayerNumber}.`,
          needsApply: false
        };
      }

      if (specSeenPlayerIds.has(player.id)) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          status: 'DUPLICATE_SPEC_ASSIGNMENT',
          reason: `Duplicate retention spec for ${player.fullName} (already listed for ${specSeenPlayerIds.get(player.id)}).`,
          needsApply: false
        };
      }
      specSeenPlayerIds.set(player.id, team.name);

      const currentIsMarquee = Boolean(player.isMarquee);
      const currentMarqueePrice =
        player.marqueePrice !== null && player.marqueePrice !== undefined
          ? Number(player.marqueePrice)
          : null;
      const activeLotStatuses = (player.lots || []).map((l) => l.status);

      if (player.purchases.length > 0) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_EXISTING_PURCHASE',
          reason: `Player has an active purchase (purchaseId=${player.purchases[0].id}).`,
          needsApply: false
        };
      }

      if (activeLotStatuses.includes('ACTIVE')) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_ACTIVE_LOT',
          reason: `${player.fullName} is currently ACTIVE on the live auction stage.`,
          needsApply: false
        };
      }

      const approvedDirectSpec = approvedDirectByPlayerName.get(
        `${spec.category}:${normalizeNameString(player.fullName)}`
      );
      const isAuthorizedDirectTransition =
        Boolean(spec.isDirectMarqueeTransition) &&
        Boolean(approvedDirectSpec) &&
        approvedDirectSpec!.marqueePrice === spec.retentionPrice &&
        normalizeNameString(approvedDirectSpec!.directTargetTeamName || '') ===
          normalizeNameString(team.name);

      const hasBlockingNonAvailableCard = player.marqueeCards.some(
        (c) => c.status !== 'AVAILABLE' || Boolean(c.selectedByTeamId)
      );
      const existing = retByPlayerId.get(player.id);

      if (hasBlockingNonAvailableCard) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_MARQUEE_CARD',
          reason: `${player.fullName} is on a selected/revealed Marquee Draft card and cannot be retained automatically.`,
          marqueeCards: player.marqueeCards.map((c) => ({
            id: c.id,
            cardNumber: c.cardNumber,
            marqueeFee: Number(c.marqueeFee ?? 0),
            status: c.status
          })),
          needsApply: false
        };
      }

      if (
        (player.marqueeCards.length > 0 || player.marqueeDirectAllocations.length > 0) &&
        !isAuthorizedDirectTransition
      ) {
        const cardNums = player.marqueeCards.map((c) => `#${c.cardNumber}`).join(', ');
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_MARQUEE_CARD',
          reason: `Player is currently assigned to Marquee Draft${cardNums ? ` (Card ${cardNums})` : ''}.`,
          marqueeCards: player.marqueeCards.map((c) => ({
            id: c.id,
            cardNumber: c.cardNumber,
            marqueeFee: Number(c.marqueeFee ?? 0),
            status: c.status
          })),
          needsApply: false
        };
      }

      if (existing) {
        const directAlreadySynced =
          !isAuthorizedDirectTransition ||
          (player.marqueeCards.length === 0 &&
            player.marqueeDirectAllocations.some((d) => d.teamId === team.id) &&
            currentIsMarquee &&
            currentMarqueePrice === spec.retentionPrice);

        if (
          existing.teamId === team.id &&
          Number(existing.retentionPrice) === spec.retentionPrice &&
          directAlreadySynced
        ) {
          return {
            ...spec,
            tournamentId,
            teamId: team.id,
            dbTeamName: team.name,
            playerId: player.id,
            dbPlayerName: player.fullName,
            playerNumber: player.playerNumber,
            matchType: playerMatch.matchType,
            currentIsMarquee,
            currentMarqueePrice,
            currentAllocationStatus: player.allocationStatus ?? null,
            activeLotStatuses,
            marqueeTransitionAction: isAuthorizedDirectTransition
              ? 'ALREADY_DIRECT_MARQUEE_RETAINED'
              : null,
            status: 'ALREADY_RETAINED_MATCHES',
            reason: 'Idempotent match: player is already retained at the specified franchise and price.',
            needsApply: false
          };
        }
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_EXISTING_RETENTION',
          reason: `Player already retained (teamId=${existing.teamId}, price=₹${Number(existing.retentionPrice)}).`,
          needsApply: false
        };
      }

      const projectedSpent = (teamExtraSpend.get(team.id) || 0) + spec.retentionPrice;
      if (Number(team.remainingPurse) - projectedSpent < 0) {
        return {
          ...spec,
          tournamentId,
          teamId: team.id,
          dbTeamName: team.name,
          playerId: player.id,
          dbPlayerName: player.fullName,
          playerNumber: player.playerNumber,
          currentIsMarquee,
          currentMarqueePrice,
          currentAllocationStatus: player.allocationStatus ?? null,
          activeLotStatuses,
          status: 'CONFLICT_INSUFFICIENT_PURSE',
          reason: `Remaining purse ₹${Number(team.remainingPurse)} cannot cover ₹${projectedSpent}.`,
          needsApply: false
        };
      }
      teamExtraSpend.set(team.id, projectedSpent);

      const currentCardLabels = player.marqueeCards.map((c) => `Card #${c.cardNumber} (${c.status})`).join(', ');
      const transitionAction = isAuthorizedDirectTransition
        ? `Remove from hidden ${currentCardLabels || 'cards'}, directly allocate via MarqueeDirectAllocation to ${team.name} (₹${spec.retentionPrice.toLocaleString('en-IN')}), preserve isMarquee=true & marqueePrice=₹${spec.retentionPrice.toLocaleString('en-IN')}, and retain player.`
        : null;

      return {
        ...spec,
        tournamentId,
        teamId: team.id,
        dbTeamName: team.name,
        playerId: player.id,
        dbPlayerName: player.fullName,
        playerNumber: player.playerNumber,
        matchType: playerMatch.matchType,
        currentIsMarquee,
        currentMarqueePrice,
        currentAllocationStatus: player.allocationStatus ?? null,
        activeLotStatuses,
        marqueeCards: player.marqueeCards.map((c) => ({
          id: c.id,
          cardNumber: c.cardNumber,
          marqueeFee: Number(c.marqueeFee ?? 0),
          status: c.status
        })),
        marqueeTransitionAction: transitionAction,
        status: isAuthorizedDirectTransition
          ? 'READY_TO_RETAIN_WITH_MARQUEE_TRANSITION'
          : 'READY_TO_RETAIN',
        reason: isAuthorizedDirectTransition
          ? `Approved direct marquee transition to ${team.name} as retained player (#${player.playerNumber}).`
          : 'Verified unique franchise + player match with no conflicts.',
        needsApply: true
      };
    });

    // Analyze WOMEN Final-Four Marquee Draft plan & verify MEN (Ankur) + LEGENDS preservation
    const womenTournamentId = tournamentIdByCategory.WOMEN;
    const womenDraft = womenTournamentId
      ? drafts.find((d) => d.tournamentId === womenTournamentId) || null
      : null;
    const womenTeamsAll = womenTournamentId
      ? teams.filter((t) => t.tournamentId === womenTournamentId)
      : [];
    const womenPlayersAll = womenTournamentId
      ? players.filter((p) => p.tournamentId === womenTournamentId)
      : [];

    const womenDirectSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter(
      (s) => s.category === 'WOMEN' && Boolean(s.isDirectAllocation)
    );
    const womenHiddenSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter(
      (s) => s.category === 'WOMEN' && !s.isDirectAllocation
    );

    const directTransitionPlayers = womenDirectSpecs
      .map((s) => {
        const matchedP = womenPlayersAll.find(
          (p) => normalizeNameString(p.fullName) === normalizeNameString(s.dbPlayerName)
        );
        const matchedT = womenTeamsAll.find(
          (t) => normalizeNameString(t.name) === normalizeNameString(s.directTargetTeamName || '')
        );
        return matchedP && matchedT
          ? {
              spec: s,
              playerId: matchedP.id,
              fullName: matchedP.fullName,
              playerNumber: matchedP.playerNumber,
              teamId: matchedT.id,
              teamName: matchedT.name,
              marqueePrice: s.marqueePrice
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const remainingActiveWomenPlayers = womenHiddenSpecs
      .map((s, idx) => {
        const matchedP = womenPlayersAll.find(
          (p) => normalizeNameString(p.fullName) === normalizeNameString(s.dbPlayerName)
        );
        const existingCard = womenDraft?.cards?.find((c: any) => c.playerId === matchedP?.id);
        return matchedP
          ? {
              targetCardNumber: idx + 1,
              currentCardNumber: existingCard?.cardNumber ?? null,
              currentCardStatus: existingCard?.status ?? null,
              playerId: matchedP.id,
              fullName: matchedP.fullName,
              playerNumber: matchedP.playerNumber,
              marqueePrice:
                existingCard?.marqueeFee !== null && existingCard?.marqueeFee !== undefined
                  ? Number(existingCard.marqueeFee)
                  : s.marqueePrice,
              currentIsMarquee: Boolean(matchedP.isMarquee),
              currentAllocationStatus: matchedP.allocationStatus
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const directTeamIdSet = new Set(directTransitionPlayers.map((d) => d.teamId));
    const eligibleRemainingWomenFranchises = womenTeamsAll
      .filter((t) => !directTeamIdSet.has(t.id))
      .map((t) => ({ id: t.id, name: t.name, abbreviation: t.abbreviation }));

    const womenDraftUnexpectedConflicts: string[] = [];
    if (womenDirectSpecs.length !== 2 || directTransitionPlayers.length !== 2) {
      womenDraftUnexpectedConflicts.push(
        `Expected 2 directly allocated Women marquee players, resolved ${directTransitionPlayers.length}.`
      );
    }
    if (womenHiddenSpecs.length !== 4 || remainingActiveWomenPlayers.length !== 4) {
      womenDraftUnexpectedConflicts.push(
        `Expected 4 remaining active Women marquee players, resolved ${remainingActiveWomenPlayers.length}.`
      );
    }
    if (eligibleRemainingWomenFranchises.length !== 4) {
      womenDraftUnexpectedConflicts.push(
        `Expected 4 remaining eligible Women franchises, found ${eligibleRemainingWomenFranchises.length}.`
      );
    }
    if (womenDraft) {
      const nonAvailableCards = (womenDraft.cards || []).filter(
        (c: any) => c.status !== 'AVAILABLE' || Boolean(c.selectedByTeamId)
      );
      if (nonAvailableCards.length > 0) {
        womenDraftUnexpectedConflicts.push(
          `WOMEN Marquee Draft already has ${nonAvailableCards.length} non-AVAILABLE card(s); transition blocked.`
        );
      }
      if ((womenDraft.allocations || []).length > 0) {
        womenDraftUnexpectedConflicts.push(
          `WOMEN Marquee Draft already has ${(womenDraft.allocations || []).length} finalized allocation(s).`
        );
      }
    }

    const menTournamentId = tournamentIdByCategory.MEN;
    const menDraft = menTournamentId ? drafts.find((d) => d.tournamentId === menTournamentId) || null : null;
    const legendsTournamentId = tournamentIdByCategory.LEGENDS;
    const legendsDraft = legendsTournamentId
      ? drafts.find((d) => d.tournamentId === legendsTournamentId) || null
      : null;

    const womenMarqueeDraftPlan = womenDraft
      ? {
          draftId: womenDraft.id,
          draftStatus: womenDraft.status,
          currentTotalCards: (womenDraft.cards || []).length,
          currentDirectAllocations: (womenDraft.directAllocations || []).length,
          currentParticipatingTeams: womenDraft.participatingTeamCount,
          targetTotalCards: 4,
          targetDirectAllocations: 2,
          targetParticipatingTeams: 4,
          directAllocationsPlanned: directTransitionPlayers.map((d) => ({
            playerId: d.playerId,
            playerNumber: d.playerNumber,
            fullName: d.fullName,
            teamId: d.teamId,
            teamName: d.teamName,
            allocationFee: d.marqueePrice
          })),
          remainingActiveMarqueePlayers: remainingActiveWomenPlayers,
          eligibleRemainingFranchises: eligibleRemainingWomenFranchises,
          conflicts: womenDraftUnexpectedConflicts
        }
      : null;

    const menMarqueePreservedCheck = menDraft
      ? {
          draftId: menDraft.id,
          status: menDraft.status,
          hiddenCardCount: (menDraft.cards || []).length,
          directAllocations: (menDraft.directAllocations || []).map((d: any) => ({
            playerId: d.playerId,
            fullName: d.player?.fullName || null,
            playerNumber: d.player?.playerNumber ?? null,
            teamId: d.teamId,
            teamName: d.team?.name || d.targetTeamName || null,
            allocationFee: Number(d.allocationFee ?? 0)
          })),
          untouched: true
        }
      : null;

    const legendsMarqueePreservedCheck = legendsDraft
      ? {
          draftId: legendsDraft.id,
          status: legendsDraft.status,
          hiddenCardCount: (legendsDraft.cards || []).length,
          directAllocationsCount: (legendsDraft.directAllocations || []).length,
          untouched: true
        }
      : null;

    const readyItems = plan.filter(
      (p) => p.status === 'READY_TO_RETAIN' || p.status === 'READY_TO_RETAIN_WITH_MARQUEE_TRANSITION'
    );
    const alreadyRetainedItems = plan.filter((p) => p.status === 'ALREADY_RETAINED_MATCHES');
    const conflictItems = plan.filter(
      (p) =>
        p.status !== 'READY_TO_RETAIN' &&
        p.status !== 'READY_TO_RETAIN_WITH_MARQUEE_TRANSITION' &&
        p.status !== 'ALREADY_RETAINED_MATCHES'
    );

    let appliedCount = 0;
    if (apply) {
      if ((conflictItems.length > 0 || womenDraftUnexpectedConflicts.length > 0) && !skipConflicts) {
        const msgParts = [
          ...conflictItems.map((c) => `${c.category}:${c.playerName} (${c.status})`),
          ...womenDraftUnexpectedConflicts
        ];
        throw new Error(`Refusing --apply with unresolved conflict(s): ${msgParts.join('; ')}`);
      }

      if (readyItems.length > 0 || (womenDraft && directTransitionPlayers.length === 2)) {
        const { RetentionService } = await import('../modules/teams/retentionService');
        await client.$transaction(async (tx) => {
          // 1. Transition WOMEN Marquee Draft cleanly inside the same transaction BEFORE creating Shriya & Jiah retentions
          const needsWomenDraftSync =
            womenDraft &&
            (readyItems.some((r) => r.isDirectMarqueeTransition) ||
              (womenDraft.cards || []).length !== 4 ||
              (womenDraft.directAllocations || []).length !== 2);

          if (needsWomenDraftSync && womenDraft) {
            await tx.marqueeDraftCard.deleteMany({ where: { draftId: womenDraft.id } });
            await tx.marqueeDraftCard.createMany({
              data: remainingActiveWomenPlayers.map((rp) => ({
                draftId: womenDraft.id,
                cardNumber: rp.targetCardNumber,
                playerId: rp.playerId,
                marqueeFee: BigInt(rp.marqueePrice),
                status: 'AVAILABLE',
                allocationMethod: 'MANUAL',
                allocationReason: 'Sealed card prepared for remaining 4 Women franchises'
              }))
            });

            await tx.marqueeDirectAllocation.deleteMany({ where: { draftId: womenDraft.id } });
            await tx.marqueeDirectAllocation.createMany({
              data: directTransitionPlayers.map((d) => ({
                draftId: womenDraft.id,
                teamId: d.teamId,
                targetTeamName: d.teamName,
                playerId: d.playerId,
                allocationFee: BigInt(d.marqueePrice),
                reason: `Direct marquee allocation (Retained Player — ${d.teamName})`
              }))
            });

            await tx.marqueeDraft.update({
              where: { id: womenDraft.id },
              data: {
                requiredTotalFranchises: 6,
                participatingTeamIds: eligibleRemainingWomenFranchises.map((t) => t.id),
                participatingTeamCount: eligibleRemainingWomenFranchises.length,
                version: { increment: 1 }
              }
            });

            for (const d of directTransitionPlayers) {
              await tx.player.update({
                where: { id: d.playerId },
                data: {
                  isMarquee: true,
                  marqueePrice: BigInt(d.marqueePrice)
                }
              });
            }
            for (const rp of remainingActiveWomenPlayers) {
              await tx.player.update({
                where: { id: rp.playerId },
                data: {
                  isMarquee: true,
                  marqueePrice: BigInt(rp.marqueePrice)
                }
              });
            }

            await tx.marqueeDraftAuditLog.create({
              data: {
                draftId: womenDraft.id,
                action: 'WOMEN_FINAL_FOUR_DIRECT_TRANSITION',
                reason: 'Moved Shriya Ritesh Shah (#21 -> Bhoomi United) and Jiah Ajay Shah (#2 -> Fearless Flames) to direct marquee retention allocations leaving 4 active marquee cards',
                details: {
                  directAllocations: directTransitionPlayers.map((d) => ({
                    playerId: d.playerId,
                    fullName: d.fullName,
                    teamId: d.teamId,
                    teamName: d.teamName,
                    fee: d.marqueePrice
                  })),
                  remainingActiveCards: remainingActiveWomenPlayers.map((rp) => ({
                    cardNumber: rp.targetCardNumber,
                    playerId: rp.playerId,
                    fullName: rp.fullName,
                    marqueeFee: rp.marqueePrice
                  })),
                  eligibleRemainingFranchises: eligibleRemainingWomenFranchises
                }
              }
            });
          }

          // 2. Apply all ready retentions atomically
          for (const item of readyItems) {
            await RetentionService.assignRetainedPlayerInTx(tx, {
              teamId: item.teamId!,
              playerId: item.playerId!,
              retentionPrice: item.retentionPrice,
              notes: item.isDirectMarqueeTransition
                ? `Official Gokul Cup Season 2 Direct Marquee Retention (${item.dbTeamName})`
                : 'Official Gokul Cup Season 2 Retention Sync',
              allowSameTeamDirectMarquee: Boolean(item.isDirectMarqueeTransition)
            });
            appliedCount += 1;
          }
        }, { maxWait: 15000, timeout: 60000 });
      }
    }

    return {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      dbHostname,
      schemaMigrationPending,
      totalSpecs: specs.length,
      readyCount: readyItems.length,
      alreadyRetainedCount: alreadyRetainedItems.length,
      conflictCount: conflictItems.length + womenDraftUnexpectedConflicts.length,
      appliedCount,
      womenMarqueeDraftPlan,
      menMarqueePreservedCheck,
      legendsMarqueePreservedCheck,
      plan
    };
  } finally {
    if (ownsClient) {
      await client.$disconnect().catch(() => {});
    }
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const idx = argv.findIndex((a) => a === '--env-file');
  const envArg = idx >= 0 && argv[idx + 1] ? path.resolve(process.cwd(), argv[idx + 1]) : null;
  if (envArg) {
    if (!fs.existsSync(envArg)) {
      console.error(`Env file not found: ${envArg}`);
      process.exit(1);
    }
    dotenv.config({ path: envArg, override: true });
  } else {
    dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  }

  const apply = argv.includes('--apply');
  const skipConflicts = argv.includes('--skip-conflicts');
  syncGokulCupS2RetainedPlayers({ apply, skipConflicts, databaseUrl: process.env.DATABASE_URL })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error('RETAINED PLAYERS SYNC FAILED:', err?.message || err);
      process.exitCode = 1;
    });
}
