import { Router } from 'express';
import { UserRole } from '@auctionos/shared';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { PublicController } from './publicController';

const router = Router();

const hostNetworkInfoRoles = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
);

router.get('/network-info', authenticate, hostNetworkInfoRoles, PublicController.getNetworkInfo);
router.get('/auctions/:id/snapshot', PublicController.getAuctionSnapshot);
router.get('/tournaments/:tournamentId/teams', PublicController.getTournamentTeams);
router.get('/tournaments/:tournamentId/lifecycle', PublicController.getTournamentLifecycle);

export default router;
