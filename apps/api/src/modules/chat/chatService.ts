import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import {
  ChatMessageItem,
  ChatMessageType,
  ChatRoomState,
  ChatSenderRole,
  ChatSystemEventType,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  UserRole
} from '@auctionos/shared';
import { config } from '../../config/env';
import { getIO } from '../../sockets/socketServer';
import { verifyHostTournamentAccess } from '../../middleware/tournamentAccess';
import {
  publishRedisChannel,
  subscribeRedisChannel
} from '../../config/redis';

const PUBSUB_CHAT_CHANNEL = 'auctionos:chat:broadcast';
const CHAT_INSTANCE_ID = crypto.randomUUID();
let chatPubSubReady = false;

export interface GuestTokenPayload {
  type: 'GUEST_CHAT';
  guestSessionId: string;
  tournamentId: string;
  displayName: string;
  role: 'GUEST_AUDIENCE';
}

export interface ChatParticipantIdentity {
  kind: 'USER' | 'GUEST';
  senderRole: ChatSenderRole;
  senderUserId: string | null;
  guestSessionId: string | null;
  senderName: string;
  senderSubLabel: string | null;
  isHostModerator: boolean;
  participantKey: string;
}

// In-memory sliding-window rate limiter & duplicate-spam detector per tournament+participant
const rateBuckets = new Map<string, number[]>();
const lastMessageMap = new Map<string, { normalized: string; sentAt: number }>();

const DEFAULT_HISTORY_LIMIT = 50;
const MAX_HISTORY_LIMIT = 100;
const MAX_MESSAGE_LENGTH = 500;

export class ChatService {
  static init() {
    if (chatPubSubReady) return;
    chatPubSubReady = true;
    subscribeRedisChannel(PUBSUB_CHAT_CHANNEL, (raw) => {
      try {
        const parsed = JSON.parse(raw) as {
          originInstanceId: string;
          tournamentId: string;
          event: string;
          data: any;
        };
        if (!parsed || parsed.originInstanceId === CHAT_INSTANCE_ID || !parsed.tournamentId) return;
        getIO().to(SOCKET_ROOMS.tournament(parsed.tournamentId)).emit(parsed.event, parsed.data);
      } catch {
        // Ignore malformed pubsub payload
      }
    });
  }

  private static emitRoomEvent(tournamentId: string, event: string, data: any) {
    try {
      getIO().to(SOCKET_ROOMS.tournament(tournamentId)).emit(event, data);
    } catch {
      // Socket server may be absent in unit scripts
    }
    publishRedisChannel(PUBSUB_CHAT_CHANNEL, {
      originInstanceId: CHAT_INSTANCE_ID,
      tournamentId,
      event,
      data
    });
  }

  /**
   * Validates and normalizes display name (2..30 chars trimmed, no HTML/control chars)
   */
  static validateAndSanitizeDisplayName(rawName: unknown): string {
    if (typeof rawName !== 'string') {
      throw new Error('Display name is required.');
    }
    if (/[\u0000-\u001F\u007F]/.test(rawName)) {
      throw new Error('Display name cannot contain control characters.');
    }
    if (/[<>]/.test(rawName)) {
      throw new Error('Display name cannot contain HTML characters (< or >).');
    }

    const normalized = rawName.trim().replace(/\s+/g, ' ');
    if (normalized.length < 2) {
      throw new Error('Display name must be at least 2 characters.');
    }
    if (normalized.length > 30) {
      throw new Error('Display name cannot exceed 30 characters.');
    }
    return normalized;
  }

  /**
   * Validates, strips HTML/script tags, and checks message bounds (1..500 chars)
   */
  static validateAndSanitizeMessage(rawMessage: unknown): string {
    if (typeof rawMessage !== 'string') {
      throw new Error('Message text is required.');
    }

    // Reject disallowed ASCII control chars (except standard newlines/tabs converted below)
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(rawMessage)) {
      throw new Error('Message contains invalid control characters.');
    }

    let cleaned = rawMessage
      .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, '')
      .replace(/<\/?[a-zA-Z!][^>]*>/g, '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');

    if (!cleaned) {
      throw new Error('Message cannot be empty.');
    }

    if (cleaned.length > MAX_MESSAGE_LENGTH) {
      throw new Error(`Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`);
    }

    return cleaned;
  }

  /**
   * Creates or refreshes a tournament-scoped Guest Audience session token
   */
  static async createOrUpdateGuestSession(params: {
    tournamentId: string;
    displayName: string;
    existingGuestToken?: string;
  }) {
    const cleanName = ChatService.validateAndSanitizeDisplayName(params.displayName);

    const tournament = await prisma.tournament.findUnique({
      where: { id: params.tournamentId },
      select: { id: true, name: true, isPublic: true, status: true }
    });

    if (!tournament) {
      throw new Error('Tournament not found.');
    }
    if (!tournament.isPublic || tournament.status === 'DRAFT' || tournament.status === 'ARCHIVED') {
      throw new Error('Public guest access is only available for published public tournaments.');
    }

    // Preserve guestSessionId on rename so mute enforcement persists seamlessly
    let guestSessionId: string = crypto.randomUUID();
    if (params.existingGuestToken) {
      const existing = ChatService.verifyGuestToken(params.existingGuestToken);
      if (existing && existing.tournamentId === tournament.id) {
        guestSessionId = existing.guestSessionId;
      }
    }

    const payload: GuestTokenPayload = {
      type: 'GUEST_CHAT',
      guestSessionId,
      tournamentId: tournament.id,
      displayName: cleanName,
      role: 'GUEST_AUDIENCE'
    };

    const guestToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '24h' });

    return {
      guestToken,
      guestSessionId,
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      displayName: cleanName,
      role: 'AUDIENCE' as const
    };
  }

  static verifyGuestToken(token: string): GuestTokenPayload | null {
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as GuestTokenPayload;
      if (
        decoded &&
        decoded.type === 'GUEST_CHAT' &&
        decoded.guestSessionId &&
        decoded.tournamentId &&
        decoded.displayName
      ) {
        return decoded;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Resolves server-authoritative sender identity for a tournament
   */
  static async resolveParticipantIdentity(params: {
    tournamentId: string;
    authUser?: {
      id: string;
      email: string;
      role: UserRole;
      fullName?: string;
      organizationId?: string | null;
      authorizedTournamentId?: string | null;
    } | null;
    guestToken?: string | null;
  }): Promise<ChatParticipantIdentity> {
    const { tournamentId, authUser, guestToken } = params;

    if (authUser && authUser.id && authUser.id !== 'anonymous') {
      const dbUser = await prisma.user.findUnique({
        where: { id: authUser.id },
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

      if (!dbUser || !dbUser.isActive) {
        throw new Error('User session is invalid or deactivated.');
      }

      const hydratedUser = {
        id: dbUser.id,
        email: dbUser.email,
        role: dbUser.role as UserRole,
        fullName: dbUser.fullName,
        organizationId: dbUser.orgMemberships[0]?.organizationId || null,
        authorizedTournamentId: dbUser.authorizedTournamentId || null
      };

      const hostCheck = await verifyHostTournamentAccess(hydratedUser, tournamentId);
      if (hostCheck.ok) {
        const subLabel =
          dbUser.role === UserRole.AUCTIONEER || dbUser.role === UserRole.ASSISTANT_AUCTIONEER
            ? 'Auctioneer'
            : 'Host';
        return {
          kind: 'USER',
          senderRole: 'HOST',
          senderUserId: dbUser.id,
          guestSessionId: null,
          senderName: dbUser.fullName,
          senderSubLabel: subLabel,
          isHostModerator: true,
          participantKey: `user:${dbUser.id}`
        };
      }

      // Check approved Franchise Owner/Manager membership specifically in THIS tournament
      const membership = await prisma.teamMembership.findFirst({
        where: {
          userId: dbUser.id,
          status: 'APPROVED',
          team: { tournamentId }
        },
        include: {
          team: { select: { id: true, name: true, abbreviation: true } }
        }
      });

      if (membership) {
        return {
          kind: 'USER',
          senderRole: 'OWNER',
          senderUserId: dbUser.id,
          guestSessionId: null,
          senderName: dbUser.fullName,
          senderSubLabel: membership.team.name,
          isHostModerator: false,
          participantKey: `user:${dbUser.id}`
        };
      }

      // Check tournament public accessibility if logged-in user is not a member of this tournament
      const tourney = await prisma.tournament.findUnique({
        where: { id: tournamentId },
        select: { isPublic: true, status: true }
      });
      if (!tourney || !tourney.isPublic || tourney.status === 'DRAFT' || tourney.status === 'ARCHIVED') {
        throw new Error('Access denied for this tournament chat room.');
      }

      return {
        kind: 'USER',
        senderRole: 'AUDIENCE',
        senderUserId: dbUser.id,
        guestSessionId: null,
        senderName: dbUser.fullName,
        senderSubLabel: 'Viewer',
        isHostModerator: false,
        participantKey: `user:${dbUser.id}`
      };
    }

    if (guestToken) {
      const payload = ChatService.verifyGuestToken(guestToken);
      if (!payload) {
        throw new Error('Guest chat session expired or invalid. Please re-enter your name.');
      }
      if (payload.tournamentId !== tournamentId) {
        throw new Error('Guest session token is not authorized for this tournament.');
      }
      return {
        kind: 'GUEST',
        senderRole: 'AUDIENCE',
        senderUserId: null,
        guestSessionId: payload.guestSessionId,
        senderName: payload.displayName,
        senderSubLabel: 'Audience',
        isHostModerator: false,
        participantKey: `guest:${payload.guestSessionId}`
      };
    }

    throw new Error('Please enter your display name to join this tournament chat.');
  }

  static formatMessage(row: any): ChatMessageItem {
    return {
      id: row.id,
      tournamentId: row.tournamentId,
      auctionId: row.auctionId || null,
      senderType: row.senderType as ChatMessageType,
      senderRole: row.senderRole as ChatSenderRole,
      senderUserId: row.senderUserId || null,
      guestSessionId: row.guestSessionId || null,
      senderName: row.senderName,
      senderSubLabel: row.senderSubLabel || null,
      message: row.isDeleted ? 'This message was removed by the host.' : row.message,
      eventType: row.eventType || null,
      eventKey: row.eventKey || null,
      metadata: (row.metadataJson as Record<string, any>) || null,
      isPinned: Boolean(row.isPinned),
      isDeleted: Boolean(row.isDeleted),
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt)
    };
  }

  /**
   * Loads chat room state + paginated history (latest N messages returned in chronological ascending order)
   */
  static async getHistory(params: {
    tournamentId: string;
    before?: string;
    limit?: number;
  }): Promise<{ messages: ChatMessageItem[]; hasMore: boolean; roomState: ChatRoomState }> {
    const take = Math.min(Math.max(Number(params.limit) || DEFAULT_HISTORY_LIMIT, 1), MAX_HISTORY_LIMIT);

    const [settings, pinned, rowsDesc] = await Promise.all([
      prisma.tournamentSettings.findUnique({
        where: { tournamentId: params.tournamentId },
        select: { isChatEnabled: true, isReactionsEnabled: true, slowModeSeconds: true }
      }),
      prisma.tournamentChatMessage.findFirst({
        where: {
          tournamentId: params.tournamentId,
          isPinned: true,
          isDeleted: false
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.tournamentChatMessage.findMany({
        where: {
          tournamentId: params.tournamentId,
          isDeleted: false,
          ...(params.before ? { createdAt: { lt: new Date(params.before) } } : {})
        },
        orderBy: { createdAt: 'desc' },
        take: take + 1
      })
    ]);

    const hasMore = rowsDesc.length > take;
    const sliced = hasMore ? rowsDesc.slice(0, take) : rowsDesc;
    const chronological = sliced.reverse().map(ChatService.formatMessage);

    return {
      messages: chronological,
      hasMore,
      roomState: {
        tournamentId: params.tournamentId,
        isChatEnabled: settings?.isChatEnabled ?? true,
        isReactionsEnabled: settings?.isReactionsEnabled ?? true,
        slowModeSeconds: settings?.slowModeSeconds ?? 0,
        pinnedAnnouncement: pinned ? ChatService.formatMessage(pinned) : null
      }
    };
  }

  /**
   * Validates mute, enabled toggle, rate limits, persists message, and broadcasts to tournament room
   */
  static async sendUserMessage(params: {
    tournamentId: string;
    auctionId?: string | null;
    identity: ChatParticipantIdentity;
    rawMessage: unknown;
    asAnnouncement?: boolean;
  }): Promise<ChatMessageItem> {
    const { tournamentId, auctionId, identity, rawMessage, asAnnouncement } = params;

    const cleanMessage = ChatService.validateAndSanitizeMessage(rawMessage);
    const isAnnouncement = Boolean(asAnnouncement && identity.isHostModerator);

    // Check tournament settings (chat enabled/disabled + slow mode)
    const settings = await prisma.tournamentSettings.findUnique({
      where: { tournamentId },
      select: { isChatEnabled: true, slowModeSeconds: true }
    });

    const isChatEnabled = settings?.isChatEnabled ?? true;
    if (!isChatEnabled && !isAnnouncement) {
      throw new Error('Chat has been disabled by the host.');
    }

    // Check active mute if participant is not host moderator
    if (!identity.isHostModerator) {
      const now = new Date();
      const muteWhere: any = {
        tournamentId,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
      };
      if (identity.senderUserId) {
        muteWhere.targetUserId = identity.senderUserId;
      } else if (identity.guestSessionId) {
        muteWhere.targetGuestSessionId = identity.guestSessionId;
      }

      const activeMute = await prisma.tournamentChatMute.findFirst({ where: muteWhere });
      if (activeMute) {
        throw new Error('You have been muted in this tournament chat by the host.');
      }

      // Enforce sliding window rate limits + duplicate spam protection
      const bucketKey = `${tournamentId}:${identity.participantKey}`;
      const nowMs = Date.now();
      const windowMs = 10_000;
      const maxInWindow = identity.senderRole === 'AUDIENCE' ? 3 : 5;
      const prevTimes = (rateBuckets.get(bucketKey) || []).filter((ts) => nowMs - ts < windowMs);

      if (settings?.slowModeSeconds && settings.slowModeSeconds > 0 && prevTimes.length > 0) {
        const elapsedSec = (nowMs - prevTimes[prevTimes.length - 1]) / 1000;
        if (elapsedSec < settings.slowModeSeconds) {
          throw new Error(
            `Slow mode is active. Please wait ${Math.ceil(settings.slowModeSeconds - elapsedSec)}s before sending another message.`
          );
        }
      }

      if (prevTimes.length >= maxInWindow) {
        throw new Error('You are sending messages too quickly. Please wait a few seconds.');
      }

      const normalizedLower = cleanMessage.toLowerCase();
      const lastEntry = lastMessageMap.get(bucketKey);
      if (lastEntry && lastEntry.normalized === normalizedLower && nowMs - lastEntry.sentAt < 15_000) {
        throw new Error('Please avoid sending duplicate messages repeatedly.');
      }

      prevTimes.push(nowMs);
      rateBuckets.set(bucketKey, prevTimes);
      lastMessageMap.set(bucketKey, { normalized: normalizedLower, sentAt: nowMs });
    }

    const created = await prisma.tournamentChatMessage.create({
      data: {
        tournamentId,
        auctionId: auctionId || null,
        senderType: isAnnouncement ? 'ANNOUNCEMENT' : 'USER_MESSAGE',
        senderRole: identity.senderRole,
        senderUserId: identity.senderUserId,
        guestSessionId: identity.guestSessionId,
        senderName: identity.senderName,
        senderSubLabel: identity.senderSubLabel,
        message: cleanMessage,
        eventType: isAnnouncement ? 'ANNOUNCEMENT' : null,
        isPinned: isAnnouncement
      }
    });

    const formatted = ChatService.formatMessage(created);

    ChatService.emitRoomEvent(tournamentId, SOCKET_EVENTS.CHAT_MESSAGE, formatted);
    if (isAnnouncement) {
      ChatService.emitRoomEvent(tournamentId, SOCKET_EVENTS.CHAT_STATE_UPDATED, {
        tournamentId,
        isChatEnabled,
        isReactionsEnabled: (settings as any)?.isReactionsEnabled ?? true,
        slowModeSeconds: settings?.slowModeSeconds ?? 0,
        pinnedAnnouncement: formatted
      });
    }

    return formatted;
  }

  /**
   * Idempotent non-blocking backend auction system event emitter.
   * Failures NEVER block auction engine mutations.
   */
  static async emitSystemEvent(params: {
    tournamentId: string;
    auctionId?: string | null;
    eventType: ChatSystemEventType;
    eventKey: string;
    message: string;
    metadata?: Record<string, any> | null;
  }): Promise<ChatMessageItem | null> {
    try {
      const created = await prisma.tournamentChatMessage.create({
        data: {
          tournamentId: params.tournamentId,
          auctionId: params.auctionId || null,
          senderType: 'SYSTEM_EVENT',
          senderRole: 'SYSTEM',
          senderName: 'AuctionOS Live Desk',
          senderSubLabel: 'Official System',
          message: params.message,
          eventType: params.eventType,
          eventKey: params.eventKey,
          metadataJson: params.metadata ?? undefined
        }
      });

      const formatted = ChatService.formatMessage(created);
      ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.CHAT_MESSAGE, formatted);
      ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.CHAT_SYSTEM_EVENT, formatted);
      return formatted;
    } catch (err: any) {
      // Unique constraint P2002 on (tournamentId, eventKey) guarantees idempotency silently
      if (err?.code === 'P2002') {
        return null;
      }
      console.error('[ChatService] Non-blocking emitSystemEvent error:', err?.message || err);
      return null;
    }
  }

  /**
   * Host moderation: Independently enable / disable tournament chat & live reactions
   */
  static async updateRoomControls(params: {
    tournamentId: string;
    actorId: string;
    isChatEnabled?: boolean;
    isReactionsEnabled?: boolean;
    slowModeSeconds?: number;
  }): Promise<ChatRoomState> {
    const existing = await prisma.tournamentSettings.findUnique({
      where: { tournamentId: params.tournamentId },
      select: { isChatEnabled: true, isReactionsEnabled: true, slowModeSeconds: true }
    });

    const nextChat =
      typeof params.isChatEnabled === 'boolean' ? params.isChatEnabled : (existing?.isChatEnabled ?? true);
    const nextReactions =
      typeof params.isReactionsEnabled === 'boolean'
        ? params.isReactionsEnabled
        : (existing?.isReactionsEnabled ?? true);
    const nextSlowMode =
      typeof params.slowModeSeconds === 'number'
        ? Math.max(0, Math.min(60, Math.round(params.slowModeSeconds)))
        : (existing?.slowModeSeconds ?? 0);

    const updated = await prisma.tournamentSettings.upsert({
      where: { tournamentId: params.tournamentId },
      update: {
        isChatEnabled: nextChat,
        isReactionsEnabled: nextReactions,
        slowModeSeconds: nextSlowMode
      },
      create: {
        tournamentId: params.tournamentId,
        isChatEnabled: nextChat,
        isReactionsEnabled: nextReactions,
        slowModeSeconds: nextSlowMode
      }
    });

    if (typeof params.isChatEnabled === 'boolean' && params.isChatEnabled !== (existing?.isChatEnabled ?? true)) {
      await ChatService.emitSystemEvent({
        tournamentId: params.tournamentId,
        eventType: updated.isChatEnabled ? 'CHAT_ENABLED' : 'CHAT_DISABLED',
        eventKey: `chat_toggle_${updated.isChatEnabled ? 'on' : 'off'}_${Date.now()}`,
        message: updated.isChatEnabled
          ? 'Host enabled live chat for all tournament viewers.'
          : 'Chat has been disabled by the host.',
        metadata: { actorId: params.actorId, isChatEnabled: updated.isChatEnabled }
      });
    }

    if (
      typeof params.isReactionsEnabled === 'boolean' &&
      params.isReactionsEnabled !== (existing?.isReactionsEnabled ?? true)
    ) {
      await ChatService.emitSystemEvent({
        tournamentId: params.tournamentId,
        eventType: updated.isReactionsEnabled ? 'REACTIONS_ENABLED' : 'REACTIONS_DISABLED',
        eventKey: `rxn_toggle_${updated.isReactionsEnabled ? 'on' : 'off'}_${Date.now()}`,
        message: updated.isReactionsEnabled
          ? 'Host enabled live animated reactions.'
          : 'Reactions are currently disabled by the host.',
        metadata: { actorId: params.actorId, isReactionsEnabled: updated.isReactionsEnabled }
      });
    }

    const pinned = await prisma.tournamentChatMessage.findFirst({
      where: { tournamentId: params.tournamentId, isPinned: true, isDeleted: false },
      orderBy: { createdAt: 'desc' }
    });

    const roomState: ChatRoomState = {
      tournamentId: params.tournamentId,
      isChatEnabled: updated.isChatEnabled,
      isReactionsEnabled: updated.isReactionsEnabled,
      slowModeSeconds: updated.slowModeSeconds,
      pinnedAnnouncement: pinned ? ChatService.formatMessage(pinned) : null
    };

    ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.CHAT_STATE_UPDATED, roomState);
    ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, {
      tournamentId: params.tournamentId,
      isChatEnabled: updated.isChatEnabled,
      isReactionsEnabled: updated.isReactionsEnabled,
      slowModeSeconds: updated.slowModeSeconds,
      updatedAt: new Date().toISOString()
    });
    try {
      const { ReactionService } = await import('./reactionService');
      const reactionState = await ReactionService.getRoomState(params.tournamentId);
      ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.REACTION_STATE, reactionState);
    } catch {
      // Ignore outside socket runtime
    }

    return roomState;
  }

  /**
   * Backward-compatible wrapper for host moderation toggle
   */
  static async setChatEnabled(params: {
    tournamentId: string;
    actorId: string;
    isChatEnabled: boolean;
    slowModeSeconds?: number;
  }): Promise<ChatRoomState> {
    return ChatService.updateRoomControls(params);
  }

  /**
   * Host moderation: Soft-delete a message cleanly and notify all rooms
   */
  static async deleteMessage(params: {
    tournamentId: string;
    messageId: string;
    actorId: string;
  }) {
    const existing = await prisma.tournamentChatMessage.findUnique({
      where: { id: params.messageId }
    });

    if (!existing || existing.tournamentId !== params.tournamentId) {
      throw new Error('Chat message not found in this tournament.');
    }

    const updated = await prisma.tournamentChatMessage.update({
      where: { id: existing.id },
      data: {
        isDeleted: true,
        isPinned: false,
        deletedAt: new Date(),
        deletedById: params.actorId
      }
    });

    ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.CHAT_MESSAGE_DELETED, {
      tournamentId: params.tournamentId,
      messageId: existing.id
    });

    return ChatService.formatMessage(updated);
  }

  /**
   * Admin moderation: Permanently clear all chat messages for a tournament without
   * touching users, franchises, players, auction history, notifications, or mutes.
   */
  static async clearChat(params: {
    tournamentId: string;
    actorId: string;
  }): Promise<{ tournamentId: string; deletedCount: number; clearedAt: string }> {
    const clearedAt = new Date().toISOString();

    const deletedCount = await prisma.$transaction(async (tx) => {
      const result = await tx.tournamentChatMessage.deleteMany({
        where: { tournamentId: params.tournamentId }
      });

      if (typeof (tx as any).tournamentAuditLog?.create === 'function') {
        await tx.tournamentAuditLog
          .create({
            data: {
              tournamentId: params.tournamentId,
              actorId: params.actorId,
              action: 'CHAT_CLEARED',
              details: {
                deletedCount: result.count,
                clearedAt
              }
            }
          })
          .catch(() => {});
      }

      return result.count;
    });

    ChatService.emitRoomEvent(params.tournamentId, SOCKET_EVENTS.CHAT_CLEARED, {
      tournamentId: params.tournamentId,
      deletedCount,
      clearedById: params.actorId,
      clearedAt
    });

    return {
      tournamentId: params.tournamentId,
      deletedCount,
      clearedAt
    };
  }

  /**
   * Host moderation: Mute or unmute a chat participant
   */
  static async muteParticipant(params: {
    tournamentId: string;
    actorId: string;
    targetUserId?: string | null;
    targetGuestSessionId?: string | null;
    targetDisplayName: string;
    reason?: string;
    durationMinutes?: number;
  }) {
    if (!params.targetUserId && !params.targetGuestSessionId) {
      throw new Error('Target participant identifier is required to mute.');
    }

    // Prevent host from muting themselves
    if (params.targetUserId && params.targetUserId === params.actorId) {
      throw new Error('You cannot mute yourself.');
    }

    const expiresAt =
      params.durationMinutes && params.durationMinutes > 0
        ? new Date(Date.now() + params.durationMinutes * 60_000)
        : null;

    const mute = await prisma.tournamentChatMute.create({
      data: {
        tournamentId: params.tournamentId,
        targetUserId: params.targetUserId || null,
        targetGuestSessionId: params.targetGuestSessionId || null,
        targetDisplayName: params.targetDisplayName,
        mutedById: params.actorId,
        reason: params.reason || 'Host moderation',
        expiresAt,
        isActive: true
      }
    });

    return mute;
  }

  static async unmuteParticipant(params: {
    tournamentId: string;
    targetUserId?: string | null;
    targetGuestSessionId?: string | null;
    muteId?: string;
  }) {
    if (params.muteId) {
      await prisma.tournamentChatMute.updateMany({
        where: { id: params.muteId, tournamentId: params.tournamentId },
        data: { isActive: false }
      });
      return;
    }

    const orConditions: any[] = [];
    if (params.targetUserId) orConditions.push({ targetUserId: params.targetUserId });
    if (params.targetGuestSessionId) orConditions.push({ targetGuestSessionId: params.targetGuestSessionId });
    if (orConditions.length === 0) {
      throw new Error('Target participant identifier is required to unmute.');
    }

    await prisma.tournamentChatMute.updateMany({
      where: {
        tournamentId: params.tournamentId,
        isActive: true,
        OR: orConditions
      },
      data: { isActive: false }
    });
  }

  static async listActiveMutes(tournamentId: string) {
    return prisma.tournamentChatMute.findMany({
      where: {
        tournamentId,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      },
      orderBy: { createdAt: 'desc' }
    });
  }
}
