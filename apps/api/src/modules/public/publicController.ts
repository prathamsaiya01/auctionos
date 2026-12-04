import { Request, Response, NextFunction } from 'express';
import { AuctionService } from '../auctions/auctionService';
import { prisma } from '@auctionos/database';
import { resolvePublicOrMemberTournament } from '../../middleware/tournamentAccess';

export class PublicController {
  static async getAuctionSnapshot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const auctionMeta = await prisma.auction.findUnique({
        where: { id },
        select: { tournamentId: true }
      });
      if (!auctionMeta) {
        res.status(404).json({ success: false, message: 'Auction not found' });
        return;
      }

      const access = await resolvePublicOrMemberTournament(req as any, auctionMeta.tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const snapshot = await AuctionService.getSnapshot(id);

      if (!snapshot) {
        res.status(404).json({ success: false, message: 'Auction not found' });
        return;
      }

      res.json({ success: true, data: snapshot });
    } catch (err) {
      next(err);
    }
  }

  static async getTournamentTeams(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req as any, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const teams = await prisma.team.findMany({
        where: { tournamentId: access.tournament.id },
        select: {
          id: true,
          name: true,
          abbreviation: true,
          logoUrl: true,
          color: true,
          initialPurse: true,
          remainingPurse: true,
          purchases: {
            where: { isReversed: false },
            select: {
              id: true,
              purchasePrice: true,
              soldAt: true,
              player: {
                select: {
                  id: true,
                  playerNumber: true,
                  fullName: true,
                  role: true,
                  photoUrl: true
                }
              }
            }
          }
        }
      });

      const formatted = teams.map((t) => ({
        ...t,
        initialPurse: Number(t.initialPurse),
        remainingPurse: Number(t.remainingPurse),
        spentPurse: Number(t.initialPurse) - Number(t.remainingPurse),
        purchases: t.purchases.map((p) => ({
          ...p,
          purchasePrice: Number(p.purchasePrice)
        }))
      }));

      res.json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }
}
