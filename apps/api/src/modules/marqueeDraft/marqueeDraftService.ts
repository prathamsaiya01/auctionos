import crypto from 'crypto';
import { prisma } from '@auctionos/database';
import {
  LotStatus,
  MarqueeDraftCardDto,
  MarqueeDraftSnapshotDto,
  MarqueeTeamRef,
  SOCKET_EVENTS,
  SOCKET_ROOMS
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
                allocationStatus: true
              }
            }
          },
          orderBy: { cardNumber: 'asc' }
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
                allocationStatus: true
              }
            }
          },
          orderBy: [{ selectionPosition: 'asc' }, { allocatedAt: 'asc' }]
        }
      }
    });
  }

  /**
   * Strictly sanitizes snapshot based on viewer role and reveal status.
   * CRITICAL SECURITY INVARIANT: Owners & spectators NEVER receive playerId or player before REVEALED/COMPLETED.
   */
  static async buildSnapshot(
    tournamentId: string,
    categoryKey: string,
    viewerRole: 'HOST' | 'OWNER' | 'SPECTATOR'
  ): Promise<MarqueeDraftSnapshotDto> {
    const normalizedKey = normalizeMarqueeCategoryKey(categoryKey);
    const [tournament, allTeams, draft] = await Promise.all([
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
      })
    ]);

    if (!tournament) {
      throw httpError(404, 'Tournament not found.');
    }

    const teamMap = new Map<string, MarqueeTeamRef>(allTeams.map((t) => [t.id, t]));

    if (!draft) {
      const participatingTeams = allTeams;
      return {
        id: null,
        tournamentId,
        tournamentName: tournament.name,
        categoryKey: normalizedKey,
        categoryLabel: getCategoryLabel(normalizedKey),
        status: 'NOT_CONFIGURED',
        version: 1,
        isRevealed: false,
        isPublicVisible: false,
        allocationFee: 0,
        cardBackImageUrl: null,
        cardFrontImageUrl: null,
        ceremonyBgImageUrl: null,
        participatingTeamIds: participatingTeams.map((t) => t.id),
        participatingTeams,
        totalFranchises: participatingTeams.length,
        totalCards: 0,
        selectedCount: 0,
        remainingCount: 0,
        currentTurnPosition: null,
        currentTurnTeamId: null,
        currentTurnTeam: null,
        configLockedAt: null,
        orderDrawnAt: null,
        selectionStartedAt: null,
        revealedAt: null,
        completedAt: null,
        cards: [],
        selectionOrder: [],
        allocations: []
      };
    }

    const isRevealed = draft.status === 'REVEALED' || draft.status === 'COMPLETED';
    const canSeePrivatePlayers = viewerRole === 'HOST' || isRevealed;

    const configuredIds = Array.isArray(draft.participatingTeamIds)
      ? (draft.participatingTeamIds as string[])
      : allTeams.map((t) => t.id);

    const participatingTeams: MarqueeTeamRef[] = configuredIds
      .map((id) => teamMap.get(id))
      .filter((t): t is MarqueeTeamRef => Boolean(t));

    const cards: MarqueeDraftCardDto[] = draft.cards.map((c) => ({
      id: c.id,
      cardNumber: c.cardNumber,
      status: c.status as any,
      selectedByTeamId: c.selectedByTeamId || null,
      selectedByTeam: c.selectedByTeam || null,
      selectionPosition: c.selectionPosition ?? null,
      allocationMethod: (c as any).allocationMethod || 'OWNER',
      allocatedByUserId: viewerRole === 'HOST' ? (c as any).allocatedByUserId || null : null,
      allocationReason: viewerRole === 'HOST' ? (c as any).allocationReason || null : null,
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
              allocationStatus: c.player.allocationStatus
            }
          : null
    }));

    const selectedCount = cards.filter((c) => c.status !== 'AVAILABLE').length;
    const totalCards = cards.length;

    const allocations = canSeePrivatePlayers
      ? draft.allocations.map((a) => ({
          id: a.id,
          cardId: a.cardId,
          cardNumber: a.card?.cardNumber ?? null,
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
        }))
      : [];

    return {
      id: draft.id,
      tournamentId: draft.tournamentId,
      tournamentName: draft.tournament.name,
      categoryKey: draft.categoryKey,
      categoryLabel: draft.categoryLabel,
      status: draft.status as any,
      version: draft.version,
      isRevealed,
      isPublicVisible: draft.isPublicVisible,
      allocationFee: Number(draft.allocationFee),
      cardBackImageUrl: draft.cardBackImageUrl || null,
      cardFrontImageUrl: draft.cardFrontImageUrl || null,
      ceremonyBgImageUrl: draft.ceremonyBgImageUrl || null,
      participatingTeamIds: configuredIds,
      participatingTeams,
      totalFranchises: participatingTeams.length || draft.participatingTeamCount,
      totalCards,
      selectedCount,
      remainingCount: Math.max(0, totalCards - selectedCount),
      currentTurnPosition: draft.currentTurnPosition ?? null,
      currentTurnTeamId: draft.currentTurnTeamId ?? null,
      currentTurnTeam: draft.currentTurnTeam || null,
      configLockedAt: draft.configLockedAt ? draft.configLockedAt.toISOString() : null,
      orderDrawnAt: draft.orderDrawnAt ? draft.orderDrawnAt.toISOString() : null,
      selectionStartedAt: draft.selectionStartedAt ? draft.selectionStartedAt.toISOString() : null,
      revealedAt: draft.revealedAt ? draft.revealedAt.toISOString() : null,
      completedAt: draft.completedAt ? draft.completedAt.toISOString() : null,
      cards,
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
   * Emits sanitized public/owner snapshot to Socket.IO & Redis pub/sub
   */
  static async broadcastPublicState(tournamentId: string, categoryKey: string) {
    const publicSnap = await MarqueeDraftService.buildSnapshot(tournamentId, categoryKey, 'OWNER');
    MarqueeDraftService.emitRoomsEvent(
      MarqueeDraftService.getRooms(tournamentId, categoryKey),
      SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT,
      publicSnap
    );
    return publicSnap;
  }

  /**
   * HOST WORKSPACE: Includes private card-to-player mappings, eligible players, teams + purse balances, and audit logs.
   */
  static async getHostWorkspace(tournamentIdOrSlug: string, requestedCategory?: string | null) {
    const ctx = await resolveMarqueeContext(tournamentIdOrSlug, requestedCategory);
    const targetTournamentId = ctx.activeCategory.targetTournamentId;
    const categoryKey = ctx.activeCategory.categoryKey;

    const [snapshot, tournamentMeta, teamsRaw, playersRaw, otherDraftCards] = await Promise.all([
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
      }),
      prisma.player.findMany({
        where: { tournamentId: targetTournamentId, isActive: true },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true, teamId: true, acquisitionType: true } },
          lots: { select: { id: true, status: true } }
        },
        orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
      }),
      prisma.marqueeDraftCard.findMany({
        where: {
          draft: {
            tournamentId: targetTournamentId,
            categoryKey: { not: categoryKey }
          },
          playerId: { not: null }
        },
        select: { playerId: true, draft: { select: { categoryKey: true, categoryLabel: true } } }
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
        logoUrl: t.logoUrl,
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

    const reservedElsewhereMap = new Map<string, string>();
    for (const c of otherDraftCards) {
      if (c.playerId) {
        reservedElsewhereMap.set(c.playerId, c.draft.categoryLabel);
      }
    }

    const players = playersRaw.map((p) => {
      const hasActivePurchase = p.purchases.length > 0;
      const hasActiveLot = p.lots.some((l) => l.status === LotStatus.ACTIVE);
      const isAllocated = p.allocationStatus === 'MARQUEE_ALLOCATED' || hasActivePurchase;
      const categoryCompatible = isPlayerCategoryCompatible(p.playerCategory, categoryKey);
      const isMarqueeClassified = isPlayerMarqueeClassified(p);
      const reservedInOtherCategory = reservedElsewhereMap.get(p.id) || null;

      return {
        id: p.id,
        playerNumber: p.playerNumber,
        fullName: p.fullName,
        displayName: p.displayName,
        photoUrl: p.photoUrl,
        role: p.role,
        playerCategory: p.playerCategory,
        isMarquee: isMarqueeClassified,
        marqueeCardNo: p.marqueeCardNo ?? null,
        city: p.city,
        basePrice: Number(p.basePrice),
        allocationStatus: p.allocationStatus,
        categoryCompatible,
        reservedInOtherCategory,
        isEligibleForDraft:
          !isAllocated &&
          !hasActiveLot &&
          categoryCompatible &&
          isMarqueeClassified &&
          !reservedInOtherCategory
      };
    });

    const auditLogs = snapshot.id
      ? await prisma.marqueeDraftAuditLog.findMany({
          where: { draftId: snapshot.id },
          include: { actor: { select: { id: true, fullName: true, email: true, role: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100
        })
      : [];

    return {
      context: ctx,
      currency: tournamentMeta?.currency || 'INR',
      draft: snapshot,
      teams,
      players,
      auditLogs: auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        reason: l.reason,
        details: l.details,
        createdAt: l.createdAt.toISOString(),
        actor: l.actor
      }))
    };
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
      const draft = await prisma.marqueeDraft.findUnique({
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
      });

      const isConfigured =
        Boolean(draft) &&
        draft!.status !== 'NOT_CONFIGURED' &&
        draft!.status !== 'CONFIGURATION_IN_PROGRESS';

      return {
        isPublicVisible: Boolean(draft?.isPublicVisible && isConfigured),
        status: draft?.status || 'NOT_CONFIGURED',
        categoryKey,
        categoryLabel: ctx.activeCategory.categoryLabel,
        targetTournamentId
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
      select: { currency: true }
    });

    return {
      context: ctx,
      currency: tournamentMeta?.currency || 'INR',
      draft: draftSnap,
      myTeamIds
    };
  }

  /**
   * HOST: Save draft setup & private player-to-card mappings (before lock).
   */
  static async saveConfiguration(params: {
    tournamentId: string;
    categoryKey: string;
    actorId: string;
    participatingTeamIds: string[];
    assignments: Array<{ cardNumber: number; playerId: string | null }>;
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

    const uniqueTeamIds = Array.from(new Set(params.participatingTeamIds.filter(Boolean)));
    if (uniqueTeamIds.length < 2) {
      throw httpError(400, 'At least 2 participating franchises are required for a Marquee Draft.');
    }

    const fee = Math.max(0, Math.round(Number(params.allocationFee || 0)));

    // Verify all participating teams belong to targetTournamentId & have purse/squad capacity
    const [teams, tournamentMeta] = await Promise.all([
      prisma.team.findMany({
        where: { id: { in: uniqueTeamIds }, tournamentId: targetTournamentId },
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

    if (teams.length !== uniqueTeamIds.length) {
      throw httpError(400, 'One or more participating franchises do not belong to this tournament category.');
    }

    const primaryAuction = tournamentMeta?.auctions?.[0];
    for (const t of teams) {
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
      const availableBalance = Number(t.initialPurse) - amountSpent;
      if (fee > availableBalance) {
        throw httpError(
          400,
          `Franchise ${t.name} has insufficient available balance (₹${availableBalance.toLocaleString()}) for ₹${fee.toLocaleString()} marquee fee.`
        );
      }
    }

    // Validate card assignments
    const cardCount = uniqueTeamIds.length;
    const seenCardNumbers = new Set<number>();
    const seenPlayerIds = new Set<string>();
    const normalizedAssignments: Array<{ cardNumber: number; playerId: string | null }> = [];

    for (const a of params.assignments || []) {
      if (!Number.isInteger(a.cardNumber) || a.cardNumber < 1 || a.cardNumber > cardCount) {
        throw httpError(400, `Invalid card number ${a.cardNumber}. Must be between 1 and ${cardCount}.`);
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
      normalizedAssignments.push({ cardNumber: a.cardNumber, playerId: pid });
    }

    // Ensure every card 1..cardCount exists
    for (let num = 1; num <= cardCount; num++) {
      if (!seenCardNumbers.has(num)) {
        normalizedAssignments.push({ cardNumber: num, playerId: null });
      }
    }
    normalizedAssignments.sort((a, b) => a.cardNumber - b.cardNumber);

    // Validate every assigned playerId
    const assignedPlayerIds = Array.from(seenPlayerIds);
    if (assignedPlayerIds.length > 0) {
      const [dbPlayers, conflictingOtherDraftCards] = await Promise.all([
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
        })
      ]);

      const playerMap = new Map(dbPlayers.map((p) => [p.id, p]));
      for (const pid of assignedPlayerIds) {
        const p = playerMap.get(pid);
        if (!p) {
          throw httpError(400, 'Assigned player does not belong to this tournament or is inactive.');
        }
        if (p.allocationStatus === 'MARQUEE_ALLOCATED' || p.purchases.length > 0) {
          throw httpError(400, `Player ${p.fullName} is already allocated or sold.`);
        }
        if (p.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          throw httpError(400, `Player ${p.fullName} is currently active in a live auction lot.`);
        }
        if (!isPlayerCategoryCompatible(p.playerCategory, categoryKey)) {
          throw httpError(
            400,
            `Player ${p.fullName} (${p.playerCategory}) is not eligible for the ${categoryLabel} draft.`
          );
        }
        if (!isPlayerMarqueeClassified(p)) {
          throw httpError(
            400,
            `Player ${p.fullName} is classified as REGULAR. Only MARQUEE players can be assigned to mystery cards.`
          );
        }
      }

      if (conflictingOtherDraftCards.length > 0) {
        const conflict = conflictingOtherDraftCards[0];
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

      const draft = existing
        ? await tx.marqueeDraft.update({
            where: { id: existing.id },
            data: {
              categoryLabel,
              status: 'CONFIGURATION_IN_PROGRESS',
              allocationFee: BigInt(fee),
              cardBackImageUrl: params.cardBackImageUrl ?? existing.cardBackImageUrl,
              cardFrontImageUrl: params.cardFrontImageUrl ?? existing.cardFrontImageUrl,
              ceremonyBgImageUrl: params.ceremonyBgImageUrl ?? existing.ceremonyBgImageUrl,
              isPublicVisible:
                params.isPublicVisible !== undefined ? params.isPublicVisible : existing.isPublicVisible,
              participatingTeamIds: uniqueTeamIds,
              participatingTeamCount: cardCount,
              version: { increment: 1 }
            }
          })
        : await tx.marqueeDraft.create({
            data: {
              tournamentId: targetTournamentId,
              categoryKey,
              categoryLabel,
              status: 'CONFIGURATION_IN_PROGRESS',
              allocationFee: BigInt(fee),
              cardBackImageUrl: params.cardBackImageUrl || null,
              cardFrontImageUrl: params.cardFrontImageUrl || null,
              ceremonyBgImageUrl: params.ceremonyBgImageUrl || null,
              isPublicVisible: Boolean(params.isPublicVisible),
              participatingTeamIds: uniqueTeamIds,
              participatingTeamCount: cardCount
            }
          });

      await tx.marqueeDraftCard.deleteMany({ where: { draftId: draft.id } });
      await tx.marqueeDraftCard.createMany({
        data: normalizedAssignments.map((a) => ({
          draftId: draft.id,
          cardNumber: a.cardNumber,
          playerId: a.playerId,
          status: 'AVAILABLE'
        }))
      });

      await tx.marqueeDraftAuditLog.create({
        data: {
          draftId: draft.id,
          actorId: params.actorId,
          action: 'CONFIGURATION_SAVED',
          details: {
            categoryKey,
            participatingTeamCount: cardCount,
            assignedCardsCount: assignedPlayerIds.length,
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
                  purchases: { where: { isReversed: false }, select: { id: true } },
                  lots: { select: { id: true, status: true } }
                }
              }
            },
            orderBy: { cardNumber: 'asc' }
          }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');
      if (draft.status !== 'CONFIGURATION_IN_PROGRESS') {
        throw httpError(409, `Cannot lock configuration from status ${draft.status}.`);
      }

      const teamIds = Array.isArray(draft.participatingTeamIds)
        ? (draft.participatingTeamIds as string[])
        : [];
      if (teamIds.length < 2) {
        throw httpError(400, 'At least 2 participating franchises are required before locking.');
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

      const seenPlayers = new Set<string>();
      for (const c of draft.cards) {
        const p = c.player!;
        if (seenPlayers.has(p.id)) {
          throw httpError(400, 'Duplicate player detected across mystery cards.');
        }
        seenPlayers.add(p.id);
        if (!p.isActive || p.allocationStatus === 'MARQUEE_ALLOCATED' || p.purchases.length > 0) {
          throw httpError(400, `Assigned player ${p.fullName} is no longer eligible.`);
        }
        if (p.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          throw httpError(400, `Assigned player ${p.fullName} is currently active in a live auction lot.`);
        }
        if (!isPlayerCategoryCompatible(p.playerCategory, draft.categoryKey)) {
          throw httpError(400, `Player ${p.fullName} does not match category ${draft.categoryLabel}.`);
        }
        if (!isPlayerMarqueeClassified(p)) {
          throw httpError(
            400,
            `Player ${p.fullName} is classified as REGULAR. Only MARQUEE players can be assigned to mystery cards.`
          );
        }
      }

      const now = new Date();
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
            totalFranchises: teamIds.length,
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
        include: { selectionOrders: true }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');

      if (draft.status !== 'CONFIGURATION_LOCKED') {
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
   * DEPRECATED FOR OWNERS: Franchise owners have view-only access for the Marquee Player Draft.
   * All hidden Marquee Jersey Card selections and assignments are exclusively Host-controlled
   * via `manualAllocateCard`.
   */
  static async selectCard(_params: {
    draftId: string;
    cardId: string;
    actorUserId: string;
  }) {
    throw httpError(
      403,
      'Franchise owners have view-only access. Only the Tournament Host may manually select and assign Marquee Jersey Cards on behalf of franchises.'
    );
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
   * HOST: Simultaneous Grand Reveal & Idempotent Atomic Squad Allocation + Purse Ledger updates.
   */
  static async triggerGrandReveal(params: { draftId: string; actorId: string }) {
    // Phase 1: Lock draft & check idempotency / transition READY_FOR_REVEAL -> REVEAL_IN_PROGRESS
    const phase1 = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
      const draft = await tx.marqueeDraft.findUnique({
        where: { id: params.draftId },
        include: {
          cards: { orderBy: { cardNumber: 'asc' } },
          selectionOrders: { orderBy: { position: 'asc' } }
        }
      });

      if (!draft) throw httpError(404, 'Marquee draft not found.');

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

      await tx.marqueeDraft.update({
        where: { id: draft.id },
        data: {
          status: 'REVEAL_IN_PROGRESS',
          revealStartedAt: new Date(),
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

    // Phase 2: Atomic reveal commit + squad allocations + purse ledger + pool removal
    try {
      const committed = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "MarqueeDraft" WHERE id = ${params.draftId} FOR UPDATE`;
        const draft = await tx.marqueeDraft.findUnique({
          where: { id: params.draftId },
          include: {
            cards: {
              include: { player: true, selectedByTeam: true },
              orderBy: { cardNumber: 'asc' }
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
        if (draft.status === 'REVEALED' || draft.status === 'COMPLETED') {
          return { alreadyRevealed: true, draft, allocationsCreated: [] as any[] };
        }
        if (draft.status !== 'REVEAL_IN_PROGRESS') {
          throw httpError(409, `Unexpected draft status during reveal commit: ${draft.status}`);
        }

        const selectedCards = draft.cards.filter(
          (c) => c.status === 'SELECTED' && c.selectedByTeamId && c.playerId && c.player
        );
        const teamIds = selectedCards.map((c) => c.selectedByTeamId!);
        const playerIds = selectedCards.map((c) => c.playerId!);

        // Lock all participating teams cleanly in sorted ID order to avoid deadlocks
        const sortedTeamIds = [...teamIds].sort();
        for (const tid of sortedTeamIds) {
          await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${tid} FOR UPDATE`;
        }

        const [teams, existingPurchases, existingMarqueeAllocs] = await Promise.all([
          tx.team.findMany({
            where: { id: { in: sortedTeamIds } },
            include: {
              purchases: { where: { isReversed: false }, select: { playerId: true, purchasePrice: true } }
            }
          }),
          tx.purchase.findMany({
            where: { playerId: { in: playerIds }, isReversed: false },
            select: { playerId: true }
          }),
          tx.marqueeAllocation.findMany({
            where: { playerId: { in: playerIds }, status: 'MARQUEE_ALLOCATED' },
            select: { playerId: true }
          })
        ]);

        if (existingPurchases.length > 0 || existingMarqueeAllocs.length > 0) {
          throw httpError(409, 'One or more mapped marquee players have already been allocated or sold.');
        }

        const teamMap = new Map(teams.map((t) => [t.id, t]));
        const feeBigInt = draft.allocationFee;
        const feeNum = Number(feeBigInt);
        const primaryAuction = draft.tournament.auctions?.[0];
        const now = new Date();
        const allocationsCreated: Array<{ teamId: string; playerId: string; playerName: string; teamName: string; purchaseId: string }> = [];

        for (const card of selectedCards) {
          const team = teamMap.get(card.selectedByTeamId!);
          const player = card.player!;
          if (!team) throw httpError(400, 'Selected franchise no longer exists.');

          const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(team.purchases);
          const { maxSquadSize } = resolveTeamSquadLimits({
            teamMinSquadSize: team.minSquadSize,
            teamMaxSquadSize: team.maxSquadSize,
            auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
            auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
            tournamentMinSquadLimit: draft.tournament.settings?.minSquadLimit,
            tournamentMaxSquadLimit: draft.tournament.settings?.maxSquadLimit
          });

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

          // 1. Flip card to REVEALED
          await tx.marqueeDraftCard.update({
            where: { id: card.id },
            data: { status: 'REVEALED', revealedAt: now }
          });

          // 2. Create non-auction Purchase record so squad, purse, and financials reflect atomically
          const purchase = await tx.purchase.create({
            data: {
              lotId: null,
              teamId: team.id,
              playerId: player.id,
              purchasePrice: feeBigInt,
              acquisitionType: 'MARQUEE_DRAFT',
              soldAt: now,
              posterStatus: null
            }
          });

          // 3. Create authoritative MarqueeAllocation record
          await tx.marqueeAllocation.create({
            data: {
              draftId: draft.id,
              cardId: card.id,
              teamId: team.id,
              playerId: player.id,
              selectionPosition: card.selectionPosition,
              allocationFee: feeBigInt,
              allocationMethod: (card as any).allocationMethod || 'OWNER',
              allocatedByUserId: (card as any).allocatedByUserId || null,
              allocationReason: (card as any).allocationReason || null,
              status: 'MARQUEE_ALLOCATED',
              purchaseId: purchase.id,
              allocatedAt: now
            }
          });

          // 4. Mark player MARQUEE_ALLOCATED & withdraw any queued/unsold auction lots so they cannot be auctioned again
          await tx.player.update({
            where: { id: player.id },
            data: { allocationStatus: 'MARQUEE_ALLOCATED' }
          });

          await tx.auctionLot.updateMany({
            where: {
              playerId: player.id,
              status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD] }
            },
            data: { status: LotStatus.WITHDRAWN }
          });

          // 5. Update team remainingPurse & record PurseLedger entry
          const newAmountSpent = BigInt(amountSpent) + feeBigInt;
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
              amount: -feeBigInt,
              balanceAfter: newRemainingPurse,
              description: `Marquee Draft (${draft.categoryLabel}): ${player.fullName}${feeNum > 0 ? ` (Fee ₹${feeNum.toLocaleString()})` : ' (Zero fee)'}`
            }
          });

          allocationsCreated.push({
            teamId: team.id,
            playerId: player.id,
            playerName: player.fullName,
            teamName: team.name,
            purchaseId: purchase.id
          });
        }

        // Flip draft to REVEALED -> COMPLETED atomically
        await tx.marqueeDraft.update({
          where: { id: draft.id },
          data: {
            status: 'COMPLETED',
            revealedAt: now,
            revealedById: params.actorId,
            completedAt: now,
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
              allocationFee: feeNum,
              allocationsCount: allocationsCreated.length,
              allocations: allocationsCreated
            }
          }
        });

        return {
          alreadyRevealed: false,
          draft,
          allocationsCreated,
          auctionIds: draft.tournament.auctions.map((a) => a.id)
        };
      });

      const publicSnap = await MarqueeDraftService.broadcastPublicState(
        phase1.tournamentId,
        phase1.categoryKey
      );

      if (!committed.alreadyRevealed) {
        MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED, publicSnap);
        MarqueeDraftService.emitRoomsEvent(rooms, SOCKET_EVENTS.MARQUEE_PLAYER_ALLOCATED, {
          draftId: publicSnap.id,
          tournamentId: publicSnap.tournamentId,
          categoryKey: publicSnap.categoryKey,
          allocations: publicSnap.allocations
        });

        // Sync live auction rooms & purses cleanly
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

      return { alreadyRevealed: false, draft: publicSnap };
    } catch (err) {
      // Roll REVEAL_IN_PROGRESS safely back to READY_FOR_REVEAL if Phase 2 aborted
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
      if (!isPlayerMarqueeClassified(newPlayer)) {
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

      await tx.marqueeDraftCard.update({
        where: { id: oldAlloc.cardId },
        data: { playerId: newPlayer.id }
      });

      const newPurchase = await tx.purchase.create({
        data: {
          lotId: null,
          teamId: oldAlloc.teamId,
          playerId: newPlayer.id,
          purchasePrice: feeBigInt,
          acquisitionType: 'MARQUEE_DRAFT',
          soldAt: now,
          posterStatus: null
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
            cardNumber: oldAlloc.card.cardNumber,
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
        auctionIds: draft.tournament.auctions.map((a) => a.id)
      };
    });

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
