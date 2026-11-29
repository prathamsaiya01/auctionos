import { Router } from 'express';
import { TournamentController } from './tournamentController';
import { authenticate } from '../../middleware/auth';

const router = Router();

// Public Read-Only Routes for Guests & Spectators
router.get('/public', TournamentController.list);
router.get('/public/:id', TournamentController.getById);

// Authenticated Routes
router.get('/', authenticate, TournamentController.list);
router.post('/', authenticate, TournamentController.create);
router.get('/:id', authenticate, TournamentController.getById);

export default router;
