import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { MarqueeDraftService } from './marqueeDraftService';

const ASSETS_DIR = path.resolve(process.cwd(), 'storage', 'marquee-assets');

const configureSchema = z.object({
  categoryKey: z.string().min(2).max(30).default('MEN'),
  selectionMode: z.enum(['HIDDEN_CARDS', 'DIRECT_ONLY', 'PENDING_CONFIRMATION']).optional(),
  requiredTotalFranchises: z.number().int().min(1).max(50).nullable().optional(),
  participatingTeamIds: z.array(z.string().uuid()).default([]),
  assignments: z.array(
    z.object({
      cardNumber: z.number().int().min(1),
      playerId: z.string().uuid().nullable(),
      marqueeFee: z.number().int().min(0).nullable().optional()
    })
  ),
  directAllocations: z
    .array(
      z.object({
        teamId: z.string().uuid().nullable().optional(),
        targetTeamName: z.string().trim().min(2).max(120).nullable().optional(),
        playerId: z.string().uuid(),
        allocationFee: z.number().int().min(0).default(0),
        reason: z.string().trim().max(300).nullable().optional()
      })
    )
    .optional(),
  allocationFee: z.number().int().min(0).default(0),
  cardBackImageUrl: z.string().max(1000).nullable().optional(),
  cardFrontImageUrl: z.string().max(1000).nullable().optional(),
  ceremonyBgImageUrl: z.string().max(1000).nullable().optional(),
  isPublicVisible: z.boolean().optional()
});

const autoFillSchema = z.object({
  categoryKey: z.string().min(2).max(30).default('MEN'),
  allocationFee: z.number().int().min(0).default(0),
  isPublicVisible: z.boolean().optional()
});

const assignFranchiseSchema = z.object({
  cardId: z.string().uuid('Valid mystery card ID is required'),
  teamId: z.string().uuid('Valid franchise ID is required').nullable(),
  confirmReassign: z.boolean().optional().default(false),
  reason: z.string().trim().max(300).optional()
});

const confirmRulesSchema = z.object({
  selectionMode: z.enum(['HIDDEN_CARDS', 'DIRECT_ONLY']),
  reason: z.string().trim().min(5, 'Audit reason (min 5 characters) is required.')
});

const resetOrderSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters'),
  confirmOverride: z.boolean().optional().default(false)
});

const overrideTurnSchema = z.object({
  action: z.enum(['DEFER_TO_END', 'ASSIGN_CARD']),
  cardId: z.string().uuid().optional(),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters')
});

const manualAllocateSchema = z.object({
  teamId: z.string().uuid('Valid franchise ID is required'),
  cardId: z.string().uuid('Valid mystery card ID is required'),
  reason: z.string().trim().max(500).optional(),
  confirmOutOfTurnOverride: z.boolean().optional().default(false)
});

const undoSelectionSchema = z.object({
  reason: z.string().trim().max(300).optional()
});

const selectCardSchema = z.object({
  cardId: z.string().uuid('Valid mystery card ID is required')
});

const correctAllocationSchema = z.object({
  newPlayerId: z.string().uuid('Valid replacement player ID is required'),
  reason: z.string().trim().min(5, 'Audit correction reason must be at least 5 characters'),
  confirmCorrection: z.literal(true, {
    errorMap: () => ({ message: 'Explicit confirmation is required to correct an allocation.' })
  })
});

const visibilitySchema = z.object({
  isPublicVisible: z.boolean()
});

async function requireDraftHostAccess(
  req: AuthenticatedRequest,
  res: Response,
  draftId: string,
  permission: 'canConfigure' | 'canRunAuction'
) {
  const draft = await prisma.marqueeDraft.findUnique({
    where: { id: draftId },
    select: { id: true, tournamentId: true }
  });
  if (!draft) {
    res.status(404).json({ success: false, message: 'Marquee draft not found.' });
    return null;
  }
  const access = await requireHostTournamentAccess(req, res, draft.tournamentId, permission);
  if (!access) return null;
  return draft;
}

function handleError(err: any, res: Response, next: NextFunction) {
  if (err instanceof z.ZodError) {
    res.status(400).json({
      success: false,
      message: err.issues[0]?.message || 'Invalid request payload.',
      errors: err.issues
    });
    return;
  }
  if (err?.statusCode) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(Array.isArray(err.conflicts) ? { conflicts: err.conflicts } : {})
    });
    return;
  }
  next(err);
}

export class MarqueeDraftController {
  // =========================================================================
  // HOST ENDPOINTS
  // =========================================================================

  static async hostGetWorkspace(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const category = (req.query.category as string) || undefined;

      // Verify host access against the requested tournament
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const data = await MarqueeDraftService.getHostWorkspace(tournamentId, category);
      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostConfigure(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const body = configureSchema.parse(req.body);
      const data = await MarqueeDraftService.saveConfiguration({
        tournamentId,
        categoryKey: body.categoryKey,
        actorId: req.user!.id,
        selectionMode: body.selectionMode,
        requiredTotalFranchises: body.requiredTotalFranchises,
        participatingTeamIds: body.participatingTeamIds,
        assignments: body.assignments,
        directAllocations: body.directAllocations,
        allocationFee: body.allocationFee,
        cardBackImageUrl: body.cardBackImageUrl ?? undefined,
        cardFrontImageUrl: body.cardFrontImageUrl ?? undefined,
        ceremonyBgImageUrl: body.ceremonyBgImageUrl ?? undefined,
        isPublicVisible: body.isPublicVisible
      });

      res.json({ success: true, message: 'Marquee draft configuration saved.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostAutoFill(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const body = autoFillSchema.parse(req.body || {});
      const data = await MarqueeDraftService.blindAutoFillDraft({
        tournamentId,
        categoryKey: body.categoryKey,
        actorId: req.user!.id,
        allocationFee: body.allocationFee,
        isPublicVisible: body.isPublicVisible
      });

      res.json({
        success: true,
        alreadyCompleted: data.alreadyCompleted,
        reshuffled: data.reshuffled,
        message: data.alreadyCompleted
          ? 'Allocations are already complete and locked against silent reshuffling.'
          : 'Blind mystery card allocations completed securely.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostPrepareCards(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const body = autoFillSchema.parse(req.body || {});
      const data = await MarqueeDraftService.prepareBlindCards({
        tournamentId,
        categoryKey: body.categoryKey,
        actorId: req.user!.id,
        allocationFee: body.allocationFee,
        isPublicVisible: body.isPublicVisible
      });

      res.json({
        success: true,
        alreadyPrepared: data.alreadyPrepared,
        message: data.alreadyPrepared
          ? 'Sealed mystery cards are already prepared for Host franchise assignment.'
          : 'Sealed mystery cards prepared securely. Assign a franchise to each card without revealing players.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostAssignFranchise(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = assignFranchiseSchema.parse(req.body || {});
      const data = await MarqueeDraftService.assignFranchiseToCard({
        draftId,
        cardId: body.cardId,
        teamId: body.teamId,
        actorId: req.user!.id,
        confirmReassign: Boolean(body.confirmReassign),
        reason: body.reason
      });

      res.json({
        success: true,
        message: body.teamId
          ? 'Franchise assigned to mystery card cleanly (player remains sealed).'
          : 'Franchise unassigned from mystery card cleanly.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostResetBlind(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = resetOrderSchema.parse(req.body || {});
      const data = await MarqueeDraftService.resetBlindDraft({
        draftId,
        actorId: req.user!.id,
        reason: body.reason,
        confirmOverride: Boolean(body.confirmOverride)
      });

      res.json({
        success: true,
        message: 'Blind mystery marquee allocations reset cleanly with audit trail.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostLock(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canConfigure');
      if (!draft) return;

      const data = await MarqueeDraftService.lockConfiguration({
        draftId,
        actorId: req.user!.id
      });
      res.json({ success: true, message: 'Draft configuration locked.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostUnlock(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canConfigure');
      if (!draft) return;

      const data = await MarqueeDraftService.unlockConfiguration({
        draftId,
        actorId: req.user!.id
      });
      res.json({ success: true, message: 'Draft configuration unlocked for editing.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostDrawOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const data = await MarqueeDraftService.drawRandomOrder({
        draftId,
        actorId: req.user!.id
      });
      res.json({ success: true, message: 'Random selection order drawn and persisted.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostStartSelection(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const data = await MarqueeDraftService.startSelection({
        draftId,
        actorId: req.user!.id
      });
      res.json({ success: true, message: 'Strict turn-based selection is now active.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostResetOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = resetOrderSchema.parse(req.body);
      const data = await MarqueeDraftService.resetOrder({
        draftId,
        actorId: req.user!.id,
        reason: body.reason,
        confirmOverride: body.confirmOverride
      });
      res.json({ success: true, message: 'Selection order reset and logged.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostOverrideTurn(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = overrideTurnSchema.parse(req.body);
      const data = await MarqueeDraftService.hostOverrideTurn({
        draftId,
        actorId: req.user!.id,
        action: body.action,
        cardId: body.cardId,
        reason: body.reason
      });
      res.json({ success: true, message: 'Host turn override recorded.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostManualAllocate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = manualAllocateSchema.parse(req.body);
      const data = await MarqueeDraftService.manualAllocateCard({
        draftId,
        teamId: body.teamId,
        cardId: body.cardId,
        actorId: req.user!.id,
        reason: body.reason,
        confirmOutOfTurnOverride: body.confirmOutOfTurnOverride
      });
      res.json({
        success: true,
        message: 'Mystery card manually allocated by Host and synchronized.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostUndoSelection(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = undoSelectionSchema.parse(req.body || {});
      const data = await MarqueeDraftService.undoLastSelection({
        draftId,
        actorId: req.user!.id,
        reason: body.reason
      });
      res.json({
        success: true,
        message: 'Latest marquee card selection undone and restored.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostTriggerReveal(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const result = await MarqueeDraftService.triggerGrandReveal({
        draftId,
        actorId: req.user!.id
      });
      res.json({
        success: true,
        message: result.alreadyRevealed
          ? 'Marquee players have already been revealed.'
          : 'All marquee players revealed! Review assignments and click Finalize Allocations to update squads and purses.',
        data: result.draft,
        alreadyRevealed: result.alreadyRevealed
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostFinalizeDraft(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const result = await MarqueeDraftService.finalizeAllocations({
        draftId,
        actorId: req.user!.id
      });
      res.json({
        success: true,
        message: result.alreadyFinalized
          ? 'Marquee allocations were already finalized.'
          : 'Marquee allocations finalized, purses deducted once, and players withdrawn from regular auction lots.',
        data: result.draft,
        alreadyFinalized: result.alreadyFinalized
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostConfirmRules(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canConfigure');
      if (!draft) return;

      const body = confirmRulesSchema.parse(req.body);
      const data = await MarqueeDraftService.confirmSelectionMode({
        draftId,
        actorId: req.user!.id,
        selectionMode: body.selectionMode,
        reason: body.reason
      });
      res.json({
        success: true,
        message: 'Category marquee selection rules confirmed.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostCorrectAllocation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId, allocationId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canRunAuction');
      if (!draft) return;

      const body = correctAllocationSchema.parse(req.body);
      const data = await MarqueeDraftService.correctAllocation({
        draftId,
        allocationId,
        newPlayerId: body.newPlayerId,
        reason: body.reason,
        actorId: req.user!.id
      });
      res.json({ success: true, message: 'Marquee allocation corrected and audited.', data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async hostUpdateVisibility(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canConfigure');
      if (!draft) return;

      const body = visibilitySchema.parse(req.body);
      const data = await MarqueeDraftService.updateVisibility({
        draftId,
        actorId: req.user!.id,
        isPublicVisible: body.isPublicVisible
      });
      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  /**
   * HOST: Upload reusable Canva card-back, card-front, or ceremony background image.
   * Uses anonymous UUID filenames so player identities never appear in asset URLs.
   */
  static async hostUploadAsset(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'Image file is required.' });
        return;
      }

      const allowedMime = new Map<string, string>([
        ['image/png', '.png'],
        ['image/jpeg', '.jpg'],
        ['image/jpg', '.jpg'],
        ['image/webp', '.webp']
      ]);
      const ext = allowedMime.get(file.mimetype.toLowerCase());
      if (!ext) {
        res.status(400).json({
          success: false,
          message: 'Unsupported file type. Upload PNG, JPG, or WEBP artwork.'
        });
        return;
      }

      fs.mkdirSync(ASSETS_DIR, { recursive: true });
      const safeName = `marquee_${crypto.randomUUID()}${ext}`;
      fs.writeFileSync(path.join(ASSETS_DIR, safeName), file.buffer);

      res.status(201).json({
        success: true,
        data: {
          filename: safeName,
          url: `/api/v1/marquee-draft/assets/${safeName}`
        }
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async serveAsset(req: Request, res: Response, next: NextFunction) {
    try {
      const filename = path.basename(String(req.params.filename || ''));
      if (!/^marquee_[a-zA-Z0-9-]+\.(png|jpg|webp)$/.test(filename)) {
        res.status(400).json({ success: false, message: 'Invalid asset filename.' });
        return;
      }
      const fullPath = path.join(ASSETS_DIR, filename);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ success: false, message: 'Asset not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(fullPath);
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // FRANCHISE OWNER ENDPOINTS (Zero private player exposure before reveal)
  // =========================================================================

  static async ownerGetState(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const category = (req.query.category as string) || undefined;
      const user = req.user!;

      const isHostRole =
        user.role === UserRole.SUPER_ADMIN ||
        user.role === UserRole.ORG_ADMIN ||
        user.role === UserRole.TOURNAMENT_ADMIN ||
        user.role === UserRole.AUCTIONEER ||
        user.role === UserRole.ASSISTANT_AUCTIONEER;

      if (!isHostRole) {
        // Verify approved team membership in this tournament or its sibling/child tournaments
        const target = await MarqueeDraftService.getOwnerOrPublicState(tournamentId, category, {
          role: 'OWNER',
          userId: user.id
        });

        const hasMembership =
          target.myTeamIds.length > 0 ||
          user.authorizedTournamentId === target.context.activeCategory.targetTournamentId ||
          user.authorizedTournamentId === target.context.rootTournamentId;

        if (!hasMembership) {
          res.status(403).json({
            success: false,
            message: 'Forbidden: Approved franchise ownership is required for this tournament.'
          });
          return;
        }

        res.json({ success: true, data: target });
        return;
      }

      // Host viewing owner-safe preview
      const data = await MarqueeDraftService.getOwnerOrPublicState(tournamentId, category, {
        role: 'OWNER',
        userId: user.id
      });
      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async ownerSelectCard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId } = req.params;
      const user = req.user;
      if (!user) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      const body = selectCardSchema.parse(req.body);
      const data = await MarqueeDraftService.selectCard({
        draftId,
        cardId: body.cardId,
        actorUserId: user.id
      });
      res.json({
        success: true,
        message: 'Mystery marquee card selected and locked.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  // =========================================================================
  // PUBLIC / SPECTATOR ENDPOINT (Gated by isPublicVisible & tournament access)
  // =========================================================================

  static async publicGetStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const category = (req.query.category as string) || undefined;

      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const data = await MarqueeDraftService.getPublicAvailability(access.tournament.id, category);
      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async publicGetState(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const category = (req.query.category as string) || undefined;

      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const data = await MarqueeDraftService.getOwnerOrPublicState(access.tournament.id, category, {
        role: 'SPECTATOR'
      });

      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  // =========================================================================
  // ADMIN MARQUEE CARD PLAYER & PRICE ADMINISTRATION (A2 — ADMIN ONLY)
  // =========================================================================

  static async adminGetCardPlayers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tournamentId } = req.params;
      const category = (req.query.category as string) || undefined;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const data = await MarqueeDraftService.getAdminCardPlayers(tournamentId, category);
      res.json({ success: true, data });
    } catch (err) {
      handleError(err, res, next);
    }
  }

  static async adminUpdateCardPlayer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { draftId, cardId } = req.params;
      const draft = await requireDraftHostAccess(req, res, draftId, 'canConfigure');
      if (!draft) return;

      const schema = z.object({
        playerId: z.string().uuid().nullable().optional(),
        marqueeFee: z.number().int().min(0).optional(),
        reason: z.string().trim().max(300).optional()
      });
      const body = schema.parse(req.body || {});
      const data = await MarqueeDraftService.updateAdminCardPlayerAndPrice({
        draftId,
        cardId,
        actorId: req.user!.id,
        playerId: body.playerId,
        marqueeFee: body.marqueeFee,
        reason: body.reason
      });

      res.json({
        success: true,
        message: 'Marquee card player and pricing configuration updated.',
        data
      });
    } catch (err) {
      handleError(err, res, next);
    }
  }
}
