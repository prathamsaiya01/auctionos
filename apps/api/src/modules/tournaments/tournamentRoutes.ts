import { Router } from 'express';
import { TournamentController } from './tournamentController';
import { authenticate } from '../../middleware/auth';

const router = Router();

// Public Read-Only Routes for Guests & Spectators (Private/Draft/Archived gated cleanly)
router.get('/public', TournamentController.publicList);
router.get('/public/:id', TournamentController.publicGetById);
router.get('/public/:id/custom-fields', TournamentController.listCustomFields);

// Authenticated Multi-Tournament Host Routes
router.get('/auctioneer-hub', authenticate, TournamentController.auctioneerHub);
router.get('/', authenticate, TournamentController.list);
router.post('/', authenticate, TournamentController.create);
router.post('/:id/category-auctions', authenticate, TournamentController.addCategoryAuction);
router.get('/:id', authenticate, TournamentController.getById);
router.patch('/:id', authenticate, TournamentController.update);
router.get('/:id/validation', authenticate, TournamentController.validateReadiness);
router.post('/:id/lifecycle', authenticate, TournamentController.transitionLifecycle);
router.post('/:id/start-live', authenticate, TournamentController.startLiveAuction);
router.post('/:id/reset-auction/preview', authenticate, TournamentController.previewAuctionReset);
router.post('/:id/reset-auction', authenticate, TournamentController.executeAuctionReset);
router.post('/:id/duplicate', authenticate, TournamentController.duplicate);

// Universal, Bulk & Individual Purse Controls
router.post('/:id/purse/universal', authenticate, TournamentController.applyUniversalPurse);
router.post('/:id/purse/bulk-preview', authenticate, TournamentController.previewBulkPurse);
router.post('/:id/purse/bulk-adjust', authenticate, TournamentController.applyBulkPurse);
router.post('/:id/teams/:teamId/purse/adjust', authenticate, TournamentController.adjustTeamPurse);

// Custom Player Showcase Fields (Tournament-Scoped)
router.get('/:id/custom-fields', authenticate, TournamentController.listCustomFields);
router.post('/:id/custom-fields', authenticate, TournamentController.createCustomField);
router.patch('/:id/custom-fields/:fieldId', authenticate, TournamentController.updateCustomField);
router.delete('/:id/custom-fields/:fieldId', authenticate, TournamentController.deleteCustomField);

// Tournament Operators & Auctioneers Access Control
router.get('/:id/members', authenticate, TournamentController.listMembers);
router.post('/:id/members', authenticate, TournamentController.addMember);
router.patch('/:id/members/:memberId', authenticate, TournamentController.updateMember);

// Audit Log Feed
router.get('/:id/audit-logs', authenticate, TournamentController.listAuditLogs);

export default router;
