import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as ioClient, Socket } from 'socket.io-client';
import { prisma } from '@auctionos/database';
import { SOCKET_EVENTS, SOCKET_ROOMS, TournamentStatus, UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { setupSocketServer } from '../sockets/socketServer';
import {
  closeRedisClients,
  configureRedisForTesting,
  getRedisClient,
  getRedisDiagnostics,
  publishRedisChannel,
  sanitizeRedisErrorMessage,
  subscribeRedisChannel,
  validateRedisUrl
} from '../config/redis';
import { ChatService } from '../modules/chat/chatService';
import { ReactionService } from '../modules/chat/reactionService';

function emitWithAck<T = any>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ack of "${event}"`)), 5000);
    socket.emit(event, payload, (ack: T) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

test('validateRedisUrl accepts valid redis:// and rediss:// URLs with trimming and masks credentials', () => {
  const plain = validateRedisUrl('  redis://localhost:6379  ');
  assert.equal(plain.valid, true);
  assert.equal(plain.normalizedUrl, 'redis://localhost:6379');
  assert.equal(plain.sanitizedTarget, 'redis://localhost:6379');
  assert.equal(plain.reason, null);

  const tls = validateRedisUrl(' rediss://default:superSecretToken123@fun-crab-42.upstash.io:6379 ');
  assert.equal(tls.valid, true);
  assert.equal(
    tls.normalizedUrl,
    'rediss://default:superSecretToken123@fun-crab-42.upstash.io:6379'
  );
  assert.equal(tls.sanitizedTarget, 'rediss://fun-crab-42.upstash.io:6379');
  assert.doesNotMatch(tls.sanitizedTarget || '', /superSecretToken123/);

  const sanitizedErr = sanitizeRedisErrorMessage(
    'connect ECONNREFUSED rediss://default:secretPass99@host.example.com:6379 token=abc123'
  );
  assert.doesNotMatch(sanitizedErr, /secretPass99/);
  assert.doesNotMatch(sanitizedErr, /abc123/);
  assert.match(sanitizedErr, /rediss:\/\/\*\*\*@host\.example\.com:6379/);
});

test('validateRedisUrl rejects malformed URLs and logs sanitized diagnostics without credentials', async () => {
  assert.equal(validateRedisUrl('').reason, 'missing');
  assert.equal(validateRedisUrl('   ').reason, 'missing');
  assert.equal(validateRedisUrl('"redis://localhost:6379"').reason, 'malformed_url');
  assert.equal(validateRedisUrl('http://localhost:6379').reason, 'unsupported_protocol');
  assert.equal(validateRedisUrl('redis://').reason, 'missing_hostname');
  assert.equal(validateRedisUrl('redis://').valid, false);
  assert.equal(validateRedisUrl('not a url').reason, 'malformed_url');

  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: any[]) => {
    warnings.push(args.map(String).join(' '));
  };

  try {
    await configureRedisForTesting('invalid://secretUser:mySecretToken456@broken host');
    assert.equal(getRedisClient(), null);
    const unsubscribe = subscribeRedisChannel('test:channel', () => {});
    assert.equal(typeof unsubscribe, 'function');
    unsubscribe();
    await publishRedisChannel('test:channel', { hello: 'world' });

    const diag = getRedisDiagnostics();
    assert.equal(diag.configured, true);
    assert.equal(diag.valid, false);
    assert.equal(diag.available, false);
    assert.equal(diag.sanitizedTarget, null);
    assert.equal(diag.reason, 'malformed_url');

    assert.equal(warnings.length >= 1, true);
    assert.doesNotMatch(warnings.join('\n'), /mySecretToken456/);
    assert.doesNotMatch(warnings.join('\n'), /secretUser/);
    assert.match(warnings.join('\n'), /Invalid REDIS_URL configuration/);
  } finally {
    console.warn = origWarn;
    await configureRedisForTesting(undefined);
  }
});

test('Socket.IO CHAT_JOIN, Redis unavailable fallback, reconnect, room isolation & failure handling', async () => {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  let socketA: Socket | null = null;
  let socketB: Socket | null = null;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  try {
    // Force an invalid REDIS_URL to reproduce staging failure condition and verify safe memory fallback
    await configureRedisForTesting('"rediss://:hiddenSecret@broken-redis"');
    assert.equal(getRedisClient(), null);

    const hostUser = await prisma.user.create({
      data: {
        email: `chat_host_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Chat Audit Host',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        isVerified: true
      }
    });
    createdUserIds.push(hostUser.id);

    const org = await prisma.organization.create({
      data: {
        name: `Chat Audit Org ${unique}`,
        slug: `chat-audit-org-${unique}`
      }
    });
    createdOrgId = org.id;

    const [tPublicA, tPublicB, tPrivate] = await Promise.all([
      prisma.tournament.create({
        data: {
          organizationId: org.id,
          createdById: hostUser.id,
          name: `Public Room A ${unique}`,
          slug: `pub-a-${unique}`,
          status: TournamentStatus.LIVE,
          isPublic: true,
          settings: { create: { initialPurse: BigInt(100000), minSquadLimit: 1, maxSquadLimit: 5 } }
        }
      }),
      prisma.tournament.create({
        data: {
          organizationId: org.id,
          createdById: hostUser.id,
          name: `Public Room B ${unique}`,
          slug: `pub-b-${unique}`,
          status: TournamentStatus.LIVE,
          isPublic: true,
          settings: { create: { initialPurse: BigInt(100000), minSquadLimit: 1, maxSquadLimit: 5 } }
        }
      }),
      prisma.tournament.create({
        data: {
          organizationId: org.id,
          createdById: hostUser.id,
          name: `Draft Private Room ${unique}`,
          slug: `priv-${unique}`,
          status: TournamentStatus.DRAFT,
          isPublic: false,
          settings: { create: { initialPurse: BigInt(100000), minSquadLimit: 1, maxSquadLimit: 5 } }
        }
      })
    ]);

    const app = createApp();
    httpServer = http.createServer(app);
    ioServer = setupSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address();
    assert(addr && typeof addr !== 'string');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Verify ReactionService fallback works seamlessly without crashing when Redis is invalid
    const reactionFallback = await ReactionService.getRoomState(tPublicA.id);
    assert.equal(reactionFallback.roomId, tPublicA.id);
    assert.equal(reactionFallback.isReactionsEnabled, true);

    socketA = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    socketB = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });

    await Promise.all([
      waitForEvent(socketA, 'connect'),
      waitForEvent(socketB, 'connect')
    ]);

    // 1. Failed chat:join cases return { ok: false, error } without leaving rooms joined
    const missingIdAck = await emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, { tournamentId: '' });
    assert.equal(missingIdAck.ok, false);
    assert.match(missingIdAck.error, /required/i);

    const notFoundAck = await emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, {
      tournamentId: '00000000-0000-0000-0000-000000000999'
    });
    assert.equal(notFoundAck.ok, false);
    assert.match(notFoundAck.error, /not found/i);

    const privateAck = await emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, {
      tournamentId: tPrivate.id
    });
    assert.equal(privateAck.ok, false);
    assert.match(privateAck.error, /private/i);
    const serverSocketA = ioServer.sockets.sockets.get(socketA.id!);
    assert.equal(serverSocketA?.rooms.has(SOCKET_ROOMS.tournamentChat(tPrivate.id)), false);

    // 2. Successful chat:join on public live tournament even while REDIS_URL is invalid
    const [joinJoinedEvent, joinAckA] = await Promise.all([
      waitForEvent(socketA, SOCKET_EVENTS.CHAT_JOINED, (p) => p.tournamentId === tPublicA.id),
      emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, { tournamentId: tPublicA.id })
    ]);
    assert.equal(joinAckA.ok, true);
    assert.equal(joinAckA.tournamentId, tPublicA.id);
    assert.equal(joinJoinedEvent.tournamentId, tPublicA.id);
    assert.equal(serverSocketA?.rooms.has(SOCKET_ROOMS.tournamentChat(tPublicA.id)), true);

    const joinAckB = await emitWithAck(socketB, SOCKET_EVENTS.CHAT_JOIN, {
      tournamentId: tPublicB.id
    });
    assert.equal(joinAckB.ok, true);
    assert.equal(joinAckB.tournamentId, tPublicB.id);

    // 3. Tournament room isolation & guest message delivery
    const guestA = await ChatService.createOrUpdateGuestSession({
      tournamentId: tPublicA.id,
      displayName: 'Spectator Alpha'
    });
    const guestIdentityA = await ChatService.resolveParticipantIdentity({
      tournamentId: tPublicA.id,
      guestToken: guestA.guestToken
    });

    const receivedB: any[] = [];
    socketB.on(SOCKET_EVENTS.CHAT_MESSAGE, (msg: any) => receivedB.push(msg));

    const msgPromiseA = waitForEvent(
      socketA,
      SOCKET_EVENTS.CHAT_MESSAGE,
      (m) => m.tournamentId === tPublicA.id && m.message === 'Hello Room A'
    );
    const savedA = await ChatService.sendUserMessage({
      tournamentId: tPublicA.id,
      identity: guestIdentityA,
      rawMessage: 'Hello Room A'
    });
    const deliveredA = await msgPromiseA;
    assert.equal(deliveredA.id, savedA.id);

    // Duplicate message within 15s blocked cleanly by server anti-spam guard
    await assert.rejects(
      () =>
        ChatService.sendUserMessage({
          tournamentId: tPublicA.id,
          identity: guestIdentityA,
          rawMessage: 'Hello Room A'
        }),
      /duplicate messages/i
    );

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedB.length, 0, 'Room B must never receive Room A chat messages');

    // 4. Reconnect re-joins cleanly without duplicating room membership
    const disconnectPromise = waitForEvent(socketA, 'disconnect');
    socketA.disconnect();
    await disconnectPromise;

    const reconnectPromise = waitForEvent(socketA, 'connect');
    socketA.connect();
    await reconnectPromise;

    const rejoinAck = await emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, {
      tournamentId: tPublicA.id
    });
    assert.equal(rejoinAck.ok, true);
    assert.equal(rejoinAck.messages.some((m: any) => m.id === savedA.id), true);

    const serverSocketAReconnected = ioServer.sockets.sockets.get(socketA.id!);
    assert.equal(serverSocketAReconnected?.rooms.has(SOCKET_ROOMS.tournamentChat(tPublicA.id)), true);

    // Switching socketA to Room B leaves Room A chat room cleanly
    const switchAckB = await emitWithAck(socketA, SOCKET_EVENTS.CHAT_JOIN, {
      tournamentId: tPublicB.id
    });
    assert.equal(switchAckB.ok, true);
    assert.equal(serverSocketAReconnected?.rooms.has(SOCKET_ROOMS.tournamentChat(tPublicA.id)), false);
    assert.equal(serverSocketAReconnected?.rooms.has(SOCKET_ROOMS.tournamentChat(tPublicB.id)), true);
  } finally {
    if (socketA) socketA.disconnect();
    if (socketB) socketB.disconnect();
    if (ioServer) ioServer.close();
    if (httpServer && httpServer.listening) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await prisma.user.delete({ where: { id: uid } }).catch(() => {});
    }
    await configureRedisForTesting(undefined);
    await closeRedisClients();
  }
});
