import { Router } from 'express';
import { AuctionController } from './auctionController';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { UserRole } from '@auctionos/shared';

const router = Router();

const hostControls = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
);

// Public Read-Only Snapshot for Guests & Spectators
router.get('/:id/public', AuctionController.getSnapshot);

// Authenticated Routes
router.get('/:id/snapshot', authenticate, AuctionController.getSnapshot);
router.post('/', authenticate, hostControls, AuctionController.create);
router.get('/:id/sequence', authenticate, hostControls, AuctionController.getSequencePreview);
router.post('/:id/randomize-sequence', authenticate, hostControls, AuctionController.randomizeSequence);
router.post('/:id/lock-sequence', authenticate, hostControls, AuctionController.lockSequence);
router.post('/:id/start', authenticate, hostControls, AuctionController.start);
router.post('/:id/pause', authenticate, hostControls, AuctionController.pause);
router.post('/:id/resume', authenticate, hostControls, AuctionController.resume);
router.post('/:id/next-player', authenticate, hostControls, AuctionController.nextPlayer);
router.post('/:id/start-unsold-round', authenticate, hostControls, AuctionController.startUnsoldRound);
router.post('/:id/bids', authenticate, hostControls, AuctionController.placeBid);
router.post('/:id/sold', authenticate, hostControls, AuctionController.markSold);
router.post('/:id/unsold', authenticate, hostControls, AuctionController.markUnsold);
router.post('/:id/reverse-action', authenticate, hostControls, AuctionController.reverseAction);
router.patch('/:id/settings', authenticate, hostControls, AuctionController.updateSettings);

export default router;
