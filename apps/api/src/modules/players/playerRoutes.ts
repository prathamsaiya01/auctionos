import { Router } from 'express';
import { PlayerController } from './playerController';
import { authenticate } from '../../middleware/auth';

const router = Router();

// Public Read-Only Routes for Guests & Spectators
router.get('/tournament/:tournamentId/public', PlayerController.publicListByTournament);

// Authenticated Routes
router.get('/tournament/:tournamentId', authenticate, PlayerController.listByTournament);
router.post('/', authenticate, PlayerController.create);
router.get('/:id', authenticate, PlayerController.getById);
router.patch('/:id', authenticate, PlayerController.update);
router.patch('/:id/verify', authenticate, PlayerController.verify);
router.patch('/:id/deactivate', authenticate, PlayerController.toggleActive);
router.delete('/:id', authenticate, PlayerController.remove);

export default router;
