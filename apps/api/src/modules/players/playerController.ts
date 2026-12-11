import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { createPlayerSchema, updatePlayerSchema, LotStatus, AuctionStatus } from '@auctionos/shared';
import { formatPlayerStatistics, toNullableInt, toNullableNumber } from './playerSerializer';
import { resolveUniquePlayerNumber } from './playerNumberHelper';

export class PlayerController {
  static async listByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { role, category, search, isVerified, includeInactive } = req.query;

      const where: any = { tournamentId };
      if (includeInactive !== 'true') {
        // Show all players cleanly to host unless explicitly filtering active-only
      }
      if (req.query.isActive === 'true') where.isActive = true;
      else if (req.query.isActive === 'false') where.isActive = false;

      if (role) where.role = String(role);
      if (category) where.playerCategory = String(category);
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        const s = String(search).trim();
        const numericCandidate = Number(s.replace(/^#/, ''));
        where.OR = [
          { fullName: { contains: s, mode: 'insensitive' } },
          { city: { contains: s, mode: 'insensitive' } },
          ...(Number.isInteger(numericCandidate) && numericCandidate > 0
            ? [{ playerNumber: numericCandidate }]
            : [])
        ];
      }

      const players = await prisma.player.findMany({
        where,
        include: {
          stats: true,
          lots: {
            select: { id: true, status: true, sequenceOrder: true, auctionId: true },
            orderBy: { sequenceOrder: 'desc' },
            take: 1
          },
          purchases: {
            where: { isReversed: false },
            include: { team: { select: { id: true, name: true, abbreviation: true, color: true } } }
          }
        },
        orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
      });

      const formatted = players.map((p) => ({
        ...p,
        stats: formatPlayerStatistics(p.stats),
        basePrice: Number(p.basePrice),
        purchases: p.purchases.map((pur) => ({
          ...pur,
          purchasePrice: Number(pur.purchasePrice)
        }))
      }));

      res.json({ success: true, data: formatted });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async publicListByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const { role, category, search, isVerified } = req.query;

      const where: any = { tournamentId: access.tournament.id, isActive: true };

      if (role) where.role = String(role);
      if (category) where.playerCategory = String(category);
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        const s = String(search).trim();
        const numericCandidate = Number(s.replace(/^#/, ''));
        where.OR = [
          { fullName: { contains: s, mode: 'insensitive' } },
          { city: { contains: s, mode: 'insensitive' } },
          ...(Number.isInteger(numericCandidate) && numericCandidate > 0
            ? [{ playerNumber: numericCandidate }]
            : [])
        ];
      }

      const players = await prisma.player.findMany({
        where,
        select: {
          id: true,
          tournamentId: true,
          playerNumber: true,
          isActive: true,
          fullName: true,
          displayName: true,
          age: true,
          photoUrl: true,
          city: true,
          state: true,
          role: true,
          battingStyle: true,
          bowlingStyle: true,
          previousTeam: true,
          notes: true,
          customFieldsJson: true,
          playerCategory: true,
          basePrice: true,
          isVerified: true,
          allocationStatus: true,
          stats: true,
          purchases: {
            where: { isReversed: false },
            select: {
              id: true,
              lotId: true,
              teamId: true,
              acquisitionType: true,
              purchasePrice: true,
              soldAt: true,
              team: {
                select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true }
              }
            }
          },
          lots: {
            select: {
              id: true,
              status: true,
              sequenceOrder: true,
              currentBid: true
            },
            orderBy: { sequenceOrder: 'desc' }
          }
        },
        orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
      });

      const formatted = players.map((p) => {
        const activePurchase = p.purchases[0] || null;
        const latestLot = p.lots[0] || null;
        let auctionStatus: 'SOLD' | 'UNSOLD' | 'ACTIVE' | 'AVAILABLE' | 'MARQUEE_ALLOCATED' = 'AVAILABLE';
        if (p.allocationStatus === 'MARQUEE_ALLOCATED' || activePurchase?.acquisitionType === 'MARQUEE_DRAFT') {
          auctionStatus = 'MARQUEE_ALLOCATED';
        } else if (activePurchase) {
          auctionStatus = 'SOLD';
        } else if (latestLot?.status === 'ACTIVE') {
          auctionStatus = 'ACTIVE';
        } else if (latestLot?.status === 'UNSOLD') {
          auctionStatus = 'UNSOLD';
        }

        return {
          ...p,
          stats: formatPlayerStatistics(p.stats),
          basePrice: Number(p.basePrice),
          auctionStatus,
          soldPrice: activePurchase ? Number(activePurchase.purchasePrice) : null,
          soldToTeam: activePurchase?.team || null,
          purchases: p.purchases.map((pur) => ({
            ...pur,
            purchasePrice: Number(pur.purchasePrice)
          })),
          lots: p.lots.map((l) => ({
            ...l,
            currentBid: l.currentBid ? Number(l.currentBid) : null
          }))
        };
      });

      res.json({ success: true, data: formatted });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const player = await prisma.player.findUnique({
        where: { id },
        include: {
          stats: true,
          consents: true,
          purchases: {
            where: { isReversed: false },
            include: { team: true }
          },
          lots: {
            include: {
              auction: { select: { id: true, name: true, status: true } },
              bids: {
                include: { team: { select: { id: true, name: true, abbreviation: true } } },
                orderBy: { sequenceNumber: 'desc' }
              }
            }
          }
        }
      });

      if (!player) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      res.json({
        success: true,
        data: {
          ...player,
          basePrice: Number(player.basePrice),
          purchases: player.purchases.map((p) => ({
            ...p,
            purchasePrice: Number(p.purchasePrice)
          })),
          lots: player.lots.map((l) => ({
            ...l,
            basePrice: Number(l.basePrice),
            currentBid: Number(l.currentBid),
            bids: l.bids.map((b) => ({
              ...b,
              bidAmount: Number(b.bidAmount)
            }))
          }))
        }
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = createPlayerSchema.parse(req.body);
      const access = await requireHostTournamentAccess(req, res, data.tournamentId, 'canManagePlayers');
      if (!access) return;

      const s = data.stats || {};
      const statsCreateData = {
        matches: toNullableInt(s.matches),
        innings: toNullableInt(s.innings),
        runs: toNullableInt(s.runs),
        highestScore: toNullableInt(s.highestScore),
        battingAverage: toNullableNumber(s.battingAverage),
        strikeRate: toNullableNumber(s.strikeRate),
        centuries: toNullableInt(s.centuries),
        fifties: toNullableInt(s.fifties),
        fours: toNullableInt(s.fours),
        sixes: toNullableInt(s.sixes),
        wickets: toNullableInt(s.wickets),
        overs: toNullableNumber(s.overs),
        runsConceded: toNullableInt(s.runsConceded),
        bowlingAverage: toNullableNumber(s.bowlingAverage),
        economy: toNullableNumber(s.economy),
        bestBowling: s.bestBowling ? String(s.bestBowling) : null,
        fiveWicketHauls: toNullableInt(s.fiveWicketHauls),
        catches: toNullableInt(s.catches),
        stumpings: toNullableInt(s.stumpings),
        dismissals: toNullableInt(s.dismissals),
        wicketkeepingExperience: s.wicketkeepingExperience ? String(s.wicketkeepingExperience) : null,
        fieldingAchievements: s.fieldingAchievements ? String(s.fieldingAchievements) : null,
        achievements: s.achievements ? String(s.achievements) : null,
        playerIntro: s.playerIntro ? String(s.playerIntro) : null,
        strengths: s.strengths ? String(s.strengths) : null,
        experience: s.experience ? String(s.experience) : null,
        captaincyExperience: s.captaincyExperience ? String(s.captaincyExperience) : null,
        auctioneerNotes: s.auctioneerNotes ? String(s.auctioneerNotes) : null
      };

      const player = await prisma.$transaction(async (tx) => {
        const assignedNumber = await resolveUniquePlayerNumber(tx, data.tournamentId, data.playerNumber);

        const created = await tx.player.create({
          data: {
            tournamentId: data.tournamentId,
            playerNumber: assignedNumber,
            fullName: data.fullName,
            displayName: data.displayName || data.fullName.split(' ')[0],
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
            age: data.age || null,
            mobileNumber: data.mobileNumber || null,
            whatsappNumber: data.whatsappNumber || data.mobileNumber || null,
            email: data.email || null,
            city: data.city || null,
            state: data.state || null,
            photoUrl: data.photoUrl || null,
            role: data.role as any,
            battingStyle: data.battingStyle as any,
            bowlingStyle: data.bowlingStyle as any,
            playerCategory: data.playerCategory,
            previousTeam: data.previousTeam || null,
            notes: data.notes || null,
            customFieldsJson: data.customFieldsJson ?? undefined,
            basePrice: BigInt(data.basePrice),
            isMarquee: Boolean(data.isMarquee),
            marqueeCardNo: data.isMarquee ? (data.marqueeCardNo ?? null) : null,
            isVerified: true,
            isActive: true,
            stats: {
              create: statsCreateData
            },
            consents: {
              create: {
                consentWhatsapp: true,
                consentSMS: true,
                consentEmail: true
              }
            }
          },
          include: { stats: true }
        });

        // Automatically queue regular players in primary tournament auction if present
        // Marquee players are strictly excluded from the regular auction pool.
        const primaryAuction = !created.isMarquee
          ? await tx.auction.findFirst({
              where: { tournamentId: data.tournamentId },
              orderBy: { createdAt: 'asc' }
            })
          : null;
        if (primaryAuction) {
          const lastLot = await tx.auctionLot.findFirst({
            where: { auctionId: primaryAuction.id },
            orderBy: { sequenceOrder: 'desc' },
            select: { sequenceOrder: true }
          });
          await tx.auctionLot.create({
            data: {
              auctionId: primaryAuction.id,
              playerId: created.id,
              sequenceOrder: (lastLot?.sequenceOrder || 0) + 1,
              basePrice: created.basePrice,
              currentBid: BigInt(0),
              status: 'QUEUED'
            }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: data.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_CREATED',
            details: {
              playerId: created.id,
              playerNumber: assignedNumber,
              fullName: created.fullName,
              playerCategory: created.playerCategory,
              basePrice: Number(created.basePrice)
            }
          }
        });

        return created;
      });

      res.status(201).json({
        success: true,
        message: 'Player created successfully',
        data: {
          ...player,
          stats: formatPlayerStatistics(player.stats),
          basePrice: Number(player.basePrice)
        }
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async verify(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const existing = await prisma.player.findUnique({ where: { id }, select: { tournamentId: true } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      const player = await prisma.player.update({
        where: { id },
        data: {
          isVerified: true,
          verifiedAt: new Date()
        }
      });

      res.json({
        success: true,
        message: 'Player verified successfully',
        data: {
          ...player,
          basePrice: Number(player.basePrice)
        }
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  /**
   * PATCH /api/v1/players/:id
   * Edit player details with strict protection for post-start numbering & completed auction records.
   */
  static async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const data = updatePlayerSchema.parse(req.body);

      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          stats: true,
          purchases: { where: { isReversed: false }, select: { id: true, purchasePrice: true } },
          lots: {
            include: { auction: { select: { id: true, status: true, startedAt: true } } },
            orderBy: { sequenceOrder: 'desc' }
          }
        }
      });

      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      const isSold = existing.purchases.length > 0 || existing.lots.some((l) => l.status === LotStatus.SOLD);
      const isOnStageActive = existing.lots.some((l) => l.status === LotStatus.ACTIVE);
      const hasAuctionStarted = existing.lots.some(
        (l) =>
          l.auction &&
          (l.auction.startedAt !== null ||
            l.auction.status === AuctionStatus.LIVE ||
            l.auction.status === AuctionStatus.PAUSED ||
            l.auction.status === AuctionStatus.COMPLETED)
      );

      if (data.playerNumber !== undefined && data.playerNumber !== existing.playerNumber) {
        if (hasAuctionStarted || isSold || isOnStageActive) {
          res.status(400).json({
            success: false,
            message: 'Player numbers cannot be modified after the auction has started or player has been sold.'
          });
          return;
        }
      }

      if (isSold) {
        if (
          (data.basePrice !== undefined && BigInt(data.basePrice) !== existing.basePrice) ||
          (data.playerCategory !== undefined && data.playerCategory !== existing.playerCategory)
        ) {
          res.status(400).json({
            success: false,
            message: 'Cannot modify category or base price for an already SOLD player.'
          });
          return;
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const nextNumber =
          data.playerNumber !== undefined && data.playerNumber !== existing.playerNumber
            ? await resolveUniquePlayerNumber(tx, existing.tournamentId, data.playerNumber, existing.id)
            : existing.playerNumber;

        const updatePayload: any = {
          updatedById: req.user?.id || null,
          ...(nextNumber !== existing.playerNumber ? { playerNumber: nextNumber } : {}),
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
          ...(data.dateOfBirth !== undefined
            ? { dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null }
            : {}),
          ...(data.age !== undefined ? { age: data.age } : {}),
          ...(data.mobileNumber !== undefined ? { mobileNumber: data.mobileNumber } : {}),
          ...(data.whatsappNumber !== undefined ? { whatsappNumber: data.whatsappNumber } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.city !== undefined ? { city: data.city } : {}),
          ...(data.state !== undefined ? { state: data.state } : {}),
          ...(data.photoUrl !== undefined ? { photoUrl: data.photoUrl || null } : {}),
          ...(data.role !== undefined ? { role: data.role as any } : {}),
          ...(data.battingStyle !== undefined ? { battingStyle: data.battingStyle as any } : {}),
          ...(data.bowlingStyle !== undefined ? { bowlingStyle: data.bowlingStyle as any } : {}),
          ...(data.playerCategory !== undefined ? { playerCategory: data.playerCategory } : {}),
          ...(data.previousTeam !== undefined ? { previousTeam: data.previousTeam } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          ...(data.customFieldsJson !== undefined ? { customFieldsJson: data.customFieldsJson ?? undefined } : {}),
          ...(data.basePrice !== undefined ? { basePrice: BigInt(data.basePrice) } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.isMarquee !== undefined ? { isMarquee: data.isMarquee } : {}),
          ...(data.marqueeCardNo !== undefined ? { marqueeCardNo: data.marqueeCardNo } : {})
        };

        const saved = await tx.player.update({
          where: { id: existing.id },
          data: updatePayload,
          include: { stats: true }
        });

        // If player is classified as Marquee, exclude from regular queued auction lots
        if (saved.isMarquee && !isSold && !isOnStageActive) {
          await tx.auctionLot.updateMany({
            where: { playerId: existing.id, status: LotStatus.QUEUED },
            data: { status: LotStatus.WITHDRAWN }
          });
        }

        // Keep queued lot basePrice synced before bidding starts
        if (data.basePrice !== undefined && !isSold && !isOnStageActive) {
          await tx.auctionLot.updateMany({
            where: { playerId: existing.id, status: LotStatus.QUEUED },
            data: { basePrice: BigInt(data.basePrice) }
          });
        }

        if (data.stats) {
          const s = data.stats;
          const statsUpdate = {
            matches: s.matches !== undefined ? toNullableInt(s.matches) : undefined,
            innings: s.innings !== undefined ? toNullableInt(s.innings) : undefined,
            runs: s.runs !== undefined ? toNullableInt(s.runs) : undefined,
            highestScore: s.highestScore !== undefined ? toNullableInt(s.highestScore) : undefined,
            battingAverage: s.battingAverage !== undefined ? toNullableNumber(s.battingAverage) : undefined,
            strikeRate: s.strikeRate !== undefined ? toNullableNumber(s.strikeRate) : undefined,
            wickets: s.wickets !== undefined ? toNullableInt(s.wickets) : undefined,
            bowlingAverage: s.bowlingAverage !== undefined ? toNullableNumber(s.bowlingAverage) : undefined,
            economy: s.economy !== undefined ? toNullableNumber(s.economy) : undefined,
            catches: s.catches !== undefined ? toNullableInt(s.catches) : undefined,
            stumpings: s.stumpings !== undefined ? toNullableInt(s.stumpings) : undefined,
            achievements: s.achievements !== undefined ? (s.achievements ? String(s.achievements) : null) : undefined,
            auctioneerNotes: s.auctioneerNotes !== undefined ? (s.auctioneerNotes ? String(s.auctioneerNotes) : null) : undefined
          };
          await tx.playerStatistics.upsert({
            where: { playerId: existing.id },
            update: statsUpdate,
            create: { playerId: existing.id, ...statsUpdate }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_UPDATED',
            details: {
              playerId: existing.id,
              playerNumber: saved.playerNumber,
              previousName: existing.fullName,
              newName: saved.fullName,
              previousCategory: existing.playerCategory,
              newCategory: saved.playerCategory,
              previousBasePrice: Number(existing.basePrice),
              newBasePrice: Number(saved.basePrice)
            }
          }
        });

        return saved;
      });

      const refreshed = await prisma.player.findUnique({
        where: { id: updated.id },
        include: { stats: true }
      });

      res.json({
        success: true,
        message: 'Player updated successfully.',
        data: {
          ...refreshed,
          stats: formatPlayerStatistics(refreshed?.stats),
          basePrice: Number(refreshed?.basePrice || 0)
        }
      });
    } catch (err: any) {
      const status = err?.statusCode === 409 || err?.code === 'P2002' ? 409 : 400;
      res.status(status).json({ success: false, message: err.message || 'Failed to update player.' });
    }
  }

  /**
   * PATCH /api/v1/players/:id/deactivate
   * Soft deactivate or reactivate a player without losing historical auction/lot records.
   */
  static async toggleActive(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const desiredActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : false;

      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true } },
          lots: { select: { id: true, status: true } }
        }
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      if (!desiredActive) {
        if (existing.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          res.status(400).json({
            success: false,
            message: 'Cannot deactivate a player while actively on the live bidding stage.'
          });
          return;
        }
        if (existing.purchases.length > 0) {
          res.status(400).json({
            success: false,
            message: 'Cannot deactivate an already SOLD player.'
          });
          return;
        }
      }

      const saved = await prisma.$transaction(async (tx) => {
        const updated = await tx.player.update({
          where: { id: existing.id },
          data: { isActive: desiredActive, updatedById: req.user?.id || null }
        });

        await tx.auctionLot.updateMany({
          where: {
            playerId: existing.id,
            status: desiredActive ? LotStatus.WITHDRAWN : LotStatus.QUEUED
          },
          data: { status: desiredActive ? LotStatus.QUEUED : LotStatus.WITHDRAWN }
        });

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: desiredActive ? 'PLAYER_REACTIVATED' : 'PLAYER_DEACTIVATED',
            details: {
              playerId: existing.id,
              playerNumber: existing.playerNumber,
              fullName: existing.fullName
            }
          }
        });

        return updated;
      });

      res.json({
        success: true,
        message: desiredActive ? 'Player reactivated in auction pool.' : 'Player deactivated from auction pool.',
        data: { ...saved, basePrice: Number(saved.basePrice) }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to change player status.' });
    }
  }

  /**
   * DELETE /api/v1/players/:id
   * Permanently remove ONLY unauctioned players with zero bid/purchase history.
   */
  static async remove(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          purchases: { select: { id: true } },
          lots: {
            include: { _count: { select: { bids: true } } }
          }
        }
      });

      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      const hasPurchases = existing.purchases.length > 0;
      const hasBidsOrLiveLot = existing.lots.some(
        (l) => l._count.bids > 0 || l.status !== LotStatus.QUEUED
      );

      if (hasPurchases || hasBidsOrLiveLot) {
        res.status(400).json({
          success: false,
          message:
            'This player has auction/bidding history and cannot be permanently deleted. Use Deactivate instead to preserve audit records.'
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.player.delete({ where: { id: existing.id } });
        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_DELETED',
            details: {
              playerId: existing.id,
              playerNumber: existing.playerNumber,
              fullName: existing.fullName
            }
          }
        });
      });

      res.json({ success: true, message: 'Unauctioned player permanently removed.' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to delete player.' });
    }
  }
}
