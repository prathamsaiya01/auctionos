import crypto from 'crypto';
import { prisma } from '@auctionos/database';
import { AuctionStatus, LotStatus, SOCKET_EVENTS, SOCKET_ROOMS } from '@auctionos/shared';
import { getIO } from '../../sockets/socketServer';

/**
 * Unbiased cryptographically random Fisher-Yates shuffle
 */
export function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function getOrderedCategoryNames(categoriesConfigJson: any): string[] {
  if (Array.isArray(categoriesConfigJson) && categoriesConfigJson.length > 0) {
    return [...categoriesConfigJson]
      .filter((c) => c && c.enabled !== false && (c.label || c.key))
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
      .map((c) => String(c.label || c.key).trim());
  }
  return ['Legends', 'Men', 'Women'];
}

export class AuctionSequenceService {
  /**
   * Returns current player lots grouped strictly by category in exact authoritative sequence order
   */
  static async getCategorySequencePreview(auctionId: string) {
    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        tournament: {
          select: {
            id: true,
            name: true,
            settings: { select: { categoriesConfigJson: true, playerOrderMode: true } }
          }
        },
        lots: {
          include: {
            player: {
              select: {
                id: true,
                playerNumber: true,
                fullName: true,
                playerCategory: true,
                isMarquee: true,
                role: true,
                basePrice: true,
                photoUrl: true,
                city: true,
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

    if (!auction) throw new Error('Auction not found.');

    const configuredCats = getOrderedCategoryNames(auction.tournament.settings?.categoriesConfigJson);
    const groupMap = new Map<string, any[]>();
    const canonicalLabelByLower = new Map<string, string>();
    for (const c of configuredCats) {
      canonicalLabelByLower.set(c.toLowerCase(), c);
      groupMap.set(c, []);
    }

    const activeLots = auction.lots.filter(
      (l) =>
        l.status !== LotStatus.WITHDRAWN &&
        l.player?.isActive !== false &&
        !(l.player as any)?.isMarquee &&
        !String(l.player?.playerCategory || '').toLowerCase().includes('marquee') &&
        l.player?.allocationStatus !== 'MARQUEE_ALLOCATED' &&
        l.player?.allocationStatus !== 'RETAINED' &&
        !(l.player as any)?.retainedPlayer
    );

    for (const lot of activeLots) {
      const rawCat = (lot.player?.playerCategory || 'Regular').trim();
      const catLabel = canonicalLabelByLower.get(rawCat.toLowerCase()) || rawCat;
      if (!groupMap.has(catLabel)) {
        canonicalLabelByLower.set(catLabel.toLowerCase(), catLabel);
        groupMap.set(catLabel, []);
      }
      groupMap.get(catLabel)!.push({
        lotId: lot.id,
        sequenceOrder: lot.sequenceOrder,
        status: lot.status,
        basePrice: Number(lot.basePrice),
        playerId: lot.player.id,
        playerNumber: lot.player.playerNumber,
        fullName: lot.player.fullName,
        isActive: lot.player.isActive,
        category: catLabel,
        role: lot.player.role,
        photoUrl: lot.player.photoUrl,
        city: lot.player.city
      });
    }

    const categories = Array.from(groupMap.entries())
      .filter(([, lots]) => lots.length > 0)
      .map(([category, lots]) => ({ category, count: lots.length, lots }));

    return {
      auctionId: auction.id,
      tournamentId: auction.tournamentId,
      auctionStatus: auction.status,
      sequenceLocked: auction.sequenceLocked,
      randomizedAt: auction.randomizedAt ? auction.randomizedAt.toISOString() : null,
      totalLots: activeLots.length,
      queuedCount: activeLots.filter((l) => l.status === LotStatus.QUEUED).length,
      categories
    };
  }

  /**
   * Unbiased Fisher-Yates shuffle STRICTLY within each category (categories never mixed).
   * Preserves completed/active/unsold lots and rejects reshuffling once live/paused/completed/locked.
   */
  static async randomizeWithinCategories(params: {
    auctionId: string;
    actorId?: string | null;
    confirmAndLock?: boolean;
    allowIfAlreadyLiveOrLocked?: boolean;
  }) {
    const { auctionId, actorId, confirmAndLock = false } = params;

    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        tournament: {
          select: {
            id: true,
            settings: { select: { categoriesConfigJson: true } }
          }
        },
        lots: {
          include: {
            player: {
              select: {
                id: true,
                fullName: true,
                playerCategory: true,
                isMarquee: true,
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

    if (!auction) throw new Error('Auction not found.');

    if (auction.sequenceLocked) {
      throw new Error('Player sequence is locked for this auction session and cannot be reshuffled.');
    }

    if (
      auction.status === AuctionStatus.LIVE ||
      auction.status === AuctionStatus.PAUSED ||
      auction.status === AuctionStatus.COMPLETED ||
      auction.status === AuctionStatus.CANCELLED
    ) {
      throw new Error(
        `Cannot randomize sequence while auction is ${auction.status}. Order is locked during an active or completed auction.`
      );
    }

    const queuedLots = auction.lots.filter(
      (l) =>
        l.status === LotStatus.QUEUED &&
        l.player?.isActive !== false &&
        !(l.player as any)?.isMarquee &&
        !String(l.player?.playerCategory || '').toLowerCase().includes('marquee') &&
        l.player?.allocationStatus !== 'MARQUEE_ALLOCATED' &&
        l.player?.allocationStatus !== 'RETAINED' &&
        !(l.player as any)?.retainedPlayer
    );
    if (queuedLots.length === 0) {
      throw new Error('No eligible queued players available to randomize.');
    }

    const nonQueuedLots = auction.lots.filter((l) => l.status !== LotStatus.QUEUED);
    const maxLockedSeq = nonQueuedLots.reduce(
      (max, l) => Math.max(max, Number(l.sequenceOrder) || 0),
      0
    );

    // Build strict per-category order keeping configured category precedence
    const configuredCats = getOrderedCategoryNames(auction.tournament.settings?.categoriesConfigJson);
    const canonicalByLower = new Map<string, string>();
    const categoryBuckets = new Map<string, typeof queuedLots>();

    for (const c of configuredCats) {
      canonicalByLower.set(c.toLowerCase(), c);
      categoryBuckets.set(c, []);
    }

    for (const lot of queuedLots) {
      const rawCat = (lot.player?.playerCategory || 'Regular').trim();
      const catLabel = canonicalByLower.get(rawCat.toLowerCase()) || rawCat;
      if (!categoryBuckets.has(catLabel)) {
        canonicalByLower.set(catLabel.toLowerCase(), catLabel);
        categoryBuckets.set(catLabel, []);
      }
      categoryBuckets.get(catLabel)!.push(lot);
    }

    const finalOrderedLots: Array<{ lotId: string; sequenceOrder: number; category: string }> = [];
    let cursor = maxLockedSeq + 1;

    for (const [category, bucketLots] of categoryBuckets.entries()) {
      if (bucketLots.length === 0) continue;
      const shuffled = fisherYatesShuffle(bucketLots);
      for (const lot of shuffled) {
        finalOrderedLots.push({
          lotId: lot.id,
          sequenceOrder: cursor++,
          category
        });
      }
    }

    const now = new Date();

    await prisma.$transaction(async (tx) => {
      for (const entry of finalOrderedLots) {
        await tx.auctionLot.update({
          where: { id: entry.lotId },
          data: { sequenceOrder: entry.sequenceOrder }
        });
      }

      await tx.auction.update({
        where: { id: auctionId },
        data: {
          randomizedAt: now,
          sequenceLocked: Boolean(confirmAndLock),
          version: { increment: 1 }
        }
      });

      await tx.auctionAuditLog.create({
        data: {
          auctionId,
          userId: actorId || null,
          action: confirmAndLock ? 'SEQUENCE_RANDOMIZED_AND_LOCKED' : 'SEQUENCE_RANDOMIZED',
          details: {
            randomizedLotsCount: finalOrderedLots.length,
            locked: Boolean(confirmAndLock),
            categories: Array.from(categoryBuckets.entries())
              .filter(([, l]) => l.length > 0)
              .map(([c, l]) => ({ category: c, count: l.length }))
          }
        }
      });
    });

    const preview = await AuctionSequenceService.getCategorySequencePreview(auctionId);

    try {
      const { AuctionService } = await import('./auctionService');
      await AuctionService.broadcastSnapshot(auctionId);
      getIO().to(SOCKET_ROOMS.tournament(auction.tournamentId)).emit(SOCKET_EVENTS.SEQUENCE_UPDATED, preview);
    } catch {
      // Socket inactive in isolated script
    }

    return preview;
  }

  /**
   * Explicitly confirms and locks the current player sequence before auction starts
   */
  static async lockSequence(auctionId: string, actorId?: string | null) {
    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      select: { id: true, tournamentId: true, sequenceLocked: true }
    });
    if (!auction) throw new Error('Auction not found.');

    if (!auction.sequenceLocked) {
      await prisma.$transaction(async (tx) => {
        await tx.auction.update({
          where: { id: auctionId },
          data: { sequenceLocked: true, version: { increment: 1 } }
        });
        await tx.auctionAuditLog.create({
          data: {
            auctionId,
            userId: actorId || null,
            action: 'SEQUENCE_LOCKED',
            details: { lockedAt: new Date().toISOString() }
          }
        });
      });
    }

    const preview = await AuctionSequenceService.getCategorySequencePreview(auctionId);
    try {
      const { AuctionService } = await import('./auctionService');
      await AuctionService.broadcastSnapshot(auctionId);
      getIO().to(SOCKET_ROOMS.tournament(auction.tournamentId)).emit(SOCKET_EVENTS.SEQUENCE_UPDATED, preview);
    } catch {
      // Ignore outside live socket server
    }

    return preview;
  }
}
