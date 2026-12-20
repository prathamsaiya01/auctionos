import crypto from 'crypto';
import { prisma } from '@auctionos/database';
import {
  LotStatus,
  MarqueeDraftCardDto,
  MarqueeDraftSnapshotDto,
  MarqueeFinalizationConflictDto,
  MarqueeTeamRef,
  OFFICIAL_CANVA_TEMPLATES,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  resolveUnifiedLifecyclePhase
} from '@auctionos/shared';
import { aggregateAuthoritativePurchases, calculatePurseState } from '@auctionos/auction-engine';
import { getIO } from '../../sockets/socketServer';
import { publishRedisChannel, subscribeRedisChannel } from '../../config/redis';
import { fisherYatesShuffle } from '../auctions/auctionSequenceService';
import { resolveTeamSquadLimits, resolveTournamentMinBasePrice } from '../auctions/purseHelper';
import {
  getCategoryLabel,
  isPlayerCategoryCompatible,
  normalizeMarqueeCategoryKey,
  resolveMarqueeContext
} from './marqueeDraftCategoryHelper';
import {
  resolveApprovedMarqueePool
} from './marqueeRosterHelper';

const PUBSUB_MARQUEE_CHANNEL = 'auctionos:marquee:broadcast';
const INSTANCE_ID = crypto.randomUUID();
let marqueePubSubReady = false;

function httpError(statusCode: number, message: string): Error & { statusCode: number } {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function isPlayerMarqueeClassified(player: {
  isMarquee?: boolean | null;
  playerCategory?: string | null;
}): boolean {
  return Boolean(
    player.isMarquee || String(player.playerCategory || '').toLowerCase().includes('marquee')
  );
}

export class MarqueeDraftService {
  static init() {
    if (marqueePubSubReady) return;
    marqueePubSubReady = true;
    subscribeRedisChannel(PUBSUB_MARQUEE_CHANNEL, (raw) => {
      try {
        const parsed = JSON.parse(raw) as {
          originInstanceId: string;
          rooms: string[];
          event: string;
          data: any;
        };
        if (!parsed || parsed.originInstanceId === INSTANCE_ID || !Array.isArray(parsed.rooms)) {
          return;
        }
        const io = getIO();
        for (const room of parsed.rooms) {
          io.to(room).emit(parsed.event, parsed.data);
        }
      } catch {
        // Ignore malformed pubsub payload
      }
    });
  }

  private static emitRoomsEvent(rooms: string[], event: string, data: any) {
    try {
      const io = getIO();
      for (const room of rooms) {
        io.to(room).emit(event, data);
      }
    } catch {
      // Socket server may be absent in unit scripts
    }
    publishRedisChannel(PUBSUB_MARQUEE_CHANNEL, {
      originInstanceId: INSTANCE_ID,
      rooms,
      event,
      data
    });
  }

  private static getRooms(tournamentId: string, categoryKey: string): string[] {
    return [
      SOCKET_ROOMS.marqueeDraft(tournamentId, categoryKey),
      SOCKET_ROOMS.tournament(tournamentId)
    ];
  }

  /**
   * Loads full draft row + relations by draftId or (tournamentId, categoryKey)
   */
  private static async loadDraftFull(where: { id: string } | { tournamentId_categoryKey: { tournamentId: string; categoryKey: string } }) {
    return prisma.marqueeDraft.findUnique({
      where: where as any,
      include: {
        tournament: {
          select: {
            id: true,
            name: true,
            currency: true,
            isPublic: true,
            status: true
          }
        },
        currentTurnTeam: {
          select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true }
        },
        cards: {
          include: {
            selectedByTeam: {
              select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true }
            },
            player: {
              select: {
                id: true,
                playerNumber: true,
                fullName: true,
                displayName: true,
                photoUrl: true,
                role: true,
                playerCategory: true,
                city: true,
                basePrice: true,
                marqueePrice: true,
                allocationStatus: true
              }
            }
          },
          orderBy: { cardNumber: 'asc' }
        },
        directAllocations: {
          include: {
            team: {
              select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true }
            },
            player: {
              select: {
                id: true,
                playerNumber: true,
                fullName: true,
                displayName: true,
                photoUrl: true,
                role: true,
                playerCategory: true,
                city: true,
                basePrice: true,
                marqueePrice: true,
                allocationStatus: true
              }
            }
          },
          orderBy: { createdAt: 'asc' }
        },
        selectionOrders: {
          include: {
            team: {
              select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true }
            }
          },
          orderBy: { position: 'asc' }
        },
        allocations: {
          include: {
            card: { select: { cardNumber: true, selectedAt: true, revealedAt: true } },
            team: { select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true } },
            player: {
              select: {
                id: true,
                playerNumber: true,
                fullName: true,
                displayName: true,
                photoUrl: true,
                role: true,
                playerCategory: true,
                city: true,
                basePrice: true,
                marqueePrice: true,
                allocationStatus: true
              }
            }
          },
          orderBy: [{ selectionPosition: 'asc' }, { allocatedAt: 'asc' }]
        }
      }
    });
  }

  private static computeAllocationStageLabel(params: {
    isRevealed: boolean;
    status: string;
    totalCards: number;
    allocatedCount: number;
  }) {
    if (params.isRevealed || params.status === 'REVEALED' || params.status === 'COMPLETED') {
      return 'Revealed' as const;
    }
    if (params.status === 'READY_FOR_REVEAL' || params.status === 'REVEAL_IN_PROGRESS') {
      return 'Ready for Grand Reveal' as const;
    }
    if (params.totalCards > 0 && params.allocatedCount >= params.totalCards) {
      return 'Allocation Complete' as const;
    }
    if (
      params.allocatedCount > 0 ||
      params.status === 'SELECTION_IN_PROGRESS' ||
      params.status === 'ORDER_DRAWN' ||
      params.status === 'CONFIGURATION_LOCKED'
    ) {
      return 'Allocating Players' as const;
    }
    return 'Waiting for Allocation' as const;
  }

  /**
   * Role-separated response DTOs for Host, Franchise Owner, Spectator, and Authorized Reveal.
   * CRITICAL SECURITY INVARIANT: Hidden playerId, player object, marqueeFee, and assignment order
   * are NEVER returned to Host, Owner, or Spectator before status reaches REVEALED/COMPLETED.
   */
  static async buildSnapshot(
    tournamentId: string,
    categoryKey: string,
    viewerRole: 'HOST' | 'OWNER' | 'SPECTATOR' | 'REVEAL'
  ): Promise<MarqueeDraftSnapshotDto> {
    const normalizedKey = normalizeMarqueeCategoryKey(categoryKey);
    const [tournament, allTeams, draft, rosterPool] = await Promise.all([
      prisma.tournament.findUnique({
        where: { id: tournamentId },
        select: { id: true, name: true }
      }),
      prisma.team.findMany({
        where: { tournamentId },
        select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true },
        orderBy: { name: 'asc' }
      }),
      MarqueeDraftService.loadDraftFull({
        tournamentId_categoryKey: { tournamentId, categoryKey: normalizedKey }
      }),
      resolveApprovedMarqueePool(prisma, {
        tournamentId,
        categoryKey: normalizedKey,
        excludeAllocated: true
      }).catch(() => null)
    ]);

    if (!tournament) {
      throw httpError(404, 'Tournament not found.');
    }

    const teamMap = new Map<string, MarqueeTeamRef>(allTeams.map((t) => [t.id, t]));

    if (!draft) {
      const rosterDirects = (rosterPool?.directAllocations || []).map((d, idx) => {
        const matchedTeam = d.directTargetTeamName
          ? allTeams.find(
              (tm) => tm.name.trim().toLowerCase() === d.directTargetTeamName!.trim().toLowerCase()
            ) || null
          : null;
        return {
          id: `roster-direct-${idx + 1}`,
          teamId: matchedTeam?.id || null,
          team: matchedTeam,
          targetTeamName: d.directTargetTeamName || matchedTeam?.name || null,
          playerId: d.playerId,
          player: {
            id: d.playerId,
            playerNumber: d.playerNumber,
            fullName: d.fullName,
            displayName: null,
            photoUrl: null,
            role: 'ALL_ROUNDER',
            playerCategory: normalizedKey,
            city: null,
            basePrice: 2000,
            marqueePrice: d.marqueePrice,
            allocationStatus: d.allocationStatus || 'AVAILABLE'
          },
          allocationFee: d.marqueePrice,
          reason: 'Confirmed direct marquee allocation',
          isLinkedTeam: Boolean(matchedTeam?.id)
        };
      });

      const directTeamIds = new Set(rosterDirects.map((d) => d.teamId).filter(Boolean) as string[]);
      const participatingTeams = allTeams.filter((t) => !directTeamIds.has(t.id));
      const requiredHiddenCount =
        rosterPool?.strictRosterEnforced
          ? rosterPool.hiddenPoolPlayers.length
          : participatingTeams.length;

      return {
        id: null,
        tournamentId,
        tournamentName: tournament.name,
        categoryKey: normalizedKey,
        categoryLabel: getCategoryLabel(normalizedKey),
        status: 'NOT_CONFIGURED',
        selectionMode: 'HIDDEN_CARDS',
        requiredTotalFranchises:
          normalizedKey === 'MEN' ? 10 : normalizedKey === 'WOMEN' ? 6 : normalizedKey === 'LEGENDS' ? 3 : null,
        version: 1,
        viewerRole,
        isRevealed: false,
        isFinalized: false,
        isPublicVisible: allTeams.length >= 2,
        allocationFee: 0,
        cardBackImageUrl: null,
        cardFrontImageUrl: null,
        ceremonyBgImageUrl: null,
        participatingTeamIds: participatingTeams.map((t) => t.id),
        participatingTeams,
        totalFranchises: participatingTeams.length + rosterDirects.length,
        totalCards: requiredHiddenCount,
        allocatedCount: 0,
        requiredHiddenCount,
        selectedCount: 0,
        remainingCount: requiredHiddenCount,
        blindPool:
          viewerRole === 'HOST'
            ? {
                categoryKey: normalizedKey,
                strictRosterEnforced: Boolean(rosterPool?.strictRosterEnforced),
                eligiblePoolCount: rosterPool?.hiddenPoolPlayers.length ?? 0,
                requiredHiddenCount,
                allocatedHiddenCount: 0,
                unassignedHiddenCount: requiredHiddenCount,
                directAllocationCount: rosterDirects.length,
                isAllocationComplete: false,
                allocationStageLabel: 'Waiting for Allocation'
              }
            : null,
        currentTurnPosition: null,
        currentTurnTeamId: null,
        currentTurnTeam: null,
        configLockedAt: null,
        orderDrawnAt: null,
        selectionStartedAt: null,
        revealedAt: null,
        revealedById: null,
        finalizedAt: null,
        finalizedById: null,
        completedAt: null,
        cards: Array.from({ length: requiredHiddenCount }, (_, idx) => ({
          id: `unallocated-card-${idx + 1}`,
          cardNumber: idx + 1,
          status: 'AVAILABLE' as const,
          isAllocated: false,
          isMasked: true,
          marqueeFee: null,
          selectedByTeamId: null,
          selectedByTeam: null,
          selectionPosition: null,
          allocationMethod: 'AUTO_FILL',
          allocatedByUserId: null,
          allocationReason: null,
          selectedAt: null,
          revealedAt: null,
          playerId: null,
          player: null
        })),
        directAllocations: viewerRole === 'HOST' ? rosterDirects : [],
        selectionOrder: [],
        allocations: []
      };
    }

    const isRevealed = draft.status === 'REVEALED' || draft.status === 'COMPLETED';
    const isFinalized = draft.status === 'COMPLETED' || Boolean(draft.finalizedAt);
    // Blind mystery mode (HIDDEN_CARDS) seals player mappings pre-reveal;
    // Public Showcase mode (DIRECT_ONLY) renders assigned card players live to spectators as soon as saved.
    const canSeePrivatePlayers = isRevealed || draft.selectionMode === 'DIRECT_ONLY';
    const effectiveRole: 'HOST' | 'OWNER' | 'SPECTATOR' | 'REVEAL' = isRevealed ? 'REVEAL' : viewerRole;

    const configuredIds = Array.isArray(draft.participatingTeamIds)
      ? (draft.participatingTeamIds as string[])
      : [];

    const directAllocations = (draft.directAllocations || []).map((d) => {
      const resolvedTeam =
        d.team ||
        (d.targetTeamName
          ? allTeams.find((t) => t.name.trim().toLowerCase() === d.targetTeamName!.trim().toLowerCase()) || null
          : null);
      const resolvedFee = Number(d.allocationFee ?? d.player.marqueePrice ?? draft.allocationFee);

      return {
        id: d.id,
        teamId: resolvedTeam?.id || d.teamId || null,
        team: resolvedTeam,
        targetTeamName: d.targetTeamName || resolvedTeam?.name || null,
        playerId: d.playerId,
        player: d.player
          ? {
              id: d.player.id,
              playerNumber: d.player.playerNumber,
              fullName: d.player.fullName,
              displayName: d.player.displayName,
              photoUrl: d.player.photoUrl,
              role: d.player.role,
              playerCategory: d.player.playerCategory,
              city: d.player.city,
              basePrice: Number(d.player.basePrice),
              marqueePrice:
                d.player.marqueePrice !== null && d.player.marqueePrice !== undefined
                  ? Number(d.player.marqueePrice)
                  : resolvedFee,
              allocationStatus: d.player.allocationStatus
            }
          : null,
        allocationFee: resolvedFee,
        reason: viewerRole === 'HOST' || isRevealed ? d.reason || null : null,
        isLinkedTeam: Boolean(resolvedTeam?.id || d.teamId)
      };
    });

    const directTeamIds = new Set(directAllocations.map((d) => d.teamId).filter(Boolean) as string[]);
    const participatingTeams: MarqueeTeamRef[] = (
      configuredIds.length > 0
        ? configuredIds.map((id) => teamMap.get(id)).filter((t): t is MarqueeTeamRef => Boolean(t))
        : allTeams
    ).filter((t) => !directTeamIds.has(t.id));

    const cards: MarqueeDraftCardDto[] = draft.cards.map((c) => {
      const resolvedCardFee =
        c.marqueeFee !== null && c.marqueeFee !== undefined
          ? Number(c.marqueeFee)
          : c.player?.marqueePrice !== null && c.player?.marqueePrice !== undefined
            ? Number(c.player.marqueePrice)
            : Number(draft.allocationFee);
      const isAllocated = Boolean((c.playerId && c.selectedByTeamId) || c.status !== 'AVAILABLE');
      const isBlindMaskedTeam =
        !isRevealed && viewerRole !== 'HOST' && (c as any).allocationMethod === 'AUTO_FILL';

      return {
        id: c.id,
        cardNumber: c.cardNumber,
        status: c.status as any,
        isAllocated,
        isMasked: !canSeePrivatePlayers,
        marqueeFee: canSeePrivatePlayers ? resolvedCardFee : null,
        selectedByTeamId: isBlindMaskedTeam ? null : c.selectedByTeamId || null,
        selectedByTeam: isBlindMaskedTeam ? null : c.selectedByTeam || null,
        selectionPosition: !isRevealed && viewerRole === 'HOST' ? null : c.selectionPosition ?? null,
        allocationMethod: (c as any).allocationMethod || 'OWNER',
        allocatedByUserId: viewerRole === 'HOST' || isRevealed ? (c as any).allocatedByUserId || null : null,
        allocationReason: viewerRole === 'HOST' || isRevealed ? (c as any).allocationReason || null : null,
        selectedAt: c.selectedAt ? c.selectedAt.toISOString() : null,
        revealedAt: c.revealedAt ? c.revealedAt.toISOString() : null,
        playerId: canSeePrivatePlayers ? c.playerId || null : null,
        player:
          canSeePrivatePlayers && c.player
            ? {
                id: c.player.id,
                playerNumber: c.player.playerNumber,
                fullName: c.player.fullName,
                displayName: c.player.displayName,
                photoUrl: c.player.photoUrl,
                role: c.player.role,
                playerCategory: c.player.playerCategory,
                city: c.player.city,
                basePrice: Number(c.player.basePrice),
                marqueePrice:
                  c.player.marqueePrice !== null && c.player.marqueePrice !== undefined
                    ? Number(c.player.marqueePrice)
                    : resolvedCardFee,
                allocationStatus: c.player.allocationStatus
              }
            : null
      };
    });

    const selectedCount = cards.filter((c) => c.status !== 'AVAILABLE').length;
    const allocatedCount = cards.filter((c) => Boolean(c.isAllocated)).length;
    const totalCards = cards.length;
    const allocationStageLabel = MarqueeDraftService.computeAllocationStageLabel({
      isRevealed,
      status: draft.status,
      totalCards,
      allocatedCount
    });

    let allocations: any[] = [];
    if (canSeePrivatePlayers) {
      if (draft.allocations.length > 0) {
        allocations = draft.allocations.map((a) => ({
          id: a.id,
          cardId: a.cardId || null,
          cardNumber: a.card?.cardNumber ?? null,
          isDirectAllocation: Boolean(a.isDirectAllocation),
          teamId: a.teamId,
          team: a.team,
          playerId: a.playerId,
          player: {
            id: a.player.id,
            playerNumber: a.player.playerNumber,
            fullName: a.player.fullName,
            displayName: a.player.displayName,
            photoUrl: a.player.photoUrl,
            role: a.player.role,
            playerCategory: a.player.playerCategory,
            city: a.player.city,
            basePrice: Number(a.player.basePrice),
            marqueePrice:
              a.player.marqueePrice !== null && a.player.marqueePrice !== undefined
                ? Number(a.player.marqueePrice)
                : Number(a.allocationFee),
            allocationStatus: a.player.allocationStatus
          },
          selectionPosition: a.selectionPosition ?? null,
          allocationFee: Number(a.allocationFee),
          allocationMethod: (a as any).allocationMethod || 'OWNER',
          allocatedByUserId: viewerRole === 'HOST' ? (a as any).allocatedByUserId || null : null,
          allocationReason: viewerRole === 'HOST' ? (a as any).allocationReason || null : null,
          status: a.status,
          purchaseId: a.purchaseId || null,
          selectedAt: a.card?.selectedAt ? a.card.selectedAt.toISOString() : null,
          revealedAt: a.card?.revealedAt ? a.card.revealedAt.toISOString() : null,
          allocatedAt: a.allocatedAt.toISOString(),
          correctedAt: a.correctedAt ? a.correctedAt.toISOString() : null,
          correctionReason: a.correctionReason || null
        }));
      } else if (isRevealed) {
        // Revealed (Stage A) preview before Stage B Finalize commits MarqueeAllocation/Purchase rows
        const cardPreviews = cards
          .filter((c) => c.status === 'REVEALED' && c.selectedByTeam && c.player)
          .map((c) => ({
            id: `preview-card-${c.id}`,
            cardId: c.id,
            cardNumber: c.cardNumber,
            isDirectAllocation: false,
            teamId: c.selectedByTeam!.id,
            team: c.selectedByTeam!,
            playerId: c.player!.id,
            player: c.player!,
            selectionPosition: c.selectionPosition ?? null,
            allocationFee: c.marqueeFee ?? Number(draft.allocationFee),
            allocationMethod: c.allocationMethod || 'OWNER',
            allocatedByUserId: viewerRole === 'HOST' ? c.allocatedByUserId || null : null,
            allocationReason: viewerRole === 'HOST' ? c.allocationReason || null : null,
            status: 'REVEALED_PENDING_FINALIZE',
            purchaseId: null,
            selectedAt: c.selectedAt || null,
            revealedAt: c.revealedAt || null,
            allocatedAt: draft.revealedAt ? draft.revealedAt.toISOString() : new Date().toISOString(),
            correctedAt: null,
            correctionReason: null
          }));
        const directPreviews = directAllocations
          .filter((d) => d.team && d.player)
          .map((d) => ({
            id: `preview-direct-${d.id}`,
            cardId: null,
            cardNumber: null,
            isDirectAllocation: true,
            teamId: d.team!.id,
            team: d.team!,
            playerId: d.player!.id,
            player: d.player!,
            selectionPosition: null,
            allocationFee: d.allocationFee,
            allocationMethod: 'DIRECT',
            allocatedByUserId: null,
            allocationReason: d.reason || null,
            status: 'REVEALED_PENDING_FINALIZE',
            purchaseId: null,
            selectedAt: null,
            revealedAt: draft.revealedAt ? draft.revealedAt.toISOString() : null,
            allocatedAt: draft.revealedAt ? draft.revealedAt.toISOString() : new Date().toISOString(),
            correctedAt: null,
            correctionReason: null
          }));
        allocations = [...directPreviews, ...cardPreviews];
      }
    }

    const requiredHiddenCount = totalCards > 0 ? totalCards : participatingTeams.length;
    const blindPool =
      viewerRole === 'HOST' || isRevealed
        ? {
            categoryKey: draft.categoryKey,
            strictRosterEnforced: Boolean(rosterPool?.strictRosterEnforced),
            eligiblePoolCount: rosterPool?.hiddenPoolPlayers.length ?? 0,
            requiredHiddenCount,
            allocatedHiddenCount: allocatedCount,
            unassignedHiddenCount: Math.max(0, requiredHiddenCount - allocatedCount),
            directAllocationCount: directAllocations.length,
            isAllocationComplete: requiredHiddenCount > 0 && allocatedCount >= requiredHiddenCount,
            allocationStageLabel
          }
        : null;

    return {
      id: draft.id,
      tournamentId: draft.tournamentId,
      tournamentName: draft.tournament.name,
      categoryKey: draft.categoryKey,
      categoryLabel: draft.categoryLabel,
      status: draft.status as any,
      selectionMode: draft.selectionMode || 'HIDDEN_CARDS',
      requiredTotalFranchises: draft.requiredTotalFranchises ?? null,
      version: draft.version,
      viewerRole: effectiveRole,
      isRevealed,
      isFinalized,
      isPublicVisible: draft.isPublicVisible,
      allocationFee: Number(draft.allocationFee),
      cardBackImageUrl: draft.cardBackImageUrl || null,
      cardFrontImageUrl: draft.cardFrontImageUrl || null,
      ceremonyBgImageUrl: draft.ceremonyBgImageUrl || null,
      participatingTeamIds: participatingTeams.map((t) => t.id),
      participatingTeams,
      totalFranchises: participatingTeams.length + directAllocations.length,
      totalCards,
      allocatedCount,
      requiredHiddenCount,
      selectedCount,
      remainingCount: Math.max(0, totalCards - selectedCount),
      blindPool,
      currentTurnPosition: draft.currentTurnPosition ?? null,
      currentTurnTeamId: draft.currentTurnTeamId ?? null,
      currentTurnTeam: draft.currentTurnTeam || null,
      configLockedAt: draft.configLockedAt ? draft.configLockedAt.toISOString() : null,
      orderDrawnAt: draft.orderDrawnAt ? draft.orderDrawnAt.toISOString() : null,
      selectionStartedAt: draft.selectionStartedAt ? draft.selectionStartedAt.toISOString() : null,
      revealedAt: draft.revealedAt ? draft.revealedAt.toISOString() : null,
      revealedById: isRevealed ? draft.revealedById || null : null,
      finalizedAt: draft.finalizedAt ? draft.finalizedAt.toISOString() : null,
      finalizedById: draft.finalizedById || null,
      completedAt: draft.completedAt ? draft.completedAt.toISOString() : null,
      cards,
      directAllocations,
      selectionOrder: draft.selectionOrders.map((o) => ({
        id: o.id,
        teamId: o.teamId,
        team: o.team,
        position: o.position,
        hasSelected: o.hasSelected,
        isSkipped: o.isSkipped,
        selectedAt: o.selectedAt ? o.selectedAt.toISOString() : null
      })),
      allocations
    };
  }

  /**
   * Emits sanitized public/owner/spectator snapshot to Socket.IO & Redis pub/sub.
   * Always strips hidden player mappings before reveal.
   */
  static async broadcastPublicState(tournamentId: string, categoryKey: string) {
    const [publicSnap, tMeta] = await Promise.all([
      MarqueeDraftService.buildSnapshot(tournamentId, categoryKey, 'OWNER'),
      prisma.tournament.findUnique({
        where: { id: tournamentId },
        select: {
          status: true,
          auctions: { take: 1, orderBy: { createdAt: 'asc' }, select: { status: true, isPaused: true } }
        }
      })
    ]);
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(tournamentId, categoryKey),
      SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT,
      publicSnap
    );
    if (tMeta) {
      const lifecyclePhase = resolveUnifiedLifecyclePhase({
        tournamentStatus: tMeta.status,
        auctionStatus: tMeta.auctions?.[0]?.status,
        isAuctionPaused: tMeta.auctions?.[0]?.isPaused,
        marqueeStatus: publicSnap.status
      });
      MarqueeDraftService.emitRoomsEvent(
        [SOCKET_ROOMS.tournament(tournamentId)],
        SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED,
        {
          tournamentId,
          categoryKey: publicSnap.categoryKey,
          lifecyclePhase,
          marqueeStatus: publicSnap.status,
          isRevealed: publicSnap.isRevealed,
          isFinalized: publicSnap.isFinalized
        }
      );
    }
    return publicSnap;
  }

  private static sanitizeAuditDetailsPreReveal(details: any): any {
    if (!details || typeof details !== 'object') return details;
    if (Array.isArray(details)) return details.map((v) => MarqueeDraftService.sanitizeAuditDetailsPreReveal(v));
    const forbidden = new Set([
      'playerId',
      'playerIds',
      'playerName',
      'playerNames',
      'originalPlayerId',
      'originalPlayerName',
      'updatedPlayerId',
      'updatedPlayerName',
      'allocations',
      'shuffledPlayerIds'
    ]);
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(details)) {
      if (forbidden.has(k)) continue;
      clean[k] = MarqueeDraftService.sanitizeAuditDetailsPreReveal(v);
    }
    return clean;
  }

  /**
   * HOST WORKSPACE: Blind allocation studio state.
   * NEVER exposes hidden card-to-player mappings, regular players, or pre-reveal marquee names/IDs.
   */
  static async getHostWorkspace(tournamentIdOrSlug: string, requestedCategory?: string | null) {
    const ctx = await resolveMarqueeContext(tournamentIdOrSlug, requestedCategory);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;

    const [snapshot, tournamentMeta, teamsRaw] = await Promise.all([
      MarqueeDraftService.buildSnapshot(targetTournamentId, categoryKey, 'HOST'),
      prisma.tournament.findUnique({
        where: { id: targetTournamentId },
        select: {
          id: true,
          name: true,
          currency: true,
          settings: {
            select: {
              minSquadLimit: true,
              maxSquadLimit: true,
              minBasePrice: true,
              basePriceRulesJson: true
            }
          },
          auctions: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: {
              id: true,
              status: true,
              isPaused: true,
              rules: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } }
            }
          }
        }
      }),
      prisma.team.findMany({
        where: { tournamentId: targetTournamentId },
        include: {
          purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } },
          memberships: {
            where: { status: 'APPROVED' },
            include: { user: { select: { id: true, fullName: true, email: true } } }
          }
        },
        orderBy: { name: 'asc' }
      })
    ]);

    const primaryAuction = tournamentMeta?.auctions?.[0];
    const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
      tournamentId: targetTournamentId,
      auctionRuleMinBasePrice: primaryAuction?.rules?.minBasePrice,
      tournamentMinBasePrice: tournamentMeta?.settings?.minBasePrice,
      basePriceRulesJson: tournamentMeta?.settings?.basePriceRulesJson
    });

    const teams = teamsRaw.map((t) => {
      const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(t.purchases);
      const { minSquadSize, maxSquadSize } = resolveTeamSquadLimits({
        teamMinSquadSize: t.minSquadSize,
        teamMaxSquadSize: t.maxSquadSize,
        auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
        auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
        tournamentMinSquadLimit: tournamentMeta?.settings?.minSquadLimit,
        tournamentMaxSquadLimit: tournamentMeta?.settings?.maxSquadLimit
      });
      const purse = calculatePurseState({
        totalKitty: Number(t.initialPurse),
        amountSpent,
        playersPurchased,
        maxSquadSize,
        minBasePrice,
        minSquadSize
      });

      return {
        id: t.id,
        name: t.name,
        abbreviation: t.abbreviation,
        ownerName: t.ownerName,
        logoUrl: t.logoUrl,
        logoStatus: t.logoUrl ? (t.logoStatus || 'UPLOADED') : 'PENDING',
        color: t.color,
        initialPurse: purse.totalKitty,
        availableBalance: purse.availableBalance,
        amountSpent: purse.amountSpent,
        squadCount: purse.playersPurchased,
        maxSquadLimit: purse.maxSquadSize,
        isSquadFull: purse.isSquadFull,
        owners: t.memberships.map((m) => ({
          id: m.user.id,
          fullName: m.user.fullName,
          email: m.user.email
        }))
      };
    });

    // Only expose replacement approved marquee candidates AFTER reveal (never pre-reveal!)
    let availableReplacementPlayers: Array<{
      id: string;
      playerNumber: number | null;
      fullName: string;
      marqueePrice: number;
    }> = [];
    if (snapshot.isRevealed) {
      const postRevealPool = await resolveApprovedMarqueePool(prisma, {
        tournamentId: targetTournamentId,
        categoryKey,
        existingDraftId: snapshot.id,
        excludeAllocated: true
      }).catch(() => null);
      const assignedIds = new Set(
        snapshot.allocations
          .filter((a) => a.status !== 'CORRECTED_REVERSED')
          .map((a) => a.playerId)
      );
      availableReplacementPlayers = (postRevealPool?.hiddenPoolPlayers || [])
        .filter((p) => !assignedIds.has(p.playerId))
        .map((p) => ({
          id: p.playerId,
          playerNumber: p.playerNumber,
          fullName: p.fullName,
          marqueePrice: p.marqueePrice
        }));
    }

    let finalizationConflicts: MarqueeFinalizationConflictDto[] = [];
    if (snapshot.isRevealed && !snapshot.isFinalized && snapshot.id) {
      finalizationConflicts = await MarqueeDraftService.detectFinalizationConflicts(prisma, {
        draftId: snapshot.id,
        playerIds: [
          ...snapshot.directAllocations.map((d) => d.playerId).filter(Boolean),
          ...snapshot.cards.map((c) => c.playerId).filter((v): v is string => Boolean(v))
        ]
      });
    }

    const auditLogs = snapshot.id
      ? await prisma.marqueeDraftAuditLog.findMany({
          where: { draftId: snapshot.id },
          include: { actor: { select: { id: true, fullName: true, email: true, role: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100
        })
      : [];

    const tournamentStatusRow = await prisma.tournament.findUnique({
      where: { id: targetTournamentId },
      select: { status: true }
    });
    const lifecyclePhase = resolveUnifiedLifecyclePhase({
      tournamentStatus: tournamentStatusRow?.status,
      auctionStatus: primaryAuction?.status,
      isAuctionPaused: primaryAuction?.isPaused,
      marqueeStatus: snapshot.status
    });

    return {
      context: ctx,
      lifecyclePhase,
      currency: tournamentMeta?.currency || 'INR',
      draft: snapshot,
      teams,
      finalizationConflicts,
      // Strict privacy invariant: NEVER expose tournament player list or hidden IDs before reveal
      players: availableReplacementPlayers,
      auditLogs: auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        reason: l.reason,
        details: snapshot.isRevealed
          ? l.details
          : MarqueeDraftService.sanitizeAuditDetailsPreReveal(l.details),
        createdAt: l.createdAt.toISOString(),
        actor: l.actor
      }))
    };
  }

  /**
   * Detects conflicting active Purchases or MarqueeAllocations for a set of player IDs
   * without mutating any transaction records.
   */
  static async detectFinalizationConflicts(
    db: any,
    params: {
      draftId: string;
      playerIds: string[];
      entries?: Array<{ playerId: string; teamId: string; isDirectAllocation: boolean }>;
    }
  ): Promise<MarqueeFinalizationConflictDto[]> {
    const cleanIds = Array.from(new Set(params.playerIds.filter(Boolean)));
    if (cleanIds.length === 0) return [];

    const [existingPurchases, existingMarqueeAllocs, existingRetentions] = await Promise.all([
      db.purchase.findMany({
        where: { playerId: { in: cleanIds }, isReversed: false },
        select: {
          id: true,
          lotId: true,
          playerId: true,
          teamId: true,
          acquisitionType: true,
          purchasePrice: true,
          player: { select: { fullName: true, playerNumber: true } },
          team: { select: { name: true } }
        }
      }),
      db.marqueeAllocation.findMany({
        where: { playerId: { in: cleanIds }, status: 'MARQUEE_ALLOCATED' },
        select: {
          id: true,
          draftId: true,
          playerId: true,
          teamId: true,
          allocationFee: true,
          player: { select: { fullName: true, playerNumber: true } },
          team: { select: { name: true } }
        }
      }),
      (db as any).retainedPlayer?.findMany
        ? (db as any).retainedPlayer.findMany({
            where: { playerId: { in: cleanIds } },
            select: {
              id: true,
              playerId: true,
              teamId: true,
              retentionPrice: true,
              player: { select: { fullName: true, playerNumber: true } },
              team: { select: { name: true } }
            }
          })
        : Promise.resolve([])
    ]);

    const entryByPlayerId = new Map((params.entries || []).map((e) => [e.playerId, e]));
    const conflicts: MarqueeFinalizationConflictDto[] = [];
    for (const p of existingPurchases) {
      const matchedEntry = entryByPlayerId.get(p.playerId);
      // Pre-allotted direct marquee players (e.g. Ankur Gala -> GCC Legends) finalize idempotently without double deduction.
      if (matchedEntry && matchedEntry.isDirectAllocation && matchedEntry.teamId === p.teamId) {
        continue;
      }
      const pName = p.player?.fullName || 'Unknown Player';
      const pNum = p.player?.playerNumber ?? null;
      const tName = p.team?.name || 'another franchise';
      const amt = Number(p.purchasePrice ?? 0);
      conflicts.push({
        type: 'EXISTING_PURCHASE',
        playerId: p.playerId,
        playerNumber: pNum,
        playerName: pName,
        teamId: p.teamId,
        teamName: tName,
        acquisitionType: String(p.acquisitionType || 'AUCTION'),
        amount: amt,
        purchaseId: p.id,
        lotId: p.lotId || null,
        message: `${pName}${pNum ? ` (#${pNum})` : ''} already holds an active ${String(
          p.acquisitionType || 'AUCTION'
        )} purchase for ${tName} (₹${amt.toLocaleString('en-IN')}, Purchase ${p.id}). Reverse the prior transaction with explicit authorization before finalizing.`
      });
    }

    for (const a of existingMarqueeAllocs) {
      if (conflicts.some((c) => c.playerId === a.playerId)) continue;
      const matchedEntry = entryByPlayerId.get(a.playerId);
      if (matchedEntry && matchedEntry.isDirectAllocation && matchedEntry.teamId === a.teamId) {
        continue;
      }
      const pName = a.player?.fullName || 'Unknown Player';
      const pNum = a.player?.playerNumber ?? null;
      const tName = a.team?.name || 'another franchise';
      const amt = Number(a.allocationFee ?? 0);
      conflicts.push({
        type: 'EXISTING_MARQUEE_ALLOCATION',
        playerId: a.playerId,
        playerNumber: pNum,
        playerName: pName,
        teamId: a.teamId,
        teamName: tName,
        acquisitionType: 'MARQUEE_ALLOCATED',
        amount: amt,
        draftId: a.draftId,
        message: `${pName}${pNum ? ` (#${pNum})` : ''} is already MARQUEE_ALLOCATED to ${tName} (₹${amt.toLocaleString('en-IN')}). Resolve the duplicate allocation cleanly before finalizing.`
      });
    }

    for (const r of existingRetentions as any[]) {
      if (conflicts.some((c) => c.playerId === r.playerId)) continue;
      const matchedEntry = entryByPlayerId.get(r.playerId);
      // Direct marquee allocations that were pre-retained for the SAME franchise finalize cleanly without double deduction.
      if (matchedEntry && matchedEntry.isDirectAllocation && matchedEntry.teamId === r.teamId) {
        continue;
      }
      const pName = r.player?.fullName || 'Unknown Player';
      const pNum = r.player?.playerNumber ?? null;
      const tName = r.team?.name || 'another franchise';
      const amt = Number(r.retentionPrice ?? 0);
      conflicts.push({
        type: 'EXISTING_MARQUEE_ALLOCATION',
        playerId: r.playerId,
        playerNumber: pNum,
        playerName: pName,
        teamId: r.teamId,
        teamName: tName,
        acquisitionType: 'RETAINED',
        amount: amt,
        draftId: params.draftId,
        message: `${pName}${pNum ? ` (#${pNum})` : ''} is permanently RETAINED by ${tName} (₹${amt.toLocaleString('en-IN')}) and cannot enter random marquee card allocation.`
      });
    }

    return conflicts;
  }

  /**
   * ADMIN ONLY (A2): View full marquee card players, configured fees, and eligible replacement candidates.
   * Distinct from blind Host Studio view and separate from franchise-to-card assignment.
   */
  static async getAdminCardPlayers(tournamentIdOrSlug: string, requestedCategory?: string | null) {
    const ctx = await resolveMarqueeContext(tournamentIdOrSlug, requestedCategory);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;

    const [draft, allCategoryPlayers] = await Promise.all([
      MarqueeDraftService.loadDraftFull({
        tournamentId_categoryKey: { tournamentId: targetTournamentId, categoryKey }
      }),
      prisma.player.findMany({
        where: {
          tournamentId: targetTournamentId,
          isActive: true
        },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true, acquisitionType: true, purchasePrice: true } }
        },
        orderBy: [{ isMarquee: 'desc' }, { playerNumber: 'asc' }, { fullName: 'asc' }]
      })
    ]);

    const assignedCardPlayerIds = new Set(
      (draft?.cards || []).map((c) => c.playerId).filter((v): v is string => Boolean(v))
    );
    const directPlayerIds = new Set(
      (draft?.directAllocations || []).map((d) => d.playerId).filter(Boolean)
    );

    const compatiblePlayers = allCategoryPlayers.filter((p) =>
      isPlayerCategoryCompatible(p.playerCategory, categoryKey)
    );

    const cards = (draft?.cards || []).map((c) => ({
      id: c.id,
      cardNumber: c.cardNumber,
      status: c.status,
      allocationMethod: (c as any).allocationMethod || 'OWNER',
      selectedByTeam: c.selectedByTeam || null,
      marqueeFee:
        c.marqueeFee !== null && c.marqueeFee !== undefined
          ? Number(c.marqueeFee)
          : c.player?.marqueePrice !== null && c.player?.marqueePrice !== undefined
            ? Number(c.player.marqueePrice)
            : Number(draft?.allocationFee ?? 0),
      player: c.player
        ? {
            id: c.player.id,
            playerNumber: c.player.playerNumber,
            fullName: c.player.fullName,
            photoUrl: c.player.photoUrl || null,
            playerCategory: c.player.playerCategory,
            role: c.player.role,
            basePrice: Number(c.player.basePrice),
            marqueePrice:
              c.player.marqueePrice !== null && c.player.marqueePrice !== undefined
                ? Number(c.player.marqueePrice)
                : null,
            allocationStatus: c.player.allocationStatus
          }
        : null
    }));

    const candidatePlayers = compatiblePlayers
      .filter((p) => {
        const hasMarqueePurchase = p.purchases.some((pur) => pur.acquisitionType === 'MARQUEE_DRAFT');
        return !directPlayerIds.has(p.id) && !hasMarqueePurchase;
      })
      .map((p) => ({
        id: p.id,
        playerNumber: p.playerNumber,
        fullName: p.fullName,
        photoUrl: p.photoUrl || null,
        playerCategory: p.playerCategory,
        role: p.role,
        isMarquee: p.isMarquee,
        basePrice: Number(p.basePrice),
        marqueePrice:
          p.marqueePrice !== null && p.marqueePrice !== undefined ? Number(p.marqueePrice) : null,
        allocationStatus: p.allocationStatus,
        isCurrentlyAssignedToCard: assignedCardPlayerIds.has(p.id),
        hasActivePurchase: p.purchases.length > 0
      }));

    return {
      context: ctx,
      draftId: draft?.id || null,
      draftStatus: draft?.status || 'NOT_CONFIGURED',
      selectionMode: draft?.selectionMode || 'HIDDEN_CARDS',
      isPublicVisible: draft?.isPublicVisible ?? true,
      isRevealed: draft?.status === 'REVEALED' || draft?.status === 'COMPLETED',
      isFinalized: draft?.status === 'COMPLETED' || Boolean(draft?.finalizedAt),
      defaultAllocationFee: draft ? Number(draft.allocationFee) : 0,
      cards,
      directAllocations: (draft?.directAllocations || []).map((d) => ({
        id: d.id,
        team: d.team || null,
        targetTeamName: d.targetTeamName,
        allocationFee: Number(d.allocationFee),
        player: {
          id: d.player.id,
          playerNumber: d.player.playerNumber,
          fullName: d.player.fullName,
          photoUrl: d.player.photoUrl || null,
          marqueePrice:
            d.player.marqueePrice !== null && d.player.marqueePrice !== undefined
              ? Number(d.player.marqueePrice)
              : null
        }
      })),
      candidatePlayers
    };
  }

  /**
   * ADMIN ONLY (A2): Replace a marquee card's player or update its individual marquee price before reveal/finalization.
   * Separate from franchise-to-card assignment and never leaks hidden mappings to spectators/owners.
   */
  static async updateAdminCardPlayerAndPrice(params: {
    draftId: string;
    cardId: string;
    actorId: string;
    playerId?: string | null;
    marqueeFee?: number;
    reason?: string;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (
      params.marqueeFee !== undefined &&
      (!Number.isInteger(params.marqueeFee) || params.marqueeFee < 0)
    ) {
      throw httpError(400, 'Configured marquee price must be a non-negative integer.');
    }

    const res = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${params.cardId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { include: { player: true }, orderBy: { cardNumber: 'asc' } },
          directAllocations: true
        }
      });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (
        draft.status === 'COMPLETED' ||
        draft.finalizedAt !== null ||
        draft.status === 'REVEAL_IN_PROGRESS' ||
        draft.status === 'REVEALED' ||
        draft.revealedAt !== null
      ) {
        throw httpError(
          409,
          'Cannot replace marquee card player or price during or after Grand Reveal or after finalization.'
        );
      }

      const card = draft.cards.find((c) => c.id === params.cardId);
      if (!card) throw httpError(404, 'Marquee card not found in draft.');

      const previousPlayerId = card.playerId || null;
      const previousFee =
        card.marqueeFee !== null && card.marqueeFee !== undefined
          ? Number(card.marqueeFee)
          : Number(draft.allocationFee);

      let nextPlayerId = previousPlayerId;
      let nextPlayerRow: any = card.player || null;

      if (params.playerId !== undefined && params.playerId !== previousPlayerId) {
        if (params.playerId === null) {
          nextPlayerId = null;
          nextPlayerRow = null;
        } else {
          const candidate = await tx.player.findUnique({
            where: { id: params.playerId },
            include: { purchases: { where: { isReversed: false }, select: { id: true, acquisitionType: true } } }
          });
          if (!candidate || candidate.tournamentId !== draft.tournamentId) {
            throw httpError(400, 'Selected player does not belong to this tournament category.');
          }
          if (!candidate.isActive) {
            throw httpError(400, `${candidate.fullName} is deactivated.`);
          }
          if (!isPlayerCategoryCompatible(candidate.playerCategory, draft.categoryKey)) {
            throw httpError(400, `${candidate.fullName} is not eligible for ${draft.categoryLabel}.`);
          }
          const dupCard = draft.cards.find((c) => c.id !== card.id && c.playerId === candidate.id);
          if (dupCard) {
            throw httpError(
              409,
              `${candidate.fullName} is already assigned to Mystery Card #${String(dupCard.cardNumber).padStart(2, '0')}.`
            );
          }
          if (draft.directAllocations.some((d) => d.playerId === candidate.id)) {
            throw httpError(409, `${candidate.fullName} is already directly allocated.`);
          }
          if (candidate.purchases.length > 0) {
            throw httpError(
              409,
              `${candidate.fullName} already has an active purchase transaction in this tournament.`
            );
          }
          nextPlayerId = candidate.id;
          nextPlayerRow = candidate;
          await tx.player.update({
            where: { id: candidate.id },
            data: { isMarquee: true, updatedById: params.actorId }
          });
        }
      }

      const nextFee =
        params.marqueeFee !== undefined
          ? params.marqueeFee
          : nextPlayerRow?.marqueePrice !== null && nextPlayerRow?.marqueePrice !== undefined && params.playerId !== undefined
            ? Number(nextPlayerRow.marqueePrice)
            : previousFee;

      if (!Number.isInteger(nextFee) || nextFee < 0) {
        throw httpError(400, 'Configured marquee price must be a non-negative integer.');
      }

      await tx.marqueeDraftCard.update({
        where: { id: card.id },
        data: {
          playerId: nextPlayerId,
          marqueeFee: BigInt(nextFee)
        }
      });

      if (nextPlayerId && params.marqueeFee !== undefined) {
        await tx.player.update({
          where: { id: nextPlayerId },
          data: { marqueePrice: BigInt(nextFee), isMarquee: true, updatedById: params.actorId }
        });
      }

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'ADMIN_MARQUEE_CARD_UPDATED',
          reason: cleanReason || 'Admin updated marquee card player/price',
          details: {
            categoryKey: draft.categoryKey,
            cardId: card.id,
            cardNumber: card.cardNumber,
            previousFee,
            newFee: nextFee,
            playerChanged: previousPlayerId !== nextPlayerId
          }
        }
      });

      return {
        draftId: draft.id,
        cardId: card.id,
        cardNumber: card.cardNumber,
        playerId: nextPlayerId,
        marqueeFee: nextFee,
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(res.tournamentId, res.categoryKey);
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(res.tournamentId, res.categoryKey),
      SOCKET_EVENTS.MARQUEE_PLAYER_ALLOCATED,
      {
        draftId: res.draftId,
        tournamentId: res.tournamentId,
        categoryKey: res.categoryKey,
        cardId: res.cardId,
        cardNumber: res.cardNumber,
        playerId: res.playerId,
        marqueeFee: res.marqueeFee,
        selectionMode: publicSnap?.selectionMode || 'HIDDEN_CARDS'
      }
    );
    return MarqueeDraftService.getAdminCardPlayers(res.tournamentId, res.categoryKey);
  }

  /**
   * PUBLIC STATUS: Lightweight check that returns HTTP 200 without throwing 403/400
   * when public visibility is disabled or a category draft is not configured yet.
   */
  static async getPublicAvailability(
    tournamentIdOrSlug: string,
    requestedCategory?: string | null
  ) {
    try {
      const ctx = await resolveMarqueeContext(tournamentIdOrSlug, requestedCategory);
      const targetTournamentId = ctx.activeCategory.targetTournamentId;
      const categoryKey = ctx.activeCategory.categoryKey;
      const [draft, teamCount, tournamentMeta] = await Promise.all([
        prisma.marqueeDraft.findUnique({
          where: {
            tournamentId_categoryKey: {
              tournamentId: targetTournamentId,
              categoryKey
            }
          },
          select: {
            id: true,
            status: true,
            isPublicVisible: true
          }
        }),
        prisma.team.count({ where: { tournamentId: targetTournamentId } }),
        prisma.tournament.findUnique({
          where: { id: targetTournamentId },
          select: {
            status: true,
            scheduledAt: true,
            auctions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { id: true, status: true, isPaused: true }
            }
          }
        })
      ]);

      const primaryAuction = tournamentMeta?.auctions?.[0];
      const lifecyclePhase = resolveUnifiedLifecyclePhase({
        tournamentStatus: tournamentMeta?.status,
        auctionStatus: primaryAuction?.status,
        isAuctionPaused: primaryAuction?.isPaused,
        marqueeStatus: draft?.status
      });

      return {
        isPublicVisible: draft ? Boolean(draft.isPublicVisible) : teamCount >= 2,
        status: draft?.status || 'NOT_CONFIGURED',
        lifecyclePhase,
        scheduledAt: tournamentMeta?.scheduledAt ? tournamentMeta.scheduledAt.toISOString() : null,
        categoryKey,
        categoryLabel: ctx.activeCategory.categoryLabel,
        targetTournamentId,
        categories: ctx.categories
      };
    } catch (err: any) {
      if (err?.statusCode === 404) throw err;
      return {
        isPublicVisible: false,
        status: 'NOT_CONFIGURED',
        categoryKey: requestedCategory ? String(requestedCategory).toUpperCase() : 'MEN',
        categoryLabel: requestedCategory ? String(requestedCategory) : 'MEN',
        targetTournamentId: tournamentIdOrSlug
      };
    }
  }

  /**
   * OWNER / SPECTATOR STATE: Strictly excludes private player mappings before reveal.
   */
  static async getOwnerOrPublicState(
    tournamentIdOrSlug: string,
    requestedCategory: string | null | undefined,
    viewer: { role: 'OWNER' | 'SPECTATOR'; userId?: string }
  ) {
    const ctx = await resolveMarqueeContext(tournamentIdOrSlug, requestedCategory);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;

    const draftSnap = await MarqueeDraftService.buildSnapshot(
      targetTournamentId,
      categoryKey,
      viewer.role
    );

    if (viewer.role === 'SPECTATOR' && !draftSnap.isPublicVisible) {
      throw httpError(403, 'Public visibility is not enabled for this Marquee Draft.');
    }

    let myTeamIds: string[] = [];
    if (viewer.role === 'OWNER' && viewer.userId) {
      const memberships = await prisma.teamMembership.findMany({
        where: {
          userId: viewer.userId,
          status: 'APPROVED',
          team: { tournamentId: targetTournamentId }
        },
        select: { teamId: true }
      });
      myTeamIds = memberships.map((m) => m.teamId);
    }

    const tournamentMeta = await prisma.tournament.findUnique({
      where: { id: targetTournamentId },
      select: {
        currency: true,
        status: true,
        scheduledAt: true,
        auctions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, isPaused: true }
        }
      }
    });

    const primaryAuction = tournamentMeta?.auctions?.[0];
    const lifecyclePhase = resolveUnifiedLifecyclePhase({
      tournamentStatus: tournamentMeta?.status,
      auctionStatus: primaryAuction?.status,
      isAuctionPaused: primaryAuction?.isPaused,
      marqueeStatus: draftSnap.status
    });

    return {
      context: ctx,
      lifecyclePhase,
      scheduledAt: tournamentMeta?.scheduledAt ? tournamentMeta.scheduledAt.toISOString() : null,
      currency: tournamentMeta?.currency || 'INR',
      draft: draftSnap,
      myTeamIds
    };
  }

  /**
   * HOST: Save draft setup & private player-to-card mappings + direct allocations (before lock).
   */
  static async saveConfiguration(params: {
    tournamentId: string;
    categoryKey: string;
    actorId: string;
    selectionMode?: 'HIDDEN_CARDS' | 'DIRECT_ONLY' | 'PENDING_CONFIRMATION';
    requiredTotalFranchises?: number | null;
    participatingTeamIds: string[];
    assignments: Array<{ cardNumber: number; playerId: string | null; marqueeFee?: number | null }>;
    directAllocations?: Array<{
      teamId?: string | null;
      targetTeamName?: string | null;
      playerId: string;
      allocationFee?: number;
      reason?: string | null;
    }>;
    allocationFee?: number;
    cardBackImageUrl?: string | null;
    cardFrontImageUrl?: string | null;
    ceremonyBgImageUrl?: string | null;
    isPublicVisible?: boolean;
  }) {
    const ctx = await resolveMarqueeContext(params.tournamentId, params.categoryKey);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;
    const categoryLabel = ctx.activeCategory.categoryLabel;

    const uniqueTeamIds = Array.from(new Set((params.participatingTeamIds || []).filter(Boolean)));
    if (uniqueTeamIds.length === 1) {
      throw httpError(
        400,
        'At least 2 participating franchises are required for hidden card selection (or leave 0 franchises while configuring pending pools).'
      );
    }

    const fee = Math.max(0, Math.round(Number(params.allocationFee || 0)));
    const directInputs = params.directAllocations || [];
    const directTeamIds = new Set(directInputs.map((d) => d.teamId).filter(Boolean) as string[]);
    for (const tid of uniqueTeamIds) {
      if (directTeamIds.has(tid)) {
        throw httpError(400, 'A direct-allocated franchise cannot also participate in hidden card selection.');
      }
    }

    const allInvolvedTeamIds = Array.from(new Set([...uniqueTeamIds, ...Array.from(directTeamIds)]));

    const [teams, allTournamentTeams, tournamentMeta] = await Promise.all([
      allInvolvedTeamIds.length > 0
        ? prisma.team.findMany({
            where: { id: { in: allInvolvedTeamIds }, tournamentId: targetTournamentId },
            include: {
              purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
            }
          })
        : Promise.resolve([]),
      prisma.team.findMany({
        where: { tournamentId: targetTournamentId },
        include: {
          purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
        }
      }),
      prisma.tournament.findUnique({
        where: { id: targetTournamentId },
        select: {
          settings: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } },
          auctions: {
            take: 1,
            orderBy: { createdAt: 'asc' },
            select: { rules: { select: { minSquadLimit: true, maxSquadLimit: true } } }
          }
        }
      })
    ]);

    if (teams.length !== allInvolvedTeamIds.length) {
      throw httpError(400, 'One or more franchises do not belong to this tournament category.');
    }

    const rawAssignments = params.assignments || [];
    const cardCount =
      uniqueTeamIds.length > 0
        ? uniqueTeamIds.length
        : Math.max(rawAssignments.length, 0);

    const seenCardNumbers = new Set<number>();
    const seenPlayerIds = new Set<string>();
    const normalizedAssignments: Array<{
      cardNumber: number;
      playerId: string | null;
      marqueeFee: number | null;
    }> = [];

    for (const a of rawAssignments) {
      if (!Number.isInteger(a.cardNumber) || a.cardNumber < 1 || a.cardNumber > Math.max(cardCount, 1)) {
        throw httpError(
          400,
          `Invalid card number ${a.cardNumber}. Must be between 1 and ${Math.max(cardCount, 1)}.`
        );
      }
      if (seenCardNumbers.has(a.cardNumber)) {
        throw httpError(400, `Duplicate assignment for Mystery Card #${a.cardNumber}.`);
      }
      seenCardNumbers.add(a.cardNumber);

      const pid = a.playerId ? String(a.playerId).trim() : null;
      if (pid) {
        if (seenPlayerIds.has(pid)) {
          throw httpError(400, 'A player cannot be assigned to multiple mystery cards.');
        }
        seenPlayerIds.add(pid);
      }
      const explicitFee =
        a.marqueeFee !== null && a.marqueeFee !== undefined
          ? Math.max(0, Math.round(Number(a.marqueeFee)))
          : null;
      normalizedAssignments.push({ cardNumber: a.cardNumber, playerId: pid, marqueeFee: explicitFee });
    }

    for (let num = 1; num <= cardCount; num++) {
      if (!seenCardNumbers.has(num)) {
        normalizedAssignments.push({ cardNumber: num, playerId: null, marqueeFee: null });
      }
    }
    normalizedAssignments.sort((a, b) => a.cardNumber - b.cardNumber);

    // Validate direct allocations (excluded from hidden card pool)
    const normalizedDirects: Array<{
      teamId: string | null;
      targetTeamName: string | null;
      playerId: string;
      allocationFee: number;
      reason: string | null;
    }> = [];
    const directPlayerIds = new Set<string>();
    for (const d of directInputs) {
      const pid = String(d.playerId || '').trim();
      if (!pid) throw httpError(400, 'Direct allocation requires a valid playerId.');
      if (seenPlayerIds.has(pid)) {
        throw httpError(400, 'Directly allocated marquee player cannot appear in hidden selection cards.');
      }
      if (directPlayerIds.has(pid)) {
        throw httpError(400, 'Duplicate player in direct allocations.');
      }
      directPlayerIds.add(pid);

      const cleanTargetName = d.targetTeamName ? d.targetTeamName.trim() : null;
      let resolvedTeamId = d.teamId || null;
      if (!resolvedTeamId && cleanTargetName) {
        const matchedTeam = allTournamentTeams.find(
          (tm) => tm.name.trim().toLowerCase() === cleanTargetName.toLowerCase()
        );
        if (matchedTeam) resolvedTeamId = matchedTeam.id;
      }
      if (resolvedTeamId && uniqueTeamIds.includes(resolvedTeamId)) {
        throw httpError(400, 'A direct-allocated franchise cannot also participate in hidden card selection.');
      }

      normalizedDirects.push({
        teamId: resolvedTeamId,
        targetTeamName: cleanTargetName,
        playerId: pid,
        allocationFee: Math.max(0, Math.round(Number(d.allocationFee ?? fee))),
        reason: d.reason ? d.reason.trim() : null
      });
    }

    const assignedPlayerIds = Array.from(new Set([...Array.from(seenPlayerIds), ...Array.from(directPlayerIds)]));
    const maxHiddenFee = normalizedAssignments.reduce(
      (max, a) => Math.max(max, a.marqueeFee ?? fee),
      fee
    );

    const primaryAuction = tournamentMeta?.auctions?.[0];
    for (const t of allTournamentTeams.filter((tm) => allInvolvedTeamIds.includes(tm.id))) {
      const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(t.purchases);
      const { maxSquadSize } = resolveTeamSquadLimits({
        teamMinSquadSize: t.minSquadSize,
        teamMaxSquadSize: t.maxSquadSize,
        auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
        auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
        tournamentMinSquadLimit: tournamentMeta?.settings?.minSquadLimit,
        tournamentMaxSquadLimit: tournamentMeta?.settings?.maxSquadLimit
      });
      if (playersPurchased >= maxSquadSize) {
        throw httpError(400, `Franchise ${t.name} already has a full squad (${playersPurchased}/${maxSquadSize}).`);
      }
      const directItem = normalizedDirects.find((d) => d.teamId === t.id);
      const requiredBalance = directItem ? directItem.allocationFee : maxHiddenFee;
      const availableBalance = Number(t.initialPurse) - amountSpent;
      if (requiredBalance > availableBalance) {
        throw httpError(
          400,
          `Franchise ${t.name} has insufficient available balance (₹${availableBalance.toLocaleString()}) for ₹${requiredBalance.toLocaleString()} marquee price.`
        );
      }
    }

    const playerFeesMap = new Map<string, number>();
    if (assignedPlayerIds.length > 0) {
      const [dbPlayers, conflictingOtherDraftCards, conflictingOtherDirects] = await Promise.all([
        prisma.player.findMany({
          where: { id: { in: assignedPlayerIds }, tournamentId: targetTournamentId, isActive: true },
          include: {
            purchases: { where: { isReversed: false }, select: { id: true } },
            lots: { select: { id: true, status: true } }
          }
        }),
        prisma.marqueeDraftCard.findMany({
          where: {
            playerId: { in: assignedPlayerIds },
            draft: {
              tournamentId: targetTournamentId,
              categoryKey: { not: categoryKey }
            }
          },
          select: { playerId: true, draft: { select: { categoryLabel: true } } }
        }),
        prisma.marqueeDirectAllocation.findMany({
          where: {
            playerId: { in: assignedPlayerIds },
            draft: {
              tournamentId: targetTournamentId,
              categoryKey: { not: categoryKey }
            }
          },
          select: { playerId: true, draft: { select: { categoryLabel: true } } }
        })
      ]);

      const rosterCheck = await resolveApprovedMarqueePool(prisma, {
        tournamentId: targetTournamentId,
        categoryKey,
        excludeAllocated: false
      });

      const playerMap = new Map(dbPlayers.map((p) => [p.id, p]));
      for (const pid of assignedPlayerIds) {
        const p = playerMap.get(pid);
        if (!p) {
          throw httpError(400, 'Assigned player does not belong to this tournament or is inactive.');
        }
        if (rosterCheck.strictRosterEnforced) {
          if (!rosterCheck.allApprovedPlayerIds.has(pid)) {
            throw httpError(
              400,
              `Selected player is not on the approved ${categoryLabel} marquee roster.`
            );
          }
          if (
            seenPlayerIds.has(pid) &&
            rosterCheck.directAllocations.some((d) => d.playerId === pid)
          ) {
            throw httpError(
              400,
              'Directly allocated marquee player cannot be placed in the random hidden card pool.'
            );
          }
        } else if (!isPlayerMarqueeClassified(p)) {
          throw httpError(
            400,
            'Selected player is classified as REGULAR. Only approved MARQUEE players can be assigned.'
          );
        }
        if (p.allocationStatus === 'MARQUEE_ALLOCATED' || p.purchases.length > 0) {
          throw httpError(400, 'A selected marquee player is already allocated or sold.');
        }
        if (p.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          throw httpError(400, 'A selected marquee player is currently active in a live auction lot.');
        }
        if (!isPlayerCategoryCompatible(p.playerCategory, categoryKey)) {
          throw httpError(
            400,
            `A selected player is not eligible for the ${categoryLabel} draft.`
          );
        }
        const matchedSpec =
          rosterCheck.hiddenPoolPlayers.find((e) => e.playerId === p.id) ||
          rosterCheck.directAllocations.find((e) => e.playerId === p.id);
        playerFeesMap.set(
          p.id,
          p.marqueePrice !== null && p.marqueePrice !== undefined
            ? Number(p.marqueePrice)
            : matchedSpec?.marqueePrice ?? fee
        );
      }

      if (conflictingOtherDraftCards.length > 0 || conflictingOtherDirects.length > 0) {
        const conflict = conflictingOtherDraftCards[0] || conflictingOtherDirects[0];
        throw httpError(
          409,
          `A selected player is already assigned in the ${conflict.draft.categoryLabel} draft.`
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      let existing = await tx.marqueeDraft.findUnique({
        where: {
          tournamentId_categoryKey: { tournamentId: targetTournamentId, categoryKey }
        }
      });

      if (existing) {
        await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${existing.id} FOR UPDATE`;
        existing = await tx.marqueeDraft.findUnique({ where: { id: existing.id } });
      }

      if (
        existing &&
        existing.status !== 'NOT_CONFIGURED' &&
        existing.status !== 'CONFIGURATION_IN_PROGRESS'
      ) {
        throw httpError(
          409,
          `Cannot modify configuration while draft status is ${existing.status}.`
        );
      }

      const nextSelectionMode =
        params.selectionMode ||
        existing?.selectionMode ||
        (categoryKey === 'LEGENDS' ? 'PENDING_CONFIRMATION' : 'HIDDEN_CARDS');
      const nextRequiredTotal =
        params.requiredTotalFranchises !== undefined
          ? params.requiredTotalFranchises
          : existing?.requiredTotalFranchises ?? null;

      const draft = existing
        ? await tx.marqueeDraft.update({
            where: { id: existing.id },
            data: {
              categoryLabel,
              status: 'CONFIGURATION_IN_PROGRESS',
              selectionMode: nextSelectionMode,
              requiredTotalFranchises: nextRequiredTotal,
              allocationFee: BigInt(fee),
              cardBackImageUrl: params.cardBackImageUrl ?? existing.cardBackImageUrl,
              cardFrontImageUrl: params.cardFrontImageUrl ?? existing.cardFrontImageUrl,
              ceremonyBgImageUrl: params.ceremonyBgImageUrl ?? existing.ceremonyBgImageUrl,
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : existing.isPublicVisible,
              participatingTeamIds: uniqueTeamIds,
              participatingTeamCount: uniqueTeamIds.length,
              version: { increment: 1 }
            }
          })
        : await tx.marqueeDraft.create({
            data: {
              tournamentId: targetTournamentId,
              categoryKey,
              categoryLabel,
              status: 'CONFIGURATION_IN_PROGRESS',
              selectionMode: nextSelectionMode,
              requiredTotalFranchises: nextRequiredTotal,
              allocationFee: BigInt(fee),
              cardBackImageUrl: params.cardBackImageUrl || null,
              cardFrontImageUrl: params.cardFrontImageUrl || null,
              ceremonyBgImageUrl: params.ceremonyBgImageUrl || null,
              isPublicVisible: Boolean(params.isPublicVisible),
              participatingTeamIds: uniqueTeamIds,
              participatingTeamCount: uniqueTeamIds.length
            }
          });

      await tx.marqueeDraftCard.deleteMany({ where: { draftId: draft.id } });
      if (normalizedAssignments.length > 0) {
        await tx.marqueeDraftCard.createMany({
          data: normalizedAssignments.map((a) => {
            const resolvedCardFee =
              a.marqueeFee !== null
                ? BigInt(a.marqueeFee)
                : a.playerId && playerFeesMap.has(a.playerId)
                  ? BigInt(playerFeesMap.get(a.playerId)!)
                  : null;
            return {
              draftId: draft.id,
              cardNumber: a.cardNumber,
              playerId: a.playerId,
              marqueeFee: resolvedCardFee,
              status: 'AVAILABLE'
            };
          })
        });
      }

      await tx.marqueeDirectAllocation.deleteMany({ where: { draftId: draft.id } });
      if (normalizedDirects.length > 0) {
        await tx.marqueeDirectAllocation.createMany({
          data: normalizedDirects.map((d) => ({
            draftId: draft.id,
            teamId: d.teamId,
            targetTeamName: d.targetTeamName,
            playerId: d.playerId,
            allocationFee: BigInt(d.allocationFee),
            allocatedById: params.actorId,
            reason: d.reason
          }))
        });
      }

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'CONFIGURATION_SAVED',
          details: {
            categoryKey,
            selectionMode: nextSelectionMode,
            requiredTotalFranchises: nextRequiredTotal,
            participatingTeamCount: uniqueTeamIds.length,
            directAllocationsCount: normalizedDirects.length,
            assignedCardsCount: seenPlayerIds.size,
            allocationFee: fee,
            isPublicVisible: draft.isPublicVisible
          }
        }
      });

      return draft;
    });

    await MarqueeDraftService.broadcastPublicState(targetTournamentId, categoryKey);
    return MarqueeDraftService.getHostWorkspace(params.tournamentId, categoryKey);
  }

  /**
   * HOST: Blind Server-Side Auto-Fill Allocation.
   * 1. Fetches ONLY approved eligible marquee player IDs for the category.
   * 2. Fetches participating franchise IDs (excluding direct allocations such as GCC Legends).
   * 3. Validates exact 1-to-1 count parity between eligible players and unassigned participating franchises.
   * 4. Performs cryptographically secure Fisher-Yates shuffle on backend.
   * 5. Persists complete masked card-to-franchise mapping inside row-locked transaction.
   * 6. Returns strictly sanitized host workspace (NEVER returns player IDs, names, or shuffled order).
   * Idempotent: repeated calls do NOT silently reshuffle completed allocations.
   */
  static async blindAutoFillDraft(params: {
    tournamentId: string;
    categoryKey?: string | null;
    actorId: string;
    allocationFee?: number;
    isPublicVisible?: boolean;
  }) {
    const ctx = await resolveMarqueeContext(params.tournamentId, params.categoryKey);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;
    const categoryLabel = ctx.activeCategory.categoryLabel;
    const defaultFee = Math.max(0, Math.round(Number(params.allocationFee || 0)));

    const txResult = await prisma.$transaction(async (tx) => {
      // Serialize concurrent Auto-Fill calls on the category tournament row
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${targetTournamentId} FOR UPDATE`;

      let existing = await tx.marqueeDraft.findUnique({
        where: {
          tournamentId_categoryKey: { tournamentId: targetTournamentId, categoryKey }
        },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          directAllocations: true
        }
      });

      if (existing) {
        await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${existing.id} FOR UPDATE`;
        existing = await tx.marqueeDraft.findUnique({
          where: { id: existing.id },
          include: {
            cards: { orderBy: { cardNumber: 'asc' } },
            directAllocations: true
          }
        });
      }

      // Guard: Never silently reshuffle an already allocated/completed draft
      const alreadyAllCardsAssigned =
        Boolean(existing) &&
        existing!.cards.length > 0 &&
        existing!.cards.every((c) => Boolean(c.playerId) && Boolean(c.selectedByTeamId));

      if (
        existing &&
        (existing.status === 'READY_FOR_REVEAL' ||
          existing.status === 'REVEAL_IN_PROGRESS' ||
          existing.status === 'REVEALED' ||
          existing.status === 'COMPLETED' ||
          alreadyAllCardsAssigned)
      ) {
        return {
          alreadyCompleted: true,
          reshuffled: false,
          tournamentId: targetTournamentId,
          categoryKey,
          draftId: existing.id
        };
      }

      const [allTeams, tournamentMeta, rosterPool, existingRetentions] = await Promise.all([
        tx.team.findMany({
          where: { tournamentId: targetTournamentId },
          include: {
            purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
          },
          orderBy: { name: 'asc' }
        }),
        tx.tournament.findUnique({
          where: { id: targetTournamentId },
          select: {
            settings: { select: { minSquadLimit: true, maxSquadLimit: true } },
            auctions: {
              take: 1,
              orderBy: { createdAt: 'asc' },
              select: { rules: { select: { minSquadLimit: true, maxSquadLimit: true } } }
            }
          }
        }),
        resolveApprovedMarqueePool(tx, {
          tournamentId: targetTournamentId,
          categoryKey,
          existingDraftId: existing?.id ?? null,
          excludeAllocated: true
        }),
        (tx as any).retainedPlayer?.findMany
          ? (tx as any).retainedPlayer.findMany({
              where: { tournamentId: targetTournamentId },
              select: { teamId: true, playerId: true, retentionPrice: true }
            })
          : Promise.resolve([])
      ]);

      // Resolve direct allocations from both roster spec (e.g. Ankur -> GCC Legends) and existing draft
      const directTeamIds = new Set<string>();
      const directPlayerIds = new Set<string>();
      const normalizedDirects: Array<{
        teamId: string | null;
        targetTeamName: string | null;
        playerId: string;
        allocationFee: number;
        reason: string | null;
      }> = [];

      for (const specDirect of rosterPool.directAllocations) {
        const matchedTeam = specDirect.directTargetTeamName
          ? allTeams.find(
              (tm) => tm.name.trim().toLowerCase() === specDirect.directTargetTeamName!.trim().toLowerCase()
            ) || null
          : null;
        if (!matchedTeam) {
          throw httpError(
            400,
            `Direct allocation franchise "${specDirect.directTargetTeamName || 'GCC Legends'}" was not found in ${categoryLabel}.`
          );
        }
        directTeamIds.add(matchedTeam.id);
        directPlayerIds.add(specDirect.playerId);
        normalizedDirects.push({
          teamId: matchedTeam.id,
          targetTeamName: matchedTeam.name,
          playerId: specDirect.playerId,
          allocationFee: specDirect.marqueePrice,
          reason: `Confirmed ${matchedTeam.name} direct marquee allocation`
        });
      }

      for (const existingDirect of existing?.directAllocations || []) {
        if (directPlayerIds.has(existingDirect.playerId)) continue;
        let resolvedTeamId = existingDirect.teamId;
        if (!resolvedTeamId && existingDirect.targetTeamName) {
          const found = allTeams.find(
            (tm) => tm.name.trim().toLowerCase() === existingDirect.targetTeamName!.trim().toLowerCase()
          );
          if (found) resolvedTeamId = found.id;
        }
        if (resolvedTeamId) directTeamIds.add(resolvedTeamId);
        directPlayerIds.add(existingDirect.playerId);
        normalizedDirects.push({
          teamId: resolvedTeamId || null,
          targetTeamName: existingDirect.targetTeamName || null,
          playerId: existingDirect.playerId,
          allocationFee: Number(existingDirect.allocationFee),
          reason: existingDirect.reason || null
        });
      }

      const participatingTeams = allTeams.filter((t) => !directTeamIds.has(t.id));
      if (participatingTeams.length < 2) {
        throw httpError(
          400,
          `At least 2 participating franchises are required for ${categoryLabel} marquee allocation.`
        );
      }

      // Exclude already-assigned cards (both player AND franchise committed) before Auto-Fill
      const existingCards = existing?.cards || [];
      const preservedCards = existingCards.filter(
        (c) => Boolean(c.playerId) && Boolean(c.selectedByTeamId)
      );
      const alreadyAssignedPlayerIds = new Set<string>(
        preservedCards.map((c) => c.playerId).filter(Boolean) as string[]
      );
      const alreadyAssignedTeamIds = new Set<string>(
        preservedCards.map((c) => c.selectedByTeamId).filter(Boolean) as string[]
      );

      const eligiblePlayers = rosterPool.hiddenPoolPlayers.filter(
        (p) => !directPlayerIds.has(p.playerId) && !alreadyAssignedPlayerIds.has(p.playerId)
      );
      const unassignedTeams = participatingTeams.filter((t) => !alreadyAssignedTeamIds.has(t.id));

      if (eligiblePlayers.length !== unassignedTeams.length) {
        throw httpError(
          400,
          `${categoryLabel} marquee pool mismatch: ${eligiblePlayers.length} approved eligible players for ${unassignedTeams.length} unassigned participating franchises.`
        );
      }

      // Verify squad limits & purse capacity on involved teams without modifying purse balances
      const primaryAuction = tournamentMeta?.auctions?.[0];
      const maxEligibleFee = eligiblePlayers.reduce(
        (mx, p) => Math.max(mx, p.marqueePrice || defaultFee),
        defaultFee
      );
      const retentionsByTeam = new Map<string, any[]>();
      const retainedPlayerSet = new Map<string, string>();
      for (const r of existingRetentions as any[]) {
        retainedPlayerSet.set(r.playerId, r.teamId);
        const list = retentionsByTeam.get(r.teamId) || [];
        list.push(r);
        retentionsByTeam.set(r.teamId, list);
      }

      for (const team of allTeams) {
        const teamRetentions = retentionsByTeam.get(team.id) || [];
        const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(
          team.purchases,
          teamRetentions
        );
        const directItem = normalizedDirects.find((d) => d.teamId === team.id);
        const isDirectAlreadyRetained =
          Boolean(directItem) && retainedPlayerSet.get(directItem!.playerId) === team.id;

        if (!isDirectAlreadyRetained) {
          const { maxSquadSize } = resolveTeamSquadLimits({
            teamMinSquadSize: team.minSquadSize,
            teamMaxSquadSize: team.maxSquadSize,
            auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
            auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
            tournamentMinSquadLimit: tournamentMeta?.settings?.minSquadLimit,
            tournamentMaxSquadLimit: tournamentMeta?.settings?.maxSquadLimit
          });
          if (playersPurchased >= maxSquadSize) {
            throw httpError(
              400,
              `Franchise ${team.name} already has a full squad (${playersPurchased}/${maxSquadSize}).`
            );
          }
          const requiredPurse = directItem ? directItem.allocationFee : maxEligibleFee;
          const availableBalance = Number(team.initialPurse) - amountSpent;
          if (requiredPurse > availableBalance) {
            throw httpError(
              400,
              `Franchise ${team.name} has insufficient balance (₹${availableBalance.toLocaleString()}) for ₹${requiredPurse.toLocaleString()} marquee allocation.`
            );
          }
        }
      }

      // Cryptographically secure Fisher-Yates random shuffle on backend (never exposed pre-reveal)
      const shuffledPlayers = fisherYatesShuffle(eligiblePlayers);
      const shuffledTeams = fisherYatesShuffle(unassignedTeams);
      const now = new Date();
      const participatingTeamIds = participatingTeams.map((t) => t.id);
      const totalFranchisesRequired = participatingTeams.length + normalizedDirects.length;

      const draft = existing
        ? await tx.marqueeDraft.update({
            where: { id: existing.id },
            data: {
              categoryLabel,
              status: 'READY_FOR_REVEAL',
              selectionMode: 'HIDDEN_CARDS',
              requiredTotalFranchises: totalFranchisesRequired,
              allocationFee: BigInt(defaultFee),
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : true,
              participatingTeamIds,
              participatingTeamCount: participatingTeamIds.length,
              currentTurnPosition: null,
              currentTurnTeamId: null,
              configLockedAt: existing.configLockedAt || now,
              configLockedById: existing.configLockedById || params.actorId,
              orderDrawnAt: existing.orderDrawnAt || now,
              orderDrawnById: existing.orderDrawnById || params.actorId,
              selectionStartedAt: existing.selectionStartedAt || now,
              version: { increment: 1 }
            }
          })
        : await tx.marqueeDraft.create({
            data: {
              tournamentId: targetTournamentId,
              categoryKey,
              categoryLabel,
              status: 'READY_FOR_REVEAL',
              selectionMode: 'HIDDEN_CARDS',
              requiredTotalFranchises: totalFranchisesRequired,
              allocationFee: BigInt(defaultFee),
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : true,
              participatingTeamIds,
              participatingTeamCount: participatingTeamIds.length,
              configLockedAt: now,
              configLockedById: params.actorId,
              orderDrawnAt: now,
              orderDrawnById: params.actorId,
              selectionStartedAt: now
            }
          });

      // Sync direct allocations (e.g. Ankur Rajendra Gala -> GCC Legends)
      await tx.marqueeDirectAllocation.deleteMany({ where: { draftId: draft.id } });
      if (normalizedDirects.length > 0) {
        await tx.marqueeDirectAllocation.createMany({
          data: normalizedDirects.map((d) => ({
            draftId: draft.id,
            teamId: d.teamId,
            targetTeamName: d.targetTeamName,
            playerId: d.playerId,
            allocationFee: BigInt(d.allocationFee),
            allocatedById: params.actorId,
            reason: d.reason
          }))
        });
      }

      // Build complete hidden cards & selection order atomically
      const usedNumbers = new Set(preservedCards.map((c) => c.cardNumber));
      const availableNumbers: number[] = [];
      for (let num = 1; num <= participatingTeams.length; num++) {
        if (!usedNumbers.has(num)) availableNumbers.push(num);
      }

      // Recreate only incomplete/empty card slots cleanly so preserved card mappings stay untouched
      await tx.marqueeDraftCard.deleteMany({
        where: {
          draftId: draft.id,
          ...(preservedCards.length > 0
            ? { id: { notIn: preservedCards.map((c) => c.id) } }
            : {})
        }
      });

      const newCardsData = shuffledPlayers.map((playerEntry, idx) => {
        const teamEntry = shuffledTeams[idx];
        const cardNumber = availableNumbers[idx];
        const resolvedFee =
          playerEntry.marqueePrice > 0 ? playerEntry.marqueePrice : defaultFee;
        return {
          draftId: draft.id,
          cardNumber,
          playerId: playerEntry.playerId,
          marqueeFee: BigInt(resolvedFee),
          status: 'SELECTED' as const,
          selectedByTeamId: teamEntry.id,
          selectedByUserId: params.actorId,
          selectionPosition: cardNumber,
          allocationMethod: 'AUTO_FILL',
          allocatedByUserId: params.actorId,
          allocationReason: 'Cryptographic server-side blind auto-fill',
          selectedAt: now
        };
      });

      if (newCardsData.length > 0) {
        await tx.marqueeDraftCard.createMany({ data: newCardsData });
      }

      // Sync completion selection order (never stores playerId or card mapping!)
      await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      const orderedParticipating = fisherYatesShuffle(participatingTeams);
      await tx.marqueeSelectionOrder.createMany({
        data: orderedParticipating.map((tm, idx) => ({
          draftId: draft.id,
          teamId: tm.id,
          position: idx + 1,
          hasSelected: true,
          isSkipped: false,
          selectedAt: now
        }))
      });

      // STRICT PRIVACY: NEVER log playerId, playerName, or card-to-player mappings
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'BLIND_AUTO_FILL_COMPLETED',
          details: {
            categoryKey,
            hiddenAllocatedCount: participatingTeams.length,
            directAllocationsCount: normalizedDirects.length,
            totalFranchises: totalFranchisesRequired
          }
        }
      });

      return {
        alreadyCompleted: false,
        reshuffled: true,
        tournamentId: targetTournamentId,
        categoryKey,
        draftId: draft.id,
        hiddenAllocatedCount: participatingTeams.length,
        directAllocationsCount: normalizedDirects.length
      };
    });

    const hostWorkspace = await MarqueeDraftService.getHostWorkspace(
      params.tournamentId,
      categoryKey
    );

    if (!txResult.alreadyCompleted) {
      const publicSnap = await MarqueeDraftService.broadcastPublicState(
        txResult.tournamentId,
        txResult.categoryKey
      );
      const rooms = MarqueeDraftService.getRooms(txResult.tournamentId, txResult.categoryKey);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_AUTO_FILLED, {
        draftId: publicSnap.id,
        tournamentId: publicSnap.tournamentId,
        categoryKey: publicSnap.categoryKey,
        allocatedCount: publicSnap.allocatedCount,
        totalCards: publicSnap.totalCards,
        status: publicSnap.status
      });
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, {
        draftId: publicSnap.id,
        tournamentId: publicSnap.tournamentId,
        categoryKey: publicSnap.categoryKey
      });
    }

    return {
      alreadyCompleted: txResult.alreadyCompleted,
      reshuffled: txResult.reshuffled,
      ...hostWorkspace
    };
  }

  /**
   * HOST: Initialize sealed mystery cards (#01..#N) with cryptographically shuffled approved players
   * hidden inside the DB and ready for the Host to manually assign franchises per card.
   * Idempotent: preserves existing cards and franchise assignments if already initialized.
   */
  static async prepareBlindCards(params: {
    tournamentId: string;
    categoryKey?: string | null;
    actorId: string;
    allocationFee?: number;
    isPublicVisible?: boolean;
  }) {
    const ctx = await resolveMarqueeContext(params.tournamentId, params.categoryKey);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;
    const categoryLabel = ctx.activeCategory.categoryLabel;
    const defaultFee = Math.max(0, Math.round(Number(params.allocationFee || 0)));

    const txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${targetTournamentId} FOR UPDATE`;

      let existing = await tx.marqueeDraft.findUnique({
        where: {
          tournamentId_categoryKey: { tournamentId: targetTournamentId, categoryKey }
        },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          directAllocations: true
        }
      });

      if (existing) {
        await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${existing.id} FOR UPDATE`;
        existing = await tx.marqueeDraft.findUnique({
          where: { id: existing.id },
          include: {
            cards: { orderBy: { cardNumber: 'asc' } },
            directAllocations: true
          }
        });
      }

      if (existing && existing.cards.length > 0) {
        return {
          alreadyPrepared: true,
          tournamentId: targetTournamentId,
          categoryKey,
          draftId: existing.id
        };
      }

      const [allTeams, rosterPool] = await Promise.all([
        tx.team.findMany({
          where: { tournamentId: targetTournamentId },
          orderBy: { name: 'asc' }
        }),
        resolveApprovedMarqueePool(tx, {
          tournamentId: targetTournamentId,
          categoryKey,
          existingDraftId: existing?.id ?? null,
          excludeAllocated: true
        })
      ]);

      const directTeamIds = new Set<string>();
      const directPlayerIds = new Set<string>();
      const normalizedDirects: Array<{
        teamId: string | null;
        targetTeamName: string | null;
        playerId: string;
        allocationFee: number;
        reason: string | null;
      }> = [];

      for (const specDirect of rosterPool.directAllocations) {
        const matchedTeam = specDirect.directTargetTeamName
          ? allTeams.find(
              (tm) => tm.name.trim().toLowerCase() === specDirect.directTargetTeamName!.trim().toLowerCase()
            ) || null
          : null;
        if (!matchedTeam) {
          throw httpError(
            400,
            `Direct allocation franchise "${specDirect.directTargetTeamName || 'GCC Legends'}" was not found in ${categoryLabel}.`
          );
        }
        directTeamIds.add(matchedTeam.id);
        directPlayerIds.add(specDirect.playerId);
        normalizedDirects.push({
          teamId: matchedTeam.id,
          targetTeamName: matchedTeam.name,
          playerId: specDirect.playerId,
          allocationFee: specDirect.marqueePrice,
          reason: `Confirmed ${matchedTeam.name} direct marquee allocation`
        });
      }

      const participatingTeams = allTeams.filter((t) => !directTeamIds.has(t.id));
      if (participatingTeams.length < 2) {
        throw httpError(
          400,
          `At least 2 participating franchises are required for ${categoryLabel} marquee allocation.`
        );
      }

      const eligiblePlayers = rosterPool.hiddenPoolPlayers.filter(
        (p) => !directPlayerIds.has(p.playerId)
      );
      if (eligiblePlayers.length !== participatingTeams.length) {
        throw httpError(
          400,
          `${categoryLabel} marquee pool mismatch: ${eligiblePlayers.length} approved eligible players for ${participatingTeams.length} participating franchises.`
        );
      }

      const shuffledPlayers = fisherYatesShuffle(eligiblePlayers);
      const participatingTeamIds = participatingTeams.map((t) => t.id);
      const totalFranchisesRequired = participatingTeams.length + normalizedDirects.length;

      const draft = existing
        ? await tx.marqueeDraft.update({
            where: { id: existing.id },
            data: {
              categoryLabel,
              status: 'SELECTION_IN_PROGRESS',
              selectionMode: 'HIDDEN_CARDS',
              requiredTotalFranchises: totalFranchisesRequired,
              allocationFee: BigInt(defaultFee),
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : true,
              participatingTeamIds,
              participatingTeamCount: participatingTeamIds.length,
              currentTurnPosition: null,
              currentTurnTeamId: null,
              version: { increment: 1 }
            }
          })
        : await tx.marqueeDraft.create({
            data: {
              tournamentId: targetTournamentId,
              categoryKey,
              categoryLabel,
              status: 'SELECTION_IN_PROGRESS',
              selectionMode: 'HIDDEN_CARDS',
              requiredTotalFranchises: totalFranchisesRequired,
              allocationFee: BigInt(defaultFee),
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : true,
              participatingTeamIds,
              participatingTeamCount: participatingTeamIds.length
            }
          });

      await tx.marqueeDirectAllocation.deleteMany({ where: { draftId: draft.id } });
      if (normalizedDirects.length > 0) {
        await tx.marqueeDirectAllocation.createMany({
          data: normalizedDirects.map((d) => ({
            draftId: draft.id,
            teamId: d.teamId,
            targetTeamName: d.targetTeamName,
            playerId: d.playerId,
            allocationFee: BigInt(d.allocationFee),
            allocatedById: params.actorId,
            reason: d.reason
          }))
        });
      }

      await tx.marqueeDraftCard.createMany({
        data: shuffledPlayers.map((playerEntry, idx) => ({
          draftId: draft.id,
          cardNumber: idx + 1,
          playerId: playerEntry.playerId,
          marqueeFee: BigInt(playerEntry.marqueePrice > 0 ? playerEntry.marqueePrice : defaultFee),
          status: 'AVAILABLE' as const,
          allocationMethod: 'MANUAL',
          allocatedByUserId: params.actorId,
          allocationReason: 'Sealed card prepared for Host franchise assignment'
        }))
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'BLIND_CARDS_PREPARED',
          details: {
            categoryKey,
            preparedCardsCount: shuffledPlayers.length,
            directAllocationsCount: normalizedDirects.length
          }
        }
      });

      return {
        alreadyPrepared: false,
        tournamentId: targetTournamentId,
        categoryKey,
        draftId: draft.id
      };
    });

    const hostWorkspace = await MarqueeDraftService.getHostWorkspace(
      params.tournamentId,
      categoryKey
    );

    if (!txResult.alreadyPrepared) {
      await MarqueeDraftService.broadcastPublicState(
        txResult.tournamentId,
        txResult.categoryKey
      );
    }

    return {
      alreadyPrepared: txResult.alreadyPrepared,
      ...hostWorkspace
    };
  }

  /**
   * HOST: Manually assign or reassign a franchise to a specific mystery card (pre-reveal / pre-finalization).
   * Strictly seals hidden player identity, enforces 1 card max per participating franchise,
   * rejects silent overwrites unless confirmed, and logs full audit records without player names.
   */
  static async assignFranchiseToCard(params: {
    draftId: string;
    cardId: string;
    teamId: string | null;
    actorId: string;
    confirmReassign?: boolean;
    reason?: string;
  }) {
    const cleanReason = params.reason ? String(params.reason).trim() : '';

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${params.cardId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          tournament: {
            select: {
              id: true,
              settings: { select: { minSquadLimit: true, maxSquadLimit: true } },
              auctions: {
                take: 1,
                orderBy: { createdAt: 'asc' },
                select: { rules: { select: { minSquadLimit: true, maxSquadLimit: true } } }
              }
            }
          },
          cards: { orderBy: { cardNumber: 'asc' } },
          directAllocations: true
        }
      });

      if (!draft) {
        throw httpError(404, 'Marquee draft not found.');
      }

      if (
        draft.status === 'REVEAL_IN_PROGRESS' ||
        draft.status === 'REVEALED' ||
        draft.status === 'COMPLETED' ||
        draft.revealedAt !== null ||
        draft.finalizedAt !== null
      ) {
        throw httpError(
          409,
          'Draft has already been revealed or finalized. Franchise assignments are locked.'
        );
      }

      if (draft.status === 'CONFIGURATION_LOCKED') {
        throw httpError(
          409,
          'Draft configuration is currently locked. Unlock or prepare cards before assigning franchises.'
        );
      }

      const card = draft.cards.find((c) => c.id === params.cardId);
      if (!card) {
        throw httpError(404, 'Mystery marquee card not found in this draft.');
      }

      const allTeams = await tx.team.findMany({
        where: { tournamentId: draft.tournamentId },
        include: {
          purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
        },
        orderBy: { name: 'asc' }
      });
      const teamById = new Map(allTeams.map((t) => [t.id, t]));
      const directTeamIds = new Set(
        draft.directAllocations.map((d) => d.teamId).filter(Boolean) as string[]
      );

      const previousTeam = card.selectedByTeamId ? teamById.get(card.selectedByTeamId) || null : null;

      // No-op idempotency check
      if (card.selectedByTeamId === params.teamId) {
        return {
          changed: false,
          tournamentId: draft.tournamentId,
          categoryKey: draft.categoryKey,
          draftId: draft.id,
          cardNumber: card.cardNumber,
          selectedByTeamId: card.selectedByTeamId,
          selectedCount: draft.cards.filter((c) => Boolean(c.selectedByTeamId)).length,
          totalCards: draft.cards.length,
          status: draft.status
        };
      }

      // Guard against silent overwrite/unassign
      if (card.selectedByTeamId && !params.confirmReassign) {
        throw httpError(
          409,
          `Mystery Card #${String(card.cardNumber).padStart(2, '0')} is already assigned to ${
            previousTeam?.name || 'another franchise'
          }. Confirm reassignment before changing.`
        );
      }

      let nextTeam: any = null;
      if (params.teamId) {
        nextTeam = teamById.get(params.teamId);
        if (!nextTeam) {
          throw httpError(400, 'Selected franchise does not belong to this tournament category.');
        }
        if (directTeamIds.has(nextTeam.id)) {
          throw httpError(
            400,
            `${nextTeam.name} has a confirmed direct marquee allocation and is excluded from mystery cards.`
          );
        }

        // Enforce 1 mystery card max per participating franchise
        const conflictingCard = draft.cards.find(
          (c) => c.id !== card.id && c.selectedByTeamId === nextTeam.id
        );
        if (conflictingCard) {
          throw httpError(
            409,
            `${nextTeam.name} is already assigned to Mystery Card #${String(
              conflictingCard.cardNumber
            ).padStart(2, '0')} (1 card max per franchise).`
          );
        }

        // Validate squad capacity & purse balance
        const primaryAuction = draft.tournament?.auctions?.[0];
        const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(nextTeam.purchases);
        const { maxSquadSize } = resolveTeamSquadLimits({
          teamMinSquadSize: nextTeam.minSquadSize,
          teamMaxSquadSize: nextTeam.maxSquadSize,
          auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
          auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
          tournamentMinSquadLimit: draft.tournament?.settings?.minSquadLimit,
          tournamentMaxSquadLimit: draft.tournament?.settings?.maxSquadLimit
        });
        if (playersPurchased >= maxSquadSize) {
          throw httpError(
            400,
            `${nextTeam.name} already has a full squad (${playersPurchased}/${maxSquadSize}).`
          );
        }
        const cardFee = Number(card.marqueeFee ?? draft.allocationFee ?? 0);
        const availableBalance = Number(nextTeam.initialPurse) - amountSpent;
        if (cardFee > availableBalance) {
          throw httpError(
            400,
            `${nextTeam.name} has insufficient balance (₹${availableBalance.toLocaleString()}) for ₹${cardFee.toLocaleString()} card.`
          );
        }
      }

      const now = new Date();
      await tx.marqueeDraftCard.update({
        where: { id: card.id },
        data: {
          selectedByTeamId: params.teamId,
          status: params.teamId ? 'SELECTED' : 'AVAILABLE',
          selectionPosition: params.teamId ? card.cardNumber : null,
          allocationMethod: 'MANUAL',
          allocatedByUserId: params.teamId ? params.actorId : null,
          allocationReason:
            cleanReason ||
            (params.teamId
              ? previousTeam
                ? 'Host reassigned franchise to mystery card'
                : 'Host assigned franchise to mystery card'
              : 'Host unassigned franchise from mystery card'),
          selectedByUserId: params.teamId ? params.actorId : null,
          selectedAt: params.teamId ? now : null
        }
      });

      const updatedCards = draft.cards.map((c) =>
        c.id === card.id ? { ...c, selectedByTeamId: params.teamId } : c
      );
      const assignedCards = updatedCards.filter((c) => Boolean(c.selectedByTeamId));
      const allAssigned =
        draft.cards.length > 0 && assignedCards.length === draft.cards.length;
      const nextStatus = allAssigned ? 'READY_FOR_REVEAL' : 'SELECTION_IN_PROGRESS';

      const participatingTeams = allTeams.filter((t) => !directTeamIds.has(t.id));
      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: nextStatus,
          participatingTeamIds: participatingTeams.map((t) => t.id),
          participatingTeamCount: participatingTeams.length,
          selectionStartedAt: draft.selectionStartedAt || now,
          version: { increment: 1 }
        }
      });

      // Keep selection order synced purely with card -> team assignment (zero player identity!)
      await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      if (participatingTeams.length > 0) {
        const assignedTeamMap = new Map<string, number>();
        for (const c of updatedCards) {
          if (c.selectedByTeamId) assignedTeamMap.set(c.selectedByTeamId, c.cardNumber);
        }
        const orderedTeams = [
          ...updatedCards
            .filter((c) => Boolean(c.selectedByTeamId))
            .map((c) => teamById.get(c.selectedByTeamId!))
            .filter(Boolean),
          ...participatingTeams.filter((t) => !assignedTeamMap.has(t.id))
        ];
        await tx.marqueeSelectionOrder.createMany({
          data: orderedTeams.map((tm: any, idx: number) => ({
            draftId: draft.id,
            teamId: tm.id,
            position: idx + 1,
            hasSelected: assignedTeamMap.has(tm.id),
            isSkipped: false,
            selectedAt: assignedTeamMap.has(tm.id) ? now : null
          }))
        });
      }

      const auditAction = !params.teamId
        ? 'HOST_FRANCHISE_UNASSIGNED'
        : previousTeam
          ? 'HOST_FRANCHISE_REASSIGNED'
          : 'HOST_FRANCHISE_ASSIGNED';

      // STRICT PRIVACY: NEVER log playerId or playerName in assignment audit logs
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: auditAction,
          reason: cleanReason || null,
          details: {
            categoryKey: draft.categoryKey,
            cardId: card.id,
            cardNumber: card.cardNumber,
            previousTeamId: previousTeam?.id || null,
            previousTeamName: previousTeam?.name || null,
            newTeamId: nextTeam?.id || null,
            newTeamName: nextTeam?.name || null,
            assignedCount: assignedCards.length,
            totalCards: draft.cards.length
          }
        }
      });

      return {
        changed: true,
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        draftId: draft.id,
        cardNumber: card.cardNumber,
        selectedByTeamId: params.teamId,
        selectedCount: assignedCards.length,
        totalCards: draft.cards.length,
        status: nextStatus
      };
    });

    const hostWorkspace = await MarqueeDraftService.getHostWorkspace(
      result.tournamentId,
      result.categoryKey
    );

    if (result.changed) {
      const publicSnap = await MarqueeDraftService.broadcastPublicState(
        result.tournamentId,
        result.categoryKey
      );
      const rooms = MarqueeDraftService.getRooms(result.tournamentId, result.categoryKey);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_CARD_SELECTED, {
        draftId: result.draftId,
        tournamentId: result.tournamentId,
        categoryKey: result.categoryKey,
        cardId: params.cardId,
        cardNumber: result.cardNumber,
        selectedByTeamId: result.selectedByTeamId,
        selectedCount: result.selectedCount,
        totalCards: result.totalCards,
        status: publicSnap.status
      });
      if (result.status === 'READY_FOR_REVEAL') {
        MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, {
          draftId: result.draftId,
          tournamentId: result.tournamentId,
          categoryKey: result.categoryKey
        });
      }
    }

    return hostWorkspace;
  }

  /**
   * HOST: Explicit confirmed reset of blind card allocations (pre-reveal only; post-finalization requires audited correction).
   */
  static async resetBlindDraft(params: {
    draftId: string;
    actorId: string;
    reason: string;
    confirmOverride: boolean;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (!params.confirmOverride) {
      throw httpError(400, 'Explicit host confirmation is required to reset allocations.');
    }
    if (cleanReason.length < 5) {
      throw httpError(400, 'An audit reason (minimum 5 characters) is required to reset allocations.');
    }

    const res = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: { cards: true }
      });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.status === 'COMPLETED' || draft.finalizedAt !== null) {
        throw httpError(
          409,
          'Draft allocations are already finalized. Use audited allocation correction after confirmation.'
        );
      }
      if (draft.status === 'REVEAL_IN_PROGRESS' || draft.status === 'REVEALED') {
        throw httpError(
          409,
          'Grand Reveal has already published these allocations. Finalize and use audited correction if a swap is required.'
        );
      }

      const clearedCount = draft.cards.filter((c) => Boolean(c.playerId) || c.status !== 'AVAILABLE').length;
      await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      await tx.marqueeDraftCard.deleteMany({ where: { draftId: draft.id } });

      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'CONFIGURATION_IN_PROGRESS',
          currentTurnPosition: null,
          currentTurnTeamId: null,
          configLockedAt: null,
          configLockedById: null,
          orderDrawnAt: null,
          orderDrawnById: null,
          selectionStartedAt: null,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'BLIND_ALLOCATION_RESET',
          reason: cleanReason,
          details: {
            categoryKey: draft.categoryKey,
            previousStatus: draft.status,
            clearedCardsCount: clearedCount
          }
        }
      });

      return updated;
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(res.tournamentId, res.categoryKey);
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(res.tournamentId, res.categoryKey),
      SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED,
      { type: 'BLIND_ALLOCATION_RESET', draft: publicSnap }
    );

    return MarqueeDraftService.getHostWorkspace(res.tournamentId, res.categoryKey);
  }

  /**
   * HOST: Confirm allocation rules (required before locking/executing LEGENDS).
   */
  static async confirmSelectionMode(params: {
    draftId: string;
    actorId: string;
    selectionMode: 'HIDDEN_CARDS' | 'DIRECT_ONLY';
    reason: string;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw httpError(400, 'An audit reason (min 5 characters) is required.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({ where: { id: params.draftId } });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (
        draft.status === 'COMPLETED' ||
        draft.finalizedAt !== null ||
        draft.status === 'REVEAL_IN_PROGRESS'
      ) {
        throw httpError(409, `Cannot change selection mode after reveal in progress or finalization (${draft.status}).`);
      }

      const next = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          selectionMode: params.selectionMode,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'SELECTION_MODE_CONFIRMED',
          reason: cleanReason,
          details: {
            previousMode: draft.selectionMode,
            selectionMode: params.selectionMode
          }
        }
      });

      return next;
    });

    return MarqueeDraftService.broadcastPublicState(updated.tournamentId, updated.categoryKey);
  }

  /**
   * HOST: Validate & lock draft configuration so random order can be drawn.
   */
  static async lockConfiguration(params: { draftId: string; actorId: string }) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: {
            include: {
              player: {
                include: {
                  purchases: { where: { isReversed: false }, select: { id: true, teamId: true } },
                  lots: { select: { id: true, status: true } }
                }
              }
            },
            orderBy: { cardNumber: 'asc' }
          },
          directAllocations: {
            include: {
              team: true,
              player: {
                include: {
                  purchases: { where: { isReversed: false }, select: { id: true, teamId: true } },
                  lots: { select: { id: true, status: true } }
                }
              }
            }
          },
          selectionOrders: {
            select: { id: true, hasSelected: true, isSkipped: true }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.status !== 'CONFIGURATION_IN_PROGRESS') {
        throw httpError(409, `Cannot lock configuration from status ${draft.status}.`);
      }
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(
          409,
          `${draft.categoryLabel} selection rules are pending administrator confirmation and cannot be locked yet.`
        );
      }

      const teamIds = Array.isArray(draft.participatingTeamIds)
        ? (draft.participatingTeamIds as string[])
        : [];
      if (teamIds.length < 2) {
        throw httpError(400, 'At least 2 participating franchises are required before locking.');
      }

      // Auto-link any pending direct allocation matching an exact franchise name in this tournament
      const tournamentTeams = await tx.team.findMany({
        where: { tournamentId: draft.tournamentId },
        include: { purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } } }
      });

      for (const direct of draft.directAllocations) {
        let linkedTeamId = direct.teamId;
        if (!linkedTeamId && direct.targetTeamName) {
          const found = tournamentTeams.find(
            (tm) => tm.name.trim().toLowerCase() === direct.targetTeamName!.trim().toLowerCase()
          );
          if (found) {
            linkedTeamId = found.id;
            await tx.marqueeDirectAllocation.update({
              where: { id: direct.id },
              data: { teamId: found.id }
            });
          }
        }
        if (!linkedTeamId) {
          throw httpError(
            400,
            `Direct allocation for ${direct.player.fullName} -> "${direct.targetTeamName || 'Unassigned Franchise'}" is pending franchise creation/linkage.`
          );
        }
        if (teamIds.includes(linkedTeamId)) {
          throw httpError(400, 'Direct allocation franchise cannot participate in hidden card selection.');
        }
        const alreadyAllottedSameTeam =
          direct.player.purchases.length > 0 &&
          direct.player.purchases.every((p: any) => !p.teamId || p.teamId === linkedTeamId);
        if (
          !direct.player.isActive ||
          ((direct.player.allocationStatus === 'MARQUEE_ALLOCATED' || direct.player.purchases.length > 0) &&
            !alreadyAllottedSameTeam)
        ) {
          throw httpError(400, `Direct-allocated player ${direct.player.fullName} is no longer eligible.`);
        }
      }

      const totalConfiguredFranchises = teamIds.length + draft.directAllocations.length;
      if (
        draft.requiredTotalFranchises !== null &&
        draft.requiredTotalFranchises !== undefined &&
        totalConfiguredFranchises !== draft.requiredTotalFranchises
      ) {
        throw httpError(
          400,
          `${draft.categoryLabel} requires exactly ${draft.requiredTotalFranchises} total franchises (${draft.directAllocations.length} direct + ${draft.requiredTotalFranchises - draft.directAllocations.length} participating), got ${totalConfiguredFranchises}.`
        );
      }

      if (draft.cards.length !== teamIds.length) {
        throw httpError(
          400,
          `Mystery card count (${draft.cards.length}) must match participating franchises (${teamIds.length}).`
        );
      }

      const unassigned = draft.cards.filter((c) => !c.playerId || !c.player);
      if (unassigned.length > 0) {
        throw httpError(
          400,
          `All mystery cards must have an assigned player before locking (missing Card #${unassigned[0].cardNumber}).`
        );
      }

      const lockRosterCheck = await resolveApprovedMarqueePool(tx, {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        existingDraftId: draft.id,
        excludeAllocated: false
      });

      const seenPlayers = new Set<string>(draft.directAllocations.map((d) => d.playerId));
      for (const c of draft.cards) {
        const p = c.player!;
        if (seenPlayers.has(p.id)) {
          throw httpError(400, 'A player cannot appear in both direct allocations and mystery cards.');
        }
        seenPlayers.add(p.id);
        if (!p.isActive || p.allocationStatus === 'MARQUEE_ALLOCATED' || p.purchases.length > 0) {
          throw httpError(400, 'An assigned marquee player is no longer eligible.');
        }
        if (p.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          throw httpError(400, 'An assigned marquee player is currently active in a live auction lot.');
        }
        if (!isPlayerCategoryCompatible(p.playerCategory, draft.categoryKey)) {
          throw httpError(400, `An assigned player does not match category ${draft.categoryLabel}.`);
        }
        if (lockRosterCheck.strictRosterEnforced) {
          if (!lockRosterCheck.allApprovedPlayerIds.has(p.id)) {
            throw httpError(400, `Selected player is not on the approved ${draft.categoryLabel} marquee roster.`);
          }
        } else if (!isPlayerMarqueeClassified(p)) {
          throw httpError(
            400,
            'Selected player is classified as REGULAR. Only MARQUEE players can be assigned to mystery cards.'
          );
        }
      }

      const now = new Date();
      // Remove any pre-draw placeholder order rows when locking for the first time
      // (never delete an officially drawn order or one with active selections).
      const hasAnySelectedCard = draft.cards.some(
        (c) => c.status !== 'AVAILABLE' || Boolean(c.selectedByTeamId)
      );
      if (
        !draft.orderDrawnAt &&
        !hasAnySelectedCard &&
        draft.selectionOrders.length > 0 &&
        draft.selectionOrders.every((o) => !o.hasSelected && !o.isSkipped)
      ) {
        await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      }

      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'CONFIGURATION_LOCKED',
          configLockedAt: now,
          configLockedById: params.actorId,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'CONFIGURATION_LOCKED',
          details: {
            categoryKey: draft.categoryKey,
            totalFranchises: totalConfiguredFranchises,
            participatingFranchises: teamIds.length,
            directAllocations: draft.directAllocations.length,
            totalCards: draft.cards.length,
            allocationFee: Number(draft.allocationFee)
          }
        }
      });

      return updated;
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      result.tournamentId,
      result.categoryKey
    );
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(result.tournamentId, result.categoryKey),
      SOCKET_EVENTS.MARQUEE_CONFIG_LOCKED,
      publicSnap
    );

    return publicSnap;
  }

  /**
   * HOST: Unlock configuration (strictly allowed only BEFORE selection order is drawn).
   */
  static async unlockConfiguration(params: { draftId: string; actorId: string }) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({ where: { id: params.draftId } });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.status !== 'CONFIGURATION_LOCKED') {
        throw httpError(409, 'Configuration can only be unlocked before the random selection order is drawn.');
      }

      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'CONFIGURATION_IN_PROGRESS',
          configLockedAt: null,
          configLockedById: null,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'CONFIGURATION_UNLOCKED',
          details: { categoryKey: draft.categoryKey }
        }
      });

      return updated;
    });

    return MarqueeDraftService.broadcastPublicState(result.tournamentId, result.categoryKey);
  }

  /**
   * HOST: Cryptographically secure Fisher-Yates random selection order draw.
   * Row-locked & idempotent against simultaneous draw requests.
   */
  static async drawRandomOrder(params: { draftId: string; actorId: string }) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          selectionOrders: true,
          cards: {
            select: { id: true, status: true, selectedByTeamId: true }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }

      const hasAnySelectedCard = draft.cards.some(
        (c) => c.status !== 'AVAILABLE' || Boolean(c.selectedByTeamId)
      );
      const canDrawFromPreparedSelectionStage =
        draft.status === 'SELECTION_IN_PROGRESS' &&
        !draft.orderDrawnAt &&
        draft.selectionOrders.length === 0 &&
        !draft.currentTurnTeamId &&
        !hasAnySelectedCard;

      if (draft.status !== 'CONFIGURATION_LOCKED' && !canDrawFromPreparedSelectionStage) {
        if (
          draft.status === 'ORDER_DRAWN' ||
          draft.status === 'SELECTION_IN_PROGRESS' ||
          draft.status === 'READY_FOR_REVEAL' ||
          draft.status === 'REVEAL_IN_PROGRESS' ||
          draft.status === 'REVEALED' ||
          draft.status === 'COMPLETED'
        ) {
          throw httpError(409, 'Selection order has already been generated and persisted.');
        }
        throw httpError(400, 'Draft configuration must be saved and locked before drawing random order.');
      }
      if (draft.orderDrawnAt) {
        throw httpError(409, 'Selection order has already been generated and persisted.');
      }

      const teamIds = Array.isArray(draft.participatingTeamIds)
        ? (draft.participatingTeamIds as string[])
        : [];
      if (teamIds.length < 2) {
        throw httpError(400, 'Insufficient participating franchises to generate order.');
      }

      const validTeams = await tx.team.findMany({
        where: { id: { in: teamIds }, tournamentId: draft.tournamentId },
        select: { id: true, name: true }
      });
      if (validTeams.length !== teamIds.length) {
        throw httpError(400, 'One or more participating franchises no longer exist.');
      }

      // Cryptographically secure Fisher-Yates shuffle
      const shuffledTeamIds = fisherYatesShuffle(teamIds);
      const now = new Date();

      await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      await tx.marqueeSelectionOrder.createMany({
        data: shuffledTeamIds.map((teamId, idx) => ({
          draftId: draft.id,
          teamId,
          position: idx + 1,
          hasSelected: false,
          isSkipped: false
        }))
      });

      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'ORDER_DRAWN',
          configLockedAt: draft.configLockedAt || now,
          configLockedById: draft.configLockedById || params.actorId,
          currentTurnPosition: 1,
          currentTurnTeamId: shuffledTeamIds[0],
          orderDrawnAt: now,
          orderDrawnById: params.actorId,
          version: { increment: 1 }
        }
      });

      const nameById = new Map(validTeams.map((t) => [t.id, t.name]));
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'RANDOM_ORDER_DRAWN',
          details: {
            categoryKey: draft.categoryKey,
            order: shuffledTeamIds.map((id, idx) => ({
              position: idx + 1,
              teamId: id,
              teamName: nameById.get(id) || id
            }))
          }
        }
      });

      return updated;
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      result.tournamentId,
      result.categoryKey
    );
    const rooms = MarqueeDraftService.getRooms(result.tournamentId, result.categoryKey);
    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ORDER_DRAWN, publicSnap);
    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_CEREMONY_STARTED, {
      draftId: publicSnap.id,
      tournamentId: publicSnap.tournamentId,
      categoryKey: publicSnap.categoryKey,
      categoryLabel: publicSnap.categoryLabel,
      orderDrawnAt: publicSnap.orderDrawnAt,
      selectionOrder: publicSnap.selectionOrder
    });

    return publicSnap;
  }

  /**
   * HOST: Activate strict turn-based card selection (ORDER_DRAWN -> SELECTION_IN_PROGRESS).
   */
  static async startSelection(params: { draftId: string; actorId: string }) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: { selectionOrders: { orderBy: { position: 'asc' } } }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.status === 'SELECTION_IN_PROGRESS') {
        return { draft, alreadyStarted: true };
      }
      if (draft.status !== 'ORDER_DRAWN') {
        throw httpError(409, `Cannot start selection from status ${draft.status}. Draw random order first.`);
      }

      const firstOrder = draft.selectionOrders.find((o) => !o.hasSelected && !o.isSkipped);
      if (!firstOrder) {
        throw httpError(400, 'No selection order entries found.');
      }

      const now = new Date();
      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'SELECTION_IN_PROGRESS',
          currentTurnPosition: firstOrder.position,
          currentTurnTeamId: firstOrder.teamId,
          selectionStartedAt: now,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'SELECTION_STARTED',
          details: {
            firstTurnPosition: firstOrder.position,
            firstTurnTeamId: firstOrder.teamId
          }
        }
      });

      return { draft: updated, alreadyStarted: false };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      result.draft.tournamentId,
      result.draft.categoryKey
    );
    if (!result.alreadyStarted) {
      const rooms = MarqueeDraftService.getRooms(result.draft.tournamentId, result.draft.categoryKey);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_SELECTION_STARTED, publicSnap);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, {
        draftId: publicSnap.id,
        tournamentId: publicSnap.tournamentId,
        categoryKey: publicSnap.categoryKey,
        position: publicSnap.currentTurnPosition,
        teamId: publicSnap.currentTurnTeamId,
        team: publicSnap.currentTurnTeam
      });
    }

    return publicSnap;
  }

  /**
   * HOST: Authorized reset of selection order (requires confirmation & audit reason; blocked post-reveal).
   */
  static async resetOrder(params: {
    draftId: string;
    actorId: string;
    reason: string;
    confirmOverride?: boolean;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw httpError(400, 'A detailed audit reason (min 5 characters) is required to reset the selection order.');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: { cards: true }
      });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }

      if (
        draft.status === 'REVEAL_IN_PROGRESS' ||
        draft.status === 'REVEALED' ||
        draft.status === 'COMPLETED'
      ) {
        throw httpError(409, 'Cannot reset order after Grand Reveal has started or completed.');
      }

      const selectionsMadeCount = draft.cards.filter((c) => c.status !== 'AVAILABLE').length;
      const selectionsStarted =
        draft.status === 'SELECTION_IN_PROGRESS' ||
        draft.status === 'READY_FOR_REVEAL' ||
        selectionsMadeCount > 0;

      if (selectionsStarted && !params.confirmOverride) {
        throw httpError(
          409,
          'Selections have already started. Explicit host override confirmation is required to reset the order.'
        );
      }

      if (draft.status !== 'ORDER_DRAWN' && !selectionsStarted) {
        throw httpError(400, `Order has not been drawn yet (current status: ${draft.status}).`);
      }

      await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
      await tx.marqueeDraftCard.updateMany({
        where: { draftId: draft.id },
        data: {
          status: 'AVAILABLE',
          selectedByTeamId: null,
          selectedByUserId: null,
          selectionPosition: null,
          allocationMethod: 'OWNER',
          allocatedByUserId: null,
          allocationReason: null,
          selectedAt: null
        }
      });

      const updated = await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'CONFIGURATION_LOCKED',
          currentTurnPosition: null,
          currentTurnTeamId: null,
          orderDrawnAt: null,
          orderDrawnById: null,
          selectionStartedAt: null,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'ORDER_RESET',
          reason: cleanReason,
          details: {
            previousStatus: draft.status,
            clearedSelectionsCount: selectionsMadeCount
          }
        }
      });

      return updated;
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      result.tournamentId,
      result.categoryKey
    );
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(result.tournamentId, result.categoryKey),
      SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED,
      { type: 'ORDER_RESET', draft: publicSnap }
    );

    return publicSnap;
  }

  /**
   * FRANCHISE OWNER: Active-turn hidden mystery card selection.
   * Row-locks draft and card rows to serialize parallel requests and protect turn order.
   */
  static async selectCard(params: {
    draftId: string;
    cardId: string;
    actorUserId: string;
  }) {
    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${params.cardId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          selectionOrders: {
            include: {
              team: { select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true } }
            },
            orderBy: { position: 'asc' }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, 'This category draft is pending administrator rule confirmation.');
      }
      if (draft.status !== 'SELECTION_IN_PROGRESS') {
        throw httpError(
          409,
          draft.status === 'READY_FOR_REVEAL' || draft.status === 'REVEALED' || draft.status === 'COMPLETED'
            ? 'All mystery cards have already been selected.'
            : `Card selection is not active yet (current status: ${draft.status}).`
        );
      }

      if (!draft.currentTurnTeamId) {
        throw httpError(409, 'No active franchise turn is currently set.');
      }

      const activeTeamId = draft.currentTurnTeamId;
      const participatingIds = Array.isArray(draft.participatingTeamIds)
        ? (draft.participatingTeamIds as string[])
        : draft.selectionOrders.map((o) => o.teamId);

      // Verify user has APPROVED franchise ownership for this tournament & belongs to activeTeamId
      const userMemberships = await tx.teamMembership.findMany({
        where: {
          userId: params.actorUserId,
          status: 'APPROVED',
          team: { tournamentId: draft.tournamentId }
        },
        select: { teamId: true, canBid: true }
      });

      if (userMemberships.length === 0) {
        throw httpError(403, 'Forbidden: Approved franchise ownership for this tournament is required.');
      }

      const activeMembership = userMemberships.find((m) => m.teamId === activeTeamId);
      if (!activeMembership) {
        const myParticipatingTeamId = userMemberships.find((m) => participatingIds.includes(m.teamId))?.teamId;
        const alreadyPickedCard = myParticipatingTeamId
          ? draft.cards.find((c) => c.selectedByTeamId === myParticipatingTeamId)
          : null;
        if (alreadyPickedCard) {
          throw httpError(
            409,
            `Your franchise has already selected Mystery Card #${String(alreadyPickedCard.cardNumber).padStart(2, '0')}.`
          );
        }
        throw httpError(403, 'Forbidden: It is not your franchise turn to select a marquee card.');
      }

      const targetOrder = draft.selectionOrders.find((o) => o.teamId === activeTeamId);
      if (!targetOrder || targetOrder.hasSelected || targetOrder.isSkipped) {
        throw httpError(409, 'Active franchise has already completed selection or is skipped.');
      }

      const card = draft.cards.find((c) => c.id === params.cardId);
      if (!card) {
        throw httpError(404, 'Mystery card not found in this draft.');
      }
      if (card.status !== 'AVAILABLE' || card.selectedByTeamId !== null) {
        throw httpError(409, `Mystery Card #${String(card.cardNumber).padStart(2, '0')} is already allocated.`);
      }

      const now = new Date();
      await tx.marqueeDraftCard.update({
        where: { id: card.id },
        data: {
          status: 'SELECTED',
          selectedByTeamId: targetOrder.teamId,
          selectedByUserId: params.actorUserId,
          selectionPosition: targetOrder.position,
          allocationMethod: 'OWNER',
          selectedAt: now
        }
      });

      await tx.marqueeSelectionOrder.update({
        where: { id: targetOrder.id },
        data: { hasSelected: true, selectedAt: now }
      });

      const remainingOrders = draft.selectionOrders.filter(
        (o) => o.id !== targetOrder.id && !o.hasSelected && !o.isSkipped
      );
      const nextOrder = remainingOrders[0] || null;
      const allCompleted = remainingOrders.length === 0;

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          currentTurnPosition: nextOrder ? nextOrder.position : null,
          currentTurnTeamId: nextOrder ? nextOrder.teamId : null,
          status: allCompleted ? 'READY_FOR_REVEAL' : 'SELECTION_IN_PROGRESS',
          version: { increment: 1 }
        }
      });

      // NEVER log playerId or player identity before reveal
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorUserId,
          action: 'OWNER_CARD_SELECTED',
          details: {
            categoryKey: draft.categoryKey,
            teamId: targetOrder.teamId,
            teamName: targetOrder.team.name,
            cardId: card.id,
            cardNumber: card.cardNumber,
            selectionPosition: targetOrder.position,
            allocationMethod: 'OWNER',
            nextTurnTeamId: nextOrder?.teamId || null
          }
        }
      });

      return {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        draftId: draft.id,
        cardId: card.id,
        cardNumber: card.cardNumber,
        team: targetOrder.team,
        selectionPosition: targetOrder.position,
        nextOrder,
        allCompleted
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      txRes.tournamentId,
      txRes.categoryKey
    );
    const rooms = MarqueeDraftService.getRooms(txRes.tournamentId, txRes.categoryKey);

    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_CARD_SELECTED, {
      draftId: txRes.draftId,
      cardId: txRes.cardId,
      cardNumber: txRes.cardNumber,
      teamId: txRes.team.id,
      team: txRes.team,
      selectionPosition: txRes.selectionPosition,
      allocationMethod: 'OWNER'
    });

    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_SELECTION_COMPLETED, {
      draftId: txRes.draftId,
      teamId: txRes.team.id,
      team: txRes.team,
      cardNumber: txRes.cardNumber,
      selectionPosition: txRes.selectionPosition,
      allocationMethod: 'OWNER'
    });

    if (txRes.allCompleted) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, {
        draftId: txRes.draftId,
        tournamentId: txRes.tournamentId,
        categoryKey: txRes.categoryKey
      });
    } else if (txRes.nextOrder) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, {
        draftId: txRes.draftId,
        tournamentId: txRes.tournamentId,
        categoryKey: txRes.categoryKey,
        position: txRes.nextOrder.position,
        teamId: txRes.nextOrder.teamId,
        team: txRes.nextOrder.team
      });
    }

    return publicSnap;
  }

  /**
   * HOST / ADMIN: Fallback Manual Mystery Card Allocation on behalf of a franchise.
   * Uses the exact same row locking, card locking, turn progression, and Socket.IO broadcast
   * as normal franchise-owner selection without requiring the owner's dashboard session.
   */
  static async manualAllocateCard(params: {
    draftId: string;
    teamId: string;
    cardId: string;
    actorId: string;
    reason?: string;
    confirmOutOfTurnOverride?: boolean;
  }) {
    const cleanReason = String(params.reason || '').trim();

    const txRes = await prisma.$transaction(async (tx) => {
      // Lock draft & target card rows to serialize concurrent manual/owner selections
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${params.cardId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          selectionOrders: {
            include: {
              team: { select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true } }
            },
            orderBy: { position: 'asc' }
          }
        }
      });

      if (!draft) {
        throw httpError(404, 'Marquee draft not found.');
      }

      if (draft.status !== 'SELECTION_IN_PROGRESS') {
        throw httpError(
          409,
          draft.status === 'READY_FOR_REVEAL' || draft.status === 'REVEALED' || draft.status === 'COMPLETED'
            ? 'All mystery cards have already been selected.'
            : `Manual allocation is only allowed while selection is in progress (status: ${draft.status}).`
        );
      }

      const targetOrder = draft.selectionOrders.find((o) => o.teamId === params.teamId);
      if (!targetOrder) {
        throw httpError(400, 'Selected franchise is not a participant in this Marquee Draft.');
      }

      // Enforce 1 card per franchise (never allow duplicate allocations)
      const alreadyPicked = draft.cards.find((c) => c.selectedByTeamId === params.teamId);
      if (targetOrder.hasSelected || alreadyPicked) {
        throw httpError(
          409,
          `${targetOrder.team.name} has already received a mystery card (Card #${
            alreadyPicked?.cardNumber ?? '-'
          }). Duplicate allocations are not allowed.`
        );
      }

      if (targetOrder.isSkipped) {
        throw httpError(409, `${targetOrder.team.name} is marked skipped and ineligible.`);
      }

      const isCurrentTurnTeam = draft.currentTurnTeamId === params.teamId;
      if (!isCurrentTurnTeam) {
        if (!params.confirmOutOfTurnOverride) {
          throw httpError(
            409,
            `${targetOrder.team.name} (Position #${targetOrder.position}) is not the active turn franchise. Explicit host override confirmation is required to allocate out of turn.`
          );
        }
        if (cleanReason.length < 5) {
          throw httpError(
            400,
            'A detailed audit reason (minimum 5 characters) is required when overriding selection eligibility.'
          );
        }
      }

      const card = draft.cards.find((c) => c.id === params.cardId);
      if (!card) {
        throw httpError(404, 'Mystery card not found in this draft.');
      }
      if (card.status !== 'AVAILABLE' || card.selectedByTeamId !== null) {
        throw httpError(409, `Mystery Card #${String(card.cardNumber).padStart(2, '0')} is already allocated.`);
      }

      const now = new Date();

      await tx.marqueeDraftCard.update({
        where: { id: card.id },
        data: {
          status: 'SELECTED',
          selectedByTeamId: targetOrder.teamId,
          selectedByUserId: params.actorId,
          selectionPosition: targetOrder.position,
          allocationMethod: 'MANUAL',
          allocatedByUserId: params.actorId,
          allocationReason: cleanReason || null,
          selectedAt: now
        }
      });

      await tx.marqueeSelectionOrder.update({
        where: { id: targetOrder.id },
        data: {
          hasSelected: true,
          selectedAt: now
        }
      });

      const remainingOrders = draft.selectionOrders.filter(
        (o) => o.id !== targetOrder.id && !o.hasSelected && !o.isSkipped
      );

      // Preserve normal selection order:
      // - If allocating for currentTurnTeamId, advance to next pending franchise in order.
      // - If overriding out of turn while currentTurnTeamId still hasn't picked, keep currentTurnTeamId active.
      const nextOrder = isCurrentTurnTeam
        ? remainingOrders[0] || null
        : remainingOrders.find((o) => o.teamId === draft.currentTurnTeamId) ||
          remainingOrders[0] ||
          null;

      const allCompleted = remainingOrders.length === 0;

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          currentTurnPosition: nextOrder ? nextOrder.position : null,
          currentTurnTeamId: nextOrder ? nextOrder.teamId : null,
          status: allCompleted ? 'READY_FOR_REVEAL' : 'SELECTION_IN_PROGRESS',
          version: { increment: 1 }
        }
      });

      // NEVER log playerId or playerName before Grand Reveal
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: isCurrentTurnTeam ? 'MANUAL_CARD_ALLOCATED' : 'MANUAL_CARD_ALLOCATED_OVERRIDE',
          reason: cleanReason || 'Manual card allocation by Host',
          details: {
            tournamentId: draft.tournamentId,
            categoryKey: draft.categoryKey,
            categoryLabel: draft.categoryLabel,
            teamId: targetOrder.teamId,
            teamName: targetOrder.team.name,
            cardId: card.id,
            cardNumber: card.cardNumber,
            hostUserId: params.actorId,
            timestamp: now.toISOString(),
            allocationMethod: 'MANUAL',
            reason: cleanReason || null,
            isOutOfTurnOverride: !isCurrentTurnTeam,
            selectionPosition: targetOrder.position,
            nextTurnTeamId: nextOrder?.teamId || null,
            nextTurnPosition: nextOrder?.position || null
          }
        }
      });

      return {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        draftId: draft.id,
        cardId: card.id,
        cardNumber: card.cardNumber,
        team: targetOrder.team,
        selectionPosition: targetOrder.position,
        nextOrder,
        allCompleted
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      txRes.tournamentId,
      txRes.categoryKey
    );
    const rooms = MarqueeDraftService.getRooms(txRes.tournamentId, txRes.categoryKey);

    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_CARD_SELECTED, {
      draftId: txRes.draftId,
      cardId: txRes.cardId,
      cardNumber: txRes.cardNumber,
      teamId: txRes.team.id,
      team: txRes.team,
      selectionPosition: txRes.selectionPosition,
      allocationMethod: 'MANUAL'
    });

    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_SELECTION_COMPLETED, {
      draftId: txRes.draftId,
      teamId: txRes.team.id,
      team: txRes.team,
      cardNumber: txRes.cardNumber,
      selectionPosition: txRes.selectionPosition,
      allocationMethod: 'MANUAL'
    });

    if (txRes.allCompleted) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, {
        draftId: txRes.draftId,
        tournamentId: txRes.tournamentId,
        categoryKey: txRes.categoryKey
      });
    } else if (txRes.nextOrder) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, {
        draftId: txRes.draftId,
        tournamentId: txRes.tournamentId,
        categoryKey: txRes.categoryKey,
        position: txRes.nextOrder.position,
        teamId: txRes.nextOrder.teamId,
        team: txRes.nextOrder.team
      });
    }

    return publicSnap;
  }

  /**
   * HOST: Undo the most recent pre-reveal Marquee card selection.
   * Restores the card to AVAILABLE, clears the franchise's pick status, restores turn to that franchise,
   * reverts READY_FOR_REVEAL -> SELECTION_IN_PROGRESS if needed, and broadcasts synchronized state.
   */
  static async undoLastSelection(params: {
    draftId: string;
    actorId: string;
    reason?: string;
  }) {
    const cleanReason = String(params.reason || '').trim();

    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          selectionOrders: {
            include: {
              team: { select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true } }
            },
            orderBy: { position: 'asc' }
          }
        }
      });

      if (!draft) {
        throw httpError(404, 'Marquee draft not found.');
      }

      if (draft.status !== 'SELECTION_IN_PROGRESS' && draft.status !== 'READY_FOR_REVEAL') {
        throw httpError(
          409,
          `Undo is only allowed before Grand Reveal starts (current status: ${draft.status}).`
        );
      }

      const pickedCards = draft.cards.filter(
        (c) => c.status === 'SELECTED' && c.selectedByTeamId !== null
      );

      if (pickedCards.length === 0) {
        throw httpError(409, 'No marquee card selection is available to undo.');
      }

      // Most recent pick by selectedAt descending, then highest selectionPosition, then cardNumber
      pickedCards.sort((a, b) => {
        const tDiff = (b.selectedAt?.getTime() || 0) - (a.selectedAt?.getTime() || 0);
        if (tDiff !== 0) return tDiff;
        const pDiff = (b.selectionPosition || 0) - (a.selectionPosition || 0);
        if (pDiff !== 0) return pDiff;
        return b.cardNumber - a.cardNumber;
      });

      const lastCard = pickedCards[0];
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${lastCard.id} FOR UPDATE`;

      const targetOrder = draft.selectionOrders.find(
        (o) => o.teamId === lastCard.selectedByTeamId
      );

      await tx.marqueeDraftCard.update({
        where: { id: lastCard.id },
        data: {
          status: 'AVAILABLE',
          selectedByTeamId: null,
          selectedByUserId: null,
          selectionPosition: null,
          allocationMethod: 'OWNER',
          allocatedByUserId: null,
          allocationReason: null,
          selectedAt: null
        }
      });

      if (targetOrder) {
        await tx.marqueeSelectionOrder.update({
          where: { id: targetOrder.id },
          data: {
            hasSelected: false,
            selectedAt: null
          }
        });
      }

      // Restore turn to the undone franchise so Host can immediately pick cleanly in order
      const restoredTeamId = targetOrder?.teamId || lastCard.selectedByTeamId!;
      const restoredPos = targetOrder?.position || lastCard.selectionPosition || 1;

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'SELECTION_IN_PROGRESS',
          currentTurnTeamId: restoredTeamId,
          currentTurnPosition: restoredPos,
          version: { increment: 1 }
        }
      });

      // NEVER log playerId or player identity before Grand Reveal
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'SELECTION_UNDONE',
          reason: cleanReason || 'Host undid latest marquee card selection',
          details: {
            categoryKey: draft.categoryKey,
            cardId: lastCard.id,
            cardNumber: lastCard.cardNumber,
            undoneTeamId: restoredTeamId,
            undoneTeamName: targetOrder?.team.name || restoredTeamId,
            restoredPosition: restoredPos,
            previousStatus: draft.status
          }
        }
      });

      return {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        draftId: draft.id,
        cardId: lastCard.id,
        cardNumber: lastCard.cardNumber,
        restoredTeamId,
        restoredPosition: restoredPos,
        restoredTeam: targetOrder?.team || null
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      txRes.tournamentId,
      txRes.categoryKey
    );
    const rooms = MarqueeDraftService.getRooms(txRes.tournamentId, txRes.categoryKey);

    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_SELECTION_UNDONE, {
      draftId: txRes.draftId,
      cardId: txRes.cardId,
      cardNumber: txRes.cardNumber,
      teamId: txRes.restoredTeamId,
      position: txRes.restoredPosition,
      team: txRes.restoredTeam
    });
    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, {
      type: 'SELECTION_UNDONE',
      draft: publicSnap
    });
    if (txRes.restoredTeam) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, {
        draftId: txRes.draftId,
        tournamentId: txRes.tournamentId,
        categoryKey: txRes.categoryKey,
        position: txRes.restoredPosition,
        teamId: txRes.restoredTeamId,
        team: txRes.restoredTeam
      });
    }

    return publicSnap;
  }

  /**
   * HOST: Exceptional turn override (defer current turn to end of queue OR assign card on behalf of disconnected owner).
   */
  static async hostOverrideTurn(params: {
    draftId: string;
    actorId: string;
    action: 'DEFER_TO_END' | 'ASSIGN_CARD';
    cardId?: string;
    reason: string;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw httpError(400, 'An audit reason (min 5 characters) is required for a host turn override.');
    }

    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          selectionOrders: {
            include: { team: { select: { id: true, name: true, abbreviation: true, logoUrl: true, color: true } } },
            orderBy: { position: 'asc' }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.status !== 'SELECTION_IN_PROGRESS' || !draft.currentTurnTeamId) {
        throw httpError(409, 'Turn override is only valid while selection is in progress.');
      }

      const activeOrder = draft.selectionOrders.find(
        (o) => o.teamId === draft.currentTurnTeamId && !o.hasSelected && !o.isSkipped
      );
      if (!activeOrder) throw httpError(409, 'Active turn order entry not found.');

      if (params.action === 'DEFER_TO_END') {
        const remainingPending = draft.selectionOrders.filter(
          (o) => o.id !== activeOrder.id && !o.hasSelected && !o.isSkipped
        );
        if (remainingPending.length === 0) {
          throw httpError(400, 'Cannot defer the only remaining franchise in the selection queue.');
        }

        const maxPos = draft.selectionOrders.reduce((m, o) => Math.max(m, o.position), 0);
        await tx.marqueeSelectionOrder.update({
          where: { id: activeOrder.id },
          data: { position: maxPos + 1 }
        });

        const nextOrder = remainingPending[0];
        await tx.marqueeDraft.update({
          where: { id: draft.id },
          data: {
            currentTurnPosition: nextOrder.position,
            currentTurnTeamId: nextOrder.teamId,
            version: { increment: 1 }
          }
        });

        await tx.marqueeDraftAuditLog.create({
          data: {
            draftId: draft.id,
            actorId: params.actorId,
            action: 'HOST_TURN_DEFERRED',
            reason: cleanReason,
            details: {
              teamId: activeOrder.teamId,
              teamName: activeOrder.team.name,
              oldPosition: activeOrder.position,
              newPosition: maxPos + 1,
              nextTurnTeamId: nextOrder.teamId
            }
          }
        });

        return {
          tournamentId: draft.tournamentId,
          categoryKey: draft.categoryKey,
          draftId: draft.id,
          nextOrder,
          allCompleted: false
        };
      }

      // ASSIGN_CARD override
      if (!params.cardId) {
        throw httpError(400, 'cardId is required when assigning a card via host override.');
      }
      await tx.$queryRaw`SELECT id FROM "MarqueeDraftCard" WHERE id = ${params.cardId} FOR UPDATE`;
      const card = draft.cards.find((c) => c.id === params.cardId);
      if (!card || card.status !== 'AVAILABLE' || card.selectedByTeamId !== null) {
        throw httpError(409, 'Selected mystery card is unavailable.');
      }

      const now = new Date();
      await tx.marqueeDraftCard.update({
        where: { id: card.id },
        data: {
          status: 'SELECTED',
          selectedByTeamId: activeOrder.teamId,
          selectedByUserId: params.actorId,
          selectionPosition: activeOrder.position,
          selectedAt: now
        }
      });

      await tx.marqueeSelectionOrder.update({
        where: { id: activeOrder.id },
        data: { hasSelected: true, selectedAt: now }
      });

      const remaining = draft.selectionOrders.filter(
        (o) => o.id !== activeOrder.id && !o.hasSelected && !o.isSkipped
      );
      const nextOrder = remaining[0] || null;

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          currentTurnPosition: nextOrder ? nextOrder.position : null,
          currentTurnTeamId: nextOrder ? nextOrder.teamId : null,
          status: nextOrder ? 'SELECTION_IN_PROGRESS' : 'READY_FOR_REVEAL',
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'HOST_TURN_ASSIGNED',
          reason: cleanReason,
          details: {
            cardNumber: card.cardNumber,
            teamId: activeOrder.teamId,
            teamName: activeOrder.team.name,
            selectionPosition: activeOrder.position
          }
        }
      });

      return {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        draftId: draft.id,
        nextOrder,
        allCompleted: !nextOrder
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      txRes.tournamentId,
      txRes.categoryKey
    );
    const rooms = MarqueeDraftService.getRooms(txRes.tournamentId, txRes.categoryKey);
    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, {
      type: params.action,
      draft: publicSnap
    });

    if (txRes.allCompleted) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, {
        draftId: txRes.draftId
      });
    } else if (txRes.nextOrder) {
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, {
        draftId: txRes.draftId,
        position: txRes.nextOrder.position,
        teamId: txRes.nextOrder.teamId,
        team: txRes.nextOrder.team
      });
    }

    return publicSnap;
  }

  /**
   * HOST STAGE A: Simultaneous Grand Reveal (flips cards & reveals names/photos/prices).
   * Does NOT deduct franchise purses yet — Stage B (`finalizeAllocations`) handles idempotent finalization.
   */
  static async triggerGrandReveal(params: { draftId: string; actorId: string }) {
    const phase1 = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          directAllocations: { include: { player: true, team: true } },
          selectionOrders: { orderBy: { position: 'asc' } }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }

      if (draft.status === 'REVEALED' || draft.status === 'COMPLETED') {
        return {
          alreadyRevealed: true,
          tournamentId: draft.tournamentId,
          categoryKey: draft.categoryKey
        };
      }

      if (draft.status !== 'READY_FOR_REVEAL') {
        throw httpError(
          400,
          `Grand Reveal cannot start while status is ${draft.status}. All franchises must complete their selections first.`
        );
      }

      const activeOrders = draft.selectionOrders.filter((o) => !o.isSkipped);
      if (activeOrders.length === 0 || activeOrders.some((o) => !o.hasSelected)) {
        throw httpError(400, 'Not all participating franchises have completed their card selection.');
      }

      const selectedCards = draft.cards.filter((c) => c.status === 'SELECTED' && c.selectedByTeamId);
      if (selectedCards.length !== activeOrders.length) {
        throw httpError(400, 'Mismatch between completed selection orders and selected mystery cards.');
      }

      if (selectedCards.some((c) => !c.playerId)) {
        throw httpError(400, 'One or more selected mystery cards are missing a mapped player.');
      }

      for (const direct of draft.directAllocations) {
        if (!direct.teamId) {
          throw httpError(
            400,
            `Direct allocation for ${direct.player.fullName} -> ${direct.targetTeamName || 'franchise'} is pending team linkage.`
          );
        }
      }

      const now = new Date();
      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'REVEAL_IN_PROGRESS',
          revealStartedAt: now,
          version: { increment: 1 }
        }
      });

      return {
        alreadyRevealed: false,
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey
      };
    });

    if (phase1.alreadyRevealed) {
      const existingSnap = await MarqueeDraftService.buildSnapshot(
        phase1.tournamentId,
        phase1.categoryKey,
        'HOST'
      );
      return { alreadyRevealed: true, draft: existingSnap };
    }

    const rooms = MarqueeDraftService.getRooms(phase1.tournamentId, phase1.categoryKey);
    MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_REVEAL_STARTED, {
      draftId: params.draftId,
      tournamentId: phase1.tournamentId,
      categoryKey: phase1.categoryKey
    });

    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
        const draft = await tx.marqueeDraft.findUnique({
          where: { id: params.draftId },
          include: {
            cards: { include: { player: true, selectedByTeam: true }, orderBy: { cardNumber: 'asc' } },
            directAllocations: { include: { player: true, team: true } }
          }
        });
        if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
        if (draft.status === 'REVEALED' || draft.status === 'COMPLETED') return;
        if (draft.status !== 'REVEAL_IN_PROGRESS') {
          throw httpError(409, `Unexpected draft status during reveal: ${draft.status}`);
        }

        const now = new Date();
        const selectedCardIds = draft.cards
          .filter((c) => c.status === 'SELECTED' && c.selectedByTeamId && c.playerId)
          .map((c) => c.id);

        if (selectedCardIds.length > 0) {
          await tx.marqueeDraftCard.updateMany({
            where: { id: { in: selectedCardIds } },
            data: { status: 'REVEALED', revealedAt: now }
          });
        }

        await tx.marqueeDraft.update({
          where: { id: draft.id },
          data: {
            status: 'REVEALED',
            revealedAt: now,
            revealedById: params.actorId,
            version: { increment: 1 }
          }
        });

        await tx.marqueeDraftAuditLog.create({
          data: {
            draftId: draft.id,
            actorId: params.actorId,
            action: 'GRAND_REVEAL_COMPLETED',
            details: {
              categoryKey: draft.categoryKey,
              revealedCardsCount: selectedCardIds.length,
              directAllocationsCount: draft.directAllocations.length,
              purseDeductedAtReveal: false
            }
          }
        });
      });

      const publicSnap = await MarqueeDraftService.broadcastPublicState(
        phase1.tournamentId,
        phase1.categoryKey
      );
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED, publicSnap);

      return { alreadyRevealed: false, draft: publicSnap };
    } catch (err) {
      await prisma.marqueeDraft
        .updateMany({
          where: { id: params.draftId, status: 'REVEAL_IN_PROGRESS' },
          data: { status: 'READY_FOR_REVEAL', revealStartedAt: null }
        })
        .catch(() => {});
      throw err;
    }
  }

  /**
   * HOST STAGE B: Explicit Idempotent Allocation Finalization.
   * Persists MarqueeAllocation + Purchase(MARQUEE_DRAFT) + PurseLedger (deducting once),
   * marks Player MARQUEE_ALLOCATED & isMarquee = true, and withdraws queued/unsold AuctionLots.
   */
  static async finalizeAllocations(params: { draftId: string; actorId: string }) {
    const committed = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: {
            include: { player: true, selectedByTeam: true },
            orderBy: { cardNumber: 'asc' }
          },
          directAllocations: {
            include: { player: true, team: true },
            orderBy: { createdAt: 'asc' }
          },
          tournament: {
            select: {
              id: true,
              name: true,
              settings: { select: { minSquadLimit: true, maxSquadLimit: true } },
              auctions: {
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  rules: { select: { minSquadLimit: true, maxSquadLimit: true } }
                }
              }
            }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} allocations cannot be finalized until administrator confirms rules.`);
      }

      if (draft.status === 'COMPLETED' || draft.finalizedAt !== null) {
        return {
          alreadyFinalized: true,
          tournamentId: draft.tournamentId,
          categoryKey: draft.categoryKey,
          allocationsCreated: [] as any[],
          auctionIds: draft.tournament.auctions.map((a) => a.id)
        };
      }

      if (draft.status !== 'REVEALED') {
        throw httpError(
          409,
          `Draft must be revealed before finalization (current status: ${draft.status}).`
        );
      }

      const revealedCards = draft.cards.filter(
        (c) => (c.status === 'REVEALED' || c.status === 'SELECTED') && c.selectedByTeamId && c.playerId && c.player
      );

      for (const direct of draft.directAllocations) {
        if (!direct.teamId || !direct.team) {
          throw httpError(
            400,
            `Direct allocation for ${direct.player.fullName} -> "${direct.targetTeamName || 'franchise'}" is not linked to a franchise.`
          );
        }
      }

      const entriesToFinalize: Array<{
        cardId: string | null;
        teamId: string;
        player: any;
        feeBigInt: bigint;
        selectionPosition: number | null;
        isDirectAllocation: boolean;
        allocationMethod: string;
        allocatedByUserId: string | null;
        allocationReason: string | null;
      }> = [
        ...draft.directAllocations.map((d) => ({
          cardId: null,
          teamId: d.teamId!,
          player: d.player,
          feeBigInt: BigInt(
            d.allocationFee ?? d.player.marqueePrice ?? draft.allocationFee
          ),
          selectionPosition: null,
          isDirectAllocation: true,
          allocationMethod: 'DIRECT',
          allocatedByUserId: d.allocatedById || null,
          allocationReason: d.reason || null
        })),
        ...revealedCards.map((c) => ({
          cardId: c.id,
          teamId: c.selectedByTeamId!,
          player: c.player!,
          feeBigInt: BigInt(
            c.marqueeFee ?? c.player!.marqueePrice ?? draft.allocationFee
          ),
          selectionPosition: c.selectionPosition ?? null,
          isDirectAllocation: false,
          allocationMethod: (c as any).allocationMethod || 'OWNER',
          allocatedByUserId: (c as any).allocatedByUserId || null,
          allocationReason: (c as any).allocationReason || null
        }))
      ];

      if (entriesToFinalize.length === 0) {
        throw httpError(400, 'No marquee allocations found to finalize.');
      }

      const teamIds = Array.from(new Set(entriesToFinalize.map((e) => e.teamId))).sort();
      const playerIds = entriesToFinalize.map((e) => e.player.id);

      for (const tid of teamIds) {
        await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${tid} FOR UPDATE`;
      }

      const [teams, teamRetentionsList, conflicts] = await Promise.all([
        tx.team.findMany({
          where: { id: { in: teamIds } },
          include: {
            purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
          }
        }),
        (tx as any).retainedPlayer?.findMany
          ? (tx as any).retainedPlayer.findMany({
              where: { tournamentId: draft.tournamentId },
              select: { id: true, teamId: true, playerId: true, retentionPrice: true }
            })
          : Promise.resolve([]),
        MarqueeDraftService.detectFinalizationConflicts(tx, {
          draftId: draft.id,
          playerIds,
          entries: entriesToFinalize.map((e) => ({
            playerId: e.player.id,
            teamId: e.teamId,
            isDirectAllocation: e.isDirectAllocation
          }))
        })
      ]);

      if (conflicts.length > 0) {
        const err: any = httpError(
          409,
          `Cannot finalize ${draft.categoryLabel} allocations due to duplicate acquisition conflict(s): ${conflicts
            .map((c) => c.message)
            .join(' | ')}`
        );
        err.conflicts = conflicts;
        throw err;
      }

      const teamMap = new Map(teams.map((t) => [t.id, t]));
      const retainedByPlayerId = new Map<string, any>(
        (teamRetentionsList as any[]).map((r) => [r.playerId, r])
      );
      const retentionsByTeamId = new Map<string, any[]>();
      for (const r of teamRetentionsList as any[]) {
        const list = retentionsByTeamId.get(r.teamId) || [];
        list.push(r);
        retentionsByTeamId.set(r.teamId, list);
      }

      const primaryAuction = draft.tournament.auctions?.[0];
      const now = new Date();
      const allocationsCreated: Array<{
        teamId: string;
        playerId: string;
        playerName: string;
        teamName: string;
        allocationFee: number;
        purchaseId: string | null;
      }> = [];

      for (const entry of entriesToFinalize) {
        const team = teamMap.get(entry.teamId);
        if (!team) throw httpError(400, 'Selected franchise no longer exists.');

        const teamRetentions = retentionsByTeamId.get(team.id) || [];
        const existingRetention = retainedByPlayerId.get(entry.player.id);
        const isAlreadyRetainedSameTeam =
          entry.isDirectAllocation && existingRetention?.teamId === team.id;
        const existingDirectPurchase = entry.isDirectAllocation
          ? await tx.purchase.findFirst({
              where: { playerId: entry.player.id, teamId: team.id, isReversed: false },
              select: { id: true, purchasePrice: true }
            })
          : null;

        const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(
          team.purchases,
          teamRetentions
        );
        const { maxSquadSize } = resolveTeamSquadLimits({
          teamMinSquadSize: team.minSquadSize,
          teamMaxSquadSize: team.maxSquadSize,
          auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
          auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
          tournamentMinSquadLimit: draft.tournament.settings?.minSquadLimit,
          tournamentMaxSquadLimit: draft.tournament.settings?.maxSquadLimit
        });

        const feeNum = Number(entry.feeBigInt);

        if (isAlreadyRetainedSameTeam) {
          await tx.marqueeAllocation.create({
            data: {
              draftId: draft.id,
              cardId: null,
              teamId: team.id,
              playerId: entry.player.id,
              selectionPosition: null,
              allocationFee: entry.feeBigInt,
              isDirectAllocation: true,
              allocationMethod: 'DIRECT',
              allocatedByUserId: entry.allocatedByUserId,
              allocationReason:
                entry.allocationReason || `Direct marquee allocation (Retained Player — ${team.name})`,
              status: 'MARQUEE_ALLOCATED',
              purchaseId: null,
              allocatedAt: now
            }
          });

          await tx.player.update({
            where: { id: entry.player.id },
            data: {
              isMarquee: true,
              marqueePrice: entry.feeBigInt,
              allocationStatus: 'RETAINED'
            }
          });

          await tx.auctionLot.updateMany({
            where: {
              playerId: entry.player.id,
              status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD] }
            },
            data: { status: LotStatus.WITHDRAWN }
          });

          allocationsCreated.push({
            teamId: team.id,
            playerId: entry.player.id,
            playerName: entry.player.fullName,
            teamName: team.name,
            allocationFee: feeNum,
            purchaseId: null
          });
          continue;
        }

        if (existingDirectPurchase) {
          const existingAllocRow = await tx.marqueeAllocation.findFirst({
            where: {
              draftId: draft.id,
              playerId: entry.player.id,
              teamId: team.id,
              status: 'MARQUEE_ALLOCATED'
            }
          });
          if (!existingAllocRow) {
            await tx.marqueeAllocation.create({
              data: {
                draftId: draft.id,
                cardId: null,
                teamId: team.id,
                playerId: entry.player.id,
                selectionPosition: null,
                allocationFee: existingDirectPurchase.purchasePrice ?? entry.feeBigInt,
                isDirectAllocation: true,
                allocationMethod: 'DIRECT',
                allocatedByUserId: entry.allocatedByUserId,
                allocationReason:
                  entry.allocationReason || `Confirmed ${team.name} direct marquee allocation`,
                status: 'MARQUEE_ALLOCATED',
                purchaseId: existingDirectPurchase.id,
                allocatedAt: now
              }
            });
          }

          await tx.player.update({
            where: { id: entry.player.id },
            data: {
              isMarquee: true,
              marqueePrice: existingDirectPurchase.purchasePrice ?? entry.feeBigInt,
              allocationStatus: 'MARQUEE_ALLOCATED'
            }
          });

          await tx.auctionLot.updateMany({
            where: {
              playerId: entry.player.id,
              status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD] }
            },
            data: { status: LotStatus.WITHDRAWN }
          });

          allocationsCreated.push({
            teamId: team.id,
            playerId: entry.player.id,
            playerName: entry.player.fullName,
            teamName: team.name,
            allocationFee: Number(existingDirectPurchase.purchasePrice ?? entry.feeBigInt),
            purchaseId: existingDirectPurchase.id
          });
          continue;
        }

        if (playersPurchased >= maxSquadSize) {
          throw httpError(400, `Franchise ${team.name} squad is already full (${playersPurchased}/${maxSquadSize}).`);
        }

        const availableBalance = Number(team.initialPurse) - amountSpent;
        if (feeNum > availableBalance) {
          throw httpError(
            400,
            `Franchise ${team.name} has insufficient purse (₹${availableBalance.toLocaleString()}) for marquee allocation fee (₹${feeNum.toLocaleString()}).`
          );
        }

        // Keep local in-memory team.purchases updated in case of edge configuration
        team.purchases.push({ playerId: entry.player.id, purchasePrice: entry.feeBigInt });

        if (entry.cardId) {
          await tx.marqueeDraftCard.update({
            where: { id: entry.cardId },
            data: { status: 'REVEALED', revealedAt: now }
          });
        }

        const purchase = await tx.purchase.create({
          data: {
            lotId: null,
            teamId: team.id,
            playerId: entry.player.id,
            purchasePrice: entry.feeBigInt,
            acquisitionType: 'MARQUEE_DRAFT',
            soldAt: now,
            posterStatus: 'PENDING',
            posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef
          }
        });

        await tx.marqueeAllocation.create({
          data: {
            draftId: draft.id,
            cardId: entry.cardId,
            teamId: team.id,
            playerId: entry.player.id,
            selectionPosition: entry.selectionPosition,
            allocationFee: entry.feeBigInt,
            isDirectAllocation: entry.isDirectAllocation,
            allocationMethod: entry.allocationMethod,
            allocatedByUserId: entry.allocatedByUserId,
            allocationReason: entry.allocationReason,
            status: 'MARQUEE_ALLOCATED',
            purchaseId: purchase.id,
            allocatedAt: now
          }
        });

        await tx.player.update({
          where: { id: entry.player.id },
          data: {
            isMarquee: true,
            marqueePrice: entry.feeBigInt,
            allocationStatus: 'MARQUEE_ALLOCATED'
          }
        });

        await tx.auctionLot.updateMany({
          where: {
            playerId: entry.player.id,
            status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD] }
          },
          data: { status: LotStatus.WITHDRAWN }
        });

        const newAmountSpent = BigInt(amountSpent) + entry.feeBigInt;
        const newRemainingPurse = team.initialPurse - newAmountSpent;

        await tx.team.update({
          where: { id: team.id },
          data: { remainingPurse: newRemainingPurse }
        });

        await tx.purseLedger.create({
          data: {
            teamId: team.id,
            purchaseId: purchase.id,
            actorId: params.actorId,
            entryType: 'MARQUEE_ALLOCATION',
            amount: -entry.feeBigInt,
            balanceAfter: newRemainingPurse,
            description: `Marquee ${entry.isDirectAllocation ? 'Direct Allocation' : 'Draft'} (${draft.categoryLabel}): ${entry.player.fullName} (₹${feeNum.toLocaleString()})`
          }
        });

        allocationsCreated.push({
          teamId: team.id,
          playerId: entry.player.id,
          playerName: entry.player.fullName,
          teamName: team.name,
          allocationFee: feeNum,
          purchaseId: purchase.id
        });
      }

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'COMPLETED',
          finalizedAt: now,
          finalizedById: params.actorId,
          completedAt: now,
          version: { increment: 1 }
        }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'MARQUEE_ALLOCATIONS_FINALIZED',
          details: {
            categoryKey: draft.categoryKey,
            allocationsCount: allocationsCreated.length,
            allocations: allocationsCreated
          }
        }
      });

      return {
        alreadyFinalized: false,
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        allocationsCreated,
        auctionIds: draft.tournament.auctions.map((a) => a.id)
      };
    });

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      committed.tournamentId,
      committed.categoryKey
    );

    if (!committed.alreadyFinalized) {
      import('../posters/posterService')
        .then(({ PosterService }) => {
          for (const alloc of committed.allocationsCreated) {
            if (alloc.purchaseId) {
              void PosterService.generatePosterForPurchase(alloc.purchaseId);
            }
          }
        })
        .catch(() => {});
      const rooms = MarqueeDraftService.getRooms(committed.tournamentId, committed.categoryKey);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_DRAFT_FINALIZED, publicSnap);
      MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_PLAYER_ALLOCATED, {
        draftId: publicSnap.id,
        tournamentId: publicSnap.tournamentId,
        categoryKey: publicSnap.categoryKey,
        allocations: publicSnap.allocations
      });

      if (committed.auctionIds && committed.auctionIds.length > 0) {
        const { AuctionService } = await import('../auctions/auctionService');
        for (const auctionId of committed.auctionIds) {
          const aucSnap = await AuctionService.broadcastSnapshot(auctionId).catch(() => null);
          if (aucSnap) {
            try {
              const io = getIO();
              for (const alloc of committed.allocationsCreated) {
                const updatedPurse = aucSnap.teams.find((t) => t.teamId === alloc.teamId);
                if (updatedPurse) {
                  io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.PURSE_UPDATED, {
                    auctionId,
                    teamId: alloc.teamId,
                    purse: updatedPurse
                  });
                }
              }
              io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.SQUAD_UPDATED, {
                auctionId,
                source: 'MARQUEE_DRAFT',
                allocations: committed.allocationsCreated
              });
            } catch {
              // Socket inactive in test
            }
          }
        }
      }
    }

    return { alreadyFinalized: committed.alreadyFinalized, draft: publicSnap };
  }

  /**
   * HOST: Audited post-reveal allocation correction (swaps allocated player safely with purse & pool updates).
   */
  static async correctAllocation(params: {
    draftId: string;
    allocationId: string;
    newPlayerId: string;
    reason: string;
    actorId: string;
  }) {
    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw httpError(400, 'An explicit correction reason (min 5 characters) is required.');
    }

    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "MarqueeAllocation" WHERE id = ${params.allocationId} FOR UPDATE`;

      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          tournament: {
            select: { auctions: { select: { id: true, status: true } } }
          }
        }
      });
      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.selectionMode === 'PENDING_CONFIRMATION') {
        throw httpError(409, `${draft.categoryLabel} rules are pending administrator confirmation.`);
      }
      if (draft.status !== 'REVEALED' && draft.status !== 'COMPLETED') {
        throw httpError(409, 'Allocations can only be corrected after reveal.');
      }

      const oldAlloc = await tx.marqueeAllocation.findUnique({
        where: { id: params.allocationId },
        include: { player: true, team: true, purchase: true, card: true }
      });

      if (!oldAlloc || oldAlloc.draftId !== draft.id || oldAlloc.status !== 'MARQUEE_ALLOCATED') {
        throw httpError(404, 'Active marquee allocation not found in this draft.');
      }

      if (oldAlloc.playerId === params.newPlayerId) {
        throw httpError(400, 'Replacement player must be different from the currently allocated player.');
      }

      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${oldAlloc.teamId} FOR UPDATE`;

      const newPlayer = await tx.player.findUnique({
        where: { id: params.newPlayerId },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true } },
          lots: { select: { id: true, status: true } }
        }
      });

      if (!newPlayer || newPlayer.tournamentId !== draft.tournamentId || !newPlayer.isActive) {
        throw httpError(400, 'Replacement player does not belong to this tournament or is inactive.');
      }
      if (newPlayer.allocationStatus === 'MARQUEE_ALLOCATED' || newPlayer.purchases.length > 0) {
        throw httpError(409, `Player ${newPlayer.fullName} is already allocated or sold.`);
      }
      if (newPlayer.lots.some((l) => l.status === LotStatus.ACTIVE)) {
        throw httpError(409, `Player ${newPlayer.fullName} is currently active in a live auction lot.`);
      }
      if (!isPlayerCategoryCompatible(newPlayer.playerCategory, draft.categoryKey)) {
        throw httpError(400, `Player ${newPlayer.fullName} is incompatible with category ${draft.categoryLabel}.`);
      }
      const correctRosterCheck = await resolveApprovedMarqueePool(tx, {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        existingDraftId: draft.id,
        excludeAllocated: false
      });
      if (correctRosterCheck.strictRosterEnforced) {
        if (!correctRosterCheck.allApprovedPlayerIds.has(newPlayer.id)) {
          throw httpError(
            400,
            `Player ${newPlayer.fullName} is not on the approved ${draft.categoryLabel} marquee roster.`
          );
        }
        if (correctRosterCheck.directAllocations.some((d) => d.playerId === newPlayer.id)) {
          throw httpError(
            400,
            'Directly allocated marquee player cannot be reassigned as a mystery card replacement.'
          );
        }
      } else if (!isPlayerMarqueeClassified(newPlayer)) {
        throw httpError(
          400,
          `Player ${newPlayer.fullName} is classified as REGULAR. Only MARQUEE players can be assigned to mystery cards.`
        );
      }

      const now = new Date();
      const feeBigInt = oldAlloc.allocationFee;
      const feeNum = Number(feeBigInt);

      // 1. Reverse old purchase & purse entry cleanly
      if (oldAlloc.purchaseId) {
        await tx.purchase.update({
          where: { id: oldAlloc.purchaseId },
          data: {
            isReversed: true,
            reversedAt: now,
            reversalReason: `Marquee correction: ${cleanReason}`
          }
        });
      }

      // Compute team balance after reversal
      const remainingPurchases = await tx.purchase.findMany({
        where: { teamId: oldAlloc.teamId, isReversed: false },
        select: { playerId: true, purchasePrice: true }
      });
      const { amountSpent: spentAfterReversal } = aggregateAuthoritativePurchases(remainingPurchases);
      const balanceAfterReversal = oldAlloc.team.initialPurse - BigInt(spentAfterReversal);

      if (feeNum > 0) {
        await tx.purseLedger.create({
          data: {
            teamId: oldAlloc.teamId,
            actorId: params.actorId,
            entryType: 'REFUND_REVERSAL',
            amount: feeBigInt,
            balanceAfter: balanceAfterReversal,
            description: `Reversed marquee allocation of ${oldAlloc.player.fullName}`,
            reason: cleanReason
          }
        });
      }

      // 2. Restore old player & withdrawn auction lots (if auction not completed)
      await tx.player.update({
        where: { id: oldAlloc.playerId },
        data: { allocationStatus: 'AVAILABLE' }
      });

      const nonCompletedAuctionIds = draft.tournament.auctions
        .filter((a) => a.status !== 'COMPLETED' && a.status !== 'CANCELLED')
        .map((a) => a.id);

      if (nonCompletedAuctionIds.length > 0) {
        await tx.auctionLot.updateMany({
          where: {
            playerId: oldAlloc.playerId,
            auctionId: { in: nonCompletedAuctionIds },
            status: LotStatus.WITHDRAWN
          },
          data: { status: LotStatus.QUEUED }
        });
      }

      // 3. Mark old allocation CORRECTED_REVERSED and update card playerId
      await tx.marqueeAllocation.update({
        where: { id: oldAlloc.id },
        data: {
          status: 'CORRECTED_REVERSED',
          correctedAt: now,
          correctedById: params.actorId,
          correctionReason: cleanReason
        }
      });

      // Remove old card relation constraint by creating replacement allocation on a refreshed card link?
      // Wait: MarqueeAllocation.cardId is @unique! Let's check: instead of failing @unique on cardId,
      // update the card's playerId AND update/delete-or-replace? No — keep history!
      // Wait: If cardId is @unique on MarqueeAllocation, creating a second MarqueeAllocation with the same cardId would violate @unique!
      // Let's check: update the existing MarqueeAllocation OR remove @unique on cardId?
      // Wait: right now in DB schema, MarqueeAllocation.cardId has @unique!
      // Let's handle that cleanly: create a replacement MarqueeDraftCard or drop @unique on cardId?
      // Even cleaner: we can update `MarqueeAllocation`? No, we want to keep the old record for history OR we can check if dropping unique on cardId or updating `oldAlloc`?
      // Let's check Section 11: "Record the original and updated allocation. Record who performed the correction and when. Maintain an audit trail."
      // Updating `MarqueeDraftAuditLog` records the complete original & updated allocation, AND if we remove `@unique` on `MarqueeAllocation.cardId` (or keep partial unique `WHERE status = 'MARQUEE_ALLOCATED'`), then BOTH `oldAlloc` (`CORRECTED_REVERSED`) and `newAlloc` (`MARQUEE_ALLOCATED`) coexist cleanly in `MarqueeAllocation`!
      // Let's verify in migration right after writing this file!

      if (oldAlloc.cardId) {
        await tx.marqueeDraftCard.update({
          where: { id: oldAlloc.cardId },
          data: { playerId: newPlayer.id }
        });
      }

      const newPurchase = await tx.purchase.create({
        data: {
          lotId: null,
          teamId: oldAlloc.teamId,
          playerId: newPlayer.id,
          purchasePrice: feeBigInt,
          acquisitionType: 'MARQUEE_DRAFT',
          soldAt: now,
          posterStatus: 'PENDING',
          posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef
        }
      });

      await tx.marqueeAllocation.create({
        data: {
          draftId: draft.id,
          cardId: oldAlloc.cardId,
          teamId: oldAlloc.teamId,
          playerId: newPlayer.id,
          selectionPosition: oldAlloc.selectionPosition,
          allocationFee: feeBigInt,
          isDirectAllocation: oldAlloc.isDirectAllocation,
          allocationMethod: oldAlloc.allocationMethod,
          status: 'MARQUEE_ALLOCATED',
          purchaseId: newPurchase.id,
          allocatedAt: now
        }
      });

      await tx.player.update({
        where: { id: newPlayer.id },
        data: { allocationStatus: 'MARQUEE_ALLOCATED' }
      });

      await tx.auctionLot.updateMany({
        where: {
          playerId: newPlayer.id,
          status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD] }
        },
        data: { status: LotStatus.WITHDRAWN }
      });

      const finalBalance = balanceAfterReversal - feeBigInt;
      await tx.team.update({
        where: { id: oldAlloc.teamId },
        data: { remainingPurse: finalBalance }
      });

      await tx.purseLedger.create({
        data: {
          teamId: oldAlloc.teamId,
          purchaseId: newPurchase.id,
          actorId: params.actorId,
          entryType: 'MARQUEE_ALLOCATION',
          amount: -feeBigInt,
          balanceAfter: finalBalance,
          description: `Corrected Marquee Allocation (${draft.categoryLabel}): ${newPlayer.fullName}`,
          reason: cleanReason
        }
      });

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: { version: { increment: 1 } }
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'ALLOCATION_CORRECTED',
          reason: cleanReason,
          details: {
            teamId: oldAlloc.teamId,
            teamName: oldAlloc.team.name,
            cardNumber: oldAlloc.card?.cardNumber ?? null,
            originalPlayerId: oldAlloc.playerId,
            originalPlayerName: oldAlloc.player.fullName,
            updatedPlayerId: newPlayer.id,
            updatedPlayerName: newPlayer.fullName
          }
        }
      });

      return {
        tournamentId: draft.tournamentId,
        categoryKey: draft.categoryKey,
        oldPurchaseId: oldAlloc.purchaseId || null,
        newPurchaseId: newPurchase.id,
        auctionIds: draft.tournament.auctions.map((a) => a.id)
      };
    });

    import('../posters/posterService')
      .then(async ({ PosterService }) => {
        if (txRes.oldPurchaseId) {
          await PosterService.invalidateReversedPoster(txRes.oldPurchaseId);
        }
        if (txRes.newPurchaseId) {
          void PosterService.generatePosterForPurchase(txRes.newPurchaseId);
        }
      })
      .catch(() => {});

    const publicSnap = await MarqueeDraftService.broadcastPublicState(
      txRes.tournamentId,
      txRes.categoryKey
    );
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(txRes.tournamentId, txRes.categoryKey),
      SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED,
      { type: 'ALLOCATION_CORRECTED', draft: publicSnap }
    );

    if (txRes.auctionIds.length > 0) {
      const { AuctionService } = await import('../auctions/auctionService');
      for (const auctionId of txRes.auctionIds) {
        await AuctionService.broadcastSnapshot(auctionId).catch(() => {});
      }
    }

    return publicSnap;
  }

  /**
   * HOST: Toggle public spectator visibility
   */
  static async updateVisibility(params: {
    draftId: string;
    actorId: string;
    isPublicVisible: boolean;
  }) {
    const updated = await prisma.$transaction(async (tx) => {
      const draft = await tx.marqueeDraft.update({
        where: { id: params.draftId },
        data: {
          isPublicVisible: params.isPublicVisible,
          version: { increment: 1 }
        }
      });
      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: params.isPublicVisible ? 'PUBLIC_VISIBILITY_ENABLED' : 'PUBLIC_VISIBILITY_DISABLED',
          details: { isPublicVisible: params.isPublicVisible }
        }
      });
      return draft;
    });

    return MarqueeDraftService.broadcastPublicState(updated.tournamentId, updated.categoryKey);
  }
}
