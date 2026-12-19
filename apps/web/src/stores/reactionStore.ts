import { create } from 'zustand';
import {
  ReactionReceivedPayload,
  ReactionStatePayload,
  REACTION_MAP,
  SOCKET_EVENTS
} from '@auctionos/shared';
import { Socket } from 'socket.io-client';
import { getSocket } from '@/lib/socket';
import { playReactionSound } from '@/lib/audioEffects';

export interface ActiveFloatingReaction {
  id: string;
  eventId: string;
  roomId: string;
  reactionId: string;
  dialoguePhrase?: string | null;
  displayName: string;
  senderRole: string;
  senderSubLabel?: string | null;
  startXPercent: number;
  driftX: number;
  createdAt: number;
}

interface RoomReactionClientState {
  counts: Record<string, number>;
  leaderboard: ReactionStatePayload['leaderboard'];
  trending: ReactionStatePayload['trending'];
  totalReactions: number;
  activeReactorsCount: number;
  isReactionsEnabled: boolean;
}

const EMPTY_ROOM_STATE: RoomReactionClientState = {
  counts: {},
  leaderboard: [],
  trending: [],
  totalReactions: 0,
  activeReactorsCount: 0,
  isReactionsEnabled: true
};

// Track seen eventIds per client so optimistic local tap + server broadcast never double-animate
const seenEventIds = new Set<string>();
const MAX_ACTIVE_DESKTOP = 18;
const MAX_ACTIVE_MOBILE = 9;

// Singleton Socket.IO listener binding per active socket + ref-counting per room
let boundSocket: Socket | null = null;
let boundHandlers: {
  received: (payload: ReactionReceivedPayload) => void;
  state: (state: ReactionStatePayload) => void;
  controls: (ctrl: { tournamentId: string; isReactionsEnabled?: boolean }) => void;
  error: (err: { roomId?: string; message?: string }) => void;
} | null = null;

interface ReactionStoreState {
  rooms: Record<string, RoomReactionClientState>;
  floating: ActiveFloatingReaction[];
  soundEnabled: boolean;
  lastError: string | null;
  setSoundEnabled: (enabled: boolean) => void;
  clearError: () => void;
  attachSocketListeners: (token?: string) => void;
  applyServerState: (state: ReactionStatePayload) => void;
  handleIncomingReaction: (payload: ReactionReceivedPayload) => void;
  spawnFloating: (item: Omit<ActiveFloatingReaction, 'id' | 'startXPercent' | 'driftX' | 'createdAt'>) => void;
  removeFloating: (id: string) => void;
  sendReaction: (params: {
    roomId: string;
    auctionId?: string | null;
    reactionId: string;
    dialogueId?: string;
    dialoguePhrase?: string;
    displayName: string;
    senderRole: string;
    senderSubLabel?: string | null;
    guestToken?: string;
    authToken?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const useReactionStore = create<ReactionStoreState>((set, get) => ({
  rooms: {},
  floating: [],
  soundEnabled: false,
  lastError: null,

  setSoundEnabled: (enabled) => set({ soundEnabled: enabled }),
  clearError: () => set({ lastError: null }),

  applyServerState: (roomState) => {
    if (!roomState?.roomId) return;
    set((prev) => ({
      rooms: {
        ...prev.rooms,
        [roomState.roomId]: {
          counts: roomState.counts || {},
          leaderboard: roomState.leaderboard || [],
          trending: roomState.trending || [],
          totalReactions: roomState.totalReactions || 0,
          activeReactorsCount: roomState.activeReactorsCount || 0,
          isReactionsEnabled:
            typeof roomState.isReactionsEnabled === 'boolean'
              ? roomState.isReactionsEnabled
              : (prev.rooms[roomState.roomId]?.isReactionsEnabled ?? true)
        }
      },
      floating:
        roomState.isReactionsEnabled === false
          ? prev.floating.filter((f) => f.roomId !== roomState.roomId)
          : prev.floating
    }));
  },

  spawnFloating: (item) => {
    if (seenEventIds.has(item.eventId)) return;
    seenEventIds.add(item.eventId);
    if (seenEventIds.size > 400) {
      const first = seenEventIds.values().next().value;
      if (first) seenEventIds.delete(first);
    }

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    const cap = isMobile ? MAX_ACTIVE_MOBILE : MAX_ACTIVE_DESKTOP;
    const startXPercent = 8 + Math.random() * 80;
    const driftX = (Math.random() - 0.5) * 44;

    const entry: ActiveFloatingReaction = {
      ...item,
      id: `${item.eventId}_${Math.random().toString(36).slice(2, 6)}`,
      startXPercent,
      driftX,
      createdAt: Date.now()
    };

    const def = REACTION_MAP[item.reactionId];
    if (get().soundEnabled && def?.soundCue) {
      playReactionSound(def.soundCue, true);
    }

    set((prev) => {
      const next = [...prev.floating, entry];
      return {
        floating: next.length > cap ? next.slice(next.length - cap) : next
      };
    });
  },

  removeFloating: (id) => {
    set((prev) => ({
      floating: prev.floating.filter((f) => f.id !== id)
    }));
  },

  handleIncomingReaction: (payload) => {
    if (!payload?.roomId || !payload?.reactionId) return;
    if (payload.state) {
      get().applyServerState(payload.state);
    }
    get().spawnFloating({
      eventId: payload.eventId,
      roomId: payload.roomId,
      reactionId: payload.reactionId,
      dialoguePhrase: payload.dialoguePhrase || null,
      displayName: payload.displayName,
      senderRole: payload.senderRole,
      senderSubLabel: payload.senderSubLabel || null
    });
  },

  attachSocketListeners: (token?: string) => {
    const socket = getSocket(token);
    if (boundSocket === socket && boundHandlers) return;

    if (boundSocket && boundHandlers) {
      boundSocket.off(SOCKET_EVENTS.REACTION_RECEIVED, boundHandlers.received);
      boundSocket.off(SOCKET_EVENTS.REACTION_STATE, boundHandlers.state);
      boundSocket.off(SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, boundHandlers.controls);
      boundSocket.off(SOCKET_EVENTS.REACTION_ERROR, boundHandlers.error);
    }

    const received = (payload: ReactionReceivedPayload) => {
      const room = get().rooms[payload?.roomId];
      if (room && room.isReactionsEnabled === false) return;
      get().handleIncomingReaction(payload);
    };
    const state = (roomState: ReactionStatePayload) => {
      get().applyServerState(roomState);
    };
    const controls = (ctrl: { tournamentId: string; isReactionsEnabled?: boolean }) => {
      if (!ctrl?.tournamentId || typeof ctrl.isReactionsEnabled !== 'boolean') return;
      set((prev) => ({
        rooms: {
          ...prev.rooms,
          [ctrl.tournamentId]: {
            ...(prev.rooms[ctrl.tournamentId] || EMPTY_ROOM_STATE),
            isReactionsEnabled: ctrl.isReactionsEnabled!
          }
        },
        floating:
          ctrl.isReactionsEnabled === false
            ? prev.floating.filter((f) => f.roomId !== ctrl.tournamentId)
            : prev.floating
      }));
    };
    const error = (err: { roomId?: string; message?: string }) => {
      if (err?.message) {
        set({ lastError: err.message });
      }
    };

    boundSocket = socket;
    boundHandlers = { received, state, controls, error };

    socket.on(SOCKET_EVENTS.REACTION_RECEIVED, received);
    socket.on(SOCKET_EVENTS.REACTION_STATE, state);
    socket.on(SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, controls);
    socket.on(SOCKET_EVENTS.REACTION_ERROR, error);
  },

  sendReaction: async ({
    roomId,
    auctionId,
    reactionId,
    dialogueId,
    dialoguePhrase,
    displayName,
    senderRole,
    senderSubLabel,
    guestToken,
    authToken
  }) => {
    const currentRoom = get().rooms[roomId];
    if (currentRoom && currentRoom.isReactionsEnabled === false) {
      const msg = 'Reactions are currently disabled.';
      set({ lastError: msg });
      return { ok: false, error: msg };
    }

    const eventId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `rxn_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    // 1. Immediately play local animation (marked with eventId so echo never duplicates!)
    get().spawnFloating({
      eventId,
      roomId,
      reactionId,
      dialoguePhrase: dialoguePhrase || null,
      displayName,
      senderRole,
      senderSubLabel: senderSubLabel || null
    });

    get().attachSocketListeners(authToken);
    const socket = getSocket(authToken);

    if (!socket.connected) {
      return { ok: false, error: 'Connecting to live server...' };
    }

    return new Promise((resolve) => {
      socket.emit(
        SOCKET_EVENTS.REACTION_SEND,
        {
          roomId,
          tournamentId: roomId,
          auctionId: auctionId || undefined,
          reactionId,
          dialogueId,
          eventId,
          guestToken
        },
        (ack: any) => {
          if (ack?.ok) {
            if (ack.reaction?.state) {
              get().applyServerState(ack.reaction.state);
            }
            set({ lastError: null });
            resolve({ ok: true });
          } else {
            const errMsg = ack?.error || 'Unable to send reaction.';
            set({ lastError: errMsg });
            resolve({ ok: false, error: errMsg });
          }
        }
      );
    });
  }
}));

export function getRoomReactionState(
  rooms: Record<string, RoomReactionClientState>,
  roomId?: string | null
): RoomReactionClientState {
  if (!roomId) return EMPTY_ROOM_STATE;
  return rooms[roomId] || EMPTY_ROOM_STATE;
}
