import test from 'node:test';
import assert from 'node:assert/strict';
import { SOCKET_EVENTS, type ChatMessageItem } from '@auctionos/shared';
import {
  ChatRoomConnectionController,
  formatChatStatusLabel,
  mergeUniqueChatMessages,
  sanitizeJoinFailureMessage,
  type ChatConnectionStatus,
  type ChatSocketLike
} from '../components/chat/chatConnection';

class MockChatSocket implements ChatSocketLike {
  connected = false;
  connectCalls = 0;
  emitted: Array<{ event: string; payload: any; ack?: (res: any) => void }> = [];
  private listeners = new Map<string, Set<(...args: any[]) => void>>();

  connect() {
    this.connectCalls += 1;
    this.connected = true;
    this.trigger('connect');
  }

  disconnect(reason = 'transport close') {
    this.connected = false;
    this.trigger('disconnect', reason);
  }

  emit(event: string, payload: any, ack?: (res: any) => void) {
    this.emitted.push({ event, payload, ack });
  }

  on(event: string, listener: (...args: any[]) => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
  }

  off(event: string, listener: (...args: any[]) => void) {
    this.listeners.get(event)?.delete(listener);
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  trigger(event: string, ...args: any[]) {
    for (const fn of Array.from(this.listeners.get(event) || [])) {
      fn(...args);
    }
  }
}

function makeMsg(id: string, tournamentId: string, createdAt: string, text = 'hi'): ChatMessageItem {
  return {
    id,
    tournamentId,
    auctionId: null,
    senderType: 'USER_MESSAGE',
    senderRole: 'AUDIENCE',
    senderUserId: null,
    guestSessionId: 'g1',
    senderName: 'Viewer',
    senderSubLabel: 'Audience',
    message: text,
    eventType: null,
    eventKey: null,
    metadata: null,
    isPinned: false,
    isDeleted: false,
    createdAt
  };
}

test('ChatRoomConnectionController sets LIVE only when chat:join ack returns ok: true and blocks sending on failure', () => {
  const socket = new MockChatSocket();
  socket.connected = true;

  const transitions: Array<{ status: ChatConnectionStatus; error: string | null }> = [];
  const joinedPayloads: any[] = [];

  const controller = new ChatRoomConnectionController(
    socket,
    { tournamentId: 't-women', joinTimeoutMs: 5000, retryDelaysMs: [5000] },
    {
      onStatusChange: (status, connectionError) => transitions.push({ status, error: connectionError }),
      onJoined: (payload) => joinedPayloads.push(payload),
      onMessage: () => {},
      onMessageDeleted: () => {},
      onRoomStateUpdated: () => {},
      onRoomControlsUpdated: () => {},
      onChatError: () => {}
    }
  );

  controller.attach();

  // Immediately after emitting chat:join, status MUST still be CONNECTING and send MUST be blocked
  assert.equal(controller.getStatus(), 'CONNECTING');
  assert.equal(formatChatStatusLabel(controller.getStatus()), 'Connecting');
  assert.equal(controller.canSendMessage(), false);
  assert.equal(socket.emitted.length, 1);
  assert.equal(socket.emitted[0].event, SOCKET_EVENTS.CHAT_JOIN);

  // Server rejects join with { ok: false, error: 'Invalid URL' } -> DISCONNECTED + clear error
  socket.emitted[0].ack?.({ ok: false, error: 'Invalid URL' });
  assert.equal(controller.getStatus(), 'DISCONNECTED');
  assert.equal(formatChatStatusLabel(controller.getStatus()), 'Disconnected');
  assert.equal(controller.canSendMessage(), false);
  assert.match(controller.getConnectionError() || '', /configuration error/i);
  assert.equal(joinedPayloads.length, 0);

  // Explicit retry stays CONNECTING until ack succeeds with ok: true
  controller.retryNow();
  assert.equal(controller.getStatus(), 'CONNECTING');
  assert.equal(controller.canSendMessage(), false);
  assert.equal(socket.emitted.length, 2);

  socket.emitted[1].ack?.({ ok: true, tournamentId: 't-women', messages: [], hasMore: false });
  assert.equal(controller.getStatus(), 'LIVE');
  assert.equal(formatChatStatusLabel(controller.getStatus()), 'Live');
  assert.equal(controller.getConnectionError(), null);
  assert.equal(controller.canSendMessage(), true);
  assert.equal(joinedPayloads.length, 1);
  assert.equal(transitions[transitions.length - 1].status, 'LIVE');

  controller.destroy();
  assert.equal(socket.listenerCount(SOCKET_EVENTS.CHAT_MESSAGE), 0);
  assert.equal(socket.listenerCount('connect'), 0);
});

test('ChatRoomConnectionController handles disconnect, reconnect without duplicate listeners, and timeout failure', async () => {
  const socket = new MockChatSocket();
  socket.connected = true;
  const receivedMessages: ChatMessageItem[] = [];

  const controller = new ChatRoomConnectionController(
    socket,
    { tournamentId: 't-men', joinTimeoutMs: 40, retryDelaysMs: [] },
    {
      onStatusChange: () => {},
      onJoined: () => {},
      onMessage: (msg) => receivedMessages.push(msg),
      onMessageDeleted: () => {},
      onRoomStateUpdated: () => {},
      onRoomControlsUpdated: () => {},
      onChatError: () => {}
    }
  );

  // Double attach never registers duplicate listeners
  controller.attach();
  controller.attach();
  assert.equal(socket.listenerCount(SOCKET_EVENTS.CHAT_MESSAGE), 1);
  assert.equal(socket.listenerCount('connect'), 1);

  // Confirm initial join
  const lastEmit = socket.emitted[socket.emitted.length - 1];
  lastEmit.ack?.({ ok: true, tournamentId: 't-men' });
  assert.equal(controller.getStatus(), 'LIVE');

  // Drop connection -> DISCONNECTED + send blocked -> reconnect_attempt -> CONNECTING -> connect -> awaits ack -> LIVE
  socket.disconnect('transport close');
  assert.equal(controller.getStatus(), 'DISCONNECTED');
  assert.equal(controller.canSendMessage(), false);

  socket.trigger('reconnect_attempt');
  assert.equal(controller.getStatus(), 'CONNECTING');
  assert.equal(controller.canSendMessage(), false);

  socket.connect();
  assert.equal(controller.getStatus(), 'CONNECTING');
  socket.emitted[socket.emitted.length - 1].ack?.({ ok: true, tournamentId: 't-men' });
  assert.equal(controller.getStatus(), 'LIVE');
  assert.equal(controller.canSendMessage(), true);

  // Listener receives matching tournament message once and ignores other tournaments
  socket.trigger(SOCKET_EVENTS.CHAT_MESSAGE, makeMsg('m1', 't-men', '2026-12-14T10:00:00Z'));
  socket.trigger(SOCKET_EVENTS.CHAT_MESSAGE, makeMsg('m2', 't-women', '2026-12-14T10:00:01Z'));
  assert.equal(receivedMessages.length, 1);
  assert.equal(receivedMessages[0].id, 'm1');

  // Timeout when server never responds to retry
  controller.retryNow();
  assert.equal(controller.getStatus(), 'CONNECTING');
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(controller.getStatus(), 'DISCONNECTED');
  assert.equal(controller.canSendMessage(), false);
  assert.match(controller.getConnectionError() || '', /timed out/i);

  controller.destroy();
  assert.equal(
    socket.emitted.some((e) => e.event === SOCKET_EVENTS.CHAT_LEAVE && e.payload.tournamentId === 't-men'),
    true
  );
});

test('mergeUniqueChatMessages prevents duplicate message IDs and enforces tournament isolation', () => {
  const m1 = makeMsg('msg-1', 't-1', '2026-12-14T10:00:00.000Z', 'First');
  const m2 = makeMsg('msg-2', 't-1', '2026-12-14T10:01:00.000Z', 'Second');
  const foreign = makeMsg('msg-3', 't-2', '2026-12-14T10:02:00.000Z', 'Foreign');

  const merged = mergeUniqueChatMessages([m1], [m1, m2, foreign], 'append', 't-1');
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((m) => m.id),
    ['msg-1', 'msg-2']
  );

  assert.equal(sanitizeJoinFailureMessage('Tournament not found.'), 'Tournament not found.');
  assert.match(sanitizeJoinFailureMessage(undefined), /Unable to join/);
});
