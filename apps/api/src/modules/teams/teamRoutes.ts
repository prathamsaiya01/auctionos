import { Router } from 'express';
import { TeamController } from './teamController';
import { authenticate } from '../../middleware/auth';

const router = Router();

// Public Read-Only Routes for Guests & Spectators
router.get('/tournament/:tournamentId/public', TeamController.publicListByTournament);

// Authenticated Routes
router.get('/tournament/:tournamentId', authenticate, TeamController.listByTournament);
router.post('/', authenticate, TeamController.create);
router.get('/:id', authenticate, TeamController.getById);
router.patch('/:id', authenticate, TeamController.update);
router.patch('/:id/owner', authenticate, TeamController.updateOwner);
router.post('/:id/invite', authenticate, TeamController.inviteOwner);
router.post('/:id/retentions', authenticate, TeamController.assignRetainedPlayer);
router.patch('/:id/retentions/:retentionId', authenticate, TeamController.updateRetainedPlayer);
router.delete('/:id/retentions/:retentionId', authenticate, TeamController.removeRetainedPlayer);

export default router;
