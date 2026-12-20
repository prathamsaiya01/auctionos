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
import {
  getRedisClient,
  publishRedisChannel,
  subscribeRedisChannel
} from '../../config/redis';
import { ChatService } from './chatService';

interface RoomReactionBucket {
  counts: Map<string, number>;
  participants: Set<string>;
  recentEvents: Array<{ reactionId: string; participantKey: string; ts: number }>;
  seenEventIds: Map<string, number>;
}

const memoryRooms = new Map<string, RoomReactionBucket>();
const memoryRateWindows = new Map<string, number[]>();

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 5_000;
const TRENDING_WINDOW_MS = 60_000;
const EVENT_DEDUP_TTL_SEC = 60;
const EPHEMERAL_ROOM_TTL_SEC = 60 * 60 * 48; // 48 hours

const PUBSUB_REACTION_CHANNEL = 'auctionos:reactions:broadcast';
const INSTANCE_ID = crypto.randomUUID();
let pubsubInitialized = false;

function ensurePubSubBridge() {
  if (pubsubInitialized) return;
  pubsubInitialized = true;
  subscribeRedisChannel(PUBSUB_REACTION_CHANNEL, (raw) => {
    try {
      const parsed = JSON.parse(raw) as {
        originInstanceId: string;
        event: string;
        roomId: string;
        data: any;
      };
      if (!parsed || parsed.originInstanceId === INSTANCE_ID || !parsed.roomId) return;
      getIO().to(SOCKET_ROOMS.tournament(parsed.roomId)).emit(parsed.event, parsed.data);
    } catch {
      // Ignore malformed pubsub payload
    }
  });
}

function getOrCreateMemoryBucket(roomId: string): RoomReactionBucket {
  let bucket = memoryRooms.get(roomId);
  if (!bucket) {
    bucket = {
      counts: new Map<string, number>(),
      participants: new Set<string>(),
      recentEvents: [],
      seenEventIds: new Map<string, number>()
    };
    memoryRooms.set(roomId, bucket);
  }
  return bucket;
}

function pruneMemoryBucket(bucket: RoomReactionBucket, now: number) {
  const trendCutoff = now - TRENDING_WINDOW_MS;
  while (bucket.recentEvents.length > 0 && bucket.recentEvents[0].ts < trendCutoff) {
    bucket.recentEvents.shift();
  }
  if (bucket.seenEventIds.size > 500) {
    const dedupCutoff = now - EVENT_DEDUP_TTL_SEC * 1000;
    for (const [eid, ts] of bucket.seenEventIds.entries()) {
      if (ts < dedupCutoff) bucket.seenEventIds.delete(eid);
    }
  }
}

function keysForRoom(roomId: string) {
  return {
    counts: `rxn:v3:${roomId}:counts`,
    participants: `rxn:v3:${roomId}:participants`,
    recent: `rxn:v3:${roomId}:recent`,
    dedup: (eventId: string) => `rxn:v3:${roomId}:dedup:${eventId}`,
    rate: (pKey: string) => `rxn:v3:${roomId}:rate:${pKey}`
  };
}

function buildStateSummary(
  roomId: string,
  isReactionsEnabled: boolean,
  countsObj: Record<string, number>,
  recentByReaction: Map<string, number>,
  activeReactorsCount: number
): ReactionStatePayload {
  let totalReactions = 0;
  const leaderboard: ReactionLeaderboardEntry[] = [];

  for (const [rid, count] of Object.entries(countsObj)) {
    const cleanCount = Number(count) || 0;
    if (cleanCount <= 0) continue;
    totalReactions += cleanCount;
    leaderboard.push({
      reactionId: rid,
      count: cleanCount,
      recentCount: recentByReaction.get(rid) || 0
    });
  }

  leaderboard.sort((a, b) => b.count - a.count || b.recentCount - a.recentCount);
  const trending = [...leaderboard]
    .filter((e) => e.recentCount > 0 || e.count > 0)
    .sort((a, b) => b.recentCount - a.recentCount || b.count - a.count)
    .slice(0, 3);

  return {
    roomId,
    isReactionsEnabled,
    totalReactions,
    activeReactorsCount,
    counts: countsObj,
    leaderboard,
    trending
  };
}

export class ReactionService {
  static init() {
    getRedisClient();
    ensurePubSubBridge();
  }

  static async isReactionsEnabledForRoom(roomId: string): Promise<boolean> {
    const settings = await prisma.tournamentSettings.findUnique({
      where: { tournamentId: roomId },
      select: { isReactionsEnabled: true }
    });
    return settings?.isReactionsEnabled ?? true;
  }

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

  static async getRoomState(roomId: string): Promise<ReactionStatePayload> {
    const now = Date.now();
    const isReactionsEnabled = await ReactionService.isReactionsEnabledForRoom(roomId);

    try {
      const redis = getRedisClient();
      if (redis) {
        const k = keysForRoom(roomId);
        const trendCutoff = now - TRENDING_WINDOW_MS;
        await redis.zremrangebyscore(k.recent, '-inf', trendCutoff);
        const [rawCounts, activeCount, recentMembers] = await Promise.all([
          redis.hgetall(k.counts),
          redis.scard(k.participants),
          redis.zrange(k.recent, 0, -1)
        ]);

        const countsObj: Record<string, number> = {};
        for (const [rid, val] of Object.entries(rawCounts || {})) {
          countsObj[rid] = parseInt(val, 10) || 0;
        }

        const recentByReaction = new Map<string, number>();
        for (const mem of recentMembers || []) {
          const parts = mem.split(':');
          const rid = parts[parts.length - 1];
          if (rid) recentByReaction.set(rid, (recentByReaction.get(rid) || 0) + 1);
        }

        return buildStateSummary(
          roomId,
          isReactionsEnabled,
          countsObj,
          recentByReaction,
          Number(activeCount) || 0
        );
      }
    } catch {
      // Fall through cleanly to local memory
    }

    const bucket = getOrCreateMemoryBucket(roomId);
    pruneMemoryBucket(bucket, now);

    const recentByReaction = new Map<string, number>();
    for (const item of bucket.recentEvents) {
      recentByReaction.set(item.reactionId, (recentByReaction.get(item.reactionId) || 0) + 1);
    }

    const countsObj: Record<string, number> = {};
    for (const [rid, count] of bucket.counts.entries()) {
      countsObj[rid] = count;
    }

    return buildStateSummary(
      roomId,
      isReactionsEnabled,
      countsObj,
      recentByReaction,
      bucket.participants.size
    );
  }

  private static async broadcastRoomEvent(roomId: string, event: string, data: any) {
    try {
      getIO().to(SOCKET_ROOMS.tournament(roomId)).emit(event, data);
    } catch {
      // Socket server inactive in unit scripts
    }
    await publishRedisChannel(PUBSUB_REACTION_CHANNEL, {
      originInstanceId: INSTANCE_ID,
      event,
      roomId,
      data
    });
  }

  /**
   * Resets ephemeral reaction leaderboard counts ONLY when a brand-new auction session starts.
   */
  static async resetRoom(roomId: string): Promise<ReactionStatePayload> {
    memoryRooms.delete(roomId);
    try {
      const redis = getRedisClient();
      if (redis) {
        const k = keysForRoom(roomId);
        await redis.del(k.counts, k.participants, k.recent);
      }
    } catch {
      // Ignore Redis error
    }
    const freshState = await ReactionService.getRoomState(roomId);
    await ReactionService.broadcastRoomEvent(roomId, SOCKET_EVENTS.REACTION_STATE, freshState);
    return freshState;
  }

  /**
   * Validates feature toggle, membership, reaction ID, rate limits (5 per 5s), and duplicate eventId.
   * Stores ephemeral state in Redis (with safe in-memory fallback) and derives authoritative identity.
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

    ensurePubSubBridge();

    // Server-side enforcement of independent Reactions toggle
    const isEnabled = await ReactionService.isReactionsEnabledForRoom(tournamentId);
    if (!isEnabled) {
      throw new Error('Reactions are currently disabled.');
    }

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
    let redis = null;
    try {
      redis = getRedisClient();
    } catch {
      redis = null;
    }

    if (redis) {
      try {
        const k = keysForRoom(tournamentId);

        // 1. Atomic distributed deduplication
        const dedupSet = await redis.set(k.dedup(eventId), String(now), 'EX', EVENT_DEDUP_TTL_SEC, 'NX');
        if (dedupSet === null) {
          const existingState = await ReactionService.getRoomState(tournamentId);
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
              timestamp: now,
              eventId,
              state: existingState
            }
          };
        }

        // 2. Distributed sliding-window rate limit (5 per 5s)
        const rateKey = k.rate(identity.participantKey);
        const rateCutoff = now - RATE_LIMIT_WINDOW_MS;
        await redis.zremrangebyscore(rateKey, '-inf', rateCutoff);
        const currentWindowCount = await redis.zcard(rateKey);
        if (currentWindowCount >= RATE_LIMIT_MAX) {
          throw new Error('Slow down! Max 5 reactions per 5 seconds.');
        }

        // 3. Commit ephemeral Redis state atomically in pipeline
        const pipe = redis.pipeline();
        pipe.zadd(rateKey, now, `${now}:${eventId}`);
        pipe.expire(rateKey, 15);
        pipe.hincrby(k.counts, rawReactionId, 1);
        pipe.expire(k.counts, EPHEMERAL_ROOM_TTL_SEC);
        pipe.sadd(k.participants, identity.participantKey);
        pipe.expire(k.participants, EPHEMERAL_ROOM_TTL_SEC);
        pipe.zadd(k.recent, now, `${now}:${eventId}:${rawReactionId}`);
        pipe.expire(k.recent, EPHEMERAL_ROOM_TTL_SEC);
        await pipe.exec();

        const state = await ReactionService.getRoomState(tournamentId);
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

        await ReactionService.broadcastRoomEvent(tournamentId, SOCKET_EVENTS.REACTION_RECEIVED, payload);
        return { payload, duplicate: false };
      } catch (err: any) {
        if (err?.message?.includes('Slow down')) {
          throw err;
        }
        // Fallback smoothly if Redis drops mid-call
      }
    }

    // Safe local memory fallback when Redis is unreachable
    const bucket = getOrCreateMemoryBucket(tournamentId);
    pruneMemoryBucket(bucket, now);

    const existingTs = bucket.seenEventIds.get(eventId);
    if (existingTs && now - existingTs < EVENT_DEDUP_TTL_SEC * 1000) {
      const existingState = await ReactionService.getRoomState(tournamentId);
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

    const rateKey = `${tournamentId}:${identity.participantKey}`;
    const recentTaps = (memoryRateWindows.get(rateKey) || []).filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );
    if (recentTaps.length >= RATE_LIMIT_MAX) {
      throw new Error('Slow down! Max 5 reactions per 5 seconds.');
    }
    recentTaps.push(now);
    memoryRateWindows.set(rateKey, recentTaps);

    bucket.seenEventIds.set(eventId, now);
    bucket.counts.set(rawReactionId, (bucket.counts.get(rawReactionId) || 0) + 1);
    bucket.participants.add(identity.participantKey);
    bucket.recentEvents.push({
      reactionId: rawReactionId,
      participantKey: identity.participantKey,
      ts: now
    });

    const state = await ReactionService.getRoomState(tournamentId);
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

    await ReactionService.broadcastRoomEvent(tournamentId, SOCKET_EVENTS.REACTION_RECEIVED, payload);
    return { payload, duplicate: false };
  }
}
