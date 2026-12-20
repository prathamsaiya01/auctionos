import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest, verifyTeamAccess } from '../../middleware/auth';
import {
  verifyHostTournamentAccess,
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { AuctionService } from './auctionService';
import {
  createAuctionSchema,
  placeBidSchema,
  BidSource,
  UserRole,
  DEFAULT_FIXED_BID_INCREMENT
} from '@auctionos/shared';
import { z } from 'zod';

const updateAuctionSettingsSchema = z
  .object({
    mode: z.enum(['HYBRID', 'ONLINE', 'OFFLINE']).optional(),
    countdownSeconds: z.number().int().min(5).max(120).optional(),
    maxSquadLimit: z.number().int().min(1).max(50).optional(),
    minSquadLimit: z.number().int().min(1).max(50).optional(),
    minBasePrice: z.number().int().nonnegative().optional()
  })
  .refine(
    (v) =>
      v.mode !== undefined ||
      v.countdownSeconds !== undefined ||
      v.maxSquadLimit !== undefined ||
      v.minSquadLimit !== undefined ||
      v.minBasePrice !== undefined,
    {
      message: 'Provide at least one auction setting to update.'
    }
  );

async function ensureHostTournamentAccess(
  req: AuthenticatedRequest,
  res: Response,
  auctionId: string
): Promise<boolean> {
  const auction = await prisma.auction.findUnique({
    where: { id: auctionId },
    select: { tournamentId: true }
  });
  if (!auction) {
    res.status(404).json({ success: false, message: 'Auction not found.' });
    return false;
  }
  const result = await verifyHostTournamentAccess(req.user, auction.tournamentId, 'canRunAuction');
  if (!result.ok) {
    res.status(result.status).json({ success: false, message: result.message });
    return false;
  }
  return true;
}

export class AuctionController {
  static async getSnapshot(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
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

      if (!req.user) {
        const publicAccess = await resolvePublicOrMemberTournament(req, auctionMeta.tournamentId);
        if (!publicAccess.ok) {
          res.status(publicAccess.status).json({ success: false, message: publicAccess.message });
          return;
        }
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

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = createAuctionSchema.parse(req.body);
      const access = await requireHostTournamentAccess(req, res, data.tournamentId, 'canConfigure');
      if (!access) return;

      const tournamentSettings = await prisma.tournamentSettings.findUnique({
        where: { tournamentId: data.tournamentId },
        select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true }
      });

      const auction = await prisma.auction.create({
        data: {
          tournamentId: data.tournamentId,
          name: data.name,
          mode: data.mode as any,
          countdownSeconds: data.countdownSeconds,
          bidExtensionSeconds: data.bidExtensionSeconds,
          extensionThresholdSeconds: data.extensionThresholdSeconds,
          currency: data.currency,
          rules: {
            create: {
              incrementType: 'PRICE_TIER',
              fixedIncrement: BigInt(DEFAULT_FIXED_BID_INCREMENT),
              minSquadLimit: tournamentSettings?.minSquadLimit ?? 11,
              maxSquadLimit: tournamentSettings?.maxSquadLimit ?? 15,
              minBasePrice: tournamentSettings?.minBasePrice ?? null
            }
          }
        }
      });

      res.status(201).json({ success: true, data: auction });
    } catch (err) {
      next(err);
    }
  }

  static async start(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const result = await AuctionService.startAuction(id, req.user?.id);
      res.json({
        success: true,
        message: result?.alreadyLive ? 'Auction is already live.' : 'Auction started!',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to start live auction.' });
    }
  }

  static async pause(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const snapshot = await AuctionService.togglePause(id, true);
      res.json({ success: true, message: 'Auction paused', data: snapshot });
    } catch (err) {
      next(err);
    }
  }

  static async resume(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const snapshot = await AuctionService.togglePause(id, false);
      res.json({ success: true, message: 'Auction resumed', data: snapshot });
    } catch (err) {
      next(err);
    }
  }

  static async nextPlayer(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const { specificLotId } = req.body;
      const snapshot = await AuctionService.nextPlayer(id, specificLotId);
      res.json({ success: true, message: 'Player announced', data: snapshot });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }

  static async startUnsoldRound(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const snapshot = await AuctionService.startUnsoldRound(id, req.user?.id);
      res.json({ success: true, message: 'Unsold Round started.', data: snapshot });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }

  static async placeBid(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const data = placeBidSchema.parse({ ...req.body, auctionId: id });

      // Locked Auction Permission Rule: Only authorized host/auctioneer roles can place or record bids
      const isHostRole =
        req.user!.role === UserRole.SUPER_ADMIN ||
        req.user!.role === UserRole.ORG_ADMIN ||
        req.user!.role === UserRole.TOURNAMENT_ADMIN ||
        req.user!.role === UserRole.AUCTIONEER ||
        req.user!.role === UserRole.ASSISTANT_AUCTIONEER;

      if (!isHostRole) {
        res.status(403).json({
          success: false,
          message: 'Auction bidding is controlled exclusively by the authorized auctioneer. Franchise owners have read-only access.'
        });
        return;
      }

      if (!(await ensureHostTournamentAccess(req, res, id))) return;

      const bid = await AuctionService.placeBid({
        auctionId: id,
        lotId: data.lotId,
        teamId: data.teamId,
        bidAmount: data.bidAmount,
        bidSource: data.bidSource,
        userId: req.user!.id
      });

      res.status(201).json({
        success: true,
        message: 'Bid placed successfully!',
        data: {
          id: bid.id,
          bidAmount: Number(bid.bidAmount),
          teamName: bid.team.name
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async markSold(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const { lotId, teamId, finalPrice } = req.body;

      const purchase = await AuctionService.markSold(id, lotId, teamId, finalPrice);
      res.json({
        success: true,
        message: 'Player successfully marked SOLD!',
        data: {
          purchaseId: purchase.id,
          purchasePrice: Number(purchase.purchasePrice),
          audioSegment: (purchase as any).audioSegment || null
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async markUnsold(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const { lotId } = req.body;

      const result = await AuctionService.markUnsold(id, lotId);
      res.json({
        success: true,
        message: 'Player marked UNSOLD.',
        data: {
          unsoldEvent: (result as any)?.unsoldEvent || null
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async reverseAction(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;
      const { lotId, reason } = req.body;

      await AuctionService.reverseAction(id, lotId, reason || 'Auctioneer manual correction', req.user!.id);
      res.json({ success: true, message: 'Action successfully reversed and audited.' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async getSequencePreview(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;

      const { AuctionSequenceService } = await import('./auctionSequenceService');
      const data = await AuctionSequenceService.getCategorySequencePreview(id);
      res.json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async randomizeSequence(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;

      const { confirmAndLock } = req.body || {};
      const { AuctionSequenceService } = await import('./auctionSequenceService');
      const data = await AuctionSequenceService.randomizeWithinCategories({
        auctionId: id,
        actorId: req.user?.id,
        confirmAndLock: Boolean(confirmAndLock)
      });

      await AuctionService.broadcastSnapshot(id);
      res.json({
        success: true,
        message: confirmAndLock
          ? 'Player auction sequence randomized within categories and locked.'
          : 'Player auction sequence randomized cleanly within each category.',
        data
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async lockSequence(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;

      const { AuctionSequenceService } = await import('./auctionSequenceService');
      const data = await AuctionSequenceService.lockSequence(id, req.user?.id);

      await AuctionService.broadcastSnapshot(id);
      res.json({
        success: true,
        message: 'Player auction sequence confirmed and locked for live bidding.',
        data
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async updateSettings(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!(await ensureHostTournamentAccess(req, res, id))) return;

      const parsed = updateAuctionSettingsSchema.parse(req.body || {});
      const snapshot = await AuctionService.updateSettings(id, parsed, req.user?.id);
      res.json({
        success: true,
        message: 'Auction settings updated.',
        data: snapshot
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to update settings.' });
    }
  }
}
