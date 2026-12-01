import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { createPlayerSchema } from '@auctionos/shared';
import { formatPlayerStatistics, toNullableInt, toNullableNumber } from './playerSerializer';

export class PlayerController {
  static async listByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { role, category, search, isVerified } = req.query;

      const where: any = { tournamentId };

      if (role) where.role = String(role);
      if (category) where.playerCategory = String(category);
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        where.OR = [
          { fullName: { contains: String(search), mode: 'insensitive' } },
          { city: { contains: String(search), mode: 'insensitive' } }
        ];
      }

      const players = await prisma.player.findMany({
        where,
        include: {
          stats: true,
          purchases: {
            where: { isReversed: false },
            include: { team: { select: { id: true, name: true, abbreviation: true, color: true } } }
          }
        },
        orderBy: { fullName: 'asc' }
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
    } catch (err) {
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

      const where: any = { tournamentId: access.tournament.id };

      if (role) where.role = String(role);
      if (category) where.playerCategory = String(category);
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        where.OR = [
          { fullName: { contains: String(search), mode: 'insensitive' } },
          { city: { contains: String(search), mode: 'insensitive' } }
        ];
      }

      const players = await prisma.player.findMany({
        where,
        select: {
          id: true,
          tournamentId: true,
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
          stats: true,
          purchases: {
            where: { isReversed: false },
            select: {
              id: true,
              lotId: true,
              teamId: true,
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
        orderBy: { fullName: 'asc' }
      });

      const formatted = players.map((p) => {
        const activePurchase = p.purchases[0] || null;
        const latestLot = p.lots[0] || null;
        let auctionStatus: 'SOLD' | 'UNSOLD' | 'ACTIVE' | 'AVAILABLE' = 'AVAILABLE';
        if (activePurchase) {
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
    } catch (err) {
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
    } catch (err) {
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

      const player = await prisma.player.create({
        data: {
          tournamentId: data.tournamentId,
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
          isVerified: true,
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

      // Automatically queue in primary tournament auction if present and not already queued
      const primaryAuction = await prisma.auction.findFirst({
        where: { tournamentId: data.tournamentId },
        orderBy: { createdAt: 'asc' }
      });
      if (primaryAuction) {
        const lastLot = await prisma.auctionLot.findFirst({
          where: { auctionId: primaryAuction.id },
          orderBy: { sequenceOrder: 'desc' },
          select: { sequenceOrder: true }
        });
        await prisma.auctionLot.create({
          data: {
            auctionId: primaryAuction.id,
            playerId: player.id,
            sequenceOrder: (lastLot?.sequenceOrder || 0) + 1,
            basePrice: player.basePrice,
            currentBid: BigInt(0),
            status: 'QUEUED'
          }
        });
      }

      res.status(201).json({
        success: true,
        message: 'Player created successfully',
        data: {
          ...player,
          stats: formatPlayerStatistics(player.stats),
          basePrice: Number(player.basePrice)
        }
      });
    } catch (err) {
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
    } catch (err) {
      next(err);
    }
  }
}
