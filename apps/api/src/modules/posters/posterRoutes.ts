import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { authenticate, authorizeRoles, AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { PosterService } from './posterService';

const router = Router();

const hostControls = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
);

// Public read-only status list for an auction's completed non-reversed sales
router.get('/auction/:auctionId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { auctionId } = req.params;
    const auctionMeta = await prisma.auction.findUnique({
      where: { id: auctionId },
      select: { tournamentId: true }
    });
    if (!auctionMeta) {
      res.status(404).json({ success: false, message: 'Auction not found.' });
      return;
    }
    const pubAccess = await resolvePublicOrMemberTournament(req as AuthenticatedRequest, auctionMeta.tournamentId);
    if (!pubAccess.ok) {
      res.status(pubAccess.status).json({ success: false, message: pubAccess.message });
      return;
    }
    const purchases = await prisma.purchase.findMany({
      where: { lot: { auctionId }, isReversed: false },
      include: {
        lot: { select: { sequenceOrder: true } },
        player: { select: { id: true, fullName: true, role: true, playerCategory: true, photoUrl: true } },
        team: { select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true } }
      },
      orderBy: { soldAt: 'desc' }
    });

    res.json({
      success: true,
      data: purchases.map((p) => ({
        purchaseId: p.id,
        lotId: p.lotId,
        lotNumber: p.lot?.sequenceOrder ?? null,
        playerName: p.player.fullName,
        playerRole: p.player.role,
        playerCategory: p.player.playerCategory,
        playerPhotoUrl: p.player.photoUrl,
        winningTeamId: p.team.id,
        winningTeamName: p.team.name,
        winningTeamAbbr: p.team.abbreviation,
        winningTeamColor: p.team.color,
        winningTeamLogoUrl: p.team.logoUrl,
        finalPrice: Number(p.purchasePrice),
        soldAt: p.soldAt.toISOString(),
        posterStatus: p.posterStatus || 'PENDING',
        posterUrl: p.posterUrl,
        posterTemplateRef: p.posterTemplateRef,
        posterGeneratedAt: p.posterGeneratedAt?.toISOString() || null,
        posterError: p.posterError
      }))
    });
  } catch (err) {
    next(err);
  }
});

// Serve generated official 1199x1312 PNG strictly for committed non-reversed purchases
router.get('/:purchaseId.png', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { purchaseId } = req.params;
    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      select: {
        id: true,
        isReversed: true,
        posterStatus: true,
        team: { select: { tournamentId: true } }
      }
    });

    if (!purchase || purchase.isReversed) {
      res.status(404).json({ success: false, message: 'Poster unavailable (sale missing or reversed).' });
      return;
    }

    const pubAccess = await resolvePublicOrMemberTournament(req as AuthenticatedRequest, purchase.team.tournamentId);
    if (!pubAccess.ok) {
      res.status(pubAccess.status).json({ success: false, message: pubAccess.message });
      return;
    }

    const filePath = PosterService.getPosterFilePath(purchase.id);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Poster has not been generated yet.' });
      return;
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});

// Host-only safe retry without duplicating any sale
router.post('/:purchaseId/retry', authenticate, hostControls, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { purchaseId } = req.params;
    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      select: { id: true, isReversed: true, team: { select: { tournamentId: true } } }
    });

    if (!purchase || purchase.isReversed) {
      res.status(404).json({ success: false, message: 'Cannot generate poster for missing or reversed sale.' });
      return;
    }

    const access = await requireHostTournamentAccess(req as AuthenticatedRequest, res, purchase.team.tournamentId, 'canRunAuction');
    if (!access) return;

    const outputPath = await PosterService.generatePosterForPurchase(purchase.id, true);
    if (!outputPath) {
      res.status(500).json({ success: false, message: 'Poster regeneration failed; sale remains intact.' });
      return;
    }

    res.json({
      success: true,
      message: 'SOLD poster regenerated cleanly.',
      data: {
        purchaseId: purchase.id,
        posterStatus: 'READY',
        posterUrl: `/api/v1/posters/${purchase.id}.png`
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
