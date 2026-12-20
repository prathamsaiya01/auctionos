import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import { prisma } from '@auctionos/database';
import {
  OFFICIAL_CANVA_TEMPLATES,
  UserRole,
  resolveFranchiseLogoUrl,
  resolvePosterTemplateMetadata
} from '@auctionos/shared';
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
    const [purchases, retainedPlayers] = await Promise.all([
      prisma.purchase.findMany({
        where: {
          isReversed: false,
          OR: [
            { lot: { auctionId } },
            { lotId: null, team: { tournamentId: auctionMeta.tournamentId } }
          ]
        },
        include: {
          lot: { select: { sequenceOrder: true } },
          player: { select: { id: true, fullName: true, role: true, playerCategory: true, photoUrl: true } },
          team: { select: { id: true, name: true, abbreviation: true, ownerName: true, color: true, logoUrl: true } }
        },
        orderBy: { soldAt: 'desc' }
      }),
      typeof (prisma as any).retainedPlayer?.findMany === 'function'
        ? prisma.retainedPlayer.findMany({
            where: { tournamentId: auctionMeta.tournamentId },
            include: {
              player: { select: { id: true, fullName: true, role: true, playerCategory: true, photoUrl: true } },
              team: { select: { id: true, name: true, abbreviation: true, ownerName: true, color: true, logoUrl: true } }
            },
            orderBy: { retainedAt: 'desc' }
          })
        : Promise.resolve([])
    ]);

    const purchaseIds = purchases.map((p) => p.id);
    const outboxRows =
      purchaseIds.length > 0 && typeof (prisma as any).outboxEvent?.findMany === 'function'
        ? await prisma.outboxEvent.findMany({
            where: {
              aggregateType: 'PURCHASE',
              aggregateId: { in: purchaseIds },
              eventType: 'PLAYER_SOLD'
            },
            select: { aggregateId: true, isProcessed: true, processedAt: true }
          })
        : [];
    const outboxMap = new Map(outboxRows.map((o) => [o.aggregateId, o]));

    for (const p of purchases) {
      const outputPath = PosterService.getPosterFilePath(p.id);
      const isMarquee = p.acquisitionType === 'MARQUEE_DRAFT';
      const needsMarqueeUpgrade =
        isMarquee &&
        p.posterTemplateRef !== OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef;
      if (
        needsMarqueeUpgrade ||
        ((p.posterStatus === 'PENDING' || !p.posterStatus) && !fs.existsSync(outputPath))
      ) {
        void PosterService.generatePosterForPurchase(p.id, needsMarqueeUpgrade);
      }
    }

    const purchaseItems = purchases.map((p) => {
      const ob = outboxMap.get(p.id);
      const isMarquee = p.acquisitionType === 'MARQUEE_DRAFT';
      const effectiveTemplateRef = isMarquee
        ? OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef
        : p.posterTemplateRef || OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef;
      return {
        purchaseId: p.id,
        lotId: p.lotId,
        lotNumber: p.lot?.sequenceOrder ?? null,
        acquisitionType: p.acquisitionType || 'AUCTION',
        playerId: p.player.id,
        playerName: p.player.fullName,
        playerRole: p.player.role,
        playerCategory: p.player.playerCategory,
        playerPhotoUrl: p.player.photoUrl,
        winningTeamId: p.team.id,
        winningTeamName: p.team.name,
        winningTeamAbbr: p.team.abbreviation,
        winningTeamOwnerName: p.team.ownerName ?? null,
        winningTeamColor: p.team.color,
        winningTeamLogoUrl: resolveFranchiseLogoUrl(p.team.logoUrl, p.team.id),
        finalPrice: Number(p.purchasePrice),
        soldAt: p.soldAt.toISOString(),
        posterStatus: p.posterStatus || 'PENDING',
        outboxStatus: ob ? (ob.isProcessed ? 'PROCESSED' : 'PENDING') : p.posterStatus === 'READY' ? 'PROCESSED' : 'PENDING',
        posterUrl: p.posterUrl,
        posterTemplateRef: effectiveTemplateRef,
        posterTemplateUrl: resolvePosterTemplateMetadata(effectiveTemplateRef).officialUrl,
        posterGeneratedAt: p.posterGeneratedAt?.toISOString() || null,
        posterError: p.posterError
      };
    });

    const purchasedPlayerIds = new Set(purchases.map((p) => p.playerId));
    const seenRetainedPlayerIds = new Set<string>();
    const retainedItems: any[] = [];

    for (const r of retainedPlayers) {
      if (!r.player || !r.team) continue;
      if (purchasedPlayerIds.has(r.playerId) || seenRetainedPlayerIds.has(r.playerId)) continue;
      seenRetainedPlayerIds.add(r.playerId);

      const posterKey = PosterService.getRetainedPosterKey(r.id);
      const outputPath = PosterService.getPosterFilePath(posterKey);
      const fileExists = fs.existsSync(outputPath);
      const failedMsg = !fileExists ? PosterService.getRetainedPosterError(r.id) : null;

      if (!fileExists && !failedMsg) {
        void PosterService.generatePosterForRetainedPlayer(r.id);
      }

      let generatedAt: string | null = null;
      if (fileExists) {
        try {
          generatedAt = fs.statSync(outputPath).mtime.toISOString();
        } catch {
          generatedAt = r.retainedAt instanceof Date ? r.retainedAt.toISOString() : null;
        }
      }

      const posterStatus = fileExists ? 'READY' : failedMsg ? 'FAILED' : 'PENDING';
      const posterUrl = fileExists ? `/api/v1/posters/${posterKey}.png` : null;

      retainedItems.push({
        purchaseId: posterKey,
        lotId: null,
        lotNumber: null,
        acquisitionType: 'RETAINED',
        isRetained: true,
        playerId: r.player.id,
        playerName: r.player.fullName,
        playerRole: r.player.role,
        playerCategory: 'RETAINED',
        playerPhotoUrl: r.player.photoUrl,
        winningTeamId: r.team.id,
        winningTeamName: r.team.name,
        winningTeamAbbr: r.team.abbreviation,
        winningTeamOwnerName: r.team.ownerName ?? null,
        winningTeamColor: r.team.color,
        winningTeamLogoUrl: resolveFranchiseLogoUrl(r.team.logoUrl, r.team.id),
        finalPrice: Number(r.retentionPrice ?? 0),
        soldAt: r.retainedAt instanceof Date ? r.retainedAt.toISOString() : String(r.retainedAt),
        posterStatus,
        outboxStatus: fileExists ? 'PROCESSED' : 'PENDING',
        posterUrl,
        posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef,
        posterTemplateUrl: OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.officialUrl,
        posterGeneratedAt: generatedAt,
        posterError: failedMsg
      });
    }

    res.json({
      success: true,
      data: [...purchaseItems, ...retainedItems]
    });
  } catch (err) {
    next(err);
  }
});

// Serve generated official 1199x1312 PNG strictly for committed non-reversed purchases or retained players
router.get('/:purchaseId.png', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { purchaseId } = req.params;
    const retainedId = PosterService.parseRetainedPosterId(purchaseId);

    if (retainedId) {
      const retained = await prisma.retainedPlayer.findUnique({
        where: { id: retainedId },
        select: { id: true, tournamentId: true }
      });
      if (!retained) {
        res.status(404).json({ success: false, message: 'Retained player poster unavailable.' });
        return;
      }
      const pubAccess = await resolvePublicOrMemberTournament(req as AuthenticatedRequest, retained.tournamentId);
      if (!pubAccess.ok) {
        res.status(pubAccess.status).json({ success: false, message: pubAccess.message });
        return;
      }
      let filePath = PosterService.getPosterFilePath(purchaseId);
      if (!fs.existsSync(filePath)) {
        const generated = await PosterService.generatePosterForRetainedPlayer(retained.id, false);
        if (generated) filePath = generated;
      }
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ success: false, message: 'Retained player poster has not been generated yet.' });
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(filePath);
      return;
    }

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

    let filePath = PosterService.getPosterFilePath(purchase.id);
    if (!fs.existsSync(filePath)) {
      const generated = await PosterService.generatePosterForPurchase(purchase.id, false);
      if (generated) filePath = generated;
    }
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

// Host-only safe retry without duplicating any sale or retention
router.post('/:purchaseId/retry', authenticate, hostControls, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { purchaseId } = req.params;
    const retainedId = PosterService.parseRetainedPosterId(purchaseId);

    if (retainedId) {
      const retained = await prisma.retainedPlayer.findUnique({
        where: { id: retainedId },
        select: { id: true, tournamentId: true }
      });
      if (!retained) {
        res.status(404).json({ success: false, message: 'Cannot generate poster for missing retained player.' });
        return;
      }
      const access = await requireHostTournamentAccess(req as AuthenticatedRequest, res, retained.tournamentId, 'canRunAuction');
      if (!access) return;

      const outputPath = await PosterService.generatePosterForRetainedPlayer(retained.id, true);
      if (!outputPath) {
        res.status(500).json({ success: false, message: 'Poster regeneration failed; retention remains intact.' });
        return;
      }
      res.json({
        success: true,
        message: 'Retained player poster regenerated cleanly.',
        data: {
          purchaseId,
          posterStatus: 'READY',
          outboxStatus: 'PROCESSED',
          posterUrl: `/api/v1/posters/${purchaseId}.png`
        }
      });
      return;
    }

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
        outboxStatus: 'PROCESSED',
        posterUrl: `/api/v1/posters/${purchase.id}.png`
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
