import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient } from '@auctionos/database';
import { LotStatus } from '@auctionos/shared';
import {
  getApprovedRosterSpecsForCategory,
  normalizeRosterName
} from '../modules/marqueeDraft/marqueeRosterHelper';

const REMOVED_MEN_MARQUEE_NAMES = [
  'Malay Jayesh Shah',
  'Manan Ramesh Chheda',
  'Himay Praful Maru'
];

function getEnvArgPath(argv: string[]): string | null {
  const idx = argv.findIndex((a) => a === '--env-file');
  if (idx >= 0 && argv[idx + 1]) {
    return path.resolve(process.cwd(), argv[idx + 1]);
  }
  const eqArg = argv.find((a) => a.startsWith('--env-file='));
  if (eqArg) {
    return path.resolve(process.cwd(), eqArg.slice('--env-file='.length));
  }
  return null;
}

function resolveHostnameSafe(rawUrl?: string): string {
  if (!rawUrl) return '(unset)';
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return '(invalid)';
  }
}

export interface SyncFinalMenMarqueeResult {
  mode: 'DRY_RUN' | 'APPLY';
  dbHostname: string;
  tournamentId: string;
  tournamentName: string;
  finalMenMarqueeCount: number;
  allTenMenMarqueePlayers: Array<{
    rank: number;
    suppliedName: string;
    playerId: string;
    playerNumber: number | null;
    fullName: string;
    playerCategory: string;
    isMarquee: boolean;
    marqueePrice: number | null;
    allocationStatus: string;
    isDirectAllocation: boolean;
    directTargetTeamName: string | null;
    activePurchases: Array<{ id: string; teamId: string; teamName: string; acquisitionType: string; purchasePrice: number }>;
  }>;
  promotedToMarquee: Array<{
    playerId: string;
    playerNumber: number | null;
    fullName: string;
    currentIsMarquee: boolean;
    currentMarqueePrice: number | null;
    targetIsMarquee: true;
    targetMarqueePrice: number;
  }>;
  demotedToMen: Array<{
    playerId: string;
    playerNumber: number | null;
    fullName: string;
    previousCategory: string;
    currentIsMarquee: boolean;
    targetCategory: 'MEN';
    targetIsMarquee: false;
    allocationStatus: string;
  }>;
  ankurGalaPreserved: {
    playerId: string;
    playerNumber: number | null;
    fullName: string;
    allocationStatus: string;
    isMarquee: boolean;
    directTargetTeamName: string | null;
    directAllocationRecord: {
      id: string;
      teamId: string | null;
      teamName: string | null;
      allocationFee: number;
      reason: string | null;
    } | null;
    existingPurchase: {
      purchaseId: string;
      teamId: string;
      teamName: string;
      acquisitionType: string;
      purchasePrice: number;
    } | null;
    retainedTeamId: string | null;
    excludedFromActiveQueue: boolean;
  };
  conflicts: Array<{ type: string; playerId: string; fullName: string; detail: string }>;
  plannedUpdates: {
    playerUpdates: Array<{ playerId: string; fullName: string; changes: Record<string, any> }>;
    lotWithdrawals: Array<{ lotId: string; playerId: string; fullName: string; fromStatus: string; toStatus: string }>;
    lotRequeuesOrCreates: Array<{ lotId: string | null; playerId: string; fullName: string; action: string }>;
    draftCardUpdates: Array<{ cardId: string; cardNumber: number; oldPlayerId: string | null; newPlayerId: string | null; newPlayerName: string | null }>;
  };
  marqueeDraftStatus: string | null;
  draftCardsUpdated: number;
}

/**
 * Safely reconciles GOKUL CUP – MEN marquee classifications in place without resetting
 * the tournament, touching purse balances, or disturbing Ankur Gala's GCC Legends allocation.
 */
export async function syncFinalMenMarqueeList(options: {
  apply?: boolean;
  prismaClient?: PrismaClient;
  databaseUrl?: string;
} = {}): Promise<SyncFinalMenMarqueeResult> {
  const apply = Boolean(options.apply);
  const effectiveUrl = options.databaseUrl || process.env.DATABASE_URL;
  const dbHostname = resolveHostnameSafe(effectiveUrl);

  const client =
    options.prismaClient ||
    new PrismaClient(
      effectiveUrl ? { datasources: { db: { url: effectiveUrl } } } : undefined
    );
  const ownsClient = !options.prismaClient;

  try {
    const menTournament = await client.tournament.findFirst({
      where: {
        name: { contains: 'GOKUL CUP', mode: 'insensitive' },
        isEventSeries: false,
        categoryLabel: { equals: 'MEN', mode: 'insensitive' }
      },
      include: {
        auctions: { orderBy: { createdAt: 'asc' }, take: 1 }
      }
    });

    if (!menTournament) {
      throw new Error('GOKUL CUP MEN tournament not found. Aborting without changes.');
    }

    const menSpecs = getApprovedRosterSpecsForCategory('MEN');
    const allPlayers = await client.player.findMany({
      where: { tournamentId: menTournament.id },
      include: {
        purchases: {
          where: { isReversed: false },
          include: { team: { select: { id: true, name: true } } }
        },
        retainedPlayer: { select: { id: true, teamId: true } },
        lots: { select: { id: true, auctionId: true, status: true, sequenceOrder: true } }
      },
      orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
    });

    const approvedPlayers = menSpecs.map((spec) => {
      const targetNorm = normalizeRosterName(spec.dbPlayerName);
      const matches = allPlayers.filter((p) => normalizeRosterName(p.fullName) === targetNorm);
      if (matches.length !== 1) {
        throw new Error(
          `Expected 1 match for MEN marquee player "${spec.dbPlayerName}", found ${matches.length}.`
        );
      }
      return { spec, player: matches[0] };
    });

    const approvedIds = new Set(approvedPlayers.map((item) => item.player.id));
    const removedNorms = new Set(REMOVED_MEN_MARQUEE_NAMES.map(normalizeRosterName));

    const toDemote = allPlayers.filter((p) => {
      if (approvedIds.has(p.id)) return false;
      const isFlaggedMarquee =
        Boolean(p.isMarquee) || String(p.playerCategory || '').toUpperCase().includes('MARQUEE');
      const isExplicitRemoved = removedNorms.has(normalizeRosterName(p.fullName));
      return isFlaggedMarquee || isExplicitRemoved;
    });

    const conflicts: SyncFinalMenMarqueeResult['conflicts'] = [];

    for (const demote of toDemote) {
      if (demote.purchases.length > 0 || demote.allocationStatus === 'MARQUEE_ALLOCATED') {
        conflicts.push({
          type: 'REMOVED_MARQUEE_ALREADY_ALLOCATED',
          playerId: demote.id,
          fullName: demote.fullName,
          detail: `Has ${demote.purchases.length} active purchase(s) and allocationStatus=${demote.allocationStatus}`
        });
      }
    }

    for (const { spec, player } of approvedPlayers) {
      if (spec.isDirectAllocation) {
        for (const pur of player.purchases) {
          if (pur.team?.name?.trim().toLowerCase() !== 'gcc legends') {
            conflicts.push({
              type: 'ANKUR_WRONG_TEAM',
              playerId: player.id,
              fullName: player.fullName,
              detail: `Expected GCC Legends, found ${pur.team?.name || pur.teamId}`
            });
          }
        }
        continue;
      }
      if (player.retainedPlayer || player.allocationStatus === 'RETAINED') {
        conflicts.push({
          type: 'NEW_MARQUEE_RETAINED',
          playerId: player.id,
          fullName: player.fullName,
          detail: 'Player is currently RETAINED and cannot enter hidden marquee pool.'
        });
      }
      if (player.purchases.length > 0) {
        conflicts.push({
          type: 'NEW_MARQUEE_ALREADY_PURCHASED',
          playerId: player.id,
          fullName: player.fullName,
          detail: `Already purchased by ${player.purchases[0]?.team?.name || 'a franchise'}.`
        });
      }
    }

    const toPromote = approvedPlayers.filter(({ spec, player }) => {
      if (spec.isDirectAllocation) return false;
      return !player.isMarquee || player.marqueePrice === null;
    });

    const ankurEntry = approvedPlayers.find(({ spec }) => spec.isDirectAllocation);
    if (!ankurEntry) {
      throw new Error('Missing Ankur Gala direct allocation spec.');
    }

    const menDraft = await client.marqueeDraft.findUnique({
      where: { tournamentId_categoryKey: { tournamentId: menTournament.id, categoryKey: 'MEN' } },
      include: {
        cards: { orderBy: { cardNumber: 'asc' } },
        directAllocations: { include: { team: { select: { id: true, name: true } } } }
      }
    });

    const primaryAuctionId = menTournament.auctions[0]?.id || null;
    const plannedPlayerUpdates: SyncFinalMenMarqueeResult['plannedUpdates']['playerUpdates'] = [];
    const plannedLotWithdrawals: SyncFinalMenMarqueeResult['plannedUpdates']['lotWithdrawals'] = [];
    const plannedLotRequeues: SyncFinalMenMarqueeResult['plannedUpdates']['lotRequeuesOrCreates'] = [];
    const plannedDraftCardUpdates: SyncFinalMenMarqueeResult['plannedUpdates']['draftCardUpdates'] = [];

    for (const p of toDemote) {
      plannedPlayerUpdates.push({
        playerId: p.id,
        fullName: p.fullName,
        changes: {
          playerCategory: { from: p.playerCategory, to: 'MEN' },
          isMarquee: { from: Boolean(p.isMarquee), to: false },
          marqueeCardNo: { from: p.marqueeCardNo, to: null },
          marqueePrice: { from: p.marqueePrice !== null ? Number(p.marqueePrice) : null, to: null }
        }
      });
      if (primaryAuctionId && !p.retainedPlayer && p.isActive) {
        const withdrawnLot = p.lots.find((l) => l.status === LotStatus.WITHDRAWN);
        const hasQueuedOrActive = p.lots.some(
          (l) => l.status === LotStatus.QUEUED || l.status === LotStatus.ACTIVE
        );
        if (withdrawnLot) {
          plannedLotRequeues.push({
            lotId: withdrawnLot.id,
            playerId: p.id,
            fullName: p.fullName,
            action: 'RESTORE_WITHDRAWN_LOT_TO_QUEUED'
          });
        } else if (!hasQueuedOrActive) {
          plannedLotRequeues.push({
            lotId: null,
            playerId: p.id,
            fullName: p.fullName,
            action: 'CREATE_QUEUED_LOT'
          });
        }
      }
    }

    for (const { spec, player } of approvedPlayers) {
      if (spec.isDirectAllocation) {
        if (!player.isMarquee) {
          plannedPlayerUpdates.push({
            playerId: player.id,
            fullName: player.fullName,
            changes: { isMarquee: { from: false, to: true } }
          });
        }
      } else {
        const targetPrice =
          player.marqueePrice !== null && player.marqueePrice !== undefined
            ? Number(player.marqueePrice)
            : spec.marqueePrice;
        if (!player.isMarquee || player.marqueePrice === null) {
          plannedPlayerUpdates.push({
            playerId: player.id,
            fullName: player.fullName,
            changes: {
              isMarquee: { from: Boolean(player.isMarquee), to: true },
              marqueePrice: { from: player.marqueePrice !== null ? Number(player.marqueePrice) : null, to: targetPrice }
            }
          });
        }
      }
      for (const l of player.lots) {
        if (l.status === LotStatus.QUEUED) {
          plannedLotWithdrawals.push({
            lotId: l.id,
            playerId: player.id,
            fullName: player.fullName,
            fromStatus: l.status,
            toStatus: LotStatus.WITHDRAWN
          });
        }
      }
    }

    if (menDraft && !menDraft.finalizedAt && menDraft.status !== 'COMPLETED') {
      const cardAssignedApprovedIds = new Set(
        menDraft.cards
          .map((c) => c.playerId)
          .filter((pid): pid is string => Boolean(pid && approvedIds.has(pid) && pid !== ankurEntry.player.id))
      );
      const unplacedHidden = approvedPlayers.filter(
        ({ spec, player }) => !spec.isDirectAllocation && !cardAssignedApprovedIds.has(player.id)
      );
      for (const card of menDraft.cards) {
        if (
          !card.playerId ||
          !approvedIds.has(card.playerId) ||
          card.playerId === ankurEntry.player.id
        ) {
          const replacement = unplacedHidden.shift();
          plannedDraftCardUpdates.push({
            cardId: card.id,
            cardNumber: card.cardNumber,
            oldPlayerId: card.playerId,
            newPlayerId: replacement ? replacement.player.id : null,
            newPlayerName: replacement ? replacement.player.fullName : null
          });
        }
      }
    }

    if (apply && conflicts.length > 0) {
      throw new Error(
        `Cannot apply due to ${conflicts.length} conflict(s): ${conflicts.map((c) => `${c.fullName} (${c.detail})`).join('; ')}`
      );
    }

    let draftCardsUpdated = 0;

    if (apply) {
      await client.$transaction(async (tx) => {
        let maxSeq = allPlayers.reduce(
          (m, p) => Math.max(m, ...p.lots.map((l) => Number(l.sequenceOrder) || 0)),
          0
        );

        // 1. Demote removed/non-approved players cleanly from MARQUEE -> MEN
        for (const p of toDemote) {
          await tx.player.update({
            where: { id: p.id },
            data: {
              playerCategory: 'MEN',
              isMarquee: false,
              marqueeCardNo: null,
              marqueePrice: null
            }
          });

          if (primaryAuctionId && !p.retainedPlayer && p.isActive) {
            const withdrawnLot = p.lots.find((l) => l.status === LotStatus.WITHDRAWN);
            const hasQueuedOrActive = p.lots.some(
              (l) => l.status === LotStatus.QUEUED || l.status === LotStatus.ACTIVE
            );
            if (withdrawnLot) {
              await tx.auctionLot.update({
                where: { id: withdrawnLot.id },
                data: { status: LotStatus.QUEUED, basePrice: p.basePrice }
              });
            } else if (!hasQueuedOrActive) {
              maxSeq += 1;
              await tx.auctionLot.create({
                data: {
                  auctionId: primaryAuctionId,
                  playerId: p.id,
                  sequenceOrder: maxSeq,
                  basePrice: p.basePrice,
                  currentBid: BigInt(0),
                  status: LotStatus.QUEUED
                }
              });
            }
          }
        }

        // 2. Ensure all 10 MEN marquee players are flagged isMarquee = true and excluded from regular QUEUED lots
        for (const { spec, player } of approvedPlayers) {
          if (spec.isDirectAllocation) {
            // Preserve Ankur Gala's existing direct allocation & purchase; only ensure isMarquee=true
            // and withdraw any regular QUEUED lot so he never enters the active auction/marquee queue.
            if (!player.isMarquee) {
              await tx.player.update({
                where: { id: player.id },
                data: { isMarquee: true }
              });
            }
            await tx.auctionLot.updateMany({
              where: { playerId: player.id, status: LotStatus.QUEUED },
              data: { status: LotStatus.WITHDRAWN }
            });
            continue;
          }

          const targetPrice =
            player.marqueePrice !== null && player.marqueePrice !== undefined
              ? player.marqueePrice
              : BigInt(spec.marqueePrice);

          await tx.player.update({
            where: { id: player.id },
            data: {
              isMarquee: true,
              marqueePrice: targetPrice
            }
          });

          // Withdraw any unallocated QUEUED lots so marquee players never enter regular auction queue
          await tx.auctionLot.updateMany({
            where: { playerId: player.id, status: LotStatus.QUEUED },
            data: { status: LotStatus.WITHDRAWN }
          });
        }

        // 3. Reconcile unfinalized MarqueeDraft cards if any demoted players were assigned to cards
        if (plannedDraftCardUpdates.length > 0) {
          for (const cardUpd of plannedDraftCardUpdates) {
            const matchedApproved = cardUpd.newPlayerId
              ? approvedPlayers.find((ap) => ap.player.id === cardUpd.newPlayerId)
              : null;
            await tx.marqueeDraftCard.update({
              where: { id: cardUpd.cardId },
              data: {
                playerId: cardUpd.newPlayerId,
                marqueeFee: matchedApproved
                  ? matchedApproved.player.marqueePrice ?? BigInt(matchedApproved.spec.marqueePrice)
                  : null
              }
            });
            draftCardsUpdated += 1;
          }
        }
      });
    }

    const gccPurchase = ankurEntry.player.purchases[0] || null;
    const gccDirect = menDraft?.directAllocations.find(
      (d) => d.playerId === ankurEntry.player.id
    );

    return {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      dbHostname,
      tournamentId: menTournament.id,
      tournamentName: menTournament.name,
      finalMenMarqueeCount: approvedPlayers.length,
      allTenMenMarqueePlayers: approvedPlayers.map(({ spec, player }, idx) => ({
        rank: idx + 1,
        suppliedName: spec.suppliedName,
        playerId: player.id,
        playerNumber: player.playerNumber,
        fullName: player.fullName,
        playerCategory: player.playerCategory,
        isMarquee: Boolean(player.isMarquee),
        marqueePrice: player.marqueePrice !== null ? Number(player.marqueePrice) : null,
        allocationStatus: player.allocationStatus,
        isDirectAllocation: Boolean(spec.isDirectAllocation),
        directTargetTeamName: spec.directTargetTeamName || null,
        activePurchases: player.purchases.map((pur) => ({
          id: pur.id,
          teamId: pur.teamId,
          teamName: pur.team?.name || '',
          acquisitionType: String(pur.acquisitionType || ''),
          purchasePrice: Number(pur.purchasePrice)
        }))
      })),
      promotedToMarquee: toPromote.map(({ spec, player }) => ({
        playerId: player.id,
        playerNumber: player.playerNumber,
        fullName: player.fullName,
        currentIsMarquee: Boolean(player.isMarquee),
        currentMarqueePrice: player.marqueePrice !== null ? Number(player.marqueePrice) : null,
        targetIsMarquee: true as const,
        targetMarqueePrice: Number(player.marqueePrice ?? spec.marqueePrice)
      })),
      demotedToMen: toDemote.map((p) => ({
        playerId: p.id,
        playerNumber: p.playerNumber,
        fullName: p.fullName,
        previousCategory: p.playerCategory,
        currentIsMarquee: Boolean(p.isMarquee),
        targetCategory: 'MEN' as const,
        targetIsMarquee: false as const,
        allocationStatus: p.allocationStatus
      })),
      ankurGalaPreserved: {
        playerId: ankurEntry.player.id,
        playerNumber: ankurEntry.player.playerNumber,
        fullName: ankurEntry.player.fullName,
        allocationStatus: ankurEntry.player.allocationStatus,
        isMarquee: Boolean(ankurEntry.player.isMarquee),
        directTargetTeamName: gccDirect?.team?.name || gccDirect?.targetTeamName || 'GCC Legends',
        directAllocationRecord: gccDirect
          ? {
              id: gccDirect.id,
              teamId: gccDirect.teamId,
              teamName: gccDirect.team?.name || gccDirect.targetTeamName || 'GCC Legends',
              allocationFee: Number(gccDirect.allocationFee),
              reason: gccDirect.reason || null
            }
          : null,
        existingPurchase: gccPurchase
          ? {
              purchaseId: gccPurchase.id,
              teamId: gccPurchase.teamId,
              teamName: gccPurchase.team?.name || 'GCC Legends',
              acquisitionType: String(gccPurchase.acquisitionType || ''),
              purchasePrice: Number(gccPurchase.purchasePrice)
            }
          : null,
        retainedTeamId: ankurEntry.player.retainedPlayer?.teamId || null,
        excludedFromActiveQueue: true
      },
      conflicts,
      plannedUpdates: {
        playerUpdates: plannedPlayerUpdates,
        lotWithdrawals: plannedLotWithdrawals,
        lotRequeuesOrCreates: plannedLotRequeues,
        draftCardUpdates: plannedDraftCardUpdates
      },
      marqueeDraftStatus: menDraft?.status ?? null,
      draftCardsUpdated
    };
  } finally {
    if (ownsClient) {
      await client.$disconnect().catch(() => {});
    }
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const envFile = getEnvArgPath(argv);
  if (envFile) {
    if (!fs.existsSync(envFile)) {
      console.error(`Specified env file not found: ${envFile}`);
      process.exit(1);
    }
    dotenv.config({ path: envFile, override: true });
  } else {
    dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  }

  const apply = argv.includes('--apply');
  (async () => {
    try {
      const result = await syncFinalMenMarqueeList({ apply });
      console.log(JSON.stringify(result, null, 2));
    } catch (err: any) {
      console.error('GOKUL FINAL MEN MARQUEE SYNC FAILED:', err?.message || err);
      process.exitCode = 1;
    }
  })();
}
