import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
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
      origin: '*', // Allow web app, public display, OBS overlays
      methods: ['GET', 'POST']
    },
    transports: ['websocket', 'polling']
  });

  ioInstance = io;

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
      } catch (err) {
        console.error('[Socket] AUCTION_JOIN failed:', err);
      }
    });

    socket.on(SOCKET_EVENTS.AUCTION_LEAVE, (data: { auctionId: string }) => {
      if (data?.auctionId) {
        socket.leave(SOCKET_ROOMS.auction(data.auctionId));
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`[Socket] Disconnected: ${socket.id} (${reason})`);
    });
  });

  return io;
}
