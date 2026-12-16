import { Router } from 'express';
import multer from 'multer';
import { UserRole } from '@auctionos/shared';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { MarqueeDraftController } from './marqueeDraftController';

const router = Router();

const uploadAsset = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB max for Canva card/background artwork
});

const hostRoles = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
);

const adminRoles = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN
);

// Public / Spectator Routes
router.get('/assets/:filename', MarqueeDraftController.serveAsset);
router.get('/public/tournaments/:tournamentId/status', MarqueeDraftController.publicGetStatus);
router.get('/public/tournaments/:tournamentId', MarqueeDraftController.publicGetState);

// Franchise Owner Routes (Strict role + turn-based enforcement)
router.get('/owner/tournaments/:tournamentId', authenticate, MarqueeDraftController.ownerGetState);
router.post('/owner/drafts/:draftId/select', authenticate, MarqueeDraftController.ownerSelectCard);

// Host Control Routes (Strict RBAC + Tournament Access)
router.get('/host/tournaments/:tournamentId', authenticate, hostRoles, MarqueeDraftController.hostGetWorkspace);
router.post('/host/tournaments/:tournamentId/configure', authenticate, hostRoles, MarqueeDraftController.hostConfigure);
router.post('/host/tournaments/:tournamentId/auto-fill', authenticate, hostRoles, MarqueeDraftController.hostAutoFill);
router.post('/host/tournaments/:tournamentId/prepare-cards', authenticate, hostRoles, MarqueeDraftController.hostPrepareCards);
router.post(
  '/host/tournaments/:tournamentId/assets/upload',
  authenticate,
  hostRoles,
  uploadAsset.single('file'),
  MarqueeDraftController.hostUploadAsset
);

router.post('/host/drafts/:draftId/lock', authenticate, hostRoles, MarqueeDraftController.hostLock);
router.post('/host/drafts/:draftId/unlock', authenticate, hostRoles, MarqueeDraftController.hostUnlock);
router.post('/host/drafts/:draftId/draw-order', authenticate, hostRoles, MarqueeDraftController.hostDrawOrder);
router.post('/host/drafts/:draftId/start-selection', authenticate, hostRoles, MarqueeDraftController.hostStartSelection);
router.post('/host/drafts/:draftId/reset', authenticate, hostRoles, MarqueeDraftController.hostResetBlind);
router.post('/host/drafts/:draftId/reset-order', authenticate, hostRoles, MarqueeDraftController.hostResetOrder);
router.post('/host/drafts/:draftId/override-turn', authenticate, hostRoles, MarqueeDraftController.hostOverrideTurn);
router.post('/host/drafts/:draftId/assign-franchise', authenticate, hostRoles, MarqueeDraftController.hostAssignFranchise);
router.post('/host/drafts/:draftId/manual-allocate', authenticate, hostRoles, MarqueeDraftController.hostManualAllocate);
router.post('/host/drafts/:draftId/undo-selection', authenticate, hostRoles, MarqueeDraftController.hostUndoSelection);
router.post('/host/drafts/:draftId/reveal', authenticate, hostRoles, MarqueeDraftController.hostTriggerReveal);
router.post('/host/drafts/:draftId/finalize', authenticate, hostRoles, MarqueeDraftController.hostFinalizeDraft);
router.post('/host/drafts/:draftId/confirm-rules', authenticate, hostRoles, MarqueeDraftController.hostConfirmRules);
router.post(
  '/host/drafts/:draftId/allocations/:allocationId/correct',
  authenticate,
  hostRoles,
  MarqueeDraftController.hostCorrectAllocation
);
router.patch('/host/drafts/:draftId/visibility', authenticate, hostRoles, MarqueeDraftController.hostUpdateVisibility);

// Admin-Only Marquee Player & Pricing Administration (distinct from Blind Host Studio & Franchise Assignment)
router.get('/admin/tournaments/:tournamentId/cards', authenticate, adminRoles, MarqueeDraftController.adminGetCardPlayers);
router.patch('/admin/drafts/:draftId/cards/:cardId/player', authenticate, adminRoles, MarqueeDraftController.adminUpdateCardPlayer);

export default router;
