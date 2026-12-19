import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { ChatService } from './chatService';

const CHAT_CLEAR_ADMIN_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN
]);

function extractGuestToken(req: AuthenticatedRequest): string | undefined {
  const header = req.headers['x-guest-token'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  if (typeof req.body?.guestToken === 'string' && req.body.guestToken.trim()) {
    return req.body.guestToken.trim();
  }
  return undefined;
}

export class ChatController {
  /**
   * POST /api/v1/chat/guest-session
   * Public endpoint for audience guests to register or update their display name (2..30 chars)
   */
  static async createGuestSession(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId, auctionId, displayName, existingGuestToken } = req.body || {};

      let resolvedTournamentId = typeof tournamentId === 'string' ? tournamentId.trim() : '';
      if (!resolvedTournamentId && typeof auctionId === 'string' && auctionId.trim()) {
        const auction = await prisma.auction.findUnique({
          where: { id: auctionId.trim() },
          select: { tournamentId: true }
        });
        if (auction) resolvedTournamentId = auction.tournamentId;
      }

      if (!resolvedTournamentId) {
        res.status(400).json({ success: false, message: 'tournamentId or auctionId is required.' });
        return;
      }

      const result = await ChatService.createOrUpdateGuestSession({
        tournamentId: resolvedTournamentId,
        displayName,
        existingGuestToken: typeof existingGuestToken === 'string' ? existingGuestToken : extractGuestToken(req)
      });

      res.status(201).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to start guest session.' });
    }
  }

  /**
   * GET /api/v1/chat/tournament/:tournamentId/messages
   * Paginated history + room state for public/authenticated tournament participants
   */
  static async getMessages(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const before = typeof req.query.before === 'string' ? req.query.before : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;

      const data = await ChatService.getHistory({
        tournamentId: access.tournament.id,
        before,
        limit
      });

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/chat/tournament/:tournamentId/messages
   * REST fallback / deterministic send path (Socket.IO chats use the exact same ChatService method)
   */
  static async sendMessage(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const guestToken = extractGuestToken(req);
      let identity;
      try {
        identity = await ChatService.resolveParticipantIdentity({
          tournamentId: access.tournament.id,
          authUser: req.user || null,
          guestToken
        });
      } catch (err: any) {
        res.status(401).json({ success: false, message: err.message });
        return;
      }

      const saved = await ChatService.sendUserMessage({
        tournamentId: access.tournament.id,
        auctionId: req.body?.auctionId || access.tournament.auctions?.[0]?.id || null,
        identity,
        rawMessage: req.body?.message,
        asAnnouncement: Boolean(req.body?.asAnnouncement)
      });

      res.status(201).json({ success: true, data: saved });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to send message.' });
    }
  }

  /**
   * PATCH /api/v1/chat/tournament/:tournamentId/settings
   * Host moderation: enable/disable chat or configure slow mode
   */
  static async updateSettings(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { isChatEnabled, isReactionsEnabled, slowModeSeconds } = req.body || {};
      const state = await ChatService.updateRoomControls({
        tournamentId,
        actorId: req.user!.id,
        isChatEnabled: typeof isChatEnabled === 'boolean' ? isChatEnabled : undefined,
        isReactionsEnabled: typeof isReactionsEnabled === 'boolean' ? isReactionsEnabled : undefined,
        slowModeSeconds: typeof slowModeSeconds === 'number' ? slowModeSeconds : undefined
      });

      res.json({ success: true, data: state });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to update chat settings.' });
    }
  }

  /**
   * DELETE /api/v1/chat/tournament/:tournamentId/messages/:messageId
   * Host moderation: delete message
   */
  static async deleteMessage(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId, messageId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const deleted = await ChatService.deleteMessage({
        tournamentId,
        messageId,
        actorId: req.user!.id
      });

      res.json({ success: true, data: deleted });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to delete message.' });
    }
  }

  /**
   * DELETE /api/v1/chat/tournament/:tournamentId/messages
   * Admin-only: Clear all chat messages for a tournament and broadcast to all rooms
   */
  static async clearChat(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      if (!CHAT_CLEAR_ADMIN_ROLES.has(req.user.role)) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: Only authorized Admin users can clear chat history.'
        });
        return;
      }

      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canConfigure');
      if (!access) return;

      const cleared = await ChatService.clearChat({
        tournamentId,
        actorId: req.user.id
      });

      res.json({
        success: true,
        message: 'Chat history cleared for all connected participants.',
        data: cleared
      });
    } catch (err: any) {
      next(err);
    }
  }

  /**
   * GET /api/v1/chat/tournament/:tournamentId/mutes
   */
  static async listMutes(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const mutes = await ChatService.listActiveMutes(tournamentId);
      res.json({ success: true, data: mutes });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/chat/tournament/:tournamentId/mutes
   */
  static async muteParticipant(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { targetUserId, targetGuestSessionId, targetDisplayName, reason, durationMinutes } = req.body || {};
      const mute = await ChatService.muteParticipant({
        tournamentId,
        actorId: req.user!.id,
        targetUserId,
        targetGuestSessionId,
        targetDisplayName: targetDisplayName || 'Participant',
        reason,
        durationMinutes
      });

      res.status(201).json({ success: true, data: mute });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to mute participant.' });
    }
  }

  /**
   * POST /api/v1/chat/tournament/:tournamentId/unmute
   */
  static async unmuteParticipant(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { muteId, targetUserId, targetGuestSessionId } = req.body || {};
      await ChatService.unmuteParticipant({
        tournamentId,
        muteId,
        targetUserId,
        targetGuestSessionId
      });

      res.json({ success: true, message: 'Participant unmuted.' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to unmute participant.' });
    }
  }
}
