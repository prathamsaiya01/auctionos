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
router.patch('/:id/verify', authenticate, PlayerController.verify);

export default router;
