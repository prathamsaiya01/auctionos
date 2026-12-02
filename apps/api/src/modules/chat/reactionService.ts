import crypto from 'crypto';
import {
  DIALOGUE_MAP,
  REACTION_MAP,
  ReactionLeaderboardEntry,
  ReactionReceivedPayload,
  ReactionStatePayload,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  UserRole
} from '@auctionos/shared';
import { prisma } from '@auctionos/database';
import { getIO } from '../../sockets/socketServer';
import { ChatService } from './chatService';

interface RoomReactionBucket {
  counts: Map<string, number>;
  participants: Set<string>;
  recentEvents: Array<{ reactionId: string; participantKey: string; ts: number }>;
  seenEventIds: Map<string, number>;
}

const roomStates = new Map<string, RoomReactionBucket>();
const userRateWindows = new Map<string, number[]>();

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 5_000;
const TRENDING_WINDOW_MS = 60_000;
const EVENT_DEDUP_TTL_MS = 60_000;

function getOrCreateRoomBucket(roomId: string): RoomReactionBucket {
  let bucket = roomStates.get(roomId);
  if (!bucket) {
    bucket = {
      counts: new Map<string, number>(),
      participants: new Set<string>(),
      recentEvents: [],
      seenEventIds: new Map<string, number>()
    };
    roomStates.set(roomId, bucket);
  }
  return bucket;
}

function pruneBucket(bucket: RoomReactionBucket, now: number) {
  const trendCutoff = now - TRENDING_WINDOW_MS;
  while (bucket.recentEvents.length > 0 && bucket.recentEvents[0].ts < trendCutoff) {
    bucket.recentEvents.shift();
  }
  if (bucket.seenEventIds.size > 500) {
    const dedupCutoff = now - EVENT_DEDUP_TTL_MS;
    for (const [eid, ts] of bucket.seenEventIds.entries()) {
      if (ts < dedupCutoff) bucket.seenEventIds.delete(eid);
    }
  }
}

export class ReactionService {
  /**
   * Resolves canonical tournament roomId from either a tournamentId or auctionId
   */
  static async resolveRoomIds(rawRoomId?: string, rawAuctionId?: string): Promise<{
    tournamentId: string;
    auctionId: string | null;
  }> {
    const targetAuctionId =
      typeof rawAuctionId === 'string' && rawAuctionId.trim() ? rawAuctionId.trim() : null;
    const candidate = typeof rawRoomId === 'string' && rawRoomId.trim() ? rawRoomId.trim() : '';

    if (candidate) {
      const tournament = await prisma.tournament.findUnique({
        where: { id: candidate },
        select: { id: true }
      });
      if (tournament) {
        return { tournamentId: tournament.id, auctionId: targetAuctionId };
      }
      const auction = await prisma.auction.findUnique({
        where: { id: candidate },
        select: { id: true, tournamentId: true }
      });
      if (auction) {
        return { tournamentId: auction.tournamentId, auctionId: auction.id };
      }
    }

    if (targetAuctionId) {
      const auction = await prisma.auction.findUnique({
        where: { id: targetAuctionId },
        select: { id: true, tournamentId: true }
      });
      if (auction) {
        return { tournamentId: auction.tournamentId, auctionId: auction.id };
      }
    }

    throw new Error('Target tournament or auction room not found.');
  }

  static getRoomState(roomId: string): ReactionStatePayload {
    const now = Date.now();
    const bucket = getOrCreateRoomBucket(roomId);
    pruneBucket(bucket, now);

    const recentByReaction = new Map<string, number>();
    for (const item of bucket.recentEvents) {
      recentByReaction.set(item.reactionId, (recentByReaction.get(item.reactionId) || 0) + 1);
    }

    const countsObj: Record<string, number> = {};
    let totalReactions = 0;
    const entries: ReactionLeaderboardEntry[] = [];

    for (const [rid, count] of bucket.counts.entries()) {
      countsObj[rid] = count;
      totalReactions += count;
      entries.push({
        reactionId: rid,
        count,
        recentCount: recentByReaction.get(rid) || 0
      });
    }

    entries.sort((a, b) => b.count - a.count || b.recentCount - a.recentCount);
    const trending = [...entries]
      .filter((e) => e.recentCount > 0 || e.count > 0)
      .sort((a, b) => b.recentCount - a.recentCount || b.count - a.count)
      .slice(0, 3);

    return {
      roomId,
      totalReactions,
      activeReactorsCount: bucket.participants.size,
      counts: countsObj,
      leaderboard: entries,
      trending
    };
  }

  /**
   * Resets ephemeral reaction leaderboard counts when a fresh auction session starts
   */
  static resetRoom(roomId: string): ReactionStatePayload {
    roomStates.delete(roomId);
    const freshState = ReactionService.getRoomState(roomId);
    try {
      getIO().to(SOCKET_ROOMS.tournament(roomId)).emit(SOCKET_EVENTS.REACTION_STATE, freshState);
    } catch {
      // Ignore outside active Socket server
    }
    return freshState;
  }

  /**
   * Validates membership, reaction ID, rate limits (5 per 5s), and duplicate eventId,
   * derives authoritative identity from server session, and broadcasts inside roomId only.
   */
  static async processReaction(params: {
    tournamentId: string;
    auctionId?: string | null;
    rawReactionId: unknown;
    rawDialogueId?: unknown;
    rawEventId?: unknown;
    authUser?: {
      id: string;
      email: string;
      role: UserRole;
      fullName?: string;
    } | null;
    guestToken?: string | null;
  }): Promise<{ payload: ReactionReceivedPayload; duplicate: boolean }> {
    const {
      tournamentId,
      auctionId,
      rawReactionId,
      rawDialogueId,
      rawEventId,
      authUser,
      guestToken
    } = params;

    if (typeof rawReactionId !== 'string' || !REACTION_MAP[rawReactionId]) {
      throw new Error('Invalid reaction ID.');
    }

    let dialogueId: string | null = null;
    let dialoguePhrase: string | null = null;
    if (typeof rawDialogueId === 'string' && rawDialogueId.trim()) {
      const dlg = DIALOGUE_MAP[rawDialogueId.trim()];
      if (!dlg) {
        throw new Error('Invalid dialogue sticker ID.');
      }
      dialogueId = dlg.id;
      dialoguePhrase = dlg.phrase;
    }

    // Server-authoritative identity check (cannot spoof Host/Owner/Guest display name)
    const identity = await ChatService.resolveParticipantIdentity({
      tournamentId,
      authUser: authUser && authUser.id !== 'anonymous' ? authUser : null,
      guestToken
    });

    const eventId =
      typeof rawEventId === 'string' && rawEventId.trim().length >= 6 && rawEventId.trim().length <= 100
        ? rawEventId.trim()
        : crypto.randomUUID();

    const now = Date.now();
    const bucket = getOrCreateRoomBucket(tournamentId);
    pruneBucket(bucket, now);

    // Duplicate eventId guard
    const existingTs = bucket.seenEventIds.get(eventId);
    if (existingTs && now - existingTs < EVENT_DEDUP_TTL_MS) {
      const existingState = ReactionService.getRoomState(tournamentId);
      return {
        duplicate: true,
        payload: {
          roomId: tournamentId,
          auctionId: auctionId || null,
          reactionId: rawReactionId,
          dialogueId,
          dialoguePhrase,
          userId: identity.senderUserId || identity.guestSessionId || 'guest',
          displayName: identity.senderName,
          senderRole: identity.senderRole,
          senderSubLabel: identity.senderSubLabel,
          timestamp: existingTs,
          eventId,
          state: existingState
        }
      };
    }

    // Rate limit: max 5 reactions per 5 seconds per participant per room
    const rateKey = `${tournamentId}:${identity.participantKey}`;
    const recentTaps = (userRateWindows.get(rateKey) || []).filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );
    if (recentTaps.length >= RATE_LIMIT_MAX) {
      throw new Error('Slow down! Max 5 reactions per 5 seconds.');
    }
    recentTaps.push(now);
    userRateWindows.set(rateKey, recentTaps);

    // Commit authoritative ephemeral state
    bucket.seenEventIds.set(eventId, now);
    bucket.counts.set(rawReactionId, (bucket.counts.get(rawReactionId) || 0) + 1);
    bucket.participants.add(identity.participantKey);
    bucket.recentEvents.push({
      reactionId: rawReactionId,
      participantKey: identity.participantKey,
      ts: now
    });

    const state = ReactionService.getRoomState(tournamentId);
    const payload: ReactionReceivedPayload = {
      roomId: tournamentId,
      auctionId: auctionId || null,
      reactionId: rawReactionId,
      dialogueId,
      dialoguePhrase,
      userId: identity.senderUserId || identity.guestSessionId || 'guest',
      displayName: identity.senderName,
      senderRole: identity.senderRole,
      senderSubLabel: identity.senderSubLabel,
      timestamp: now,
      eventId,
      state
    };

    try {
      getIO().to(SOCKET_ROOMS.tournament(tournamentId)).emit(SOCKET_EVENTS.REACTION_RECEIVED, payload);
    } catch {
      // Ignore if socket server inactive
    }

    return { payload, duplicate: false };
  }
}
