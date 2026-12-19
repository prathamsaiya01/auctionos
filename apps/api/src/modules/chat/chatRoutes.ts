import { Router, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { config } from '../../config/env';
import { authenticate, AuthenticatedRequest } from '../../middleware/auth';
import { ChatController } from './chatController';

const router = Router();

/**
 * Optional auth middleware for public/authenticated endpoints:
 * populates req.user if valid Bearer JWT exists, otherwise proceeds cleanly (guests & anonymous allowed for public reads)
 */
async function optionalAuthenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.substring(7)
    : (req.query.token as string | undefined);

  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { id?: string };
    if (decoded?.id) {
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          authorizedTournamentId: true,
          orgMemberships: { select: { organizationId: true }, take: 1 }
        }
      });
      if (user && user.isActive) {
        req.user = {
          id: user.id,
          email: user.email,
          role: user.role as UserRole,
          fullName: user.fullName,
          organizationId: user.orgMemberships[0]?.organizationId || null,
          authorizedTournamentId: user.authorizedTournamentId || null
        };
      }
    }
  } catch {
    // Ignore invalid bearer token on optional auth so guest tokens can still be inspected cleanly
  }

  next();
}

// Guest Display Name Session Endpoint
router.post('/guest-session', ChatController.createGuestSession);

// Shared Tournament Chat History & Messaging (supports Host, Owners, and Guest Sessions)
router.get('/tournament/:tournamentId/messages', optionalAuthenticate, ChatController.getMessages);
router.post('/tournament/:tournamentId/messages', optionalAuthenticate, ChatController.sendMessage);

// Host Moderation Endpoints (requires authenticated Host/Creator/Co-Host/Auctioneer)
router.patch('/tournament/:tournamentId/settings', authenticate, ChatController.updateSettings);
router.delete('/tournament/:tournamentId/messages', authenticate, ChatController.clearChat);
router.delete('/tournament/:tournamentId/messages/:messageId', authenticate, ChatController.deleteMessage);
router.get('/tournament/:tournamentId/mutes', authenticate, ChatController.listMutes);
router.post('/tournament/:tournamentId/mutes', authenticate, ChatController.muteParticipant);
router.post('/tournament/:tournamentId/unmute', authenticate, ChatController.unmuteParticipant);

export default router;
