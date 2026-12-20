import { prisma } from '@auctionos/database';
import { calculatePurseState, aggregateAuthoritativePurchases } from '@auctionos/auction-engine';
import { LotStatus, SOCKET_EVENTS, SOCKET_ROOMS } from '@auctionos/shared';
import { resolveTeamSquadLimits, resolveTournamentMinBasePrice } from '../auctions/purseHelper';
import { getIO } from '../../sockets/socketServer';

export function createRetentionError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}

export class RetentionService {
  private static async validateAndReconcilePurse(
    tx: any,
    teamId: string,
    candidateRetentions: Array<{ playerId: string; retentionPrice: bigint | number }>
  ) {
    const team = await tx.team.findUnique({
      where: { id: teamId },
      include: {
        tournament: {
          select: {
            id: true,
            name: true,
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
                rules: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } }
              }
            }
          }
        },
        purchases: {
          where: { isReversed: false },
          select: { playerId: true, purchasePrice: true }
        }
      }
    });

    if (!team) throw createRetentionError(404, 'Franchise not found.');

    const primaryAuction = team.tournament?.auctions?.[0];
    const { minSquadSize, maxSquadSize } = resolveTeamSquadLimits({
      teamMinSquadSize: team.minSquadSize,
      teamMaxSquadSize: team.maxSquadSize,
      auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
      auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
      tournamentMinSquadLimit: team.tournament?.settings?.minSquadLimit,
      tournamentMaxSquadLimit: team.tournament?.settings?.maxSquadLimit
    });

    const minBasePrice = await resolveTournamentMinBasePrice(tx, {
      tournamentId: team.tournamentId,
      auctionRuleMinBasePrice: primaryAuction?.rules?.minBasePrice,
      tournamentMinBasePrice: team.tournament?.settings?.minBasePrice,
      basePriceRulesJson: team.tournament?.settings?.basePriceRulesJson
    });

    const { amountSpent, playersPurchased } = aggregateAuthoritativePurchases(
      team.purchases,
      candidateRetentions
    );

    if (playersPurchased > maxSquadSize) {
      throw createRetentionError(
        409,
        `${team.name} has reached its maximum squad limit (${maxSquadSize} players).`
      );
    }

    const totalKitty = Number(team.initialPurse);
    const remainingSlotsAfter = Math.max(0, maxSquadSize - playersPurchased);
    const onHoldAfter = remainingSlotsAfter * minBasePrice;
    const availableBalanceAfter = totalKitty - amountSpent;

    if (availableBalanceAfter < 0) {
      throw createRetentionError(
        409,
        `Retention amount exceeds ${team.name}'s available purse balance (₹${Math.max(0, totalKitty).toLocaleString('en-IN')} kitty).`
      );
    }

    if (availableBalanceAfter - onHoldAfter < 0) {
      throw createRetentionError(
        409,
        `Retention amount leaves insufficient reserve for ${remainingSlotsAfter} remaining squad slot${remainingSlotsAfter === 1 ? '' : 's'} (requires ₹${onHoldAfter.toLocaleString('en-IN')} on hold).`
      );
    }

    const nextRemaining = BigInt(team.initialPurse) - BigInt(amountSpent);
    await tx.team.update({
      where: { id: team.id },
      data: { remainingPurse: nextRemaining }
    });

    const purse = calculatePurseState({
      totalKitty,
      amountSpent,
      playersPurchased,
      maxSquadSize,
      minBasePrice,
      minSquadSize
    });

    return {
      team,
      purse,
      nextRemaining,
      auctionIds: (team.tournament?.auctions || []).map((a: any) => a.id)
    };
  }

  private static async emitUpdates(tournamentId: string, auctionIds: string[], teamId: string) {
    try {
      const io = getIO();
      if (!io) return;
      io.to(SOCKET_ROOMS.tournament(tournamentId)).emit(SOCKET_EVENTS.PLAYER_RETAINED, {
        tournamentId,
        teamId
      });
      for (const auctionId of auctionIds) {
        const { AuctionService } = await import('../auctions/auctionService');
        await AuctionService.broadcastSnapshot(auctionId);
      }
    } catch {
      // Socket broadcast is non-fatal in standalone/CLI contexts
    }
  }

  static async assignRetainedPlayerInTx(
    tx: any,
    params: {
      teamId: string;
      playerId: string;
      retentionPrice: number;
      actorId?: string | null;
      notes?: string | null;
      allowSameTeamDirectMarquee?: boolean;
    }
  ) {
    if (!Number.isInteger(params.retentionPrice) || params.retentionPrice < 0) {
      throw createRetentionError(400, 'Retention price must be a whole non-negative number.');
    }

    await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${params.teamId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Player" WHERE id = ${params.playerId} FOR UPDATE`;

    const [team, player, existingRetentions] = await Promise.all([
      tx.team.findUnique({
        where: { id: params.teamId },
        select: { id: true, name: true, tournamentId: true }
      }),
      tx.player.findUnique({
        where: { id: params.playerId },
        include: {
          purchases: { where: { isReversed: false }, take: 1, select: { id: true, teamId: true } },
          retainedPlayer: { select: { id: true, teamId: true, team: { select: { name: true } } } },
          lots: { where: { status: LotStatus.ACTIVE }, select: { id: true } },
          marqueeCards: {
            where: { status: { in: ['AVAILABLE', 'SELECTED'] } },
            select: { id: true, cardNumber: true }
          },
          marqueeDirectAllocations: { select: { id: true, teamId: true } }
        }
      }),
      tx.retainedPlayer.findMany({
        where: { teamId: params.teamId },
        select: { id: true, playerId: true, retentionPrice: true }
      })
    ]);

    if (!team) throw createRetentionError(404, 'Franchise not found.');
    if (!player) throw createRetentionError(404, 'Player not found.');
    if (player.tournamentId !== team.tournamentId) {
      throw createRetentionError(
        400,
        `Cross-category assignment rejected: ${player.fullName} does not belong to ${team.name}'s tournament category.`
      );
    }
    if (!player.isActive) {
      throw createRetentionError(400, `${player.fullName} is inactive and cannot be retained.`);
    }
    if (player.retainedPlayer) {
      throw createRetentionError(
        409,
        `${player.fullName} is already retained by ${player.retainedPlayer.team?.name || 'another franchise'}.`
      );
    }
    if (player.purchases.length > 0) {
      throw createRetentionError(409, `${player.fullName} already has an active auction/marquee purchase.`);
    }
    if (player.allocationStatus === 'MARQUEE_ALLOCATED') {
      throw createRetentionError(409, `${player.fullName} is already marquee-allocated.`);
    }
    if (player.lots.length > 0) {
      throw createRetentionError(409, `${player.fullName} is currently active on the live bidding stage.`);
    }
    if (player.marqueeCards.length > 0) {
      throw createRetentionError(
        409,
        `${player.fullName} is currently assigned to the Marquee Draft. Remove them from Marquee cards before retaining.`
      );
    }
    if (player.marqueeDirectAllocations.length > 0) {
      const allSameTeam =
        Boolean(params.allowSameTeamDirectMarquee) &&
        player.marqueeDirectAllocations.every((d: any) => d.teamId === team.id);
      if (!allSameTeam) {
        throw createRetentionError(
          409,
          `${player.fullName} is currently assigned to the Marquee Draft. Remove them from Marquee cards before retaining.`
        );
      }
    }

    const priceBig = BigInt(params.retentionPrice);
    const reconciled = await RetentionService.validateAndReconcilePurse(tx, team.id, [
      ...existingRetentions,
      { playerId: player.id, retentionPrice: priceBig }
    ]);

    const created = await tx.retainedPlayer.create({
      data: {
        tournamentId: team.tournamentId,
        teamId: team.id,
        playerId: player.id,
        retentionPrice: priceBig,
        notes: params.notes || null,
        retainedById: params.actorId || null
      },
      include: {
        player: true,
        team: { select: { id: true, name: true, abbreviation: true } }
      }
    });

    await tx.player.update({
      where: { id: player.id },
      data: { allocationStatus: 'RETAINED' }
    });

    await tx.auctionLot.updateMany({
      where: {
        playerId: player.id,
        status: { in: [LotStatus.QUEUED, LotStatus.UNSOLD, LotStatus.SKIPPED] }
      },
      data: { status: LotStatus.WITHDRAWN }
    });

    if (priceBig > 0n) {
      await tx.purseLedger.create({
        data: {
          teamId: team.id,
          actorId: params.actorId || null,
          entryType: 'RETENTION',
          amount: -priceBig,
          balanceAfter: reconciled.nextRemaining,
          description: `Retained ${player.fullName} for ₹${params.retentionPrice.toLocaleString('en-IN')}`,
          reason: params.notes || 'Player retention'
        }
      });
    }

    await tx.tournamentAuditLog.create({
      data: {
        tournamentId: team.tournamentId,
        actorId: params.actorId || null,
        action: 'PLAYER_RETAINED',
        details: {
          retentionId: created.id,
          teamId: team.id,
          teamName: team.name,
          playerId: player.id,
          playerName: player.fullName,
          retentionPrice: params.retentionPrice
        },
        reason: params.notes || 'Pre-auction franchise retention'
      }
    });

    return { created, tournamentId: team.tournamentId, auctionIds: reconciled.auctionIds };
  }

  static async assignRetainedPlayer(params: {
    teamId: string;
    playerId: string;
    retentionPrice: number;
    actorId?: string | null;
    notes?: string | null;
  }) {
    if (!Number.isInteger(params.retentionPrice) || params.retentionPrice < 0) {
      throw createRetentionError(400, 'Retention price must be a whole non-negative number.');
    }

    const result = await prisma.$transaction((tx) =>
      RetentionService.assignRetainedPlayerInTx(tx, params)
    );

    await RetentionService.emitUpdates(result.tournamentId, result.auctionIds, params.teamId);
    import('../posters/posterService')
      .then(({ PosterService }) => {
        void PosterService.generatePosterForRetainedPlayer(result.created.id);
      })
      .catch(() => {});

    return {
      ...result.created,
      retentionPrice: Number(result.created.retentionPrice),
      player: {
        ...result.created.player,
        basePrice: Number(result.created.player.basePrice),
        marqueePrice: result.created.player.marqueePrice
          ? Number(result.created.player.marqueePrice)
          : null
      }
    };
  }

  static async updateRetainedPlayer(params: {
    teamId: string;
    retentionId: string;
    retentionPrice: number;
    actorId?: string | null;
    notes?: string | null;
  }) {
    if (!Number.isInteger(params.retentionPrice) || params.retentionPrice < 0) {
      throw createRetentionError(400, 'Retention price must be a whole non-negative number.');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${params.teamId} FOR UPDATE`;

      const existing = await tx.retainedPlayer.findUnique({
        where: { id: params.retentionId },
        include: { player: { select: { id: true, fullName: true } } }
      });

      if (!existing || existing.teamId !== params.teamId) {
        throw createRetentionError(404, 'Retained player record not found for this franchise.');
      }

      const teamRetentions = await tx.retainedPlayer.findMany({
        where: { teamId: params.teamId },
        select: { id: true, playerId: true, retentionPrice: true }
      });

      const nextPriceBig = BigInt(params.retentionPrice);
      const updatedCandidate = teamRetentions.map((r: any) =>
        r.id === existing.id ? { ...r, retentionPrice: nextPriceBig } : r
      );

      const reconciled = await RetentionService.validateAndReconcilePurse(
        tx,
        params.teamId,
        updatedCandidate
      );

      const saved = await tx.retainedPlayer.update({
        where: { id: existing.id },
        data: {
          retentionPrice: nextPriceBig,
          ...(params.notes !== undefined ? { notes: params.notes } : {})
        },
        include: { player: true }
      });

      const delta = existing.retentionPrice - nextPriceBig;
      if (delta !== 0n) {
        await tx.purseLedger.create({
          data: {
            teamId: params.teamId,
            actorId: params.actorId || null,
            entryType: 'RETENTION_ADJUSTMENT',
            amount: delta,
            balanceAfter: reconciled.nextRemaining,
            description: `Updated retention price for ${existing.player.fullName} from ₹${Number(existing.retentionPrice).toLocaleString('en-IN')} to ₹${params.retentionPrice.toLocaleString('en-IN')}`,
            reason: params.notes || 'Retention price update'
          }
        });
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: existing.tournamentId,
          actorId: params.actorId || null,
          action: 'RETENTION_PRICE_UPDATED',
          details: {
            retentionId: existing.id,
            teamId: params.teamId,
            playerId: existing.playerId,
            playerName: existing.player.fullName,
            previousPrice: Number(existing.retentionPrice),
            newPrice: params.retentionPrice
          }
        }
      });

      return { saved, tournamentId: existing.tournamentId, auctionIds: reconciled.auctionIds };
    });

    await RetentionService.emitUpdates(result.tournamentId, result.auctionIds, params.teamId);
    import('../posters/posterService')
      .then(({ PosterService }) => {
        void PosterService.generatePosterForRetainedPlayer(result.saved.id, true);
      })
      .catch(() => {});

    return {
      ...result.saved,
      retentionPrice: Number(result.saved.retentionPrice),
      player: {
        ...result.saved.player,
        basePrice: Number(result.saved.player.basePrice),
        marqueePrice: result.saved.player.marqueePrice
          ? Number(result.saved.player.marqueePrice)
          : null
      }
    };
  }

  static async removeRetainedPlayer(params: {
    teamId: string;
    retentionId: string;
    actorId?: string | null;
  }) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${params.teamId} FOR UPDATE`;

      const existing = await tx.retainedPlayer.findUnique({
        where: { id: params.retentionId },
        include: { player: { select: { id: true, fullName: true, isActive: true, isMarquee: true } } }
      });

      if (!existing || existing.teamId !== params.teamId) {
        throw createRetentionError(404, 'Retained player record not found for this franchise.');
      }

      const remainingRetentions = await tx.retainedPlayer.findMany({
        where: { teamId: params.teamId, id: { not: existing.id } },
        select: { id: true, playerId: true, retentionPrice: true }
      });

      await tx.retainedPlayer.delete({ where: { id: existing.id } });

      const reconciled = await RetentionService.validateAndReconcilePurse(
        tx,
        params.teamId,
        remainingRetentions
      );

      await tx.player.update({
        where: { id: existing.playerId },
        data: { allocationStatus: 'AVAILABLE' }
      });

      if (existing.player.isActive && !existing.player.isMarquee) {
        await tx.auctionLot.updateMany({
          where: { playerId: existing.playerId, status: LotStatus.WITHDRAWN },
          data: { status: LotStatus.QUEUED }
        });
      }

      if (existing.retentionPrice > 0n) {
        await tx.purseLedger.create({
          data: {
            teamId: params.teamId,
            actorId: params.actorId || null,
            entryType: 'RETENTION_REMOVED',
            amount: existing.retentionPrice,
            balanceAfter: reconciled.nextRemaining,
            description: `Removed retention for ${existing.player.fullName} (refunded ₹${Number(existing.retentionPrice).toLocaleString('en-IN')})`,
            reason: 'Player retention removed'
          }
        });
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: existing.tournamentId,
          actorId: params.actorId || null,
          action: 'RETENTION_REMOVED',
          details: {
            retentionId: existing.id,
            teamId: params.teamId,
            playerId: existing.playerId,
            playerName: existing.player.fullName,
            refundedAmount: Number(existing.retentionPrice)
          }
        }
      });

      return {
        removedId: existing.id,
        playerId: existing.playerId,
        tournamentId: existing.tournamentId,
        auctionIds: reconciled.auctionIds
      };
    });

    await RetentionService.emitUpdates(result.tournamentId, result.auctionIds, params.teamId);
    import('../posters/posterService')
      .then(({ PosterService }) => {
        void PosterService.invalidateReversedPoster(PosterService.getRetainedPosterKey(result.removedId));
      })
      .catch(() => {});

    return result;
  }
}
