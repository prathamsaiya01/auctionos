import {
  ChatMessageItem,
  ChatRoomState,
  SOCKET_EVENTS
} from '@auctionos/shared';

export type ChatConnectionStatus = 'CONNECTING' | 'LIVE' | 'DISCONNECTED';

export interface ChatSocketLike {
  connected: boolean;
  connect?: () => any;
  emit: (event: string, ...args: any[]) => any;
  on: (event: string, listener: (...args: any[]) => void) => any;
  off: (event: string, listener: (...args: any[]) => void) => any;
}

export interface ChatRoomControllerCallbacks {
  onStatusChange: (status: ChatConnectionStatus, connectionError: string | null) => void;
  onJoined: (ackPayload: any) => void;
  onMessage: (msg: ChatMessageItem) => void;
  onMessageDeleted: (payload: { tournamentId: string; messageId: string }) => void;
  onChatCleared?: (payload: { tournamentId: string; deletedCount?: number; clearedAt?: string }) => void;
  onRoomStateUpdated: (nextState: ChatRoomState) => void;
  onRoomControlsUpdated: (ctrl: {
    tournamentId: string;
    isChatEnabled?: boolean;
    isReactionsEnabled?: boolean;
    slowModeSeconds?: number;
  }) => void;
  onChatError: (err: { message?: string; tournamentId?: string }) => void;
}

export interface ChatRoomControllerOptions {
  tournamentId: string;
  auctionId?: string | null;
  guestToken?: string;
  joinTimeoutMs?: number;
  retryDelaysMs?: number[];
}

export function formatChatStatusLabel(status: ChatConnectionStatus): 'Connecting' | 'Live' | 'Disconnected' {
  if (status === 'LIVE') return 'Live';
  if (status === 'DISCONNECTED') return 'Disconnected';
  return 'Connecting';
}

export function sanitizeJoinFailureMessage(rawError?: unknown): string {
  if (typeof rawError === 'string' && rawError.trim()) {
    const trimmed = rawError.trim();
    if (/invalid url/i.test(trimmed)) {
      return 'Live chat server configuration error while joining room. Please retry shortly.';
    }
    return trimmed;
  }
  return 'Unable to join live chat room.';
}

/**
 * Merges incoming messages cleanly without duplicate message IDs and enforces tournament room isolation.
 */
export function mergeUniqueChatMessages(
  prev: ChatMessageItem[],
  incoming: ChatMessageItem[],
  modeMerge: 'replace' | 'prepend' | 'append',
  tournamentId?: string
): ChatMessageItem[] {
  const map = new Map<string, ChatMessageItem>();
  const base =
    modeMerge === 'replace'
      ? incoming
      : modeMerge === 'prepend'
        ? [...incoming, ...prev]
        : [...prev, ...incoming];

  for (const item of base) {
    if (!item?.id) continue;
    if (tournamentId && item.tournamentId && item.tournamentId !== tournamentId) {
      continue;
    }
    map.set(item.id, item);
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

/**
 * Manages a single tournament chat room subscription safely:
 * - Never marks status LIVE until CHAT_JOIN ack returns { ok: true }.
 * - Cleans up every socket listener before attaching to avoid duplicate handlers.
 * - Handles join failures, timeouts, and reconnects with bounded retry backoff.
 */
export class ChatRoomConnectionController {
  private readonly socket: ChatSocketLike;
  private readonly tournamentId: string;
  private readonly auctionId?: string;
  private readonly guestToken?: string;
  private readonly joinTimeoutMs: number;
  private readonly retryDelaysMs: number[];
  private readonly callbacks: ChatRoomControllerCallbacks;

  private status: ChatConnectionStatus = 'CONNECTING';
  private connectionError: string | null = null;
  private hasJoinedRoom = false;
  private hasEmittedJoin = false;
  private joinSeq = 0;
  private retryAttempt = 0;
  private destroyed = false;

  private ackTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attachedHandlers: Array<[string, (...args: any[]) => void]> = [];

  constructor(
    socket: ChatSocketLike,
    options: ChatRoomControllerOptions,
    callbacks: ChatRoomControllerCallbacks
  ) {
    this.socket = socket;
    this.tournamentId = options.tournamentId;
    this.auctionId = options.auctionId || undefined;
    this.guestToken = options.guestToken || undefined;
    this.joinTimeoutMs = options.joinTimeoutMs ?? 8000;
    this.retryDelaysMs = options.retryDelaysMs ?? [2500, 5000, 10000];
    this.callbacks = callbacks;
  }

  getStatus(): ChatConnectionStatus {
    return this.status;
  }

  getConnectionError(): string | null {
    return this.connectionError;
  }

  canSendMessage(): boolean {
    return !this.destroyed && this.status === 'LIVE' && this.hasJoinedRoom;
  }

  private setStatus(status: ChatConnectionStatus, connectionError: string | null): void {
    this.status = status;
    this.connectionError = connectionError;
    if (!this.destroyed) {
      this.callbacks.onStatusChange(status, connectionError);
    }
  }

  private clearTimers(): void {
    if (this.ackTimer) {
      clearTimeout(this.ackTimer);
      this.ackTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private detachListeners(): void {
    for (const [event, handler] of this.attachedHandlers) {
      this.socket.off(event, handler);
    }
    this.attachedHandlers = [];
  }

  private scheduleRetry(): void {
    if (this.destroyed || this.retryTimer) return;
    if (this.retryAttempt >= this.retryDelaysMs.length) return;
    const delay = this.retryDelaysMs[this.retryAttempt];
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.destroyed) return;
      if (!this.socket.connected) {
        this.setStatus('CONNECTING', null);
        this.socket.connect?.();
        return;
      }
      this.joinRoom();
    }, delay);
  }

  attach(): void {
    if (this.destroyed) return;
    this.detachListeners();

    const onConnect = () => {
      if (this.destroyed) return;
      this.joinRoom();
    };

    const onDisconnect = (reason?: string) => {
      if (this.destroyed) return;
      this.clearTimers();
      this.hasJoinedRoom = false;
      this.joinSeq += 1;
      const errMsg =
        reason === 'io server disconnect'
          ? 'Disconnected by live chat server. Tap Retry to reconnect.'
          : 'Live chat connection lost. Reconnecting...';
      this.setStatus('DISCONNECTED', errMsg);
    };

    const onConnectError = (err?: { message?: string }) => {
      if (this.destroyed) return;
      this.clearTimers();
      this.hasJoinedRoom = false;
      this.joinSeq += 1;
      this.setStatus(
        'DISCONNECTED',
        err?.message ? `Unable to connect to live chat: ${err.message}` : 'Unable to reach live chat server.'
      );
    };

    const onReconnectAttempt = () => {
      if (this.destroyed) return;
      this.hasJoinedRoom = false;
      this.setStatus('CONNECTING', null);
    };

    const onMessage = (msg: ChatMessageItem) => {
      if (this.destroyed || !msg || msg.tournamentId !== this.tournamentId) return;
      this.callbacks.onMessage(msg);
    };

    const onMessageDeleted = (payload: { tournamentId: string; messageId: string }) => {
      if (this.destroyed || !payload || payload.tournamentId !== this.tournamentId) return;
      this.callbacks.onMessageDeleted(payload);
    };

    const onChatCleared = (payload: { tournamentId: string; deletedCount?: number; clearedAt?: string }) => {
      if (this.destroyed || !payload || payload.tournamentId !== this.tournamentId) return;
      this.callbacks.onChatCleared?.(payload);
    };

    const onRoomStateUpdated = (nextState: ChatRoomState) => {
      if (this.destroyed || !nextState || nextState.tournamentId !== this.tournamentId) return;
      this.callbacks.onRoomStateUpdated(nextState);
    };

    const onRoomControlsUpdated = (ctrl: {
      tournamentId: string;
      isChatEnabled?: boolean;
      isReactionsEnabled?: boolean;
      slowModeSeconds?: number;
    }) => {
      if (this.destroyed || !ctrl || ctrl.tournamentId !== this.tournamentId) return;
      this.callbacks.onRoomControlsUpdated(ctrl);
    };

    const onChatError = (err: { message?: string; tournamentId?: string }) => {
      if (this.destroyed) return;
      if (err?.tournamentId && err.tournamentId !== this.tournamentId) return;
      this.callbacks.onChatError(err || {});
    };

    const listeners: Array<[string, (...args: any[]) => void]> = [
      ['connect', onConnect],
      ['disconnect', onDisconnect],
      ['connect_error', onConnectError],
      ['reconnect_attempt', onReconnectAttempt],
      [SOCKET_EVENTS.CHAT_MESSAGE, onMessage],
      [SOCKET_EVENTS.CHAT_MESSAGE_DELETED, onMessageDeleted],
      [SOCKET_EVENTS.CHAT_CLEARED, onChatCleared],
      [SOCKET_EVENTS.CHAT_STATE_UPDATED, onRoomStateUpdated],
      [SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, onRoomControlsUpdated],
      [SOCKET_EVENTS.CHAT_ERROR, onChatError]
    ];

    for (const [event, handler] of listeners) {
      this.socket.on(event, handler);
      this.attachedHandlers.push([event, handler]);
    }

    if (this.socket.connected) {
      this.joinRoom();
    } else {
      this.hasJoinedRoom = false;
      this.setStatus('CONNECTING', null);
    }
  }

  joinRoom(): void {
    if (this.destroyed) return;
    this.clearTimers();
    this.hasJoinedRoom = false;

    if (!this.socket.connected) {
      this.setStatus('DISCONNECTED', 'Waiting for socket connection before joining chat.');
      return;
    }

    const currentSeq = ++this.joinSeq;
    this.hasEmittedJoin = true;
    // Stay strictly in CONNECTING until CHAT_JOIN ack explicitly confirms ok: true
    this.setStatus('CONNECTING', null);

    this.ackTimer = setTimeout(() => {
      this.ackTimer = null;
      if (this.destroyed || currentSeq !== this.joinSeq) return;
      this.hasJoinedRoom = false;
      this.setStatus('DISCONNECTED', 'Timed out waiting for chat room confirmation.');
      this.scheduleRetry();
    }, this.joinTimeoutMs);

    this.socket.emit(
      SOCKET_EVENTS.CHAT_JOIN,
      {
        tournamentId: this.tournamentId,
        auctionId: this.auctionId,
        guestToken: this.guestToken
      },
      (ack: any) => {
        if (this.ackTimer) {
          clearTimeout(this.ackTimer);
          this.ackTimer = null;
        }
        if (this.destroyed || currentSeq !== this.joinSeq) return;

        if (ack && ack.ok === true) {
          this.retryAttempt = 0;
          this.hasJoinedRoom = true;
          this.setStatus('LIVE', null);
          this.callbacks.onJoined(ack);
        } else {
          this.hasJoinedRoom = false;
          this.setStatus('DISCONNECTED', sanitizeJoinFailureMessage(ack?.error));
          this.scheduleRetry();
        }
      }
    );
  }

  retryNow(): void {
    if (this.destroyed) return;
    this.clearTimers();
    this.retryAttempt = 0;
    if (!this.socket.connected) {
      this.setStatus('CONNECTING', null);
      this.socket.connect?.();
      return;
    }
    this.joinRoom();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.joinSeq += 1;
    this.hasJoinedRoom = false;
    this.clearTimers();
    this.detachListeners();
    if (this.hasEmittedJoin && this.socket.connected) {
      this.socket.emit(SOCKET_EVENTS.CHAT_LEAVE, { tournamentId: this.tournamentId });
    }
  }
}
