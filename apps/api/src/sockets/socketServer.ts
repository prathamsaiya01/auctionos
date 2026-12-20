import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config, isAllowedOrigin } from '../config/env';
import { sanitizeRedisErrorMessage } from '../config/redis';
import { prisma } from '@auctionos/database';
import { SOCKET_EVENTS, SOCKET_ROOMS, UserRole } from '@auctionos/shared';

export interface AuthenticatedSocket extends Socket {
  user?: {
    id: string;
    email: string;
    role: UserRole;
    teamId?: string | null;
  };
}

let ioInstance: Server | null = null;

export function getIO(): Server {
  if (!ioInstance) {
    throw new Error('Socket.io has not been initialized!');
  }
  return ioInstance;
}

export function setupSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Socket CORS origin not allowed'));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true
    },
    transports: ['websocket', 'polling']
  });

  ioInstance = io;

  // Initialize persistent Redis reaction & chat cross-instance pub/sub bridges
  import('../modules/chat/reactionService')
    .then(({ ReactionService }) => ReactionService.init())
    .catch((err) => console.error('[Socket] Failed to initialize ReactionService:', err));
  import('../modules/chat/chatService')
    .then(({ ChatService }) => ChatService.init())
    .catch((err) => console.error('[Socket] Failed to initialize ChatService:', err));
  import('../modules/marqueeDraft/marqueeDraftService')
    .then(({ MarqueeDraftService }) => MarqueeDraftService.init())
    .catch((err) => console.error('[Socket] Failed to initialize MarqueeDraftService:', err));

  // Socket Auth Middleware
  io.use(async (socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;

    if (!token || typeof token !== 'string') {
      // Spectator / Public viewer without token
      socket.user = {
        id: 'anonymous',
        email: 'anonymous@spectator.com',
        role: UserRole.SPECTATOR
      };
      return next();
    }

    try {
      const decoded = jwt.verify(token, config.jwtSecret) as any;
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, isActive: true }
      });

      if (!user || !user.isActive) {
        socket.user = {
          id: 'anonymous',
          email: 'anonymous@spectator.com',
          role: UserRole.SPECTATOR
        };
        return next();
      }

      socket.user = {
        id: user.id,
        email: user.email,
        role: user.role as UserRole,
        teamId: socket.handshake.auth?.teamId || null
      };
      next();
    } catch {
      // Allow fallback to public spectator
      socket.user = {
        id: 'anonymous',
        email: 'anonymous@spectator.com',
        role: UserRole.SPECTATOR
      };
      next();
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log(`[Socket] Connected: ${socket.id} (User: ${socket.user?.email}, Role: ${socket.user?.role})`);

    // Handle Join Auction Room
    socket.on(SOCKET_EVENTS.AUCTION_JOIN, async (data: { auctionId: string; tournamentId?: string; teamId?: string }) => {
      try {
        const auctionId = data?.auctionId;
        if (!auctionId || typeof auctionId !== 'string') return;

        const auction = await prisma.auction.findUnique({
          where: { id: auctionId },
          select: { id: true, tournamentId: true }
        });

        if (!auction) {
          socket.emit(SOCKET_EVENTS.CONNECTION_STATUS, {
            status: 'ERROR',
            code: 'AUCTION_NOT_FOUND',
            message: 'Auction room does not exist'
          });
          return;
        }

        // Join verified public auction & tournament rooms
        socket.join(SOCKET_ROOMS.auction(auctionId));
        socket.join(SOCKET_ROOMS.auctionPublic(auctionId));
        socket.join(SOCKET_ROOMS.tournament(auction.tournamentId));

        const isAdminRole =
          socket.user?.role === UserRole.SUPER_ADMIN ||
          socket.user?.role === UserRole.ORG_ADMIN ||
          socket.user?.role === UserRole.TOURNAMENT_ADMIN ||
          socket.user?.role === UserRole.AUCTIONEER ||
          socket.user?.role === UserRole.ASSISTANT_AUCTIONEER;

        if (isAdminRole) {
          socket.join(SOCKET_ROOMS.auctionAdmins(auctionId));
        }

        // Join team room only if admin or verified APPROVED member of that team
        const requestedTeamId = data?.teamId || socket.user?.teamId;
        if (requestedTeamId && socket.user && socket.user.id !== 'anonymous') {
          if (isAdminRole) {
            socket.join(SOCKET_ROOMS.auctionTeam(auctionId, requestedTeamId));
          } else {
            const membership = await prisma.teamMembership.findFirst({
              where: {
                userId: socket.user.id,
                teamId: requestedTeamId,
                status: 'APPROVED'
              },
              select: { id: true }
            });
            if (membership) {
              socket.join(SOCKET_ROOMS.auctionTeam(auctionId, requestedTeamId));
            }
          }
        }

        socket.emit(SOCKET_EVENTS.AUCTION_JOINED, {
          auctionId,
          socketId: socket.id,
          serverTime: new Date().toISOString()
        });

        // Immediately sync authoritative auction state snapshot on join & reconnect
        const { AuctionService } = await import('../modules/auctions/auctionService');
        const snapshot = await AuctionService.getSnapshot(auctionId);
        if (snapshot) {
          socket.emit(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, snapshot);
        }

        // Sync live reaction leaderboard counts on join & reconnect
        const { ReactionService } = await import('../modules/chat/reactionService');
        const reactionState = await ReactionService.getRoomState(auction.tournamentId);
        socket.emit(SOCKET_EVENTS.REACTION_STATE, reactionState);
      } catch (err) {
        console.error('[Socket] AUCTION_JOIN failed:', err);
      }
    });

    socket.on(SOCKET_EVENTS.AUCTION_LEAVE, async (data: { auctionId: string; tournamentId?: string }) => {
      if (data?.auctionId) {
        socket.leave(SOCKET_ROOMS.auction(data.auctionId));
        socket.leave(SOCKET_ROOMS.auctionPublic(data.auctionId));
        socket.leave(SOCKET_ROOMS.auctionAdmins(data.auctionId));
        if (data.tournamentId) {
          socket.leave(SOCKET_ROOMS.tournament(data.tournamentId));
          socket.leave(SOCKET_ROOMS.tournamentChat(data.tournamentId));
        } else {
          const auc = await prisma.auction
            .findUnique({ where: { id: data.auctionId }, select: { tournamentId: true } })
            .catch(() => null);
          if (auc?.tournamentId) {
            socket.leave(SOCKET_ROOMS.tournament(auc.tournamentId));
            socket.leave(SOCKET_ROOMS.tournamentChat(auc.tournamentId));
          }
        }
      }
    });

    // Shared Tournament Chat Room Join (Host, Franchise Owners, and Named Guests)
    socket.on(
      SOCKET_EVENTS.CHAT_JOIN,
      async (
        data: { tournamentId: string; auctionId?: string; guestToken?: string },
        ack?: (res: any) => void
      ) => {
        const requestedTournamentId =
          typeof data?.tournamentId === 'string' ? data.tournamentId.trim() : '';
        if (!requestedTournamentId) {
          ack?.({ ok: false, error: 'tournamentId is required.' });
          return;
        }

        const chatRoomName = SOCKET_ROOMS.tournamentChat(requestedTournamentId);
        const wasAlreadyInChatRoom = socket.rooms.has(chatRoomName);

        try {
          const tournament = await prisma.tournament.findUnique({
            where: { id: requestedTournamentId },
            select: {
              id: true,
              isPublic: true,
              status: true,
              createdById: true
            }
          });

          if (!tournament) {
            ack?.({ ok: false, error: 'Tournament not found.' });
            return;
          }

          const isPublicOpen =
            tournament.isPublic &&
            tournament.status !== 'DRAFT' &&
            tournament.status !== 'ARCHIVED';

          if (!isPublicOpen) {
            // Private/draft tournament requires verified member/host session
            if (!socket.user || socket.user.id === 'anonymous') {
              ack?.({ ok: false, error: 'This tournament chat is private.' });
              return;
            }
            const { ChatService } = await import('../modules/chat/chatService');
            try {
              await ChatService.resolveParticipantIdentity({
                tournamentId: tournament.id,
                authUser: socket.user
              });
            } catch (authErr: any) {
              ack?.({ ok: false, error: authErr.message || 'Access denied.' });
              return;
            }
          }

          // Initialize chat history and reaction room state BEFORE committing room membership
          const { ChatService } = await import('../modules/chat/chatService');
          const { ReactionService } = await import('../modules/chat/reactionService');
          const [history, reactionState] = await Promise.all([
            ChatService.getHistory({ tournamentId: tournament.id, limit: 50 }),
            ReactionService.getRoomState(tournament.id)
          ]);

          if (socket.disconnected) {
            ack?.({ ok: false, error: 'Socket disconnected before room initialization completed.' });
            return;
          }

          // Leave any prior tournament chat room on this socket so messages stay isolated per tournament
          const canonicalChatRoom = SOCKET_ROOMS.tournamentChat(tournament.id);
          const canonicalTournamentRoom = SOCKET_ROOMS.tournament(tournament.id);
          for (const existingRoom of Array.from(socket.rooms)) {
            if (
              existingRoom.startsWith('tournament:') &&
              existingRoom.endsWith(':chat') &&
              existingRoom !== canonicalChatRoom
            ) {
              await socket.leave(existingRoom);
            }
          }

          if (!socket.rooms.has(canonicalTournamentRoom)) {
            await socket.join(canonicalTournamentRoom);
          }
          if (!socket.rooms.has(canonicalChatRoom)) {
            await socket.join(canonicalChatRoom);
          }

          const joinPayload = {
            tournamentId: tournament.id,
            ...history,
            reactionState
          };
          socket.emit(SOCKET_EVENTS.CHAT_JOINED, joinPayload);
          socket.emit(SOCKET_EVENTS.REACTION_STATE, reactionState);
          ack?.({ ok: true, ...joinPayload });
        } catch (err: any) {
          if (!wasAlreadyInChatRoom) {
            try {
              if (socket.rooms.has(chatRoomName)) {
                await socket.leave(chatRoomName);
              }
            } catch {
              // Ignore cleanup error
            }
          }
          const safeMsg = sanitizeRedisErrorMessage(err?.message || 'Unable to join tournament chat.');
          console.error('[Socket] CHAT_JOIN failed:', safeMsg);
          ack?.({ ok: false, error: safeMsg });
        }
      }
    );

    socket.on(SOCKET_EVENTS.CHAT_LEAVE, (data: { tournamentId: string }) => {
      const tournamentId = typeof data?.tournamentId === 'string' ? data.tournamentId.trim() : '';
      if (tournamentId) {
        socket.leave(SOCKET_ROOMS.tournamentChat(tournamentId));
        socket.leave(SOCKET_ROOMS.tournament(tournamentId));
      }
    });

    socket.on(
      SOCKET_EVENTS.CHAT_MESSAGE,
      async (
        data: {
          tournamentId: string;
          auctionId?: string;
          message: string;
          guestToken?: string;
          asAnnouncement?: boolean;
        },
        ack?: (res: any) => void
      ) => {
        try {
          if (!data?.tournamentId) {
            ack?.({ ok: false, error: 'tournamentId is required.' });
            return;
          }

          const { ChatService } = await import('../modules/chat/chatService');
          const identity = await ChatService.resolveParticipantIdentity({
            tournamentId: data.tournamentId,
            authUser: socket.user && socket.user.id !== 'anonymous' ? socket.user : null,
            guestToken: data.guestToken || (socket.handshake.auth?.guestToken as string | undefined)
          });

          const saved = await ChatService.sendUserMessage({
            tournamentId: data.tournamentId,
            auctionId: data.auctionId || null,
            identity,
            rawMessage: data.message,
            asAnnouncement: Boolean(data.asAnnouncement)
          });

          ack?.({ ok: true, message: saved });
        } catch (err: any) {
          const msg = err?.message || 'Unable to send chat message.';
          socket.emit(SOCKET_EVENTS.CHAT_ERROR, { message: msg, tournamentId: data?.tournamentId });
          ack?.({ ok: false, error: msg });
        }
      }
    );

    // Ephemeral Live Reactions & Stickers inside existing Tournament Room
    socket.on(
      SOCKET_EVENTS.REACTION_SEND,
      async (
        data: {
          roomId?: string;
          tournamentId?: string;
          auctionId?: string;
          reactionId: string;
          dialogueId?: string;
          eventId?: string;
          guestToken?: string;
        },
        ack?: (res: any) => void
      ) => {
        try {
          const { ReactionService } = await import('../modules/chat/reactionService');
          const { tournamentId, auctionId } = await ReactionService.resolveRoomIds(
            data?.roomId || data?.tournamentId,
            data?.auctionId
          );

          // Enforce verified socket room membership to block cross-room reaction leakage
          if (!socket.rooms.has(SOCKET_ROOMS.tournament(tournamentId))) {
            const errMsg = 'Join the auction room before sending reactions.';
            socket.emit(SOCKET_EVENTS.REACTION_ERROR, { roomId: tournamentId, message: errMsg });
            ack?.({ ok: false, error: errMsg });
            return;
          }

          const result = await ReactionService.processReaction({
            tournamentId,
            auctionId,
            rawReactionId: data?.reactionId,
            rawDialogueId: data?.dialogueId,
            rawEventId: data?.eventId,
            authUser: socket.user && socket.user.id !== 'anonymous' ? socket.user : null,
            guestToken: data?.guestToken || (socket.handshake.auth?.guestToken as string | undefined)
          });

          ack?.({ ok: true, reaction: result.payload, duplicate: result.duplicate });
        } catch (err: any) {
          const msg = err?.message || 'Unable to send reaction.';
          socket.emit(SOCKET_EVENTS.REACTION_ERROR, {
            roomId: data?.roomId || data?.tournamentId,
            message: msg
          });
          ack?.({ ok: false, error: msg });
        }
      }
    );

    // Mystery Marquee Player Draft Room Join & Reconnect Snapshot Sync
    socket.on(
      SOCKET_EVENTS.MARQUEE_JOIN,
      async (
        data: { tournamentId: string; categoryKey?: string },
        ack?: (res: any) => void
      ) => {
        try {
          const requestedTournamentId = data?.tournamentId;
          if (!requestedTournamentId || typeof requestedTournamentId !== 'string') {
            ack?.({ ok: false, error: 'tournamentId is required.' });
            return;
          }

          const { resolveMarqueeContext, normalizeMarqueeCategoryKey } = await import(
            '../modules/marqueeDraft/marqueeDraftCategoryHelper'
          );
          const { MarqueeDraftService } = await import(
            '../modules/marqueeDraft/marqueeDraftService'
          );
          const { verifyHostTournamentAccess } = await import('../middleware/tournamentAccess');

          const ctx = await resolveMarqueeContext(requestedTournamentId, data?.categoryKey);
          const targetTournamentId = ctx.activeCategory.targetTournamentId;
          const categoryKey = normalizeMarqueeCategoryKey(ctx.activeCategory.categoryKey);

          let authorized = false;
          if (socket.user && socket.user.id !== 'anonymous') {
            const hostCheck = await verifyHostTournamentAccess(
              {
                id: socket.user.id,
                email: socket.user.email,
                fullName: socket.user.email,
                role: socket.user.role
              },
              targetTournamentId
            );
            if (hostCheck.ok) {
              authorized = true;
              socket.join(SOCKET_ROOMS.marqueeDraftHost(targetTournamentId, categoryKey));
            } else {
              const member = await prisma.teamMembership.findFirst({
                where: {
                  userId: socket.user.id,
                  status: 'APPROVED',
                  team: { tournamentId: targetTournamentId }
                },
                select: { id: true }
              });
              if (member) authorized = true;
            }
          }

          // Strictly sanitize snapshot for all shared room members (player identities NEVER sent pre-reveal)
          const snapshot = await MarqueeDraftService.buildSnapshot(
            targetTournamentId,
            categoryKey,
            'OWNER'
          );

          if (!authorized && !snapshot.isPublicVisible) {
            ack?.({ ok: false, error: 'Marquee draft public visibility is disabled.' });
            return;
          }

          socket.join(SOCKET_ROOMS.marqueeDraft(targetTournamentId, categoryKey));
          socket.join(SOCKET_ROOMS.tournament(targetTournamentId));
          socket.emit(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, snapshot);
          ack?.({ ok: true, snapshot });
        } catch (err: any) {
          ack?.({ ok: false, error: err?.message || 'Unable to join marquee draft room.' });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.MARQUEE_LEAVE,
      (data: { tournamentId?: string; categoryKey?: string }) => {
        if (data?.tournamentId && data?.categoryKey) {
          const cat = String(data.categoryKey).toUpperCase();
          socket.leave(SOCKET_ROOMS.marqueeDraft(data.tournamentId, cat));
          socket.leave(SOCKET_ROOMS.marqueeDraftHost(data.tournamentId, cat));
        }
      }
    );

    socket.on('disconnect', (reason) => {
      console.log(`[Socket] Disconnected: ${socket.id} (${reason})`);
    });
  });

  return io;
}
