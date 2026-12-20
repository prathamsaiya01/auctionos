'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MarqueeDraftSnapshotDto,
  SOCKET_EVENTS
} from '@auctionos/shared';
import { getSocket } from '@/lib/socket';

export interface UseMarqueeDraftSocketOptions {
  tournamentId?: string | null;
  categoryKey?: string | null;
  token?: string | null;
  teamId?: string | null;
  onSnapshot?: (snapshot: MarqueeDraftSnapshotDto) => void;
  onCeremonyStarted?: (payload: any) => void;
  onRevealCompleted?: (snapshot: MarqueeDraftSnapshotDto) => void;
  onAnyMutation?: () => void;
}

export function useMarqueeDraftSocket({
  tournamentId,
  categoryKey,
  token,
  teamId,
  onSnapshot,
  onCeremonyStarted,
  onRevealCompleted,
  onAnyMutation
}: UseMarqueeDraftSocketOptions) {
  const [connected, setConnected] = useState(false);

  const onSnapshotRef = useRef(onSnapshot);
  const onCeremonyRef = useRef(onCeremonyStarted);
  const onRevealRef = useRef(onRevealCompleted);
  const onMutationRef = useRef(onAnyMutation);

  onSnapshotRef.current = onSnapshot;
  onCeremonyRef.current = onCeremonyStarted;
  onRevealRef.current = onRevealCompleted;
  onMutationRef.current = onAnyMutation;

  useEffect(() => {
    if (!tournamentId || !categoryKey) return;

    const socket = getSocket(token || undefined, teamId || undefined);
    const normalizedCat = categoryKey.toUpperCase();

    const joinRoom = () => {
      socket.emit(SOCKET_EVENTS.MARQUEE_JOIN, {
        tournamentId,
        categoryKey: normalizedCat
      });
    };

    const handleConnect = () => {
      setConnected(true);
      joinRoom();
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleSnapshot = (snap: MarqueeDraftSnapshotDto) => {
      if (
        snap &&
        snap.tournamentId === tournamentId &&
        snap.categoryKey.toUpperCase() === normalizedCat
      ) {
        onSnapshotRef.current?.(snap);
      }
    };

    const handleCeremony = (payload: any) => {
      if (
        payload &&
        payload.tournamentId === tournamentId &&
        String(payload.categoryKey || '').toUpperCase() === normalizedCat
      ) {
        onCeremonyRef.current?.(payload);
      }
    };

    const handleReveal = (snap: MarqueeDraftSnapshotDto) => {
      if (
        snap &&
        snap.tournamentId === tournamentId &&
        snap.categoryKey.toUpperCase() === normalizedCat
      ) {
        onRevealRef.current?.(snap);
      }
      onMutationRef.current?.();
    };

    const handleMutation = () => {
      onMutationRef.current?.();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, handleSnapshot);
    socket.on(SOCKET_EVENTS.MARQUEE_CEREMONY_STARTED, handleCeremony);
    socket.on(SOCKET_EVENTS.MARQUEE_REVEAL_STARTED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED, handleReveal);
    socket.on(SOCKET_EVENTS.MARQUEE_DRAFT_FINALIZED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_CONFIG_LOCKED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_AUTO_FILLED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_ORDER_DRAWN, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_SELECTION_STARTED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_CARD_SELECTED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_PLAYER_ALLOCATED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, handleMutation);
    socket.on(SOCKET_EVENTS.MARQUEE_SELECTION_UNDONE, handleMutation);

    if (socket.connected) {
      setConnected(true);
      joinRoom();
    }

    return () => {
      socket.emit(SOCKET_EVENTS.MARQUEE_LEAVE, {
        tournamentId,
        categoryKey: normalizedCat
      });
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, handleSnapshot);
      socket.off(SOCKET_EVENTS.MARQUEE_CEREMONY_STARTED, handleCeremony);
      socket.off(SOCKET_EVENTS.MARQUEE_REVEAL_STARTED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED, handleReveal);
      socket.off(SOCKET_EVENTS.MARQUEE_DRAFT_FINALIZED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_CONFIG_LOCKED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_AUTO_FILLED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_ORDER_DRAWN, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_SELECTION_STARTED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_CARD_SELECTED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_TURN_ACTIVATED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_PLAYER_ALLOCATED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, handleMutation);
      socket.off(SOCKET_EVENTS.MARQUEE_SELECTION_UNDONE, handleMutation);
    };
  }, [tournamentId, categoryKey, token, teamId]);

  return { connected };
}
