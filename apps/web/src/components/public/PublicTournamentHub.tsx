'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { ZoomablePlayerPortrait } from '@/components/ui/ZoomablePlayerPortrait';
import { PublicTeamSquadModal } from '@/components/public/PublicTeamSquadModal';
import { SoldCelebrationOverlay } from '@/components/ui/SoldCelebrationOverlay';
import { useAuctionResultAnnouncement } from '@/lib/useAuctionResultAnnouncement';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { ReactionLeaderboardBar } from '@/components/chat/ReactionLeaderboardBar';
import {
  GuestJoinModal,
  GuestChatSession,
  loadStoredGuestSession,
  ensureGuestSessionForTournament
} from '@/components/chat/GuestJoinModal';
import {
  SOCKET_EVENTS,
  UnifiedAuctionLifecyclePhase,
  formatPlayerNumber,
  formatSeasonLabel,
  formatAuctionDateIst,
  resolveUnifiedLifecyclePhase
} from '@auctionos/shared';
import { MarqueeSpectatorArena } from '@/components/marquee/MarqueeSpectatorArena';
import {
  Trophy,
  Tv,
  Gavel,
  Download,
  Radio,
  ArrowLeft,
  Lock,
  Sparkles,
  Users,
  Wallet,
  Layers,
  Clock,
  CheckCircle2,
  Pause,
  Calendar
} from 'lucide-react';

interface PublicTournamentHubProps {
  tournamentId: string;
}

function resolveLifecycleLabel(phase: UnifiedAuctionLifecyclePhase): string {
  switch (phase) {
    case 'MARQUEE_SETUP':
      return 'MARQUEE SETUP';
    case 'MARQUEE_IN_PROGRESS':
      return 'MARQUEE DRAFT LIVE';
    case 'MARQUEE_REVEALED':
      return 'MARQUEE REVEALED';
    case 'LIVE_AUCTION':
      return 'LIVE NOW';
    case 'AUCTION_PAUSED':
      return 'PAUSED';
    case 'AUCTION_COMPLETED':
      return 'COMPLETED';
    default:
      return 'UPCOMING';
  }
}

export function PublicTournamentHub({ tournamentId }: PublicTournamentHubProps) {
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.token);
  const { snapshot: socketSnapshot, connectionState, initSocket, setSnapshot } = useAuctionStore();

  const [selectedTeamForModal, setSelectedTeamForModal] = useState<any | null>(null);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestSession, setGuestSession] = useState<GuestChatSession | null>(null);
  const [countdown, setCountdown] = useState<number>(15);
  const [socketLifecyclePhase, setSocketLifecyclePhase] =
    useState<UnifiedAuctionLifecyclePhase | null>(null);

  const { data: tournament, error: tournamentError, isLoading } = useQuery({
    queryKey: ['public-tournament-detail', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId,
    retry: false,
    refetchInterval: 15000
  });

  const resolvedId = tournament?.id;
  const auctionId = tournament?.auctions?.[0]?.id;

  const { data: lifecycleData } = useQuery({
    queryKey: ['public-tournament-lifecycle', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/public/tournaments/${tournamentId}/lifecycle`);
      return res.data;
    },
    enabled: !!tournamentId,
    staleTime: 0,
    refetchInterval: 10000
  });

  // Clear temporary Socket lifecycle override whenever authoritative persisted HTTP state updates
  useEffect(() => {
    if (lifecycleData?.lifecyclePhase) {
      setSocketLifecyclePhase(null);
    }
  }, [lifecycleData?.lifecyclePhase, lifecycleData?.marqueeStatus, lifecycleData?.auctionStatus]);

  useEffect(() => {
    if (auctionId) initSocket(auctionId, token || undefined);
  }, [auctionId, token, initSocket]);

  useEffect(() => {
    if (!resolvedId) return;
    let cancelled = false;
    const stored = loadStoredGuestSession(resolvedId);
    if (stored) {
      setGuestSession(stored);
      return;
    }
    ensureGuestSessionForTournament(resolvedId)
      .then((res) => {
        if (!cancelled && res) setGuestSession(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [resolvedId]);

  useEffect(() => {
    if (!socketSnapshot?.version || !resolvedId) return;
    queryClient.invalidateQueries({ queryKey: ['public-teams', resolvedId] });
    queryClient.invalidateQueries({ queryKey: ['public-tournament-lifecycle', tournamentId] });
  }, [socketSnapshot?.version, resolvedId, tournamentId, queryClient]);

  // Listen cleanly to authoritative lifecycle transition & auction reset events
  useEffect(() => {
    if (!resolvedId) return;
    const socket = getSocket(token || undefined);

    const refreshAllSpectatorState = () => {
      queryClient.invalidateQueries({ queryKey: ['public-tournament-lifecycle', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['public-tournament-detail', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['public-teams', resolvedId] });
      if (auctionId) {
        queryClient.invalidateQueries({ queryKey: ['public-auction-snapshot', auctionId] });
      }
      queryClient.invalidateQueries({ queryKey: ['marquee-spectator-availability'] });
      queryClient.invalidateQueries({ queryKey: ['marquee-spectator-state'] });
    };

    const handleLifecycleChanged = (payload: any) => {
      if (!payload || (payload.tournamentId && payload.tournamentId !== resolvedId)) return;
      if (payload.lifecyclePhase) {
        setSocketLifecyclePhase(payload.lifecyclePhase);
      }
      refreshAllSpectatorState();
    };

    const handleAuctionReset = (payload: any) => {
      if (!payload || (payload.tournamentId && payload.tournamentId !== resolvedId)) return;
      if (payload.lifecyclePhase) {
        setSocketLifecyclePhase(payload.lifecyclePhase);
      } else {
        setSocketLifecyclePhase('MARQUEE_SETUP');
      }
      setSnapshot(null as any);
      refreshAllSpectatorState();
    };

    const handleReconnect = () => {
      refreshAllSpectatorState();
    };

    const handleOwnerUpdated = (payload: any) => {
      if (payload?.tournamentId && payload.tournamentId !== resolvedId) return;
      queryClient.invalidateQueries({ queryKey: ['public-teams', resolvedId] });
    };

    socket.on(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, handleLifecycleChanged);
    socket.on(SOCKET_EVENTS.AUCTION_RESET, handleAuctionReset);
    socket.on(SOCKET_EVENTS.TEAM_OWNER_UPDATED, handleOwnerUpdated);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, handleLifecycleChanged);
      socket.off(SOCKET_EVENTS.AUCTION_RESET, handleAuctionReset);
      socket.off(SOCKET_EVENTS.TEAM_OWNER_UPDATED, handleOwnerUpdated);
      socket.off('connect', handleReconnect);
    };
  }, [resolvedId, tournamentId, auctionId, token, queryClient, setSnapshot]);

  const { data: teams = [] } = useQuery({
    queryKey: ['public-teams', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/teams/tournament/${resolvedId}/public`);
      return res.data || [];
    },
    enabled: !!resolvedId,
    refetchInterval: 15000
  });

  const { data: publicSnapshotData } = useQuery({
    queryKey: ['public-auction-snapshot', auctionId],
    queryFn: async () => {
      const res: any = await api.get(`/auctions/${auctionId}/public`);
      return res.data;
    },
    enabled: !!auctionId,
    refetchInterval: 10000
  });

  const snapshot = socketSnapshot || publicSnapshotData;

  const {
    announcement: resultAnnouncement,
    dismiss: dismissResultAnnouncement
  } = useAuctionResultAnnouncement({
    auctionId,
    snapshot,
    token,
    autoDismissMs: 6500,
    triggerConfettiOnSold: false
  });

  const soldCountTotal = useMemo(() => {
    return teams.reduce(
      (sum: number, t: any) => sum + Number(t.squadCount ?? t.purchases?.length ?? 0),
      0
    );
  }, [teams]);

  useEffect(() => {
    const defaultDuration = snapshot?.countdownSeconds || 15;
    if (!snapshot || snapshot.status !== 'LIVE' || !snapshot.currentLot) {
      setCountdown(defaultDuration);
      return;
    }
    if (snapshot.isPaused) {
      setCountdown(Math.max(0, Number(snapshot.countdownRemainingSeconds ?? 0)));
      return;
    }
    const tick = () => {
      if (!snapshot.countdownEndsAt) {
        setCountdown(Math.max(0, Number(snapshot.countdownRemainingSeconds ?? defaultDuration)));
        return;
      }
      const ms = new Date(snapshot.countdownEndsAt).getTime() - Date.now();
      setCountdown(Math.max(0, Math.ceil(ms / 1000)));
    };
    tick();
    const tmr = setInterval(tick, 250);
    return () => clearInterval(tmr);
  }, [
    snapshot?.status,
    snapshot?.isPaused,
    snapshot?.countdownSeconds,
    snapshot?.countdownEndsAt,
    snapshot?.countdownRemainingSeconds,
    snapshot?.currentLot?.lotId
  ]);

  if (isLoading) {
    return (
      <div className="min-h-screen royal-stage-bg text-[#FFF7E6] flex items-center justify-center text-sm font-bold">
        Loading Tournament Public Hub...
      </div>
    );
  }

  if (tournamentError || !tournament) {
    return (
      <div className="min-h-screen royal-stage-bg text-[#FFF7E6] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-[#3B090D] border-2 border-[#D99A27] flex items-center justify-center">
          <Lock className="w-8 h-8 text-[#F0C56C]" />
        </div>
        <h1 className="text-2xl font-black font-display uppercase text-[#F0C56C]">
          Private or Unavailable Tournament
        </h1>
        <p className="text-sm text-[#F4D79D] max-w-md">
          This tournament is private, still in draft setup, or requires an authorized account. Browse public tournaments or sign in.
        </p>
        <div className="flex gap-3">
          <Link
            href="/leagues"
            className="px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 text-xs font-black text-[#FFF7E6]"
          >
            Browse Public Directory
          </Link>
          {!token && (
            <Link
              href="/owner/login"
              className="px-4 py-2.5 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-xs font-black text-[#FFF7E6]"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    );
  }

  const activeLot = snapshot?.currentLot;
  const parentSeries = tournament?.parentTournament;
  const siblingCategories: any[] = parentSeries?.childAuctions || [];
  const childAuctions: any[] = tournament?.childAuctions || [];
  const lifecycleCategories: any[] = lifecycleData?.categories || [];
  const isSeriesLanding = Boolean(tournament?.isEventSeries && childAuctions.length > 0);

  const persistedPhase: UnifiedAuctionLifecyclePhase =
    socketLifecyclePhase ||
    snapshot?.lifecyclePhase ||
    lifecycleData?.lifecyclePhase ||
    tournament?.lifecyclePhase ||
    resolveUnifiedLifecyclePhase({
      tournamentStatus: tournament?.status,
      auctionStatus: snapshot?.status || tournament?.auctions?.[0]?.status,
      isAuctionPaused: snapshot?.isPaused ?? tournament?.auctions?.[0]?.isPaused,
      marqueeStatus: lifecycleData?.marqueeStatus || tournament?.marqueeStatus
    });

  const isMarqueePhase =
    persistedPhase === 'MARQUEE_SETUP' ||
    persistedPhase === 'MARQUEE_IN_PROGRESS' ||
    persistedPhase === 'MARQUEE_REVEALED';

  const scheduleBadge = isSeriesLanding
    ? tournament?.scheduleStatus || 'UPCOMING'
    : resolveLifecycleLabel(persistedPhase);

  const navTargetId = resolvedId || tournament.id;
  const firstChildId = childAuctions[0]?.id;
  const linkTargetId = isSeriesLanding ? firstChildId || navTargetId : navTargetId;

  const displayTeamsCount = isSeriesLanding
    ? childAuctions.reduce((acc, c) => acc + (c._count?.teams || 0), 0)
    : teams.length;
  const displayPlayersCount = isSeriesLanding
    ? childAuctions.reduce((acc, c) => acc + (c._count?.players || 0), 0)
    : tournament?._count?.players ?? 0;

  // On Series Landing, preview marquee cards only when the featured category is in a MARQUEE_* phase
  const firstCategoryLifecycle =
    lifecycleCategories[0]?.lifecyclePhase || childAuctions[0]?.lifecyclePhase;
  const showSeriesMarqueePreview =
    isSeriesLanding &&
    (!firstCategoryLifecycle ||
      firstCategoryLifecycle === 'MARQUEE_SETUP' ||
      firstCategoryLifecycle === 'MARQUEE_IN_PROGRESS' ||
      firstCategoryLifecycle === 'MARQUEE_REVEALED');

  const leadingTeam =
    activeLot?.highestBidderTeamId
      ? teams.find((t: any) => t.id === activeLot.highestBidderTeamId)
      : null;

  return (
    <div className="min-h-screen royal-stage-bg text-[#FFF7E6] overflow-x-hidden">
      {/* Top Navbar with Direct Links to Separate Sold Posters & Complete Player Pool Pages */}
      <header className="sticky top-0 z-40 border-b border-[#B77B28]/45 bg-[#3B090D]/95 backdrop-blur-xl shadow-lg">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-[3.75rem] py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/" className="shrink-0">
              <AuctionOSLogo variant="color" size="sm" />
            </Link>
            <span className="text-[#B77B28]/50 hidden sm:inline">|</span>
            <Link
              href="/leagues"
              className="text-[11px] sm:text-xs font-bold text-[#F0C56C] hover:text-white flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Explore Other Tournaments</span>
              <span className="sm:hidden">Directory</span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            <Link
              href={`/leagues/${linkTargetId}/posters`}
              className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/60 text-[#F0C56C] text-[11px] sm:text-xs font-black flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Sold Posters{soldCountTotal > 0 ? ` (${soldCountTotal})` : ''}</span>
            </Link>

            <Link
              href={`/leagues/${linkTargetId}/players`}
              className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/60 text-[#FFF7E6] text-[11px] sm:text-xs font-black flex items-center gap-1.5 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-[#F0C56C] shrink-0" />
              <span>Complete Player Pool</span>
            </Link>

            {resolvedId && !isSeriesLanding && (
              <button
                type="button"
                onClick={() => setShowGuestModal(true)}
                className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#F0C56C] to-[#D99A27] hover:brightness-105 text-[#452016] border border-[#FFF7E6]/40 text-[11px] sm:text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer shadow"
              >
                <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="max-w-[110px] sm:max-w-[160px] truncate">
                  {guestSession ? `Guest: ${guestSession.displayName}` : 'Continue as Guest'}
                </span>
              </button>
            )}

            {auctionId && !isSeriesLanding && (
              <Link
                href={`/display/${auctionId}`}
                target="_blank"
                className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/50 text-[#FFF7E6] text-[11px] sm:text-xs font-black flex items-center gap-1 whitespace-nowrap"
              >
                <Tv className="w-3.5 h-3.5 text-[#F0C56C] shrink-0" />
                <span className="hidden sm:inline">4K Stream</span>
                <span className="sm:hidden">TV</span>
              </Link>
            )}

            <Link
              href="/owner/login"
              className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-[#FFF7E6] text-[11px] sm:text-xs font-black flex items-center whitespace-nowrap"
            >
              Owner
            </Link>
          </div>
        </div>

        {/* Sticky Multi-Category Switcher Bar when viewing a Category Auction */}
        {parentSeries && siblingCategories.length > 0 && (
          <div className="border-t border-[#B77B28]/35 bg-[#2A0609]/95">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                <Link
                  href={`/leagues/${parentSeries.id}`}
                  className="px-2.5 py-1 rounded-lg bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/50 text-[11px] font-bold text-[#F0C56C] whitespace-nowrap shrink-0 flex items-center gap-1"
                  title={`Back to ${parentSeries.name}`}
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span className="hidden sm:inline">Back to</span>
                  <span className="uppercase">{parentSeries.name}</span>
                </Link>
                <span className="text-[#B77B28]/40 shrink-0 font-bold">|</span>
                {siblingCategories.map((sib: any) => {
                  const sibStage = sib.lifecycleStage || sib.auctions?.[0]?.status || sib.status;
                  const isCurrent = sib.id === tournament.id;
                  const isLive = sibStage === 'LIVE';
                  return (
                    <Link
                      key={sib.id}
                      href={`/leagues/${sib.id}`}
                      className={`px-3 py-1 rounded-full text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all uppercase ${
                        isCurrent
                          ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#452016] shadow-sm'
                          : 'bg-[#560D12] hover:bg-[#650F13] text-[#FFF7E6] border border-[#B77B28]/45'
                      }`}
                    >
                      {isLive && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isCurrent ? 'bg-[#B51E22]' : 'bg-red-400'} animate-pulse`}
                        />
                      )}
                      <span>{sib.categoryLabel || sib.name}</span>
                    </Link>
                  );
                })}
              </div>

              <Link
                href="/leagues"
                className="hidden md:inline-flex items-center gap-1 text-[11px] font-bold text-[#F4D79D] hover:text-white whitespace-nowrap shrink-0"
              >
                <Layers className="w-3 h-3 text-[#F0C56C]" />
                <span>Directory</span>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
        {/* Compact Tournament Identity Strip */}
        <section className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6 shadow-2xl">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0 flex-1">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#FFFDF7] border-2 border-[#B77B28] flex items-center justify-center shrink-0 overflow-hidden shadow">
              {tournament.logoUrl ? (
                <ResponsivePlayerImage
                  imageId={tournament.id}
                  src={tournament.logoUrl}
                  alt={tournament.name}
                  fallbackText={tournament.name}
                  objectFit="cover"
                  objectPosition="center"
                  priority={true}
                  className="w-full h-full bg-[#FFFDF7]"
                />
              ) : (
                <Trophy className="w-7 h-7 sm:w-8 sm:h-8 text-[#B51E22]" />
              )}
            </div>

            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {tournament.categoryLabel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[10px] font-black uppercase border border-[#8F5312]/40">
                    {tournament.categoryLabel}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-[#560D12] text-[#F0C56C] border border-[#B77B28]/50 text-[10px] font-black uppercase">
                  {tournament.sport} • {formatSeasonLabel(tournament.season)}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                    scheduleBadge === 'LIVE NOW'
                      ? 'bg-[#B51E22] text-[#FFF7E6]'
                      : scheduleBadge === 'PAUSED'
                        ? 'bg-amber-600 text-[#FFF7E6]'
                        : scheduleBadge === 'COMPLETED' || scheduleBadge === 'MARQUEE REVEALED'
                          ? 'bg-[#075C4C] text-[#FFF7E6]'
                          : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/50'
                  }`}
                >
                  {scheduleBadge === 'LIVE NOW' && <Radio className="w-3 h-3 animate-pulse" />}
                  {scheduleBadge}
                </span>
                {tournament.scheduledAt && (
                  <span className="text-[11px] font-bold text-[#6E3B1F] inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#8D1619]" />
                    <span>{formatAuctionDateIst(tournament.scheduledAt, { includeTime: true })} IST</span>
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-3xl font-black tracking-tight break-words text-[#452016] font-display uppercase">
                {tournament.name}
              </h1>
              {tournament.description && (
                <p className="text-xs sm:text-sm text-[#6E3B1F] max-w-2xl break-words">
                  {tournament.description}
                </p>
              )}
            </div>
          </div>

          <div
            className={`grid ${isSeriesLanding ? 'grid-cols-2' : 'grid-cols-3'} gap-2 sm:gap-3 w-full lg:w-auto shrink-0`}
          >
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/60 text-center min-w-0 shadow-inner">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase text-[#6E3B1F] block truncate">
                Franchises
              </span>
              <span className="text-lg sm:text-2xl font-black tabular-nums text-[#452016]">
                {displayTeamsCount}
              </span>
            </div>
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/60 text-center min-w-0 shadow-inner">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase text-[#6E3B1F] block truncate">
                Players
              </span>
              <span className="text-lg sm:text-2xl font-black tabular-nums text-[#452016]">
                {displayPlayersCount}
              </span>
            </div>
            {!isSeriesLanding && (
              <div className="p-2.5 sm:p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/60 text-center min-w-0 shadow-inner">
                <span className="text-[9px] sm:text-[10px] font-bold uppercase text-[#6E3B1F] block truncate">
                  Sold
                </span>
                <span className="text-lg sm:text-2xl font-black text-[#075C4C] tabular-nums">
                  {soldCountTotal}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* SERIES LANDING: Category Rooms Switcher Cards */}
        {isSeriesLanding && (
          <section className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-4 sm:p-6 md:p-8 space-y-5 shadow-2xl">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-[#8D1619] block">
                Choose Your Auction Room
              </span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-0.5 text-[#452016] font-display uppercase">
                Tournament Categories ({childAuctions.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {childAuctions.map((child: any) => {
                const cLife = lifecycleCategories.find((row) => row.tournamentId === child.id);
                const cPhase: UnifiedAuctionLifecyclePhase =
                  cLife?.lifecyclePhase ||
                  child.lifecyclePhase ||
                  resolveUnifiedLifecyclePhase({
                    tournamentStatus: child.status,
                    auctionStatus: child.auctions?.[0]?.status,
                    marqueeStatus: child.marqueeStatus
                  });
                const isLive = cPhase === 'LIVE_AUCTION';
                const cBadge = resolveLifecycleLabel(cPhase);

                return (
                  <div
                    key={child.id}
                    className="parchment-card rounded-2xl border-2 border-[#B77B28]/80 p-5 space-y-4 flex flex-col justify-between shadow-lg"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[10px] font-black uppercase">
                          {child.categoryLabel || 'Category'}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                            isLive
                              ? 'bg-[#B51E22] text-[#FFF7E6]'
                              : cPhase === 'AUCTION_COMPLETED'
                                ? 'bg-[#075C4C] text-[#FFF7E6]'
                                : cPhase === 'AUCTION_PAUSED'
                                  ? 'bg-amber-600 text-[#FFF7E6]'
                                  : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/50'
                          }`}
                        >
                          {isLive && <Radio className="w-3 h-3 animate-pulse" />}
                          {cBadge}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-lg font-black text-[#452016] font-display uppercase">
                          {child.name}
                        </h3>
                        <p className="text-xs text-[#6E3B1F] line-clamp-2 mt-1">
                          {child.description || `${child.categoryLabel} player auction pool`}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/45 text-center">
                          <span className="text-[10px] uppercase text-[#6E3B1F] font-bold block">
                            Players
                          </span>
                          <span className="text-base font-black text-[#452016] tabular-nums">
                            {child._count?.players ?? 0}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/45 text-center">
                          <span className="text-[10px] uppercase text-[#6E3B1F] font-bold block">
                            Franchises
                          </span>
                          <span className="text-base font-black text-[#452016] tabular-nums">
                            {child._count?.teams ?? 0}
                          </span>
                        </div>
                      </div>

                      {child.scheduledAt && !isLive && cPhase !== 'AUCTION_COMPLETED' && (
                        <p className="text-[11px] text-[#6E3B1F] flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#8D1619] shrink-0" />
                          <span>
                            Scheduled: {formatAuctionDateIst(child.scheduledAt, { includeTime: true })} IST
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-[#B77B28]/30 flex flex-wrap items-center justify-between gap-2 text-xs font-black">
                      <Link
                        href={`/leagues/${child.id}`}
                        className="px-3 py-1.5 rounded-xl bg-[#8D1619] hover:bg-[#B51E22] text-[#FFF7E6] inline-flex items-center gap-1"
                      >
                        <span>{isLive ? 'Watch Live Auction' : 'Open Room'}</span>
                        <span>→</span>
                      </Link>
                      <div className="flex items-center gap-2 text-[11px]">
                        <Link href={`/leagues/${child.id}/players`} className="text-[#8D1619] hover:underline">
                          Pool
                        </Link>
                        <span className="text-[#B77B28]">•</span>
                        <Link href={`/leagues/${child.id}/posters`} className="text-[#075C4C] hover:underline">
                          Posters
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SERIES LANDING MARQUEE PREVIEW (only when in MARQUEE_* state — never simultaneous with Live Auction) */}
        {showSeriesMarqueePreview && resolvedId && (
          <MarqueeSpectatorArena tournamentId={resolvedId} defaultCategoryKey="MEN" />
        )}

        {/* CATEGORY VIEW: STRICTLY STATE-DRIVEN PRIMARY VIEWING AREA */}
        {!isSeriesLanding && isMarqueePhase && resolvedId && (
          <MarqueeSpectatorArena
            tournamentId={resolvedId}
            defaultCategoryKey={tournament.categoryLabel || 'MEN'}
          />
        )}

        {!isSeriesLanding && !isMarqueePhase && (
          <>
            {/* 1 & 2: Primary Live / Paused / Completed Auction Stage */}
            <section
              id="live-stage"
              data-lifecycle-phase={persistedPhase}
              className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-4 sm:p-6 md:p-8 space-y-5 shadow-2xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {persistedPhase === 'LIVE_AUCTION' ? (
                    <Radio className="w-5 h-5 text-[#B51E22] animate-pulse" />
                  ) : persistedPhase === 'AUCTION_PAUSED' ? (
                    <Pause className="w-5 h-5 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-[#075C4C]" />
                  )}
                  <h2 className="text-lg sm:text-xl font-black text-[#452016] font-display uppercase">
                    {persistedPhase === 'LIVE_AUCTION'
                      ? 'Live Auction Stage (LIVE NOW)'
                      : persistedPhase === 'AUCTION_PAUSED'
                        ? 'Auction Paused by Host'
                        : 'Auction Completed — Final Summary'}
                  </h2>
                </div>

                <div className="flex items-center gap-2.5">
                  {persistedPhase === 'LIVE_AUCTION' && activeLot && (
                    <span className="px-3 py-1 rounded-full bg-[#B51E22] border border-[#F0C56C]/60 text-[#FFF7E6] text-xs font-black tabular-nums">
                      Timer: {countdown}s
                    </span>
                  )}
                  <span className="text-[11px] font-mono text-[#6E3B1F]">{connectionState}</span>
                </div>
              </div>

              {persistedPhase === 'AUCTION_COMPLETED' ? (
                <div className="p-5 rounded-2xl bg-[#075C4C]/12 border border-[#075C4C]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-xs font-black uppercase text-[#075C4C] block">
                      Final Hammer Concluded
                    </span>
                    <p className="text-sm text-[#452016]">
                      {soldCountTotal} players acquired across {teams.length} franchises. Explore finalized squads below or view all players and SOLD posters.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      href={`/leagues/${navTargetId}/posters`}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] text-[#FFF7E6] text-xs font-black uppercase inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Sold Posters</span>
                    </Link>
                    <Link
                      href={`/leagues/${navTargetId}/players`}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#8D1619] hover:bg-[#B51E22] text-[#FFF7E6] text-xs font-black uppercase inline-flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Player Pool</span>
                    </Link>
                  </div>
                </div>
              ) : persistedPhase === 'AUCTION_PAUSED' ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-400 text-amber-950 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Pause className="w-5 h-5 text-amber-700 shrink-0" />
                      <div>
                        <span className="text-xs font-black uppercase block">
                          Bidding Temporarily Paused
                        </span>
                        <p className="text-xs text-amber-900">
                          The Host has paused the auction stage. This screen will synchronize automatically when bidding resumes.
                        </p>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-xl bg-amber-600 text-white text-xs font-black uppercase">
                      PAUSED
                    </span>
                  </div>

                  {activeLot && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center bg-[#FFFDF7] p-4 rounded-2xl border border-[#B77B28]/50">
                      <div className="flex flex-col sm:flex-row items-center gap-4 min-w-0">
                        <ZoomablePlayerPortrait
                          imageId={activeLot.player.id}
                          src={activeLot.player.photoUrl}
                          alt={activeLot.player.fullName}
                          fallbackText={activeLot.player.fullName}
                          subtitle={`${activeLot.player.category || 'Player'} • ${activeLot.player.role}`}
                          priority={true}
                          showControls={true}
                          allowFullscreenModal={true}
                          className="w-40 h-48 rounded-2xl border-2 border-[#B77B28] shrink-0"
                        />
                        <div className="min-w-0 text-center sm:text-left">
                          <h3 className="text-lg font-black text-[#452016] font-display uppercase break-words">
                            {activeLot.player.fullName}
                          </h3>
                          <p className="text-xs text-[#6E3B1F] font-semibold">
                            {activeLot.player.role} • Lot #{activeLot.sequenceOrder}
                          </p>
                        </div>
                      </div>
                      <div className="md:text-right">
                        <span className="text-[10px] uppercase text-[#6E3B1F] font-bold block">
                          Paused At Bid
                        </span>
                        <span className="text-2xl font-black text-[#075C4C] tabular-nums">
                          ₹{Number(activeLot.currentBid || activeLot.basePrice).toLocaleString('en-IN')}
                        </span>
                        {activeLot.highestBidderTeamName && (
                          <span className="block text-xs font-black text-[#8D1619] mt-0.5">
                            Leading: {activeLot.highestBidderTeamName}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : activeLot ? (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center bg-[#FFFDF7] p-4 sm:p-6 rounded-2xl border-2 border-[#B77B28]/65 shadow-inner">
                  {/* 1. Current Player & Photograph */}
                  <div className="md:col-span-7 flex flex-col sm:flex-row items-center gap-5 min-w-0">
                    <ZoomablePlayerPortrait
                      imageId={activeLot.player.id}
                      src={activeLot.player.photoUrl}
                      alt={activeLot.player.fullName}
                      fallbackText={activeLot.player.fullName}
                      subtitle={`${activeLot.player.category || 'Player'} • ${String(activeLot.player.role || '').replace(/_/g, ' ')}`}
                      priority={true}
                      showControls={true}
                      allowFullscreenModal={true}
                      className="w-full sm:w-52 md:w-56 h-64 sm:h-72 rounded-2xl border-2 border-[#B77B28] bg-[#2A0609] shrink-0 shadow-md"
                    />
                    <div className="min-w-0 space-y-1.5 text-center sm:text-left">
                      <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                        {activeLot.player.playerNumber && activeLot.player.playerNumber > 0 ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[10px] font-black uppercase">
                            PLAYER {formatPlayerNumber(activeLot.player.playerNumber)}
                          </span>
                        ) : null}
                        <span className="text-[10px] font-black uppercase text-[#8D1619]">
                          {activeLot.player.category}
                        </span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-black text-[#452016] font-display uppercase break-words">
                        {activeLot.player.fullName}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#6E3B1F] font-semibold">
                        {String(activeLot.player.role || '').replace(/_/g, ' ')}
                        {activeLot.player.city ? ` • ${activeLot.player.city}` : ''}
                      </p>
                      <p className="text-xs font-bold text-[#8F5312] tabular-nums">
                        Base Price: ₹{Number(activeLot.basePrice).toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>

                  {/* 2. Current Bid & Highest Bidder */}
                  <div className="md:col-span-5 flex flex-col sm:flex-row md:flex-col lg:flex-row md:items-end lg:items-center justify-between gap-4 pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-[#B77B28]/35 md:pl-5">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#6E3B1F] font-black block">
                        {Number(activeLot.currentBid) > 0 ? 'Current Highest Bid' : 'Opening Base Bid'}
                      </span>
                      <span className="text-3xl sm:text-4xl font-black text-[#075C4C] tabular-nums block mt-0.5">
                        ₹{Number(activeLot.currentBid || activeLot.basePrice).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="shrink-0">
                      {activeLot.highestBidderTeamName ? (
                        <div className="px-4 py-2.5 rounded-2xl bg-[#075C4C] border border-[#F0C56C]/60 text-[#FFF7E6] flex items-center gap-2.5 shadow-md">
                          <TeamShield
                            abbreviation={leadingTeam?.abbreviation || activeLot.highestBidderTeamName.slice(0, 3).toUpperCase()}
                            name={activeLot.highestBidderTeamName}
                            color={leadingTeam?.color || '#D99A27'}
                            logoUrl={leadingTeam?.logoUrl || activeLot.highestBidderTeamLogo}
                            size="sm"
                            customSize={{ width: 32, height: 32 }}
                          />
                          <div className="min-w-0">
                            <span className="text-[9px] uppercase tracking-widest text-[#F0C56C] font-black block">
                              Highest Bidder
                            </span>
                            <span className="text-sm font-black uppercase truncate block">
                              {activeLot.highestBidderTeamName}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="px-3.5 py-2 rounded-xl bg-[#F4D79D]/55 border border-[#B77B28]/50 text-xs font-black text-[#6E3B1F]">
                          Awaiting Opening Bid
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50 flex items-center gap-3 text-sm font-bold text-[#6E3B1F]">
                  <Gavel className="w-5 h-5 text-[#8D1619] shrink-0" />
                  <span>No player currently on the podium. Waiting for the Host to call the next lot.</span>
                </div>
              )}
            </section>

            {/* 3. Live Chat Directly Below Live Stage */}
            {resolvedId && (
              <section id="live-chat" className="space-y-3">
                <ReactionLeaderboardBar tournamentId={resolvedId} />
                <div className="pb-1">
                  <SharedLiveChat
                    tournamentId={resolvedId}
                    tournamentName={tournament.name}
                    auctionId={auctionId}
                    mode="AUDIENCE"
                    collapsible={true}
                    defaultExpanded={true}
                    guestSessionOverride={guestSession}
                    onGuestSessionUpdated={(s) => setGuestSession(s)}
                  />
                </div>
                <FloatingReactionsOverlay tournamentId={resolvedId} />
              </section>
            )}

            {/* 4. Compact Franchise Squads & Purse Below Chat */}
            {teams.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg sm:text-xl font-black flex items-center gap-2 text-[#FFF7E6] font-display uppercase">
                    <Wallet className="w-5 h-5 text-[#F0C56C]" />
                    <span>Franchise Squads &amp; Purse ({teams.length})</span>
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {teams.map((t: any) => {
                    const squadCount = t.squadCount ?? t.purchases?.length ?? 0;
                    const teamMaxSquad =
                      t.maxSquadLimit ?? t.maxSquadSize ?? tournament?.settings?.maxSquadLimit ?? null;
                    const isLogoPending = !t.logoUrl || t.logoStatus === 'PENDING';
                    const purseBalance = Number(t.availableBalance ?? t.remainingPurse ?? 0);
                    const hasOnHold = t.onHold !== undefined && t.onHold !== null;
                    const hasMaxBid = t.maximumBid !== undefined && t.maximumBid !== null;
                    const remainingSlots =
                      t.remainingSlots !== undefined && t.remainingSlots !== null
                        ? Number(t.remainingSlots)
                        : teamMaxSquad !== null
                          ? Math.max(0, Number(teamMaxSquad) - Number(squadCount))
                          : null;
                    const isSquadFull =
                      Boolean(t.isSquadFull) || (remainingSlots !== null && remainingSlots <= 0);

                    return (
                      <div
                        key={t.id}
                        className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 space-y-2.5 shadow-lg flex flex-col justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <TeamShield
                            key={t.id}
                            abbreviation={t.abbreviation}
                            name={t.name}
                            color={t.color}
                            logoUrl={t.logoUrl}
                            size="sm"
                            customSize={{ width: 40, height: 40 }}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <h3 className="font-black text-xs sm:text-sm truncate text-[#452016] uppercase">
                                {t.name}
                              </h3>
                              {isLogoPending && (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-[#8F5312] border border-[#B77B28]/40 text-[8px] font-black uppercase shrink-0">
                                  Logo: Pending
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-[11px] text-[#6E3B1F] font-bold tabular-nums">
                                Squad: {teamMaxSquad ? `${squadCount}/${teamMaxSquad}` : squadCount}
                              </p>
                              {isSquadFull ? (
                                <span className="px-1.5 py-0.2 rounded bg-[#8D1619] text-[#FFF7E6] text-[8px] font-black uppercase">
                                  Squad Full
                                </span>
                              ) : remainingSlots !== null ? (
                                <span className="text-[9px] text-[#075C4C] font-bold tabular-nums">
                                  ({remainingSlots} left)
                                </span>
                              ) : null}
                            </div>
                            {t.ownerName && (
                              <p className="text-[10px] text-[#8F5312] font-bold truncate">
                                Owner: {t.ownerName}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Authoritative Purse, Hold Bid & Max Bid Metrics from Backend */}
                        <div
                          className={`grid ${hasOnHold || hasMaxBid ? 'grid-cols-3' : 'grid-cols-1'} gap-1.5 pt-2 border-t border-[#B77B28]/30 text-[10px] tabular-nums`}
                        >
                          <div className="px-2 py-1.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/40 min-w-0">
                            <span className="block text-[8px] font-black uppercase tracking-wider text-[#6E3B1F] truncate">
                              Purse
                            </span>
                            <strong className="text-[11px] font-black text-[#075C4C] block truncate">
                              ₹{purseBalance.toLocaleString('en-IN')}
                            </strong>
                          </div>
                          {hasOnHold && (
                            <div
                              className="px-2 py-1.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/40 min-w-0"
                              title="Reserve locked for remaining open squad slots"
                            >
                              <span className="block text-[8px] font-black uppercase tracking-wider text-[#6E3B1F] truncate">
                                Hold Bid
                              </span>
                              <strong className="text-[11px] font-black text-[#8F5312] block truncate">
                                ₹{Number(t.onHold).toLocaleString('en-IN')}
                              </strong>
                            </div>
                          )}
                          {hasMaxBid && (
                            <div
                              className={`px-2 py-1.5 rounded-xl border min-w-0 ${
                                isSquadFull
                                  ? 'bg-[#8D1619]/10 border-[#8D1619]/35'
                                  : 'bg-[#3B090D] border-[#B77B28]/70 text-[#FFF7E6]'
                              }`}
                              title="Authoritative maximum permissible single-player bid"
                            >
                              <span
                                className={`block text-[8px] font-black uppercase tracking-wider truncate ${
                                  isSquadFull ? 'text-[#8D1619]' : 'text-[#F0C56C]'
                                }`}
                              >
                                Max Bid
                              </span>
                              <strong
                                className={`text-[11px] font-black block truncate ${
                                  isSquadFull ? 'text-[#8D1619]' : 'text-[#FFF7E6]'
                                }`}
                              >
                                {isSquadFull
                                  ? '₹0 (Full)'
                                  : `₹${Number(t.maximumBid).toLocaleString('en-IN')}`}
                              </strong>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-[10px] font-bold text-[#6E3B1F] uppercase">
                            {isSquadFull
                              ? 'Bidding Locked'
                              : t.canBid === false
                                ? 'Standby'
                                : 'Eligible to Bid'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedTeamForModal(t)}
                            className="text-[#8D1619] hover:text-[#452016] font-black cursor-pointer"
                          >
                            Squad →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {selectedTeamForModal && (
        <PublicTeamSquadModal
          team={selectedTeamForModal}
          allTeams={teams}
          maxSquadLimit={tournament?.settings?.maxSquadLimit}
          onSelectTeam={(t) => setSelectedTeamForModal(t)}
          onClose={() => setSelectedTeamForModal(null)}
        />
      )}

      {resolvedId && (
        <GuestJoinModal
          isOpen={showGuestModal}
          tournamentId={resolvedId}
          tournamentName={tournament.name}
          existingSession={guestSession}
          onClose={() => setShowGuestModal(false)}
          onJoined={(session) => {
            setGuestSession(session);
            setShowGuestModal(false);
          }}
        />
      )}

      <SoldCelebrationOverlay
        sale={resultAnnouncement}
        variant="broadcast"
        showAdminActions={false}
        onDismiss={dismissResultAnnouncement}
      />
    </div>
  );
}
