import { create } from 'zustand';
import { Socket } from 'socket.io-client';
import { AuctionSnapshot, SOCKET_EVENTS, TeamPurseSnapshot } from '@auctionos/shared';
import { getSocket } from '../lib/socket';

export type ConnectionState = 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED' | 'SYNCING';

interface AuctionState {
  snapshot: AuctionSnapshot | null;
  connectionState: ConnectionState;
  selectedTeamId: string | null;
  activeCountdown: number;
  setSnapshot: (snapshot: AuctionSnapshot) => void;
  setSelectedTeamId: (teamId: string | null) => void;
  setConnectionState: (state: ConnectionState) => void;
  initSocket: (auctionId: string, token?: string, teamId?: string) => void;
}

let attachedSocket: Socket | null = null;
let currentJoinedAuctionId: string | null = null;
let attachedHandlers: {
  connect: () => void;
  disconnect: () => void;
  reconnect_attempt: () => void;
  snapshot: (newSnapshot: AuctionSnapshot) => void;
  purseUpdated: (payload: { auctionId: string; teamId: string; purse: TeamPurseSnapshot }) => void;
} | null = null;

export const useAuctionStore = create<AuctionState>((set, get) => ({
  snapshot: null,
  connectionState: 'DISCONNECTED',
  selectedTeamId: null,
  activeCountdown: 30,

  setSnapshot: (snapshot) => set({ snapshot }),
  setSelectedTeamId: (teamId) => set({ selectedTeamId: teamId }),
  setConnectionState: (connectionState) => set({ connectionState }),

  initSocket: (auctionId: string, token?: string, teamId?: string) => {
    const socket = getSocket(token, teamId);

    // Explicitly leave any previously viewed auction room and clear stale state on category switch
    if (currentJoinedAuctionId && currentJoinedAuctionId !== auctionId) {
      socket.emit(SOCKET_EVENTS.AUCTION_LEAVE, {
        auctionId: currentJoinedAuctionId,
        tournamentId: get().snapshot?.tournamentId
      });
    }
    if (get().snapshot && get().snapshot?.auctionId !== auctionId) {
      set({ snapshot: null });
    }
    currentJoinedAuctionId = auctionId;

    // Detach previous listeners so route navigations never stack duplicate handlers
    if (attachedSocket && attachedHandlers) {
      attachedSocket.off('connect', attachedHandlers.connect);
      attachedSocket.off('disconnect', attachedHandlers.disconnect);
      attachedSocket.off('reconnect_attempt', attachedHandlers.reconnect_attempt);
      attachedSocket.off(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, attachedHandlers.snapshot);
      attachedSocket.off(SOCKET_EVENTS.PURSE_UPDATED, attachedHandlers.purseUpdated);
    }

    const onConnect = () => {
      set({ connectionState: 'CONNECTED' });
      socket.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId, teamId });
    };

    const onDisconnect = () => {
      set({ connectionState: 'DISCONNECTED' });
    };

    const onReconnectAttempt = () => {
      set({ connectionState: 'RECONNECTING' });
    };

    const onSnapshot = (newSnapshot: AuctionSnapshot) => {
      if (!newSnapshot || newSnapshot.auctionId !== auctionId) return;
      const current = get().snapshot;
      if (
        current &&
        current.auctionId === newSnapshot.auctionId &&
        typeof current.version === 'number' &&
        typeof newSnapshot.version === 'number' &&
        newSnapshot.version < current.version
      ) {
        return;
      }
      set({ snapshot: newSnapshot, connectionState: 'CONNECTED' });
      if (newSnapshot.tournamentId && newSnapshot.roomControls) {
        import('./reactionStore').then(({ useReactionStore }) => {
          const cur = useReactionStore.getState().rooms[newSnapshot.tournamentId!];
          useReactionStore.getState().applyServerState({
            roomId: newSnapshot.tournamentId!,
            counts: cur?.counts || {},
            leaderboard: cur?.leaderboard || [],
            trending: cur?.trending || [],
            totalReactions: cur?.totalReactions || 0,
            activeReactorsCount: cur?.activeReactorsCount || 0,
            isReactionsEnabled: newSnapshot.roomControls!.isReactionsEnabled
          });
        });
      }
    };

    const onPurseUpdated = (payload: {
      auctionId: string;
      teamId: string;
      purse: TeamPurseSnapshot;
    }) => {
      if (!payload || payload.auctionId !== auctionId || !payload.purse) return;
      const current = get().snapshot;
      if (!current || current.auctionId !== auctionId) return;
      const updatedTeams = (current.teams || []).map((t) =>
        t.teamId === payload.teamId ? payload.purse : t
      );
      set({ snapshot: { ...current, teams: updatedTeams } });
    };

    attachedSocket = socket;
    attachedHandlers = {
      connect: onConnect,
      disconnect: onDisconnect,
      reconnect_attempt: onReconnectAttempt,
      snapshot: onSnapshot,
      purseUpdated: onPurseUpdated
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, onSnapshot);
    socket.on(SOCKET_EVENTS.PURSE_UPDATED, onPurseUpdated);

    if (socket.connected) {
      set({ connectionState: 'CONNECTED' });
      socket.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId, teamId });
    } else {
      set({ connectionState: 'SYNCING' });
    }
  }
}));
