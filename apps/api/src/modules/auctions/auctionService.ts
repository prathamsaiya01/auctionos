import { prisma } from '@auctionos/database';
import {
  AuctionStatus,
  LotStatus,
  BidSource,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  AuctionSnapshot,
  DEFAULT_FIXED_BID_INCREMENT,
  OFFICIAL_CANVA_TEMPLATES,
  UserRole,
  resolveUnifiedLifecyclePhase
} from '@auctionos/shared';
import {
  validateBid,
  calculateNextBid,
  resolveConfiguredBidIncrement,
  calculatePurseState,
  aggregateAuthoritativePurchases
} from '@auctionos/auction-engine';
import { getIO } from '../../sockets/socketServer';
import { formatPlayerStatistics } from '../players/playerSerializer';
import { ChatService } from '../chat/chatService';
import { ReactionService } from '../chat/reactionService';
import { AuctionSequenceService } from './auctionSequenceService';
import { PosterService } from '../posters/posterService';
import {
  buildTeamPurseSnapshot,
  resolveTeamSquadLimits,
  resolveTournamentMinBasePrice
} from './purseHelper';

interface AuctionTimerState {
  auctionId: string;
  durationSeconds: number;
  deadlineMs: number;
  remainingMs: number;
  isPaused: boolean;
  activeLotId: string | null;
}

const auctionTimers = new Map<string, AuctionTimerState>();

export const DEFAULT_SOLD_AUDIO_DURATION_SECONDS = 157.776;
export const SOLD_AUDIO_SEGMENT_SECONDS = 4;

/**
 * Pure deterministic 4-second segment allocator for sequential SOLD audio playback.
 * Handles final partial segments safely without seeking past duration and wraps to 0:00.
 */
export function computeNextSoldAudioSegment(params: {
  currentCursorSeconds: number;
  durationSeconds?: number | null;
  playCount?: number | null;
}): {
  segmentStart: number;
  segmentEnd: number;
  nextCursor: number;
  durationSeconds: number;
  playCount: number;
} {
  const duration =
    typeof params.durationSeconds === 'number' && Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
      ? Number(params.durationSeconds.toFixed(3))
      : DEFAULT_SOLD_AUDIO_DURATION_SECONDS;

  let start =
    typeof params.currentCursorSeconds === 'number' &&
    Number.isFinite(params.currentCursorSeconds) &&
    params.currentCursorSeconds >= 0
      ? Number(params.currentCursorSeconds.toFixed(3))
      : 0;

  if (start >= duration || duration - start < 0.25) {
    start = 0;
  }

  const segmentEnd = Number(Math.min(start + SOLD_AUDIO_SEGMENT_SECONDS, duration).toFixed(3));
  const nextCursor = segmentEnd >= duration - 0.05 ? 0 : segmentEnd;
  const playCount = Math.max(0, Math.floor(Number(params.playCount) || 0)) + 1;

  return {
    segmentStart: start,
    segmentEnd,
    nextCursor,
    durationSeconds: duration,
    playCount
  };
}

export class AuctionService {
  /**
   * Authoritative timer state helpers
   */
  static getOrCreateTimer(auctionId: string, activeLotId?: string | null, countdownSecondsConfig?: number): AuctionTimerState {
    let timer = auctionTimers.get(auctionId);
    const duration = countdownSecondsConfig && countdownSecondsConfig > 0 ? countdownSecondsConfig : 15;

    if (!timer) {
      timer = {
        auctionId,
        durationSeconds: duration,
        deadlineMs: Date.now() + duration * 1000,
        remainingMs: duration * 1000,
        isPaused: false,
        activeLotId: activeLotId || null,
      };
      auctionTimers.set(auctionId, timer);
    } else if (activeLotId && timer.activeLotId !== activeLotId) {
      timer.activeLotId = activeLotId;
      timer.durationSeconds = duration;
      timer.deadlineMs = Date.now() + duration * 1000;
      timer.remainingMs = duration * 1000;
      timer.isPaused = false;
    }
    return timer;
  }

  static resetTimer(auctionId: string, activeLotId?: string | null, durationSeconds = 15): AuctionTimerState {
    const timer: AuctionTimerState = {
      auctionId,
      durationSeconds,
      deadlineMs: Date.now() + durationSeconds * 1000,
      remainingMs: durationSeconds * 1000,
      isPaused: false,
      activeLotId: activeLotId || null,
    };
    auctionTimers.set(auctionId, timer);
    return timer;
  }

  static pauseTimer(auctionId: string) {
    const timer = auctionTimers.get(auctionId);
    if (timer) {
      timer.isPaused = true;
      timer.remainingMs = Math.max(0, timer.deadlineMs - Date.now());
    }
  }

  static resumeTimer(auctionId: string) {
    const timer = auctionTimers.get(auctionId);
    if (timer) {
      timer.isPaused = false;
      timer.deadlineMs = Date.now() + timer.remainingMs;
    }
  }

  static stopTimer(auctionId: string) {
    const timer = auctionTimers.get(auctionId);
    if (timer) {
      timer.deadlineMs = 0;
      timer.remainingMs = 0;
    }
  }

  /**
   * Updates live auction mode and/or countdown cycle duration cleanly and syncs active timers
   */
  static async updateSettings(
    auctionId: string,
    updates: {
      mode?: string;
      countdownSeconds?: number;
      maxSquadLimit?: number;
      minSquadLimit?: number;
      minBasePrice?: number;
    },
    userId?: string
  ) {
    const existing = await prisma.auction.findUnique({
      where: { id: auctionId },
      select: {
        id: true,
        tournamentId: true,
        status: true,
        isPaused: true,
        currentLotId: true,
        mode: true,
        countdownSeconds: true,
        rules: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } }
      }
    });
    if (!existing) throw new Error('Auction not found');

    const data: Record<string, any> = {
      version: { increment: 1 }
    };
    if (updates.mode) data.mode = updates.mode;
    if (typeof updates.countdownSeconds === 'number') data.countdownSeconds = updates.countdownSeconds;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.auction.update({
        where: { id: auctionId },
        data
      });

      const hasRuleUpdate =
        typeof updates.maxSquadLimit === 'number' ||
        typeof updates.minSquadLimit === 'number' ||
        typeof updates.minBasePrice === 'number';

      if (hasRuleUpdate) {
        const nextMinSquad = updates.minSquadLimit ?? existing.rules?.minSquadLimit ?? 5;
        const nextMaxSquad = updates.maxSquadLimit ?? existing.rules?.maxSquadLimit ?? 15;
        if (nextMinSquad > nextMaxSquad) {
          throw new Error('Minimum squad limit cannot exceed maximum squad limit.');
        }

        await tx.auctionRule.upsert({
          where: { auctionId },
          update: {
            ...(typeof updates.minSquadLimit === 'number' ? { minSquadLimit: updates.minSquadLimit } : {}),
            ...(typeof updates.maxSquadLimit === 'number' ? { maxSquadLimit: updates.maxSquadLimit } : {}),
            ...(typeof updates.minBasePrice === 'number' ? { minBasePrice: BigInt(Math.round(updates.minBasePrice)) } : {})
          },
          create: {
            auctionId,
            incrementType: 'PRICE_TIER',
            fixedIncrement: BigInt(DEFAULT_FIXED_BID_INCREMENT),
            minSquadLimit: nextMinSquad,
            maxSquadLimit: nextMaxSquad,
            minBasePrice:
              typeof updates.minBasePrice === 'number'
                ? BigInt(Math.round(updates.minBasePrice))
                : null
          }
        });

        await tx.tournamentSettings.updateMany({
          where: { tournamentId: existing.tournamentId },
          data: {
            ...(typeof updates.minSquadLimit === 'number' ? { minSquadLimit: updates.minSquadLimit } : {}),
            ...(typeof updates.maxSquadLimit === 'number' ? { maxSquadLimit: updates.maxSquadLimit } : {}),
            ...(typeof updates.minBasePrice === 'number' ? { minBasePrice: BigInt(Math.round(updates.minBasePrice)) } : {})
          }
        });
      }

      return saved;
    });

    await prisma.auctionAuditLog.create({
      data: {
        auctionId,
        userId: userId || null,
        action: 'UPDATE_SETTINGS',
        details: {
          mode: updated.mode,
          countdownSeconds: updated.countdownSeconds,
          maxSquadLimit: updates.maxSquadLimit,
          minSquadLimit: updates.minSquadLimit,
          minBasePrice: updates.minBasePrice
        }
      }
    });

    if (typeof updates.countdownSeconds === 'number' && updated.status === AuctionStatus.LIVE && updated.currentLotId) {
      if (updated.isPaused) {
        const timer = auctionTimers.get(auctionId);
        if (timer) {
          timer.durationSeconds = updates.countdownSeconds;
          timer.remainingMs = updates.countdownSeconds * 1000;
        }
      } else {
        AuctionService.resetTimer(auctionId, updated.currentLotId, updates.countdownSeconds);
      }
    }

    await AuctionService.broadcastSnapshot(auctionId);
    return await AuctionService.getSnapshot(auctionId);
  }

  /**
   * Builds an authoritative, real-time snapshot of the auction
   */
  static async getSnapshot(auctionId: string): Promise<AuctionSnapshot | null> {
    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        tournament: {
          select: {
            id: true,
            name: true,
            status: true,
            parentTournamentId: true,
            categoryLabel: true,
            parentTournament: { select: { id: true, name: true } },
            currency: true,
            logoUrl: true,
            bannerUrl: true,
            organizerName: true,
            themeJson: true,
            settings: {
              select: {
                minSquadLimit: true,
                maxSquadLimit: true,
                minBasePrice: true,
                basePriceRulesJson: true,
                showcaseConfigJson: true,
                isChatEnabled: true,
                isReactionsEnabled: true
              }
            }
          }
        },
        rules: true,
        lots: {
          include: {
            player: {
              include: { stats: true }
            },
            bids: {
              where: { isReversed: false },
              include: {
                team: { select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true } },
                user: { select: { fullName: true } }
              },
              orderBy: { sequenceNumber: 'desc' }
            }
          },
          orderBy: { sequenceOrder: 'asc' }
        }
      }
    });

    if (!auction) return null;

    // Fetch tournament teams with authoritative non-reversed purchases + marquee draft status
    const [teams, marqueeDraft] = await Promise.all([
      prisma.team.findMany({
        where: { tournamentId: auction.tournamentId },
        include: {
          purchases: {
            where: { isReversed: false },
            select: { playerId: true, purchasePrice: true }
          },
          retainedPlayers: {
            include: { player: true },
            orderBy: { retainedAt: 'asc' }
          }
        },
        orderBy: { name: 'asc' }
      }),
      prisma.marqueeDraft.findFirst({
        where: { tournamentId: auction.tournamentId },
        select: { status: true }
      })
    ]);

    const purchasedPlayerIds = new Set<string>();
    const retainedPlayerIds = new Set<string>();
    for (const tm of teams) {
      for (const pur of tm.purchases) purchasedPlayerIds.add(pur.playerId);
      for (const ret of tm.retainedPlayers || []) retainedPlayerIds.add(ret.playerId);
    }

    const lifecyclePhase = resolveUnifiedLifecyclePhase({
      tournamentStatus: auction.tournament.status,
      auctionStatus: auction.status,
      isAuctionPaused: auction.isPaused,
      marqueeStatus: marqueeDraft?.status
    });

    const activeLot = auction.lots.find((l) => l.status === LotStatus.ACTIVE);
    const highestBid = activeLot?.bids[0];

    const { minSquadSize: minLimit, maxSquadSize: maxLimit } = resolveTeamSquadLimits({
      auctionMinSquadLimit: auction.rules?.minSquadLimit,
      auctionMaxSquadLimit: auction.rules?.maxSquadLimit,
      tournamentMinSquadLimit: auction.tournament.settings?.minSquadLimit,
      tournamentMaxSquadLimit: auction.tournament.settings?.maxSquadLimit
    });
    const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
      tournamentId: auction.tournamentId,
      auctionRuleMinBasePrice: auction.rules?.minBasePrice,
      tournamentMinBasePrice: auction.tournament.settings?.minBasePrice,
      basePriceRulesJson: auction.tournament.settings?.basePriceRulesJson,
      candidateLotBasePrices: auction.lots
        .filter((l) => l.player?.isActive !== false)
        .map((l) => l.basePrice)
    });

    const customTiers = Array.isArray(auction.rules?.tiersJson)
      ? (auction.rules.tiersJson as any[])
      : undefined;
    const incrementOptions = {
      incrementType: auction.rules?.incrementType ?? undefined,
      fixedIncrement:
        auction.rules?.fixedIncrement !== undefined && auction.rules?.fixedIncrement !== null
          ? Number(auction.rules.fixedIncrement)
          : undefined
    };

    let currentLotSnapshot = null;
    let nextBidAmount = 0;
    let bidIncrement = resolveConfiguredBidIncrement(
      minBasePrice || 0,
      customTiers,
      incrementOptions
    );

    if (activeLot) {
      const currentBidNum = Number(activeLot.currentBid);
      const basePriceNum = Number(activeLot.basePrice);
      const { nextBid } = calculateNextBid(
        currentBidNum,
        basePriceNum,
        customTiers,
        incrementOptions
      );
      nextBidAmount = nextBid;
      bidIncrement = resolveConfiguredBidIncrement(
        Math.max(currentBidNum, basePriceNum),
        customTiers,
        incrementOptions
      );

      const highestTeam = highestBid?.team;

      currentLotSnapshot = {
        lotId: activeLot.id,
        sequenceOrder: activeLot.sequenceOrder,
        status: activeLot.status as LotStatus,
        basePrice: basePriceNum,
        currentBid: currentBidNum,
        highestBidderTeamId: highestTeam?.id || null,
        highestBidderTeamName: highestTeam?.name || null,
        highestBidderTeamLogo: highestTeam?.logoUrl || null,
        highestBidderTeamColor: highestTeam?.color || null,
        bidsCount: activeLot.bids.length,
        player: {
          id: activeLot.player.id,
          playerNumber: activeLot.player.playerNumber,
          fullName: activeLot.player.fullName,
          displayName: activeLot.player.displayName,
          photoUrl: activeLot.player.photoUrl,
          role: activeLot.player.role as any,
          category: activeLot.player.playerCategory,
          city: activeLot.player.city,
          state: activeLot.player.state,
          age: activeLot.player.age,
          battingStyle: activeLot.player.battingStyle as any,
          bowlingStyle: activeLot.player.bowlingStyle as any,
          previousTeam: activeLot.player.previousTeam || null,
          notes: null,
          customFieldsJson: (activeLot.player.customFieldsJson as any) || null,
          stats: formatPlayerStatistics(activeLot.player.stats, false)
        },
        bidHistory: activeLot.bids.map((b) => ({
          id: b.id,
          bidAmount: Number(b.bidAmount),
          bidSource: b.bidSource as any,
          teamId: b.teamId,
          teamName: b.team.name,
          teamAbbr: b.team.abbreviation,
          teamColor: b.team.color,
          teamLogo: b.team.logoUrl,
          bidderName: b.user?.fullName || 'Paddle Bid',
          createdAt: b.createdAt.toISOString(),
          sequence: b.sequenceNumber
        }))
      };
    }

    const teamSnapshots = teams.map((t) =>
      buildTeamPurseSnapshot({
        team: t,
        auctionStatus: auction.status,
        isPaused: auction.isPaused,
        auctionMinSquadLimit: auction.rules?.minSquadLimit,
        auctionMaxSquadLimit: auction.rules?.maxSquadLimit,
        tournamentMinSquadLimit: auction.tournament.settings?.minSquadLimit,
        tournamentMaxSquadLimit: auction.tournament.settings?.maxSquadLimit,
        minBasePrice,
        requiredNextBidAmount: activeLot ? nextBidAmount : minBasePrice
      })
    );

    const seenQueuedPlayerIds = new Set<string>();
    const allQueuedLots = auction.lots.filter((l) => {
      const isMarqueeLot =
        Boolean((l.player as any)?.isMarquee) ||
        String(l.player?.playerCategory || '').toLowerCase().includes('marquee');
      if (
        l.status !== LotStatus.QUEUED ||
        l.player?.isActive === false ||
        isMarqueeLot ||
        l.player?.allocationStatus === 'MARQUEE_ALLOCATED' ||
        l.player?.allocationStatus === 'RETAINED' ||
        retainedPlayerIds.has(l.playerId) ||
        purchasedPlayerIds.has(l.playerId) ||
        seenQueuedPlayerIds.has(l.playerId)
      ) {
        return false;
      }
      seenQueuedPlayerIds.add(l.playerId);
      return true;
    });

    const nextLots = allQueuedLots.slice(0, 10).map((l) => ({
      lotId: l.id,
      sequenceOrder: l.sequenceOrder,
      playerId: l.player.id,
      playerNumber: l.player.playerNumber,
      playerName: l.player.fullName,
      playerRole: l.player.role as any,
      basePrice: Number(l.basePrice),
      photoUrl: l.player.photoUrl
    }));

    const seenUnsoldPlayerIds = new Set<string>();
    const unsoldLots = auction.lots
      .filter((l) => {
        const isMarqueeLot =
          Boolean((l.player as any)?.isMarquee) ||
          String(l.player?.playerCategory || '').toLowerCase().includes('marquee');
        if (
          l.status !== LotStatus.UNSOLD ||
          l.player?.isActive === false ||
          isMarqueeLot ||
          l.player?.allocationStatus === 'MARQUEE_ALLOCATED' ||
          l.player?.allocationStatus === 'RETAINED' ||
          retainedPlayerIds.has(l.playerId) ||
          purchasedPlayerIds.has(l.playerId) ||
          seenUnsoldPlayerIds.has(l.playerId)
        ) {
          return false;
        }
        seenUnsoldPlayerIds.add(l.playerId);
        return true;
      })
      .map((l) => ({
        lotId: l.id,
        sequenceOrder: l.sequenceOrder,
        playerId: l.player.id,
        playerNumber: l.player.playerNumber,
        playerName: l.player.fullName,
        playerRole: l.player.role as any,
        basePrice: Number(l.basePrice),
        photoUrl: l.player.photoUrl
      }));

    const queuedCount = allQueuedLots.length;
    const unsoldCount = unsoldLots.length;
    const canStartUnsoldRound = queuedCount === 0 && !activeLot && unsoldCount > 0;

    // Find sold lots
    const purchases = await prisma.purchase.findMany({
      where: {
        lot: { auctionId },
        isReversed: false
      },
      include: {
        lot: true,
        player: true,
        team: true
      },
      orderBy: { soldAt: 'desc' },
      take: 8
    });

    const recentSoldLots = purchases.map((p) => ({
      purchaseId: p.id,
      lotId: p.lotId || p.id,
      playerId: p.playerId,
      lotNumber: p.lot?.sequenceOrder ?? null,
      playerNumber: p.player.playerNumber ?? null,
      playerName: p.player.fullName,
      playerPhoto: p.player.photoUrl,
      playerRole: p.player.role as any,
      soldPrice: Number(p.purchasePrice),
      teamId: p.teamId,
      teamName: p.team.name,
      teamAbbr: p.team.abbreviation,
      teamColor: p.team.color,
      teamLogo: p.team.logoUrl,
      soldAt: p.soldAt.toISOString()
    }));

    // Authoritative countdown timer calculation
    const timer = AuctionService.getOrCreateTimer(
      auction.id,
      activeLot?.id,
      auction.countdownSeconds || 15
    );

    let countdownRemainingSeconds: number = 0;
    let countdownEndsAt: string | null = null;

    if (activeLot && auction.status === AuctionStatus.LIVE) {
      if (auction.isPaused || timer.isPaused) {
        countdownRemainingSeconds = Math.max(0, Math.ceil(timer.remainingMs / 1000));
        countdownEndsAt = null;
      } else {
        const diffMs = Math.max(0, timer.deadlineMs - Date.now());
        countdownRemainingSeconds = Math.ceil(diffMs / 1000);
        countdownEndsAt = new Date(timer.deadlineMs).toISOString();
      }
    }

    return {
      auctionId: auction.id,
      tournamentId: auction.tournamentId,
      tournamentName: auction.tournament.name,
      parentTournamentId: auction.tournament.parentTournamentId || null,
      parentTournamentName: auction.tournament.parentTournament?.name || null,
      categoryLabel: auction.tournament.categoryLabel || null,
      lifecyclePhase,
      tournamentBranding: {
        logoUrl: auction.tournament.logoUrl,
        bannerUrl: auction.tournament.bannerUrl,
        organizerName: auction.tournament.organizerName,
        themeJson: (auction.tournament.themeJson as any) || null,
        showcaseConfigJson: (auction.tournament.settings?.showcaseConfigJson as any) || null
      },
      name: auction.name,
      mode: auction.mode as any,
      status: auction.status as any,
      currency: auction.currency,
      version: auction.version,
      minBasePrice,
      minSquadLimit: minLimit,
      maxSquadLimit: maxLimit,
      currentLot: currentLotSnapshot,
      nextLots,
      unsoldLots,
      queuedCount,
      unsoldCount,
      canStartUnsoldRound,
      recentSoldLots,
      teams: teamSnapshots,
      countdownSeconds: auction.countdownSeconds || 15,
      countdownRemainingSeconds,
      countdownEndsAt,
      nextBidAmount,
      bidIncrement,
      isPaused: auction.isPaused,
      sequenceLocked: auction.sequenceLocked,
      randomizedAt: auction.randomizedAt ? auction.randomizedAt.toISOString() : null,
      soldAudioCursorSeconds: Number((auction as any).soldAudioCursorSeconds ?? 0),
      soldAudioDurationSeconds: Number(
        (auction as any).soldAudioDurationSeconds ?? DEFAULT_SOLD_AUDIO_DURATION_SECONDS
      ),
      soldAudioPlayCount: Number((auction as any).soldAudioPlayCount ?? 0),
      roomControls: {
        isChatEnabled: auction.tournament.settings?.isChatEnabled ?? true,
        isReactionsEnabled: auction.tournament.settings?.isReactionsEnabled ?? true
      },
      serverTimestamp: new Date().toISOString()
    };
  }

  /**
   * Broadcasts updated snapshot to all rooms
   */
  static async broadcastSnapshot(auctionId: string) {
    const snapshot = await AuctionService.getSnapshot(auctionId);
    if (!snapshot) return;

    try {
      const io = getIO();
      io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, snapshot);
      if (snapshot.tournamentId && snapshot.lifecyclePhase) {
        io.to(SOCKET_ROOMS.tournament(snapshot.tournamentId)).emit(
          SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED,
          {
            tournamentId: snapshot.tournamentId,
            auctionId,
            lifecyclePhase: snapshot.lifecyclePhase,
            auctionStatus: snapshot.status,
            isPaused: snapshot.isPaused,
            version: snapshot.version
          }
        );
      }
    } catch {
      // Socket server may not be initialized in standalone service tests
    }
    return snapshot;
  }

  /**
   * Start Auction (Validated, synchronized across Tournament & Auction, idempotent)
   */
  static async startAuction(auctionId: string, actorId?: string) {
    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        tournament: { select: { id: true, name: true, status: true } },
        lots: {
          include: {
            player: {
              select: {
                id: true,
                fullName: true,
                playerCategory: true,
                isMarquee: true,
                role: true,
                isActive: true,
                allocationStatus: true,
                retainedPlayer: { select: { id: true } }
              }
            }
          },
          orderBy: { sequenceOrder: 'asc' }
        }
      }
    });

    if (!auction) throw new Error('Auction not found');
    if (auction.tournament.status === 'ARCHIVED') {
      throw new Error('Cannot start an archived tournament auction. Restore the tournament first.');
    }
    if (auction.status === AuctionStatus.COMPLETED || auction.status === AuctionStatus.CANCELLED) {
      throw new Error('This auction is already completed or cancelled.');
    }

    // Validate tournament prerequisites consistently
    const { TournamentService } = await import('../tournaments/tournamentService');
    const validation = await TournamentService.computeValidationSummary(auction.tournamentId);
    if (!validation.isReadyToPublish) {
      const failed = validation.checks.filter((c) => c.required && !c.passed).map((c) => c.label);
      throw new Error(`Tournament prerequisites incomplete: ${failed.join('; ')}`);
    }

    // Auto-create queued lots if active players exist without AuctionLot rows
    let orderedLots = auction.lots;
    if (orderedLots.length === 0) {
      const activePlayers = await prisma.player.findMany({
        where: {
          tournamentId: auction.tournamentId,
          isActive: true,
          isMarquee: false,
          allocationStatus: { notIn: ['MARQUEE_ALLOCATED', 'RETAINED'] },
          retainedPlayer: { is: null }
        },
        orderBy: [{ playerNumber: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, basePrice: true }
      });
      if (activePlayers.length > 0) {
        await prisma.$transaction(
          activePlayers.map((p, idx) =>
            prisma.auctionLot.create({
              data: {
                auctionId,
                playerId: p.id,
                sequenceOrder: idx + 1,
                basePrice: p.basePrice,
                currentBid: BigInt(0),
                status: LotStatus.QUEUED
              }
            })
          )
        );
        orderedLots = await prisma.auctionLot.findMany({
          where: { auctionId },
          include: {
            player: {
              select: {
                id: true,
                fullName: true,
                playerCategory: true,
                isMarquee: true,
                role: true,
                isActive: true,
                allocationStatus: true,
                retainedPlayer: { select: { id: true } }
              }
            }
          },
          orderBy: { sequenceOrder: 'asc' }
        });
      }
    }

    // Auto-randomize within categories on genuine first start if not yet randomized,
    // and lock sequence so live order cannot be tampered with mid-auction
    const touchedLotsCount = orderedLots.filter((l) => l.status !== LotStatus.QUEUED).length;
    if (!auction.sequenceLocked) {
      if (!auction.randomizedAt && touchedLotsCount === 0 && orderedLots.length > 0) {
        await AuctionSequenceService.randomizeWithinCategories({
          auctionId,
          actorId,
          confirmAndLock: true
        });
        orderedLots = await prisma.auctionLot.findMany({
          where: { auctionId },
          include: {
            player: {
              select: {
                id: true,
                fullName: true,
                playerCategory: true,
                isMarquee: true,
                role: true,
                isActive: true,
                allocationStatus: true,
                retainedPlayer: { select: { id: true } }
              }
            }
          },
          orderBy: { sequenceOrder: 'asc' }
        });
      } else {
        await AuctionSequenceService.lockSequence(auctionId, actorId);
      }
    }

    // Idempotent check: already LIVE, active, and synchronized
    const existingActiveLot = orderedLots.find((l) => l.status === LotStatus.ACTIVE);
    if (
      auction.status === AuctionStatus.LIVE &&
      !auction.isPaused &&
      auction.tournament.status === 'LIVE' &&
      existingActiveLot
    ) {
      AuctionService.getOrCreateTimer(auctionId, existingActiveLot.id, auction.countdownSeconds || 15);
      const snapshot = await AuctionService.broadcastSnapshot(auctionId);
      return snapshot ? { ...snapshot, alreadyLive: true } : snapshot;
    }

    let activeLot = existingActiveLot;
    let newlyActivatedLot = false;
    if (!activeLot) {
      const firstQueued = orderedLots.find(
        (l) =>
          l.status === LotStatus.QUEUED &&
          l.player?.isActive !== false &&
          !(l.player as any)?.isMarquee &&
          !String(l.player?.playerCategory || '').toLowerCase().includes('marquee') &&
          l.player?.allocationStatus !== 'MARQUEE_ALLOCATED' &&
          l.player?.allocationStatus !== 'RETAINED' &&
          !(l.player as any)?.retainedPlayer
      );
      if (firstQueued) {
        activeLot = firstQueued;
        newlyActivatedLot = true;
      } else if (
        auction.status !== AuctionStatus.LIVE &&
        auction.status !== AuctionStatus.PAUSED &&
        !orderedLots.some((l) => l.status === LotStatus.SOLD || l.status === LotStatus.UNSOLD)
      ) {
        throw new Error('No queued player lots remain in this tournament to start live bidding.');
      }
    }

    const updatedAuction = await prisma.$transaction(async (tx) => {
      if (newlyActivatedLot && activeLot) {
        await tx.auctionLot.update({
          where: { id: activeLot.id },
          data: { status: LotStatus.ACTIVE, startedAt: new Date() }
        });
      }

      const savedAuction = await tx.auction.update({
        where: { id: auctionId },
        data: {
          status: AuctionStatus.LIVE,
          isPaused: false,
          sequenceLocked: true,
          startedAt: auction.startedAt || new Date(),
          currentLotId: activeLot?.id || null,
          version: { increment: 1 }
        }
      });

      await tx.tournament.update({
        where: { id: auction.tournamentId },
        data: { status: 'LIVE' }
      });

      await tx.auctionAuditLog.create({
        data: {
          auctionId,
          userId: actorId || null,
          action: auction.isPaused ? 'AUCTION_RESUMED' : 'AUCTION_STARTED',
          details: { tournamentId: auction.tournamentId, activeLotId: activeLot?.id || null }
        }
      });

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: auction.tournamentId,
          actorId: actorId || null,
          action: 'LIVE_AUCTION_STARTED',
          details: { auctionId, activeLotId: activeLot?.id || null, wasPaused: auction.isPaused }
        }
      });

      return savedAuction;
    });

    AuctionService.resetTimer(auctionId, activeLot?.id, auction.countdownSeconds || 15);

    // Reset ephemeral Redis reaction room counters ONLY when starting a brand-new auction session
    if (!auction.startedAt && !existingActiveLot && touchedLotsCount === 0) {
      await ReactionService.resetRoom(auction.tournamentId);
    }

    const snapshot = await AuctionService.broadcastSnapshot(auctionId);
    try {
      const io = getIO();
      io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.AUCTION_STARTED, {
        auctionId,
        tournamentId: auction.tournamentId,
        version: updatedAuction.version
      });
    } catch {
      // Socket server may not be initialized in unit scripts
    }

    // Non-blocking idempotent chat system events
    await ChatService.emitSystemEvent({
      tournamentId: auction.tournamentId,
      auctionId,
      eventType: auction.isPaused ? 'AUCTION_RESUMED' : 'AUCTION_STARTED',
      eventKey: auction.isPaused
        ? `auction_resumed_${auctionId}_v${updatedAuction.version}`
        : `auction_started_${auctionId}`,
      message: auction.isPaused
        ? `Auction resumed for ${auction.tournament.name}.`
        : `LIVE AUCTION STARTED — ${auction.tournament.name} is now LIVE!`,
      metadata: { auctionId, tournamentName: auction.tournament.name }
    });

    if (newlyActivatedLot && activeLot) {
      await ChatService.emitSystemEvent({
        tournamentId: auction.tournamentId,
        auctionId,
        eventType: 'PLAYER_NOMINATED',
        eventKey: `lot_nominated_${activeLot.id}_v${updatedAuction.version}`,
        message: `On Stage: ${activeLot.player.fullName} (${activeLot.player.playerCategory} · Base ₹${Number(activeLot.basePrice).toLocaleString()}).`,
        metadata: {
          lotId: activeLot.id,
          playerId: activeLot.player.id,
          playerName: activeLot.player.fullName,
          category: activeLot.player.playerCategory
        }
      });
    }

    return snapshot ? { ...snapshot, alreadyLive: false } : snapshot;
  }

  /**
   * Pause / Resume
   */
  static async togglePause(auctionId: string, shouldPause: boolean) {
    const updatedAuction = await prisma.$transaction(async (tx) => {
      const saved = await tx.auction.update({
        where: { id: auctionId },
        data: {
          status: shouldPause ? AuctionStatus.PAUSED : AuctionStatus.LIVE,
          isPaused: shouldPause,
          version: { increment: 1 }
        },
        select: { id: true, tournamentId: true, version: true }
      });

      await tx.tournament.update({
        where: { id: saved.tournamentId },
        data: { status: shouldPause ? 'PAUSED' : 'LIVE' }
      });

      return saved;
    });

    if (shouldPause) {
      AuctionService.pauseTimer(auctionId);
    } else {
      AuctionService.resumeTimer(auctionId);
    }

    const snapshot = await AuctionService.broadcastSnapshot(auctionId);
    try {
      const io = getIO();
      io.to(SOCKET_ROOMS.auction(auctionId)).emit(
        shouldPause ? SOCKET_EVENTS.AUCTION_PAUSED : SOCKET_EVENTS.AUCTION_RESUMED,
        { auctionId, version: updatedAuction.version }
      );
    } catch {
      // Ignore if socket server inactive
    }

    await ChatService.emitSystemEvent({
      tournamentId: updatedAuction.tournamentId,
      auctionId,
      eventType: shouldPause ? 'AUCTION_PAUSED' : 'AUCTION_RESUMED',
      eventKey: `pause_state_${auctionId}_v${updatedAuction.version}`,
      message: shouldPause ? 'Auction paused by Auctioneer.' : 'Auction resumed by Auctioneer!',
      metadata: { isPaused: shouldPause }
    });

    return snapshot;
  }

  /**
   * Announce Next Player
   */
  static async nextPlayer(auctionId: string, specificLotId?: string) {
    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId} FOR UPDATE`;

      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: {
          tournament: { select: { id: true, name: true } },
          lots: {
            include: {
              player: {
                select: {
                  id: true,
                  playerNumber: true,
                  fullName: true,
                  playerCategory: true,
                  role: true,
                  isActive: true,
                  allocationStatus: true
                }
              }
            },
            orderBy: { sequenceOrder: 'asc' }
          }
        }
      });

      if (!auction) throw new Error('Auction not found');

      const [activePurchases, retainedRows] = await Promise.all([
        tx.purchase.findMany({
          where: { isReversed: false, team: { tournamentId: auction.tournamentId } },
          select: { playerId: true }
        }),
        (tx as any).retainedPlayer?.findMany
          ? (tx as any).retainedPlayer.findMany({
              where: { tournamentId: auction.tournamentId },
              select: { playerId: true }
            })
          : Promise.resolve([])
      ]);
      const soldPlayerIds = new Set(activePurchases.map((p) => p.playerId));
      const retainedPlayerIds = new Set(retainedRows.map((r: any) => r.playerId));

      const currentActive = auction.lots.find((l) => l.status === LotStatus.ACTIVE);
      if (currentActive && currentActive.id !== specificLotId) {
        // NEVER automatically mark a player UNSOLD merely because they were skipped or another player was called.
        // Return skipped ACTIVE lot cleanly back to QUEUED unless it had bids (wait: keep QUEUED as requested unless explicitly marked UNSOLD).
        await tx.auctionLot.update({
          where: { id: currentActive.id },
          data: { status: LotStatus.QUEUED }
        });
      }

      const isEligibleLot = (l: (typeof auction.lots)[number]) =>
        l.player?.isActive !== false &&
        l.player?.allocationStatus !== 'MARQUEE_ALLOCATED' &&
        l.player?.allocationStatus !== 'RETAINED' &&
        !retainedPlayerIds.has(l.playerId) &&
        !soldPlayerIds.has(l.playerId);

      let nextLot = specificLotId
        ? auction.lots.find((l) => l.id === specificLotId)
        : auction.lots.find((l) => l.status === LotStatus.QUEUED && isEligibleLot(l));

      if (specificLotId) {
        if (!nextLot) {
          throw new Error('Requested lot was not found in this auction.');
        }
        if (retainedPlayerIds.has(nextLot.playerId) || nextLot.player?.allocationStatus === 'RETAINED') {
          throw new Error(
            `${nextLot.player?.fullName || 'Player'} is retained by a franchise and cannot enter auction bidding.`
          );
        }
        if (!isEligibleLot(nextLot) || nextLot.status === LotStatus.SOLD) {
          throw new Error(
            `${nextLot.player?.fullName || 'Player'} has already been sold or allocated and cannot enter the active queue.`
          );
        }
        if (nextLot.status === LotStatus.WITHDRAWN) {
          throw new Error(`${nextLot.player?.fullName || 'Player'} is inactive/withdrawn.`);
        }
      }

      if (nextLot) {
        // Deduplicate any other QUEUED/ACTIVE lot for the same playerId
        await tx.auctionLot.updateMany({
          where: {
            auctionId,
            playerId: nextLot.playerId,
            id: { not: nextLot.id },
            status: { in: [LotStatus.QUEUED, LotStatus.ACTIVE] }
          },
          data: { status: LotStatus.SKIPPED }
        });

        await tx.auctionLot.update({
          where: { id: nextLot.id },
          data: {
            status: LotStatus.ACTIVE,
            startedAt: new Date(),
            ...(nextLot.status === LotStatus.UNSOLD ? { currentBid: BigInt(0), winningTeamId: null } : {})
          }
        });

        await tx.player.update({
          where: { id: nextLot.playerId },
          data: { allocationStatus: 'AVAILABLE' }
        });

        const saved = await tx.auction.update({
          where: { id: auctionId },
          data: {
            status: AuctionStatus.LIVE,
            isPaused: false,
            currentLotId: nextLot.id,
            version: { increment: 1 }
          }
        });

        return {
          outcome: 'ACTIVATED' as const,
          auction,
          currentActive,
          nextLot,
          saved
        };
      }

      const remainingUnsoldCount = auction.lots.filter(
        (l) => l.status === LotStatus.UNSOLD && isEligibleLot(l)
      ).length;

      if (remainingUnsoldCount > 0) {
        // Do NOT auto-complete while unsold players await an explicit Unsold Round
        const saved = await tx.auction.update({
          where: { id: auctionId },
          data: {
            currentLotId: null,
            version: { increment: 1 }
          }
        });
        return {
          outcome: 'AWAITING_UNSOLD_ROUND' as const,
          auction,
          remainingUnsoldCount,
          saved
        };
      }

      const saved = await tx.auction.update({
        where: { id: auctionId },
        data: {
          status: AuctionStatus.COMPLETED,
          isPaused: false,
          currentLotId: null,
          endedAt: new Date(),
          version: { increment: 1 }
        }
      });
      await tx.tournament.update({
        where: { id: auction.tournamentId },
        data: { status: 'COMPLETED' }
      });
      return {
        outcome: 'COMPLETED' as const,
        auction,
        saved
      };
    });

    if (txRes.outcome === 'ACTIVATED') {
      const { auction, currentActive, nextLot, saved } = txRes;
      AuctionService.resetTimer(auctionId, nextLot.id, auction.countdownSeconds || 15);
      const snapshot = await AuctionService.broadcastSnapshot(auctionId);

      if (
        currentActive?.player?.playerCategory &&
        nextLot.player?.playerCategory &&
        currentActive.player.playerCategory !== nextLot.player.playerCategory
      ) {
        await ChatService.emitSystemEvent({
          tournamentId: auction.tournamentId,
          auctionId,
          eventType: 'CATEGORY_CHANGED',
          eventKey: `category_changed_${auctionId}_${nextLot.id}_v${saved.version}`,
          message: `Category Shift: Entering ${nextLot.player.playerCategory} pool.`,
          metadata: {
            fromCategory: currentActive.player.playerCategory,
            toCategory: nextLot.player.playerCategory
          }
        });
      }

      await ChatService.emitSystemEvent({
        tournamentId: auction.tournamentId,
        auctionId,
        eventType: 'PLAYER_NOMINATED',
        eventKey: `lot_nominated_${nextLot.id}_v${saved.version}`,
        message: `Next Player: ${nextLot.player.fullName} (${nextLot.player.playerCategory} · Base ₹${Number(nextLot.basePrice).toLocaleString()}).`,
        metadata: {
          lotId: nextLot.id,
          playerId: nextLot.player.id,
          playerName: nextLot.player.fullName,
          category: nextLot.player.playerCategory
        }
      });

      return snapshot;
    }

    AuctionService.stopTimer(auctionId);
    const snapshot = await AuctionService.broadcastSnapshot(auctionId);

    if (txRes.outcome === 'COMPLETED') {
      await ChatService.emitSystemEvent({
        tournamentId: txRes.auction.tournamentId,
        auctionId,
        eventType: 'AUCTION_COMPLETED',
        eventKey: `auction_completed_${auctionId}_v${txRes.saved.version}`,
        message: `Auction Completed! All lots in ${txRes.auction.tournament.name} have concluded.`,
        metadata: { auctionId }
      });
    }

    return snapshot;
  }

  /**
   * Explicit Host action to start the Unsold Round ONLY after all regular QUEUED lots have been screened once.
   * Re-queues eligible UNSOLD players in controlled sequential order without duplicates.
   */
  static async startUnsoldRound(auctionId: string, actorId?: string) {
    const txRes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId} FOR UPDATE`;

      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: {
          tournament: { select: { id: true, name: true } },
          lots: {
            include: {
              player: {
                select: {
                  id: true,
                  playerNumber: true,
                  fullName: true,
                  isActive: true,
                  allocationStatus: true
                }
              }
            },
            orderBy: [{ sequenceOrder: 'asc' }]
          }
        }
      });

      if (!auction) throw new Error('Auction not found.');

      const [activePurchases, retainedRows] = await Promise.all([
        tx.purchase.findMany({
          where: { isReversed: false, team: { tournamentId: auction.tournamentId } },
          select: { playerId: true }
        }),
        (tx as any).retainedPlayer?.findMany
          ? (tx as any).retainedPlayer.findMany({
              where: { tournamentId: auction.tournamentId },
              select: { playerId: true }
            })
          : Promise.resolve([])
      ]);
      const soldPlayerIds = new Set(activePurchases.map((p) => p.playerId));
      const retainedPlayerIds = new Set(retainedRows.map((r: any) => r.playerId));

      const hasActiveLot = auction.lots.some((l) => l.status === LotStatus.ACTIVE);
      if (hasActiveLot) {
        const err: any = new Error(
          'Resolve or re-queue the current active player before starting the Unsold Round.'
        );
        err.statusCode = 409;
        throw err;
      }

      const remainingQueued = auction.lots.filter(
        (l) =>
          l.status === LotStatus.QUEUED &&
          l.player?.isActive !== false &&
          l.player?.allocationStatus !== 'MARQUEE_ALLOCATED' &&
          l.player?.allocationStatus !== 'RETAINED' &&
          !retainedPlayerIds.has(l.playerId) &&
          !soldPlayerIds.has(l.playerId)
      );
      if (remainingQueued.length > 0) {
        const err: any = new Error(
          `Cannot start Unsold Round while ${remainingQueued.length} available queued player(s) remain unscreened.`
        );
        err.statusCode = 409;
        throw err;
      }

      const seenUnsoldPlayerIds = new Set<string>();
      const eligibleUnsoldLots = auction.lots
        .filter((l) => {
          if (
            l.status !== LotStatus.UNSOLD ||
            l.player?.isActive === false ||
            l.player?.allocationStatus === 'MARQUEE_ALLOCATED' ||
            l.player?.allocationStatus === 'RETAINED' ||
            retainedPlayerIds.has(l.playerId) ||
            soldPlayerIds.has(l.playerId) ||
            seenUnsoldPlayerIds.has(l.playerId)
          ) {
            return false;
          }
          seenUnsoldPlayerIds.add(l.playerId);
          return true;
        })
        .sort((a, b) => {
          if (a.sequenceOrder !== b.sequenceOrder) return a.sequenceOrder - b.sequenceOrder;
          return (a.player?.playerNumber || 999999) - (b.player?.playerNumber || 999999);
        });

      if (eligibleUnsoldLots.length === 0) {
        const err: any = new Error('No eligible UNSOLD players remain to re-enter the queue.');
        err.statusCode = 400;
        throw err;
      }

      const maxSeq = auction.lots.reduce((m, l) => Math.max(m, l.sequenceOrder), 0);

      for (let idx = 0; idx < eligibleUnsoldLots.length; idx++) {
        const lot = eligibleUnsoldLots[idx];
        await tx.auctionLot.update({
          where: { id: lot.id },
          data: {
            status: LotStatus.QUEUED,
            sequenceOrder: maxSeq + idx + 1,
            currentBid: BigInt(0),
            winningTeamId: null,
            soldAt: null
          }
        });
      }

      await tx.player.updateMany({
        where: { id: { in: eligibleUnsoldLots.map((l) => l.playerId) } },
        data: { allocationStatus: 'AVAILABLE' }
      });

      const saved = await tx.auction.update({
        where: { id: auctionId },
        data: {
          status: AuctionStatus.LIVE,
          isPaused: false,
          currentLotId: null,
          version: { increment: 1 }
        }
      });

      await tx.tournament.update({
        where: { id: auction.tournamentId },
        data: { status: 'LIVE' }
      });

      await tx.auctionAuditLog.create({
        data: {
          auctionId,
          userId: actorId || null,
          action: 'UNSOLD_ROUND_STARTED',
          details: {
            requeuedCount: eligibleUnsoldLots.length,
            playerIds: eligibleUnsoldLots.map((l) => l.playerId)
          }
        }
      });

      return {
        tournamentId: auction.tournamentId,
        requeuedCount: eligibleUnsoldLots.length,
        version: saved.version
      };
    });

    const snapshot = await AuctionService.broadcastSnapshot(auctionId);
    await ChatService.emitSystemEvent({
      tournamentId: txRes.tournamentId,
      auctionId,
      eventType: 'UNSOLD_ROUND_STARTED',
      eventKey: `unsold_round_${auctionId}_v${txRes.version}`,
      message: `Unsold Round started! ${txRes.requeuedCount} previously unsold player(s) entered the queue cleanly.`,
      metadata: { auctionId, requeuedCount: txRes.requeuedCount }
    });

    return snapshot;
  }

  /**
   * Place Bid Transaction
   */
  static async placeBid(params: {
    auctionId: string;
    lotId: string;
    teamId: string;
    bidAmount: number;
    bidSource: BidSource;
    userId?: string;
  }) {
    const { auctionId, lotId, teamId, bidAmount, bidSource, userId } = params;

    return await prisma.$transaction(async (tx) => {
      // Serialize concurrent operations on the target lot and bidding team
      await tx.$queryRaw`SELECT id FROM "AuctionLot" WHERE id = ${lotId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId} FOR UPDATE`;

      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: {
          rules: true,
          tournament: {
            include: { settings: true }
          }
        }
      });

      if (!auction) throw new Error('Auction not found');

      const lot = await tx.auctionLot.findUnique({
        where: { id: lotId },
        include: {
          player: { select: { id: true, fullName: true, playerCategory: true } },
          bids: {
            where: { isReversed: false },
            orderBy: { sequenceNumber: 'desc' },
            take: 1
          }
        }
      });

      if (!lot || lot.auctionId !== auctionId) {
        throw new Error('Player lot not found in this auction');
      }

      const retainedLock = (tx as any).retainedPlayer?.findUnique
        ? await (tx as any).retainedPlayer.findUnique({
            where: { playerId: lot.playerId },
            select: { id: true }
          })
        : null;
      if (retainedLock) {
        throw new Error(`${lot.player?.fullName || 'Player'} is permanently retained and cannot receive auction bids.`);
      }

      const team = await tx.team.findUnique({
        where: { id: teamId },
        include: {
          purchases: {
            where: { isReversed: false },
            select: { playerId: true, purchasePrice: true }
          },
          retainedPlayers: {
            include: { player: true },
            orderBy: { retainedAt: 'asc' }
          }
        }
      });

      if (!team || team.tournamentId !== auction.tournamentId) {
        throw new Error('Team not found in this auction tournament');
      }

      const highestBid = lot.bids[0];
      const currentBidNum = Number(lot.currentBid);
      const basePriceNum = Number(lot.basePrice);
      const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(
        team.purchases,
        (team as any).retainedPlayers || []
      );
      const totalKitty = Number(team.initialPurse);
      const teamRemainingPurse = Math.max(0, totalKitty - amountSpent);
      const { minSquadSize, maxSquadSize } = resolveTeamSquadLimits({
        teamMinSquadSize: team.minSquadSize,
        teamMaxSquadSize: team.maxSquadSize,
        auctionMinSquadLimit: auction.rules?.minSquadLimit,
        auctionMaxSquadLimit: auction.rules?.maxSquadLimit,
        tournamentMinSquadLimit: auction.tournament.settings?.minSquadLimit,
        tournamentMaxSquadLimit: auction.tournament.settings?.maxSquadLimit
      });
      const minBasePrice = await resolveTournamentMinBasePrice(tx, {
        tournamentId: auction.tournamentId,
        auctionRuleMinBasePrice: auction.rules?.minBasePrice,
        tournamentMinBasePrice: auction.tournament.settings?.minBasePrice,
        basePriceRulesJson: auction.tournament.settings?.basePriceRulesJson
      });
      const customTiers = Array.isArray(auction.rules?.tiersJson)
        ? (auction.rules.tiersJson as any[])
        : undefined;

      // Validate Bid using pure auction engine validator
      const validation = validateBid({
        auctionStatus: auction.status as any,
        isPaused: auction.isPaused,
        lotStatus: lot.status as any,
        currentBid: currentBidNum,
        basePrice: basePriceNum,
        bidAmount,
        highestBidderTeamId: highestBid?.teamId,
        teamId,
        teamRemainingPurse,
        totalKitty,
        amountSpent,
        teamSquadCount: playersPurchased,
        maxSquadLimit: maxSquadSize,
        minSquadLimit: minSquadSize,
        minBasePrice,
        customTiers,
        incrementType: auction.rules?.incrementType ?? undefined,
        fixedIncrement:
          auction.rules?.fixedIncrement !== undefined && auction.rules?.fixedIncrement !== null
            ? Number(auction.rules.fixedIncrement)
            : undefined
      });

      if (!validation.isValid) {
        throw new Error(validation.errorMessage || 'Invalid bid placement');
      }

      // Next sequence number
      const sequenceNumber = (highestBid?.sequenceNumber || 0) + 1;

      // Create Bid Record
      const newBid = await tx.bid.create({
        data: {
          lotId: lot.id,
          teamId,
          userId: userId || null,
          bidAmount: BigInt(bidAmount),
          bidSource: bidSource as any,
          sequenceNumber
        },
        include: {
          team: { select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true } },
          user: { select: { fullName: true } }
        }
      });

      // Update lot current bid
      await tx.auctionLot.update({
        where: { id: lot.id },
        data: {
          currentBid: BigInt(bidAmount),
          winningTeamId: teamId
        }
      });

      // Increment auction version & record event
      await tx.auction.update({
        where: { id: auctionId },
        data: { version: { increment: 1 } }
      });

      await tx.auctionEvent.create({
        data: {
          auctionId,
          sequenceNumber,
          auctionVersion: auction.version + 1,
          eventType: SOCKET_EVENTS.BID_PLACED,
          payload: {
            bidId: newBid.id,
            lotId: lot.id,
            teamId,
            teamName: team.name,
            teamAbbr: team.abbreviation,
            bidAmount,
            bidSource,
            bidderName: newBid.user?.fullName || 'Host (Paddle)'
          }
        }
      });

      return {
        newBid,
        tournamentId: auction.tournamentId,
        playerName: lot.player?.fullName || 'Player',
        previousHighestTeamId: highestBid?.teamId || null,
        countdownSeconds: auction.countdownSeconds || 15
      };
    }).then(async (txRes) => {
      const { newBid, tournamentId, playerName, previousHighestTeamId, countdownSeconds } = txRes;
      // Reset countdown to configured auction duration after successful bid
      AuctionService.resetTimer(auctionId, lotId, countdownSeconds);
      // Broadcast updated snapshot to all rooms
      await AuctionService.broadcastSnapshot(auctionId);

      // Non-blocking confirmed chat timeline updates
      await ChatService.emitSystemEvent({
        tournamentId,
        auctionId,
        eventType: 'BID_RECORDED',
        eventKey: `bid_${newBid.id}`,
        message: `Bid Recorded: ${newBid.team.name} bid ₹${Number(newBid.bidAmount).toLocaleString()} for ${playerName}.`,
        metadata: {
          bidId: newBid.id,
          lotId,
          teamId,
          teamName: newBid.team.name,
          bidAmount: Number(newBid.bidAmount)
        }
      });

      if (previousHighestTeamId !== teamId) {
        await ChatService.emitSystemEvent({
          tournamentId,
          auctionId,
          eventType: 'LEADING_FRANCHISE_CHANGED',
          eventKey: `lead_${newBid.id}`,
          message: `Lead Changed: ${newBid.team.name} now leads for ${playerName} at ₹${Number(newBid.bidAmount).toLocaleString()}.`,
          metadata: {
            bidId: newBid.id,
            lotId,
            teamId,
            teamName: newBid.team.name,
            previousTeamId: previousHighestTeamId
          }
        });
      }

      return newBid;
    });
  }

  /**
   * Mark Lot as SOLD (Transactional & triggers player notification outbox)
   */
  static async markSold(auctionId: string, lotId: string, winningTeamId?: string, finalPrice?: number) {
    return await prisma.$transaction(async (tx) => {
      // Lock lot row to prevent concurrent double-sales
      await tx.$queryRaw`SELECT id FROM "AuctionLot" WHERE id = ${lotId} FOR UPDATE`;

      const lot = await tx.auctionLot.findUnique({
        where: { id: lotId },
        include: {
          player: true,
          bids: {
            where: { isReversed: false },
            orderBy: { sequenceNumber: 'desc' },
            take: 1
          }
        }
      });

      if (!lot || lot.auctionId !== auctionId) throw new Error('Lot not found in this auction');
      if (lot.status !== LotStatus.ACTIVE) throw new Error(`Lot is not active (current status: ${lot.status})`);

      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: {
          rules: true,
          tournament: { include: { settings: true } }
        }
      });
      if (!auction) throw new Error('Auction not found');

      const existingPurchase = await tx.purchase.findFirst({
        where: { playerId: lot.playerId, isReversed: false },
        select: { id: true }
      });
      if (existingPurchase) {
        throw new Error('Player has already been sold in an active purchase.');
      }

      const retainedRecord = (tx as any).retainedPlayer?.findUnique
        ? await (tx as any).retainedPlayer.findUnique({
            where: { playerId: lot.playerId },
            select: { id: true }
          })
        : null;
      if (retainedRecord || lot.player?.allocationStatus === 'RETAINED') {
        throw new Error('Retained player cannot be marked SOLD in the live auction.');
      }

      const highestBid = lot.bids[0];
      const buyerTeamId = winningTeamId || highestBid?.teamId;
      const salePrice = finalPrice !== undefined ? BigInt(Math.round(finalPrice)) : (highestBid ? highestBid.bidAmount : lot.basePrice);
      const salePriceNum = Number(salePrice);

      if (!buyerTeamId) {
        throw new Error('Cannot mark SOLD without a bidding team or winner specified.');
      }
      if (salePriceNum < 0) {
        throw new Error('Sale price cannot be negative.');
      }

      // Lock team row to serialize concurrent purse updates
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${buyerTeamId} FOR UPDATE`;

      const team = await tx.team.findUnique({
        where: { id: buyerTeamId },
        include: {
          purchases: {
            where: { isReversed: false },
            select: { playerId: true, purchasePrice: true }
          },
          retainedPlayers: {
            include: { player: true },
            orderBy: { retainedAt: 'asc' }
          }
        }
      });
      if (!team || team.tournamentId !== auction.tournamentId) {
        throw new Error('Winning team not found in this auction tournament');
      }

      const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(
        team.purchases,
        (team as any).retainedPlayers || []
      );
      const { minSquadSize, maxSquadSize } = resolveTeamSquadLimits({
        teamMinSquadSize: team.minSquadSize,
        teamMaxSquadSize: team.maxSquadSize,
        auctionMinSquadLimit: auction.rules?.minSquadLimit,
        auctionMaxSquadLimit: auction.rules?.maxSquadLimit,
        tournamentMinSquadLimit: auction.tournament.settings?.minSquadLimit,
        tournamentMaxSquadLimit: auction.tournament.settings?.maxSquadLimit
      });
      const minBasePrice = await resolveTournamentMinBasePrice(tx, {
        tournamentId: auction.tournamentId,
        auctionRuleMinBasePrice: auction.rules?.minBasePrice,
        tournamentMinBasePrice: auction.tournament.settings?.minBasePrice,
        basePriceRulesJson: auction.tournament.settings?.basePriceRulesJson
      });

      const currentPurse = calculatePurseState({
        totalKitty: Number(team.initialPurse),
        amountSpent,
        playersPurchased,
        maxSquadSize,
        minBasePrice,
        minSquadSize
      });

      if (currentPurse.isSquadFull) {
        throw new Error(`Team ${team.name} has already reached its maximum squad size (${maxSquadSize}).`);
      }

      if (salePriceNum > currentPurse.availableBalance) {
        throw new Error(`Team ${team.name} has insufficient purse to complete purchase.`);
      }

      if (salePriceNum > currentPurse.maximumBid) {
        throw new Error(
          `Sale price ₹${salePriceNum.toLocaleString('en-IN')} exceeds ${team.name}'s Maximum Bid of ₹${currentPurse.maximumBid.toLocaleString('en-IN')} (₹${currentPurse.onHold.toLocaleString('en-IN')} on hold for ${currentPurse.remainingSlots} remaining slot${currentPurse.remainingSlots === 1 ? '' : 's'}).`
        );
      }

      // 1. Mark Lot SOLD & Player allocationStatus = SOLD
      await tx.auctionLot.update({
        where: { id: lot.id },
        data: {
          status: LotStatus.SOLD,
          soldAt: new Date(),
          winningTeamId: team.id,
          currentBid: salePrice
        }
      });

      await tx.player.update({
        where: { id: lot.playerId },
        data: { allocationStatus: 'SOLD' }
      });

      // 2. Create Purchase record (tracks SOLD poster idempotency state)
      const purchase = await tx.purchase.create({
        data: {
          lotId: lot.id,
          teamId: team.id,
          playerId: lot.playerId,
          purchasePrice: salePrice,
          posterStatus: 'PENDING',
          posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef
        }
      });

      // 3. Authoritative purse sync & immutable ledger entry
      const newAmountSpent = BigInt(amountSpent) + salePrice;
      const newRemainingPurse = team.initialPurse - newAmountSpent;

      await tx.team.update({
        where: { id: team.id },
        data: { remainingPurse: newRemainingPurse }
      });

      await tx.purseLedger.create({
        data: {
          teamId: team.id,
          purchaseId: purchase.id,
          entryType: 'DEDUCTION',
          amount: -salePrice,
          balanceAfter: newRemainingPurse,
          description: `Acquired ${lot.player.fullName} in auction`
        }
      });

      // 4. Create Notification & Poster Outbox Event keyed by committed purchaseId
      await tx.outboxEvent.create({
        data: {
          aggregateType: 'PURCHASE',
          aggregateId: purchase.id,
          eventType: 'PLAYER_SOLD',
          payload: {
            purchaseId: purchase.id,
            lotId: lot.id,
            playerId: lot.playerId,
            playerName: lot.player.fullName,
            teamId: team.id,
            teamName: team.name,
            purchasePrice: salePriceNum,
            auctionId
          }
        }
      });

      // Advance sequential SOLD audio cursor & auction version atomically
      const audioMeta = computeNextSoldAudioSegment({
        currentCursorSeconds: Number((auction as any).soldAudioCursorSeconds ?? 0),
        durationSeconds: Number(
          (auction as any).soldAudioDurationSeconds ?? DEFAULT_SOLD_AUDIO_DURATION_SECONDS
        ),
        playCount: Number((auction as any).soldAudioPlayCount ?? 0)
      });

      await tx.auction.update({
        where: { id: auctionId },
        data: {
          currentLotId: null,
          version: { increment: 1 },
          soldAudioCursorSeconds: audioMeta.nextCursor,
          soldAudioPlayCount: audioMeta.playCount
        }
      });

      return {
        purchase,
        tournamentId: auction.tournamentId,
        lotNumber: lot.sequenceOrder ?? null,
        playerId: lot.playerId,
        playerNumber: lot.player.playerNumber ?? null,
        playerName: lot.player.fullName,
        playerRole: lot.player.role,
        playerCategory: lot.player.playerCategory ?? null,
        playerPhotoUrl: lot.player.photoUrl ?? null,
        teamId: team.id,
        teamName: team.name,
        teamAbbr: team.abbreviation,
        teamColor: team.color,
        teamLogoUrl: team.logoUrl ?? null,
        salePrice: salePriceNum,
        audioSegment: {
          eventId: purchase.id,
          auctionId,
          tournamentId: auction.tournamentId,
          ...audioMeta
        }
      };
    }).then(async (txRes) => {
      AuctionService.stopTimer(auctionId);
      // Kick off immediate idempotent poster generation (outboxWorker remains durable safety net)
      void PosterService.generatePosterForPurchase(txRes.purchase.id);
      const snapshot = await AuctionService.broadcastSnapshot(auctionId);
      try {
        const io = getIO();
        const updatedTeamPurse = snapshot?.teams?.find((t) => t.teamId === txRes.teamId);
        const resolvedTeamLogo = updatedTeamPurse?.logoUrl || txRes.teamLogoUrl || null;
        io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.PLAYER_SOLD, {
          eventId: txRes.purchase.id,
          auctionId,
          tournamentId: txRes.tournamentId,
          lotId,
          lotNumber: txRes.lotNumber,
          purchaseId: txRes.purchase.id,
          playerId: txRes.playerId,
          playerNumber: txRes.playerNumber,
          playerName: txRes.playerName,
          playerRole: txRes.playerRole,
          playerCategory: txRes.playerCategory,
          playerPhotoUrl: txRes.playerPhotoUrl,
          teamId: txRes.teamId,
          winningTeamId: txRes.teamId,
          teamName: txRes.teamName,
          winningTeamAbbr: txRes.teamAbbr,
          winningTeamColor: txRes.teamColor,
          teamLogo: resolvedTeamLogo,
          winningTeamLogoUrl: resolvedTeamLogo,
          soldPrice: txRes.salePrice,
          soldAt: new Date().toISOString(),
          audioSegment: txRes.audioSegment
        });
        if (updatedTeamPurse) {
          io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.PURSE_UPDATED, {
            auctionId,
            teamId: txRes.teamId,
            purse: updatedTeamPurse
          });
        }
      } catch {
        // Ignore if socket server is inactive in unit scripts
      }
      await ChatService.emitSystemEvent({
        tournamentId: txRes.tournamentId,
        auctionId,
        eventType: 'SOLD',
        eventKey: `sold_${txRes.purchase.id}`,
        message: `SOLD! ${txRes.playerName} sold to ${txRes.teamName} for ₹${txRes.salePrice.toLocaleString()}!`,
        metadata: {
          purchaseId: txRes.purchase.id,
          lotId,
          playerName: txRes.playerName,
          teamName: txRes.teamName,
          salePrice: txRes.salePrice
        }
      });
      return { ...txRes.purchase, audioSegment: txRes.audioSegment };
    });
  }

  /**
   * Mark Lot as UNSOLD
   */
  static async markUnsold(auctionId: string, lotId: string) {
    const txRes = await prisma.$transaction(async (tx) => {
      const lot = await tx.auctionLot.findUnique({
        where: { id: lotId },
        include: {
          player: {
            select: {
              id: true,
              fullName: true,
              playerNumber: true,
              role: true,
              playerCategory: true,
              photoUrl: true
            }
          }
        }
      });

      if (!lot || lot.auctionId !== auctionId) {
        throw new Error('Lot not found in this auction');
      }
      if (lot.status !== LotStatus.ACTIVE) {
        throw new Error(`Cannot mark UNSOLD: lot status is ${lot.status}`);
      }

      const retainedRecord = (tx as any).retainedPlayer?.findUnique
        ? await (tx as any).retainedPlayer.findUnique({
            where: { playerId: lot.playerId },
            select: { id: true }
          })
        : null;
      if (retainedRecord) {
        throw new Error('Retained player cannot be marked UNSOLD.');
      }

      const unsoldAt = new Date();
      await tx.auctionLot.update({
        where: { id: lot.id },
        data: {
          status: LotStatus.UNSOLD,
          soldAt: unsoldAt
        }
      });

      await tx.player.update({
        where: { id: lot.playerId },
        data: { allocationStatus: 'UNSOLD' }
      });

      const updatedAuction = await tx.auction.update({
        where: { id: auctionId },
        data: { currentLotId: null, version: { increment: 1 } },
        select: { tournamentId: true, version: true }
      });

      return {
        tournamentId: updatedAuction.tournamentId,
        lotNumber: lot.sequenceOrder ?? null,
        playerId: lot.playerId,
        playerNumber: lot.player?.playerNumber ?? null,
        playerName: lot.player?.fullName || 'Player',
        playerRole: lot.player?.role ?? null,
        playerCategory: lot.player?.playerCategory ?? null,
        playerPhotoUrl: lot.player?.photoUrl ?? null,
        basePrice: Number(lot.basePrice),
        version: updatedAuction.version,
        unsoldAt: unsoldAt.toISOString()
      };
    });

    AuctionService.stopTimer(auctionId);
    const snapshot = await AuctionService.broadcastSnapshot(auctionId);

    const unsoldEvent = {
      eventId: `unsold_${lotId}_v${txRes.version}`,
      auctionId,
      tournamentId: txRes.tournamentId,
      lotId,
      lotNumber: txRes.lotNumber,
      playerId: txRes.playerId,
      playerNumber: txRes.playerNumber,
      playerName: txRes.playerName,
      playerRole: txRes.playerRole,
      playerCategory: txRes.playerCategory,
      playerPhotoUrl: txRes.playerPhotoUrl,
      basePrice: txRes.basePrice,
      version: txRes.version,
      unsoldAt: txRes.unsoldAt
    };

    try {
      const io = getIO();
      io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.PLAYER_UNSOLD, unsoldEvent);
    } catch {
      // Ignore if socket server is inactive in unit scripts
    }

    await ChatService.emitSystemEvent({
      tournamentId: txRes.tournamentId,
      auctionId,
      eventType: 'UNSOLD',
      eventKey: unsoldEvent.eventId,
      message: `UNSOLD: ${txRes.playerName} received no winning sale and is marked UNSOLD.`,
      metadata: { lotId, playerName: txRes.playerName }
    });

    return { ...snapshot, unsoldEvent };
  }

  /**
   * Reversal / Undo (Safe, idempotent, auditable reversal that preserves full transaction history)
   */
  static async reverseAction(auctionId: string, lotId: string, reason: string, userId?: string) {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AuctionLot" WHERE id = ${lotId} FOR UPDATE`;

      const lot = await tx.auctionLot.findUnique({
        where: { id: lotId },
        include: {
          player: { select: { fullName: true } },
          purchases: {
            where: { isReversed: false },
            orderBy: { soldAt: 'desc' },
            take: 1
          },
          bids: {
            where: { isReversed: false },
            orderBy: { sequenceNumber: 'desc' }
          }
        }
      });

      if (!lot || lot.auctionId !== auctionId) {
        throw new Error('Lot not found in this auction');
      }

      const activePurchase = lot.purchases[0];
      let reversedType: string;
      let reversedTeamId: string | null = null;

      // 1. If lot was SOLD: atomically mark purchase reversed (preserving history) and refund purse
      if (lot.status === LotStatus.SOLD && activePurchase) {
        await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${activePurchase.teamId} FOR UPDATE`;

        const revUpdate = await tx.purchase.updateMany({
          where: { id: activePurchase.id, isReversed: false },
          data: {
            isReversed: true,
            reversedAt: new Date(),
            reversalReason: reason,
            posterStatus: 'REVERSED'
          }
        });

        if (revUpdate.count === 0) {
          throw new Error('Purchase transaction has already been reversed.');
        }

        const team = await tx.team.findUnique({
          where: { id: activePurchase.teamId },
          include: {
            purchases: {
              where: { isReversed: false },
              select: { playerId: true, purchasePrice: true }
            }
          }
        });
        if (team) {
          reversedTeamId = team.id;
          const { amountSpent } = aggregateAuthoritativePurchases(team.purchases);
          const refundedBalance = team.initialPurse - BigInt(amountSpent);
          await tx.team.update({
            where: { id: team.id },
            data: { remainingPurse: refundedBalance }
          });

          await tx.purseLedger.create({
            data: {
              teamId: team.id,
              entryType: 'REFUND_REVERSAL',
              amount: activePurchase.purchasePrice,
              balanceAfter: refundedBalance,
              description: `Auction reversal (${activePurchase.id}): purchase cancelled (${reason})`
            }
          });
        }

        if (lot.bids.length > 0) {
          await tx.bid.updateMany({
            where: { lotId: lot.id, isReversed: false },
            data: { isReversed: true, reversedAt: new Date() }
          });
        }

        await tx.auctionLot.update({
          where: { id: lot.id },
          data: {
            status: LotStatus.ACTIVE,
            soldAt: null,
            winningTeamId: null,
            currentBid: BigInt(0)
          }
        });

        await tx.player.update({
          where: { id: lot.playerId },
          data: { allocationStatus: 'AVAILABLE' }
        });

        reversedType = 'SOLD_REVERSED';
      } else if (lot.status === LotStatus.UNSOLD) {
        // 2. If lot was UNSOLD: restore lot to ACTIVE stage cleanly
        await tx.auctionLot.update({
          where: { id: lot.id },
          data: {
            status: LotStatus.ACTIVE,
            soldAt: null,
            winningTeamId: null
          }
        });

        await tx.player.update({
          where: { id: lot.playerId },
          data: { allocationStatus: 'AVAILABLE' }
        });

        reversedType = 'UNSOLD_REVERSED';
      } else if (lot.status === LotStatus.ACTIVE && lot.bids.length > 0) {
        // 3. If reversing last active bid on ACTIVE lot
        const lastBid = lot.bids[0];
        const bidRev = await tx.bid.updateMany({
          where: { id: lastBid.id, isReversed: false },
          data: { isReversed: true, reversedAt: new Date() }
        });
        if (bidRev.count === 0) {
          throw new Error('Bid has already been reversed.');
        }

        const previousBid = lot.bids[1];
        await tx.auctionLot.update({
          where: { id: lot.id },
          data: {
            currentBid: previousBid ? previousBid.bidAmount : BigInt(0),
            winningTeamId: previousBid ? previousBid.teamId : null
          }
        });

        reversedType = 'BID_REVERSED';
      } else {
        throw new Error('Nothing eligible to reverse on this lot (already reversed or inactive).');
      }

      if (lot.status === LotStatus.SOLD || lot.status === LotStatus.UNSOLD) {
        // Ensure no other lot remains ACTIVE concurrently when restoring a historical lot
        await tx.auctionLot.updateMany({
          where: {
            auctionId,
            id: { not: lot.id },
            status: LotStatus.ACTIVE
          },
          data: { status: LotStatus.QUEUED }
        });
      }

      // Record auditable reversal entry
      await tx.auctionAuditLog.create({
        data: {
          auctionId,
          userId: userId || null,
          action: 'REVERSE_ACTION',
          details: { lotId, reason, reversedType, purchaseId: activePurchase?.id || null }
        }
      });

      const updatedAuction = await tx.auction.update({
        where: { id: auctionId },
        data: {
          currentLotId: lot.id,
          status: AuctionStatus.LIVE,
          version: { increment: 1 }
        },
        select: { tournamentId: true, version: true, countdownSeconds: true }
      });

      await tx.tournament.update({
        where: { id: updatedAuction.tournamentId },
        data: { status: 'LIVE' }
      });

      return {
        reversedPurchaseId: reversedType === 'SOLD_REVERSED' ? activePurchase?.id || null : null,
        reversedTeamId,
        reversedType,
        tournamentId: updatedAuction.tournamentId,
        playerName: lot.player?.fullName || 'Player',
        version: updatedAuction.version,
        countdownSeconds: updatedAuction.countdownSeconds || 15
      };
    }).then(async (res) => {
      if (res?.reversedPurchaseId) {
        const { PosterService } = await import('../posters/posterService');
        await PosterService.invalidateReversedPoster(res.reversedPurchaseId);
      }
      AuctionService.resetTimer(auctionId, lotId, res.countdownSeconds);
      const snapshot = await AuctionService.broadcastSnapshot(auctionId);
      if (res.reversedTeamId && snapshot) {
        try {
          const io = getIO();
          const updatedTeamPurse = snapshot.teams?.find((t) => t.teamId === res.reversedTeamId);
          if (updatedTeamPurse) {
            io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.PURSE_UPDATED, {
              auctionId,
              teamId: res.reversedTeamId,
              purse: updatedTeamPurse
            });
          }
        } catch {
          // Ignore if socket server inactive
        }
      }

      await ChatService.emitSystemEvent({
        tournamentId: res.tournamentId,
        auctionId,
        eventType: 'TRANSACTION_REVERSED',
        eventKey: `reversed_${lotId}_v${res.version}`,
        message: `Transaction Reversed: ${res.playerName} (${res.reversedType.replace(/_/g, ' ')}) — "${reason}".`,
        metadata: { lotId, reversedType: res.reversedType, reason }
      });

      return snapshot;
    });
  }
}
