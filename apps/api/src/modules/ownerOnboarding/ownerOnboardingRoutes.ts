import { Router } from 'express';
import { OwnerOnboardingController } from './ownerOnboardingController';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { UserRole } from '@auctionos/shared';

const router = Router();

const hostRoles = authorizeRoles(
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER
);

// Host Console Management Routes
router.get('/host/tournament/:tournamentId', authenticate, hostRoles, OwnerOnboardingController.hostGetTournamentOverview);
router.post('/host/owners', authenticate, hostRoles, OwnerOnboardingController.hostCreateOwner);
router.patch('/host/owners/:userId', authenticate, hostRoles, OwnerOnboardingController.hostUpdateOwner);
router.patch('/host/teams/:teamId/multi-owner', authenticate, hostRoles, OwnerOnboardingController.hostToggleMultiOwner);
router.post('/host/memberships/:membershipId/review', authenticate, hostRoles, OwnerOnboardingController.hostReviewMembership);
router.post('/host/memberships/reassign', authenticate, hostRoles, OwnerOnboardingController.hostReassignMembership);

// Authenticated Owner Onboarding Routes
router.get('/my-status', authenticate, authorizeRoles(UserRole.TEAM_OWNER), OwnerOnboardingController.ownerGetStatus);
router.post('/select-franchise', authenticate, authorizeRoles(UserRole.TEAM_OWNER), OwnerOnboardingController.ownerSelectFranchise);

// Private Franchise Command Center & Strategy Shortlist Routes
router.get('/command-center/:teamId', authenticate, OwnerOnboardingController.getCommandCenterData);
router.post('/command-center/:teamId/shortlist', authenticate, OwnerOnboardingController.upsertShortlist);
router.delete('/command-center/:teamId/shortlist/:playerId', authenticate, OwnerOnboardingController.removeShortlist);

// Shared Tournament League Intelligence (Strictly Sanitized, Approved Owners + Host)
router.get('/league-intelligence/:auctionId', authenticate, OwnerOnboardingController.getLeagueIntelligence);

export default router;
