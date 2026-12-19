import { LotStatus } from '@auctionos/shared';
import { isPlayerCategoryCompatible, normalizeMarqueeCategoryKey } from './marqueeDraftCategoryHelper';

export interface ApprovedMarqueePlayerSpec {
  category: 'MEN' | 'WOMEN' | 'LEGENDS';
  suppliedName: string;
  dbPlayerName: string;
  expectedPlayerNumber?: number;
  marqueePrice: number;
  isDirectAllocation?: boolean;
  directTargetTeamName?: string;
}

/**
 * Authoritative GOKUL CUP S2 Approved Marquee Roster.
 * Strictly limits eligible marquee players to these exact 19 finalized identities
 * (preserving existing DB records such as Sameer Bhailal Shah #40 & Priyank Dilip Lapisya #31).
 */
export const APPROVED_GOKUL_MARQUEE_ROSTER: readonly ApprovedMarqueePlayerSpec[] = [
  // MEN — 10 Marquee Players (9 random mystery cards + 1 confirmed direct allocation to GCC Legends)
  {
    category: 'MEN',
    suppliedName: 'Shashank Chheda',
    dbPlayerName: 'Shashank Harish Chheda',
    expectedPlayerNumber: 5,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Sameer Gala',
    dbPlayerName: 'Sameer Bhailal Shah',
    expectedPlayerNumber: 40,
    marqueePrice: 20000
  },
  {
    category: 'MEN',
    suppliedName: 'Vaibhav Gala',
    dbPlayerName: 'Vaibhav Dhiraj Gala',
    expectedPlayerNumber: 26,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Fenil Gala',
    dbPlayerName: 'Fenil Bharat Gala',
    expectedPlayerNumber: 69,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Ankur Gala',
    dbPlayerName: 'Ankur Rajendra Gala',
    expectedPlayerNumber: 12,
    marqueePrice: 30000,
    isDirectAllocation: true,
    directTargetTeamName: 'GCC Legends'
  },
  {
    category: 'MEN',
    suppliedName: 'Yug Gada',
    dbPlayerName: 'Yug Mithoon Gada',
    expectedPlayerNumber: 52,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Ronak Shethia',
    dbPlayerName: 'Ronak Paresh Shethia',
    expectedPlayerNumber: 91,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Nihal Shah',
    dbPlayerName: 'Nihal Bhupesh Shah',
    expectedPlayerNumber: 98,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Priyank Lapasiya',
    dbPlayerName: 'Priyank Dilip Lapisya',
    expectedPlayerNumber: 31,
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'Karan Dedhia',
    dbPlayerName: 'Karan Jayesh Dedhia',
    expectedPlayerNumber: 13,
    marqueePrice: 20000
  },

  // WOMEN — 6 Marquee Players (4 random mystery cards + 2 confirmed direct allocations as retained players)
  {
    category: 'WOMEN',
    suppliedName: 'Bhumi Shah',
    dbPlayerName: 'Bhumi Malay Shah',
    expectedPlayerNumber: 15,
    marqueePrice: 30000
  },
  {
    category: 'WOMEN',
    suppliedName: 'Chinmayi Gada',
    dbPlayerName: 'Chinmayi Upen Gada',
    expectedPlayerNumber: 24,
    marqueePrice: 20000
  },
  {
    category: 'WOMEN',
    suppliedName: 'Charmi Haria',
    dbPlayerName: 'Charmi Nikhil Haria',
    expectedPlayerNumber: 8,
    marqueePrice: 30000
  },
  {
    category: 'WOMEN',
    suppliedName: 'Rishvi Gala',
    dbPlayerName: 'Rishvi Kunal Gala',
    expectedPlayerNumber: 5,
    marqueePrice: 20000
  },
  {
    category: 'WOMEN',
    suppliedName: 'Shriya Shah',
    dbPlayerName: 'Shriya Ritesh Shah',
    expectedPlayerNumber: 21,
    marqueePrice: 30000,
    isDirectAllocation: true,
    directTargetTeamName: 'Bhoomi United'
  },
  {
    category: 'WOMEN',
    suppliedName: 'Jiah Ajay Shah',
    dbPlayerName: 'Jiah Ajay Shah',
    expectedPlayerNumber: 2,
    marqueePrice: 30000,
    isDirectAllocation: true,
    directTargetTeamName: 'Fearless Flames'
  },

  // LEGENDS — 3 Marquee Players (3 random mystery cards)
  {
    category: 'LEGENDS',
    suppliedName: 'Bharat Chheda',
    dbPlayerName: 'Bharat Amrutlal Chheda',
    expectedPlayerNumber: 13,
    marqueePrice: 30000
  },
  {
    category: 'LEGENDS',
    suppliedName: 'Ritesh Shah',
    dbPlayerName: 'Ritesh Shah',
    expectedPlayerNumber: 24,
    marqueePrice: 30000
  },
  {
    category: 'LEGENDS',
    suppliedName: 'Rajesh Dedhia',
    dbPlayerName: 'Rajesh Hirji Dedhia',
    expectedPlayerNumber: 21,
    marqueePrice: 30000
  }
];

export function normalizeRosterName(name?: string | null): string {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getApprovedRosterSpecsForCategory(categoryKey: string): ApprovedMarqueePlayerSpec[] {
  const normalizedCat = normalizeMarqueeCategoryKey(categoryKey);
  return APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === normalizedCat);
}

export function findApprovedRosterSpecByName(
  fullName?: string | null,
  categoryKey?: string
): ApprovedMarqueePlayerSpec | undefined {
  const norm = normalizeRosterName(fullName);
  if (!norm) return undefined;
  const pool = categoryKey
    ? getApprovedRosterSpecsForCategory(categoryKey)
    : APPROVED_GOKUL_MARQUEE_ROSTER;
  return pool.find((s) => normalizeRosterName(s.dbPlayerName) === norm);
}

export interface EligibleRosterPlayerEntry {
  playerId: string;
  playerNumber: number | null;
  fullName: string;
  marqueePrice: number;
  isDirectAllocation: boolean;
  directTargetTeamName: string | null;
  allocationStatus?: string | null;
}

export interface ResolvedEligibleMarqueeRoster {
  strictRosterEnforced: boolean;
  directAllocations: EligibleRosterPlayerEntry[];
  hiddenPoolPlayers: EligibleRosterPlayerEntry[];
  allApprovedPlayerIds: Set<string>;
}

/**
 * Fetches ONLY the approved marquee players for the tournament category (NEVER fetching all regular players).
 * Detects GOKUL CUP S2 strict roster enforcement cleanly and verifies unambiguous 1-to-1 player matches.
 */
export async function resolveApprovedMarqueePool(
  db: any,
  params: {
    tournamentId: string;
    categoryKey: string;
    existingDraftId?: string | null;
    excludeAllocated?: boolean;
  }
): Promise<ResolvedEligibleMarqueeRoster> {
  const normalizedCat = normalizeMarqueeCategoryKey(params.categoryKey);
  const categorySpecs = getApprovedRosterSpecsForCategory(normalizedCat);
  const approvedNames = categorySpecs.map((s) => s.dbPlayerName);

  const [approvedMatches, otherDraftCards, otherDirects] = await Promise.all([
    approvedNames.length > 0
      ? db.player.findMany({
          where: {
            tournamentId: params.tournamentId,
            isActive: true,
            OR: approvedNames.map((nm) => ({
              fullName: { equals: nm, mode: 'insensitive' }
            }))
          },
          select: {
            id: true,
            tournamentId: true,
            playerNumber: true,
            fullName: true,
            playerCategory: true,
            isMarquee: true,
            marqueePrice: true,
            allocationStatus: true,
            purchases: {
              where: { isReversed: false },
              select: { id: true, acquisitionType: true }
            },
            lots: { select: { id: true, status: true } }
          }
        })
      : Promise.resolve([]),
    db.marqueeDraftCard.findMany({
      where: {
        draft: {
          tournamentId: params.tournamentId,
          ...(params.existingDraftId ? { id: { not: params.existingDraftId } } : { categoryKey: { not: normalizedCat } })
        },
        playerId: { not: null }
      },
      select: { playerId: true }
    }),
    db.marqueeDirectAllocation.findMany({
      where: {
        draft: {
          tournamentId: params.tournamentId,
          ...(params.existingDraftId ? { id: { not: params.existingDraftId } } : { categoryKey: { not: normalizedCat } })
        }
      },
      select: { playerId: true }
    })
  ]);

  const reservedElsewhereIds = new Set<string>([
    ...otherDraftCards.map((c: any) => c.playerId).filter(Boolean),
    ...otherDirects.map((d: any) => d.playerId).filter(Boolean)
  ]);

  // Determine whether strict Gokul Cup S2 roster applies (when any approved named player exists in this tournament)
  if (approvedMatches.length > 0) {
    const seenIds = new Set<string>();
    const directAllocations: EligibleRosterPlayerEntry[] = [];
    const hiddenPoolPlayers: EligibleRosterPlayerEntry[] = [];

    for (const spec of categorySpecs) {
      const targetNorm = normalizeRosterName(spec.dbPlayerName);
      const exactMatches = approvedMatches.filter(
        (p: any) => normalizeRosterName(p.fullName) === targetNorm
      );

      if (exactMatches.length === 0) {
        const err: any = new Error(
          `Approved ${normalizedCat} marquee roster is incomplete (${spec.suppliedName} not found in tournament).`
        );
        err.statusCode = 409;
        throw err;
      }
      if (exactMatches.length > 1) {
        const err: any = new Error(
          `Ambiguous match for approved ${normalizedCat} marquee player "${spec.suppliedName}". Aborting without substitution.`
        );
        err.statusCode = 409;
        throw err;
      }

      const p = exactMatches[0];
      if (seenIds.has(p.id)) {
        const err: any = new Error('Duplicate player identity in approved marquee roster.');
        err.statusCode = 409;
        throw err;
      }
      seenIds.add(p.id);

      const hasMarqueePurchase =
        Array.isArray(p.purchases) &&
        p.purchases.some((pur: any) => pur.acquisitionType === 'MARQUEE_DRAFT');
      const hasActiveLot = Array.isArray(p.lots) && p.lots.some((l: any) => l.status === LotStatus.ACTIVE);
      const isRetained = p.allocationStatus === 'RETAINED' || Boolean((p as any).retainedPlayer);
      // Direct marquee allocations (such as Ankur Gala -> GCC Legends) remain registered
      // in directAllocations (excluding that franchise from the random hidden draw and
      // preserving allotted status display) while NEVER entering the available hidden-card pool.
      const isAlreadyAllocated =
        p.allocationStatus === 'MARQUEE_ALLOCATED' ||
        hasMarqueePurchase ||
        hasActiveLot ||
        reservedElsewhereIds.has(p.id) ||
        (!spec.isDirectAllocation && isRetained);

      if (params.excludeAllocated !== false && isAlreadyAllocated && !spec.isDirectAllocation) {
        continue;
      }

      const resolvedFee =
        p.marqueePrice !== null && p.marqueePrice !== undefined
          ? Number(p.marqueePrice)
          : spec.marqueePrice;

      const entry: EligibleRosterPlayerEntry = {
        playerId: p.id,
        playerNumber: p.playerNumber ?? null,
        fullName: p.fullName,
        marqueePrice: resolvedFee,
        isDirectAllocation: Boolean(spec.isDirectAllocation),
        directTargetTeamName: spec.directTargetTeamName || null,
        allocationStatus: p.allocationStatus || null
      };

      if (entry.isDirectAllocation) {
        directAllocations.push(entry);
      } else {
        hiddenPoolPlayers.push(entry);
      }
    }

    return {
      strictRosterEnforced: true,
      directAllocations,
      hiddenPoolPlayers,
      allApprovedPlayerIds: seenIds
    };
  }

  // Fallback for generic non-Gokul marquee drafts (e.g. generic marquee-flagged tests):
  // STILL never fetches regular players! Queries strictly marquee-flagged players.
  const genericMarqueePlayers = await db.player.findMany({
    where: {
      tournamentId: params.tournamentId,
      isActive: true,
      OR: [
        { isMarquee: true },
        { playerCategory: { contains: 'marquee', mode: 'insensitive' } }
      ]
    },
    select: {
      id: true,
      tournamentId: true,
      playerNumber: true,
      fullName: true,
      playerCategory: true,
      isMarquee: true,
      marqueePrice: true,
      allocationStatus: true,
      purchases: { where: { isReversed: false }, select: { id: true, acquisitionType: true } },
      lots: { select: { id: true, status: true } }
    },
    orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
  });

  const compatible = genericMarqueePlayers.filter((p: any) =>
    isPlayerCategoryCompatible(p.playerCategory, normalizedCat)
  );
  const allIds = new Set<string>(compatible.map((p: any) => p.id));
  const hiddenPoolPlayers: EligibleRosterPlayerEntry[] = [];

  for (const p of compatible) {
    const hasMarqueePurchase =
      Array.isArray(p.purchases) &&
      p.purchases.some((pur: any) => pur.acquisitionType === 'MARQUEE_DRAFT');
    const hasActiveLot = Array.isArray(p.lots) && p.lots.some((l: any) => l.status === LotStatus.ACTIVE);
    const isAlreadyAllocated =
      p.allocationStatus === 'RETAINED' ||
      Boolean((p as any).retainedPlayer) ||
      p.allocationStatus === 'MARQUEE_ALLOCATED' ||
      hasMarqueePurchase ||
      hasActiveLot ||
      reservedElsewhereIds.has(p.id);

    if (params.excludeAllocated !== false && isAlreadyAllocated) {
      continue;
    }

    hiddenPoolPlayers.push({
      playerId: p.id,
      playerNumber: p.playerNumber ?? null,
      fullName: p.fullName,
      marqueePrice:
        p.marqueePrice !== null && p.marqueePrice !== undefined ? Number(p.marqueePrice) : 0,
      isDirectAllocation: false,
      directTargetTeamName: null
    });
  }

  return {
    strictRosterEnforced: false,
    directAllocations: [],
    hiddenPoolPlayers,
    allApprovedPlayerIds: allIds
  };
}
