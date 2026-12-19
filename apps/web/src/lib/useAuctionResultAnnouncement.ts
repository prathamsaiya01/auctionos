'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AuctionSnapshot,
  PlayerSoldEventPayload,
  PlayerUnsoldEventPayload,
  SOCKET_EVENTS,
  resolveFranchiseLogoUrl
} from '@auctionos/shared';
import { getSocket } from './socket';
import type { SoldCelebrationData } from '@/components/ui/SoldCelebrationOverlay';

export interface UseAuctionResultAnnouncementOptions {
  auctionId?: string | null;
  snapshot?: AuctionSnapshot | null;
  token?: string | null;
  teamId?: string | null;
  autoDismissMs?: number | null;
  triggerConfettiOnSold?: boolean;
}

export const DEFAULT_ANNOUNCEMENT_DURATION_MS = 6500;

function fireBroadcastConfetti() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  confetti({
    particleCount: 110,
    spread: 82,
    origin: { y: 0.54 },
    colors: ['#B51E22', '#D99A27', '#F0C56C', '#075C4C', '#FFF0CB']
  });
}

/**
 * Shared real-time announcement hook for SOLD and UNSOLD player outcomes
 * across Admin, Franchise Owner, Spectator Display, and Public Hub.
 *
 * Guarantees:
 * - Same backend Socket.IO events (`player:sold`, `player:unsold`) across all roles
 * - Snapshot fallback for both `recentSoldLots` and `unsoldLots` if a socket frame arrives late
 * - Strictly scoped to `auctionId` (never leaks across tournaments/categories)
 * - Zero duplicate popups (REST + Socket.IO + snapshot fallback deduplicated)
 * - Zero stale replay on initial page load or Socket.IO reconnect
 * - Consistent 6.5s display window never prematurely dismissed by background refreshes
 */
export function useAuctionResultAnnouncement({
  auctionId,
  snapshot,
  token,
  teamId,
  autoDismissMs = DEFAULT_ANNOUNCEMENT_DURATION_MS,
  triggerConfettiOnSold = false
}: UseAuctionResultAnnouncementOptions) {
  const [announcement, setAnnouncement] = useState<SoldCelebrationData | null>(null);

  const hydratedBaselineRef = useRef<boolean>(false);
  const pendingReconnectSyncRef = useRef<boolean>(false);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const knownUnsoldLotIdsRef = useRef<Set<string>>(new Set());
  const socketHandledUnsoldLotsRef = useRef<Set<string>>(new Set());
  const snapshotRef = useRef<AuctionSnapshot | null | undefined>(snapshot);
  snapshotRef.current = snapshot;

  const dismiss = useCallback(() => {
    setAnnouncement(null);
  }, []);

  const triggerLocalAnnouncement = useCallback(
    (item: SoldCelebrationData) => {
      const key =
        item.outcome === 'UNSOLD'
          ? `unsold:${item.eventId || item.lotId}`
          : `sold:${item.purchaseId || item.lotId}`;
      if (seenKeysRef.current.has(key)) return;
      seenKeysRef.current.add(key);
      if (item.outcome === 'UNSOLD' && item.lotId) {
        knownUnsoldLotIdsRef.current.add(item.lotId);
        socketHandledUnsoldLotsRef.current.add(item.lotId);
      }
      if (item.outcome !== 'UNSOLD' && triggerConfettiOnSold) {
        fireBroadcastConfetti();
      }
      setAnnouncement(item);
    },
    [triggerConfettiOnSold]
  );

  // Reset deduplication baseline when switching auctions
  useEffect(() => {
    hydratedBaselineRef.current = false;
    pendingReconnectSyncRef.current = false;
    seenKeysRef.current.clear();
    knownUnsoldLotIdsRef.current.clear();
    socketHandledUnsoldLotsRef.current.clear();
    setAnnouncement(null);
  }, [auctionId]);

  // Listen directly to authoritative Socket.IO SOLD / UNSOLD / RESET events
  useEffect(() => {
    if (!auctionId) return;
    const socket = getSocket(token || undefined, teamId || undefined);

    const handleDisconnect = () => {
      pendingReconnectSyncRef.current = true;
    };

    const handleAuctionReset = (payload: any) => {
      if (payload?.auctionId && payload.auctionId !== auctionId) return;
      hydratedBaselineRef.current = false;
      pendingReconnectSyncRef.current = false;
      seenKeysRef.current.clear();
      knownUnsoldLotIdsRef.current.clear();
      socketHandledUnsoldLotsRef.current.clear();
      setAnnouncement(null);
    };

    const handlePlayerSold = (payload: PlayerSoldEventPayload) => {
      if (!payload || payload.auctionId !== auctionId) return;
      const saleId = payload.purchaseId || payload.lotId;
      const dedupeKey = `sold:${saleId}`;
      if (seenKeysRef.current.has(dedupeKey)) return;
      seenKeysRef.current.add(dedupeKey);

      const snap = snapshotRef.current;
      const matchedTeam = snap?.teams?.find(
        (t) => t.teamId === (payload.winningTeamId || payload.teamId) || t.name === payload.teamName
      );
      const teamId = payload.winningTeamId || payload.teamId || matchedTeam?.teamId || '';
      const rawLogo =
        payload.winningTeamLogoUrl || payload.teamLogo || matchedTeam?.logoUrl || null;

      if (triggerConfettiOnSold) {
        fireBroadcastConfetti();
      }

      setAnnouncement({
        outcome: 'SOLD',
        eventId: payload.eventId || saleId,
        purchaseId: saleId,
        lotId: payload.lotId,
        playerId: payload.playerId,
        lotNumber: payload.lotNumber ?? null,
        playerName: payload.playerName,
        playerRole: payload.playerRole ?? null,
        playerCategory: payload.playerCategory ?? null,
        playerPhotoUrl: payload.playerPhotoUrl ?? null,
        finalPrice: Number(payload.soldPrice || 0),
        winningTeamId: teamId,
        winningTeamName: payload.teamName || matchedTeam?.name || 'Franchise',
        winningTeamAbbr: payload.winningTeamAbbr || matchedTeam?.abbreviation || 'FRN',
        winningTeamColor: payload.winningTeamColor || matchedTeam?.color || null,
        winningTeamLogoUrl: resolveFranchiseLogoUrl(rawLogo, teamId),
        soldAt: payload.soldAt
      });
    };

    const handlePlayerUnsold = (payload: PlayerUnsoldEventPayload) => {
      if (!payload || payload.auctionId !== auctionId) return;
      const dedupeKey = `unsold:${payload.eventId || `${payload.lotId}_v${payload.version || 0}`}`;
      if (seenKeysRef.current.has(dedupeKey)) return;
      seenKeysRef.current.add(dedupeKey);
      if (payload.lotId) {
        knownUnsoldLotIdsRef.current.add(payload.lotId);
        socketHandledUnsoldLotsRef.current.add(payload.lotId);
      }

      setAnnouncement({
        outcome: 'UNSOLD',
        eventId: payload.eventId,
        purchaseId: payload.eventId || payload.lotId,
        lotId: payload.lotId,
        playerId: payload.playerId || undefined,
        lotNumber: payload.lotNumber ?? null,
        playerName: payload.playerName,
        playerRole: payload.playerRole ?? null,
        playerCategory: payload.playerCategory ?? null,
        playerPhotoUrl: payload.playerPhotoUrl ?? null,
        finalPrice: Number(payload.basePrice || 0),
        basePrice: Number(payload.basePrice || 0),
        winningTeamId: '',
        winningTeamName: 'UNSOLD',
        winningTeamAbbr: 'UNSOLD',
        winningTeamColor: null,
        winningTeamLogoUrl: null,
        soldAt: payload.unsoldAt
      });
    };

    socket.on('disconnect', handleDisconnect);
    socket.on(SOCKET_EVENTS.AUCTION_RESET, handleAuctionReset);
    socket.on(SOCKET_EVENTS.PLAYER_SOLD, handlePlayerSold);
    socket.on(SOCKET_EVENTS.PLAYER_UNSOLD, handlePlayerUnsold);

    return () => {
      socket.off('disconnect', handleDisconnect);
      socket.off(SOCKET_EVENTS.AUCTION_RESET, handleAuctionReset);
      socket.off(SOCKET_EVENTS.PLAYER_SOLD, handlePlayerSold);
      socket.off(SOCKET_EVENTS.PLAYER_UNSOLD, handlePlayerUnsold);
    };
  }, [auctionId, token, teamId, triggerConfettiOnSold]);

  // Snapshot hydration + reversal cleanup + missed-event incremental sync for both SOLD and UNSOLD
  useEffect(() => {
    if (!snapshot || !auctionId || snapshot.auctionId !== auctionId) return;
    const soldList = snapshot.recentSoldLots || [];
    const unsoldList = snapshot.unsoldLots || [];
    const currentUnsoldIds = new Set(unsoldList.map((u) => u.lotId));

    if (!hydratedBaselineRef.current || pendingReconnectSyncRef.current) {
      for (const s of soldList) {
        seenKeysRef.current.add(`sold:${s.purchaseId || s.lotId}`);
      }
      knownUnsoldLotIdsRef.current = new Set(currentUnsoldIds);
      hydratedBaselineRef.current = true;
      pendingReconnectSyncRef.current = false;
      return;
    }

    // Remove lots that exited unsoldLots (e.g., returned to active unsold round) so future outcomes still trigger cleanly
    for (const prevId of Array.from(knownUnsoldLotIdsRef.current)) {
      if (!currentUnsoldIds.has(prevId)) {
        knownUnsoldLotIdsRef.current.delete(prevId);
        socketHandledUnsoldLotsRef.current.delete(prevId);
      }
    }

    // Dismiss active SOLD announcement immediately ONLY if Host reversed/undid that purchase
    if (
      announcement &&
      announcement.outcome !== 'UNSOLD' &&
      !soldList.some((s) => (s.purchaseId || s.lotId) === announcement.purchaseId)
    ) {
      setAnnouncement(null);
      return;
    }

    // Incremental live SOLD fallback
    const latestSold = soldList[0];
    if (latestSold) {
      const saleId = latestSold.purchaseId || latestSold.lotId;
      const dedupeKey = `sold:${saleId}`;
      if (!seenKeysRef.current.has(dedupeKey)) {
        seenKeysRef.current.add(dedupeKey);
        const winningTeam = snapshot.teams?.find(
          (t) => t.teamId === latestSold.teamId || t.name === latestSold.teamName
        );
        const rawLogo = latestSold.teamLogo || winningTeam?.logoUrl || null;

        if (triggerConfettiOnSold) {
          fireBroadcastConfetti();
        }

        setAnnouncement({
          outcome: 'SOLD',
          eventId: saleId,
          purchaseId: saleId,
          lotId: latestSold.lotId,
          playerId: latestSold.playerId,
          lotNumber: latestSold.lotNumber ?? null,
          playerName: latestSold.playerName,
          playerRole: latestSold.playerRole,
          playerPhotoUrl: latestSold.playerPhoto || null,
          finalPrice: Number(latestSold.soldPrice || 0),
          winningTeamId: latestSold.teamId,
          winningTeamName: latestSold.teamName,
          winningTeamAbbr: latestSold.teamAbbr || winningTeam?.abbreviation || 'FRN',
          winningTeamColor: latestSold.teamColor || winningTeam?.color || null,
          winningTeamLogoUrl: resolveFranchiseLogoUrl(rawLogo, latestSold.teamId),
          soldAt: latestSold.soldAt
        });
        return;
      }
    }

    // Incremental live UNSOLD fallback (fires only for new live unsold lots not already handled via Socket PLAYER_UNSOLD)
    const newlyUnsold = unsoldList.find(
      (u) => !knownUnsoldLotIdsRef.current.has(u.lotId)
    );
    if (newlyUnsold) {
      knownUnsoldLotIdsRef.current.add(newlyUnsold.lotId);
      if (!socketHandledUnsoldLotsRef.current.has(newlyUnsold.lotId)) {
        const fallbackEventId = `unsold_${newlyUnsold.lotId}_v${snapshot.version ?? 0}`;
        const dedupeKey = `unsold:${fallbackEventId}`;
        if (!seenKeysRef.current.has(dedupeKey)) {
          seenKeysRef.current.add(dedupeKey);
          setAnnouncement({
            outcome: 'UNSOLD',
            eventId: fallbackEventId,
            purchaseId: fallbackEventId,
            lotId: newlyUnsold.lotId,
            playerId: newlyUnsold.playerId,
            lotNumber: newlyUnsold.sequenceOrder ?? null,
            playerName: newlyUnsold.playerName,
            playerRole: newlyUnsold.playerRole ?? null,
            playerPhotoUrl: newlyUnsold.photoUrl ?? null,
            finalPrice: Number(newlyUnsold.basePrice || 0),
            basePrice: Number(newlyUnsold.basePrice || 0),
            winningTeamId: '',
            winningTeamName: 'UNSOLD',
            winningTeamAbbr: 'UNSOLD',
            winningTeamColor: null,
            winningTeamLogoUrl: null,
            soldAt: snapshot.serverTimestamp
          });
        }
      }
    }
  }, [snapshot, auctionId, announcement, triggerConfettiOnSold]);

  // Consistent, non-premature auto-dismiss window across all platforms
  useEffect(() => {
    if (!announcement || !autoDismissMs) return;
    const timer = setTimeout(() => {
      setAnnouncement(null);
    }, autoDismissMs);
    return () => clearTimeout(timer);
  }, [announcement?.outcome, announcement?.eventId, announcement?.purchaseId, autoDismissMs]);

  return {
    announcement,
    dismiss,
    triggerLocalAnnouncement
  };
}
