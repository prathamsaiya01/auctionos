'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { TeamShield } from '@/components/ui/TeamShield';
import { SoldPosterData } from '@/components/ui/SoldPoster';
import { PublicTeamSquadModal } from '@/components/public/PublicTeamSquadModal';
import { PublicBudgetComparison } from '@/components/public/PublicBudgetComparison';
import { PublicAuctionResults } from '@/components/public/PublicAuctionResults';
import { PublicPosterPreviewModal } from '@/components/public/PublicPosterPreviewModal';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { ReactionLeaderboardBar } from '@/components/chat/ReactionLeaderboardBar';
import {
  GuestJoinModal,
  GuestChatSession,
  loadStoredGuestSession,
  ensureGuestSessionForTournament
} from '@/components/chat/GuestJoinModal';
import { formatPlayerNumber } from '@auctionos/shared';
import {
  PlayerShowcaseModal,
  getVisiblePlayerStats
} from '@/components/players/PlayerShowcaseModal';
import {
  Trophy,
  Tv,
  Gavel,
  Search,
  Download,
  Eye,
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

export function PublicTournamentHub({ tournamentId }: PublicTournamentHubProps) {
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.token);
  const { snapshot: socketSnapshot, connectionState, initSocket } = useAuctionStore();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeamForModal, setSelectedTeamForModal] = useState<any | null>(null);
  const [selectedPosterData, setSelectedPosterData] = useState<SoldPosterData | null>(null);
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<any | null>(null);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestSession, setGuestSession] = useState<GuestChatSession | null>(null);
  const [countdown, setCountdown] = useState<number>(15);

  const { data: tournament, error: tournamentError, isLoading } = useQuery({
    queryKey: ['public-tournament-detail', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId,
    retry: false
  });

  const resolvedId = tournament?.id;
  const auctionId = tournament?.auctions?.[0]?.id;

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
    queryClient.invalidateQueries({ queryKey: ['public-players', resolvedId] });
  }, [socketSnapshot?.version, resolvedId, queryClient]);

  const { data: teams = [] } = useQuery({
    queryKey: ['public-teams', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/teams/tournament/${resolvedId}/public`);
      return res.data || [];
    },
    enabled: !!resolvedId,
    refetchInterval: 15000
  });

  const { data: players = [] } = useQuery({
    queryKey: ['public-players', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/players/tournament/${resolvedId}/public`);
      return res.data || [];
    },
    enabled: !!resolvedId,
    refetchInterval: 15000
  });

  const { data: customFields = [] } = useQuery({
    queryKey: ['public-custom-fields', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${resolvedId}/custom-fields`);
      return res.data || [];
    },
    enabled: !!resolvedId
  });

  const { data: publicSnapshotData } = useQuery({
    queryKey: ['public-auction-snapshot', auctionId],
    queryFn: async () => {
      const res: any = await api.get(`/auctions/${auctionId}/public`);
      return res.data;
    },
    enabled: !!auctionId,
    refetchInterval: 15000
  });

  const snapshot = socketSnapshot || publicSnapshotData;
  const showcaseConfig = tournament?.settings?.showcaseConfigJson || null;

  const categories: string[] = useMemo(() => {
    const cfg = tournament?.settings?.categoriesConfigJson;
    if (Array.isArray(cfg) && cfg.length > 0) {
      return cfg.filter((c: any) => c.enabled !== false).map((c: any) => c.label);
    }
    const found = new Set<string>();
    players.forEach((p: any) => {
      if (p.playerCategory) found.add(p.playerCategory);
    });
    return Array.from(found);
  }, [tournament, players]);

  const filteredPlayers = useMemo(() => {
    return players.filter((p: any) => {
      if (categoryFilter !== 'ALL' && String(p.playerCategory || '').toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && p.auctionStatus !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const numLabel = p.playerNumber ? formatPlayerNumber(p.playerNumber).toLowerCase() : '';
        const matchesNum =
          numLabel.includes(q) ||
          (p.playerNumber ? String(p.playerNumber).includes(q.replace(/^#/, '')) : false);
        if (
          !String(p.fullName || '').toLowerCase().includes(q) &&
          !String(p.city || '').toLowerCase().includes(q) &&
          !matchesNum
        ) {
          return false;
        }
      }
      return true;
    });
  }, [players, categoryFilter, roleFilter, statusFilter, searchQuery]);

  const soldRecords = useMemo(() => {
    const items: SoldPosterData[] = [];
    teams.forEach((team: any) => {
      (team.purchases || []).forEach((pur: any) => {
        if (!pur.player) return;
        items.push({
          purchaseId: pur.id,
          playerName: pur.player.fullName,
          playerRole: pur.player.role,
          playerPhotoUrl: pur.player.photoUrl,
          playerCategory: pur.player.playerCategory,
          winningTeamName: team.name,
          winningTeamAbbr: team.abbreviation,
          winningTeamColor: team.color,
          finalPrice: Number(pur.purchasePrice),
          lotNumber: pur.lotId?.slice(-4) || '',
          tournamentName: tournament?.name || 'AuctionOS'
        });
      });
    });
    return items;
  }, [teams, tournament]);

  useEffect(() => {
    if (!snapshot || snapshot.status !== 'LIVE' || !snapshot.currentLot) {
      setCountdown(15);
      return;
    }
    if (snapshot.isPaused) {
      setCountdown(Math.max(0, Number(snapshot.countdownRemainingSeconds ?? 0)));
      return;
    }
    const tick = () => {
      if (!snapshot.countdownEndsAt) {
        setCountdown(Math.max(0, Number(snapshot.countdownRemainingSeconds ?? 15)));
        return;
      }
      const ms = new Date(snapshot.countdownEndsAt).getTime() - Date.now();
      setCountdown(Math.max(0, Math.ceil(ms / 1000)));
    };
    tick();
    const tmr = setInterval(tick, 250);
    return () => clearInterval(tmr);
  }, [snapshot?.status, snapshot?.isPaused, snapshot?.countdownEndsAt, snapshot?.countdownRemainingSeconds, snapshot?.currentLot?.lotId]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#041024] text-white flex items-center justify-center text-sm font-bold">
        Loading Tournament Public Hub...
      </div>
    );
  }

  if (tournamentError || !tournament) {
    return (
      <div className="min-h-screen bg-[#041024] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
          <Lock className="w-8 h-8 text-amber-400" />
        </div>
        <h1 className="text-2xl font-black">Private or Unavailable Tournament</h1>
        <p className="text-sm text-slate-300 max-w-md">
          This tournament is private, still in draft setup, or requires an authorized account. Browse public tournaments or sign in.
        </p>
        <div className="flex gap-3">
          <Link href="/leagues" className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black">
            Browse Public Directory
          </Link>
          {!token && (
            <Link href="/owner/login" className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black">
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
  const isSeriesLanding = Boolean(tournament?.isEventSeries && childAuctions.length > 0);
  const effectiveStage = tournament?.lifecycleStage || tournament?.status || 'UPCOMING';
  const scheduleBadge =
    tournament?.scheduleStatus ||
    (effectiveStage === 'LIVE'
      ? 'LIVE NOW'
      : effectiveStage === 'COMPLETED'
      ? 'COMPLETED'
      : 'UPCOMING');

  const displayTeamsCount = isSeriesLanding
    ? childAuctions.reduce((acc, c) => acc + (c._count?.teams || 0), 0)
    : teams.length;
  const displayPlayersCount = isSeriesLanding
    ? childAuctions.reduce((acc, c) => acc + (c._count?.players || 0), 0)
    : players.length;

  return (
    <div className="min-h-screen bg-[#041024] text-white">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#041024]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-[3.75rem] py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/" className="shrink-0">
              <AuctionOSLogo variant="color" size="sm" />
            </Link>
            <span className="text-white/20 hidden sm:inline">|</span>
            <Link href="/leagues" className="text-[11px] sm:text-xs font-bold text-blue-300 hover:text-white flex items-center gap-1 shrink-0 whitespace-nowrap">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Explore Other Tournaments</span>
              <span className="sm:hidden">Directory</span>
            </Link>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            {resolvedId && !isSeriesLanding && (
              <button
                type="button"
                onClick={() => setShowGuestModal(true)}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] sm:text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer"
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
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] sm:text-xs font-black flex items-center gap-1 whitespace-nowrap"
              >
                <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="hidden sm:inline">4K Stream</span>
                <span className="sm:hidden">TV</span>
              </Link>
            )}
            <Link href="/owner/login" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-[11px] sm:text-xs font-black whitespace-nowrap">
              Owner
            </Link>
          </div>
        </div>

        {/* Sticky Multi-Category Switcher Bar when viewing a Category Auction */}
        {parentSeries && siblingCategories.length > 0 && (
          <div className="border-t border-white/10 bg-[#06183a]/95">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                <Link
                  href={`/leagues/${parentSeries.id}`}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-sky-300 whitespace-nowrap shrink-0 flex items-center gap-1"
                  title={`Back to ${parentSeries.name}`}
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span className="hidden sm:inline">Back to</span>
                  <span className="uppercase">{parentSeries.name}</span>
                </Link>
                <span className="text-white/25 shrink-0 font-bold">|</span>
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
                          ? 'bg-amber-400 text-slate-950 shadow-sm'
                          : 'bg-white/5 hover:bg-white/15 text-slate-200 border border-white/10'
                      }`}
                    >
                      {isLive && (
                        <span className={`w-1.5 h-1.5 rounded-full ${isCurrent ? 'bg-red-600' : 'bg-red-400'} animate-pulse`} />
                      )}
                      <span>{sib.categoryLabel || sib.name}</span>
                    </Link>
                  );
                })}
              </div>

              <Link
                href="/leagues"
                className="hidden md:inline-flex items-center gap-1 text-[11px] font-bold text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <Layers className="w-3 h-3 text-blue-400" />
                <span>Directory</span>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-12 overflow-x-hidden">
        {/* Hero with Tournament-Specific Identity */}
        <section className="rounded-3xl bg-gradient-to-br from-[#071836] via-[#0D234B] to-[#081A3D] border border-blue-500/30 p-4 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 sm:gap-8 overflow-hidden">
          <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-5 min-w-0 flex-1 w-full">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
              {tournament.logoUrl ? (
                <img src={tournament.logoUrl} alt={tournament.name} className="w-full h-full object-cover" />
              ) : (
                <Trophy className="w-8 h-8 sm:w-9 sm:h-9 text-amber-400" />
              )}
            </div>
            <div className="space-y-2 min-w-0 flex-1 w-full">
              <div className="flex flex-wrap items-center gap-2">
                {tournament.categoryLabel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                    {tournament.categoryLabel}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black uppercase">
                  {tournament.sport} • Season {tournament.season}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                    scheduleBadge === 'LIVE NOW'
                      ? 'bg-red-600 text-white'
                      : scheduleBadge === 'STARTING SOON'
                      ? 'bg-amber-400 text-slate-950'
                      : scheduleBadge === 'COMPLETED'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-blue-500/20 text-blue-200 border border-blue-400/30'
                  }`}
                >
                  {scheduleBadge === 'LIVE NOW' && <Radio className="w-3 h-3 animate-pulse" />}
                  {scheduleBadge}
                </span>
                {tournament.organizerName && (
                  <span className="text-xs text-slate-300 font-medium break-words">Organized by {tournament.organizerName}</span>
                )}
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight break-words">{tournament.name}</h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl break-words">
                {tournament.description ||
                  (isSeriesLanding
                    ? 'Three categories. One championship. One unforgettable auction.'
                    : 'Official tournament public hub — inspect franchise purses, complete player pool, live auction stage, results & acquisition posters.')}
              </p>
            </div>
          </div>

          <div className={`grid ${isSeriesLanding ? 'grid-cols-2' : 'grid-cols-3'} gap-2 sm:gap-3 w-full lg:w-auto shrink-0`}>
            <div className="p-2.5 sm:p-4 rounded-2xl bg-white/5 border border-white/10 text-center min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase text-slate-400 block truncate">Franchises</span>
              <span className="text-xl sm:text-2xl font-black tabular-nums">{displayTeamsCount}</span>
            </div>
            <div className="p-2.5 sm:p-4 rounded-2xl bg-white/5 border border-white/10 text-center min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase text-slate-400 block truncate">Players</span>
              <span className="text-xl sm:text-2xl font-black tabular-nums">{displayPlayersCount}</span>
            </div>
            {!isSeriesLanding && (
              <div className="p-2.5 sm:p-4 rounded-2xl bg-white/5 border border-white/10 text-center min-w-0">
                <span className="text-[9px] sm:text-[10px] font-bold uppercase text-slate-400 block truncate">Sold</span>
                <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">{soldRecords.length}</span>
              </div>
            )}
          </div>
        </section>

        {/* Multi-Category Event Landing Cards when viewing a Parent Series */}
        {isSeriesLanding && (
          <section className="rounded-3xl bg-[#071836] border border-amber-400/35 p-4 sm:p-6 md:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 block">
                  Choose Your Auction Room
                </span>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-0.5">
                  Choose the auction you want to watch
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full bg-white/5 border border-white/15 text-xs font-bold text-slate-300">
                {childAuctions.length} Category Auctions
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {childAuctions.map((child: any) => {
                const cStage = child.lifecycleStage || child.auctions?.[0]?.status || child.status || 'UPCOMING';
                const cBadge =
                  child.scheduleStatus ||
                  (cStage === 'LIVE' ? 'LIVE NOW' : cStage === 'COMPLETED' ? 'COMPLETED' : 'UPCOMING');
                const isLive = cStage === 'LIVE' || cBadge === 'LIVE NOW';
                return (
                  <Link
                    key={child.id}
                    href={`/leagues/${child.id}`}
                    className={`p-5 sm:p-6 rounded-2xl border transition-all flex flex-col justify-between gap-5 ${
                      isLive
                        ? 'bg-gradient-to-br from-red-950/55 via-[#0b1f47] to-[#081633] border-red-400/70 hover:border-red-300 shadow-lg shadow-red-950/30'
                        : 'bg-[#041024]/85 border-blue-500/35 hover:border-amber-400/70'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black uppercase">
                          {child.categoryLabel || 'Category'}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                            isLive
                              ? 'bg-red-600 text-white'
                              : cBadge === 'STARTING SOON'
                              ? 'bg-amber-400 text-slate-950'
                              : cBadge === 'COMPLETED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-blue-500/20 text-blue-200 border border-blue-400/30'
                          }`}
                        >
                          {isLive && <Radio className="w-3 h-3 animate-pulse" />}
                          {cBadge}
                        </span>
                      </div>

                      <h3 className="text-xl font-black text-white uppercase tracking-tight">{child.name}</h3>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                          <span className="text-[10px] uppercase text-slate-400 font-bold block">Players</span>
                          <span className="text-base font-black text-white tabular-nums">{child._count?.players ?? 0}</span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                          <span className="text-[10px] uppercase text-slate-400 font-bold block">Franchises</span>
                          <span className="text-base font-black text-white tabular-nums">{child._count?.teams ?? 0}</span>
                        </div>
                      </div>

                      {child.scheduledAt && !isLive && cBadge !== 'COMPLETED' && (
                        <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Scheduled: {new Date(child.scheduledAt).toLocaleString()}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs font-black text-amber-300">
                      <span>{isLive ? 'Watch Live Auction' : 'View Auction'}</span>
                      <span>→</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Category-Specific Stage / Upcoming Preview / Completed Summary */}
        {!isSeriesLanding && snapshot && (
          <section id="live-stage" className="rounded-3xl bg-[#071836] border border-blue-500/25 p-5 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {effectiveStage === 'LIVE' ? (
                  <Radio className="w-5 h-5 text-red-400 animate-pulse" />
                ) : effectiveStage === 'PAUSED' ? (
                  <Pause className="w-5 h-5 text-amber-400" />
                ) : effectiveStage === 'COMPLETED' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : (
                  <Clock className="w-5 h-5 text-sky-400" />
                )}
                <h2 className="text-lg font-black">
                  {effectiveStage === 'LIVE'
                    ? 'Live Auction Stage (LIVE NOW)'
                    : effectiveStage === 'PAUSED'
                    ? 'Auction Paused'
                    : effectiveStage === 'COMPLETED'
                    ? 'Auction Completed — Final Summary'
                    : `Category Preview (${scheduleBadge})`}
                </h2>
              </div>
              <div className="flex items-center gap-2.5">
                {effectiveStage === 'LIVE' && activeLot && (
                  <span className="px-3 py-1 rounded-full bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-black tabular-nums">
                    Timer: {countdown}s
                  </span>
                )}
                <span className="text-xs text-slate-400 font-mono">{connectionState}</span>
              </div>
            </div>

            {effectiveStage === 'LIVE' && activeLot ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl bg-slate-800 border border-amber-400/40 overflow-hidden flex items-center justify-center shrink-0">
                    {activeLot.player.photoUrl ? (
                      <img src={activeLot.player.photoUrl} alt={activeLot.player.fullName} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-2xl font-black text-amber-300">{activeLot.player.fullName?.slice(0, 2)}</span>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                      {activeLot.player.playerNumber && activeLot.player.playerNumber > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                          PLAYER {formatPlayerNumber(activeLot.player.playerNumber)}
                        </span>
                      ) : null}
                      <span className="text-[10px] font-black uppercase text-amber-300">{activeLot.player.category}</span>
                    </div>
                    <h3 className="text-xl font-black">{activeLot.player.fullName}</h3>
                    <p className="text-xs text-slate-300">{activeLot.player.role}</p>
                  </div>
                </div>
                <div className="text-center">
                  <span className="text-[10px] uppercase text-slate-400 font-bold block">Current Highest Bid</span>
                  <span className="text-3xl font-black text-amber-300 tabular-nums">
                    ₹{Number(activeLot.currentBid || activeLot.basePrice).toLocaleString()}
                  </span>
                </div>
                <div className="text-right">
                  {activeLot.highestBidderTeamName ? (
                    <span className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-sm font-black inline-block">
                      Leading: {activeLot.highestBidderTeamName}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Opening at base price ₹{Number(activeLot.basePrice).toLocaleString()}</span>
                  )}
                </div>
              </div>
            ) : effectiveStage === 'COMPLETED' ? (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/25 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase text-emerald-300 block">Final Hammer Concluded</span>
                  <p className="text-sm text-slate-200 mt-0.5">
                    {soldRecords.length} players acquired across {teams.length} franchises. Explore finalized squads, purse spending, and SOLD posters below.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-200 text-xs font-black">
                  COMPLETED
                </span>
              </div>
            ) : effectiveStage === 'UPCOMING' ? (
              <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-400/25 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase text-sky-300 block">
                    {scheduleBadge} · Bidding Not Started Yet
                  </span>
                  <p className="text-sm text-slate-200 mt-0.5">
                    {tournament.scheduledAt
                      ? `Scheduled to start on ${new Date(tournament.scheduledAt).toLocaleString()}. `
                      : ''}
                    Explore the {teams.length} participating franchises and {players.length} registered players below before bidding opens.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-white/10 text-slate-200 text-xs font-black">
                  {scheduleBadge}
                </span>
              </div>
            ) : (
              <p className="text-sm text-slate-300">No active player currently on stage. Review squads, purse standings, and results below.</p>
            )}

            {resolvedId && (
              <div className="space-y-2.5">
                <ReactionLeaderboardBar tournamentId={resolvedId} />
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
                <FloatingReactionsOverlay tournamentId={resolvedId} />
              </div>
            )}
          </section>
        )}

        {!isSeriesLanding && !snapshot && resolvedId && (
          <section id="live-chat" className="rounded-3xl bg-[#071836] border border-blue-500/25 p-6 sm:p-8 space-y-4">
            <ReactionLeaderboardBar tournamentId={resolvedId} />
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
            <FloatingReactionsOverlay tournamentId={resolvedId} />
          </section>
        )}

        {/* Franchises & Purse Comparison */}
        {!isSeriesLanding && (
          <section className="space-y-4">
          <h2 className="text-xl font-black flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-400" />
            <span>Franchise Teams &amp; Squads ({teams.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {teams.map((t: any) => (
              <div key={t.id} className="p-5 rounded-2xl bg-[#071836] border border-blue-500/20 space-y-3">
                <div className="flex items-center gap-3">
                  <TeamShield abbreviation={t.abbreviation} name={t.name} color={t.color} size="sm" />
                  <div className="min-w-0">
                    <h3 className="font-black text-sm truncate">{t.name}</h3>
                    <p className="text-[11px] text-slate-400">{t.squadCount ?? t.purchases?.length ?? 0} Players Acquired</p>
                  </div>
                </div>
                <div className="flex justify-between text-xs pt-2 border-t border-white/10">
                  <span className="text-slate-400">Remaining: <strong className="text-emerald-400">₹{Number(t.remainingPurse).toLocaleString()}</strong></span>
                  <button
                    type="button"
                    onClick={() => setSelectedTeamForModal(t)}
                    className="text-blue-300 hover:text-white font-bold cursor-pointer"
                  >
                    Squad →
                  </button>
                </div>
              </div>
            ))}
          </div>
          {teams.length > 0 && <PublicBudgetComparison teams={teams} onSelectTeam={(t) => setSelectedTeamForModal(t)} />}
          </section>
        )}

        {/* Complete Searchable Player Pool (Dynamic Categories + Optional Stats Hidden When Blank) */}
        {!isSeriesLanding && (
          <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h2 className="text-xl font-black">Complete Player Pool ({filteredPlayers.length})</h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search players..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-2 rounded-xl bg-[#071836] border border-white/15 text-xs text-white placeholder-slate-400"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#071836] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#071836] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Roles</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#071836] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="AVAILABLE">Available</option>
                <option value="SOLD">Sold</option>
                <option value="UNSOLD">Unsold</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPlayers.map((p: any) => {
              const roleStats = getVisiblePlayerStats(p, showcaseConfig).slice(0, 3);
              return (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-[#071836] border border-blue-500/20 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                        {p.photoUrl ? (
                          <img src={p.photoUrl} alt={p.fullName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-sm font-black text-amber-300">{p.fullName?.slice(0, 2)}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          {p.playerNumber && p.playerNumber > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                              {formatPlayerNumber(p.playerNumber)}
                            </span>
                          ) : null}
                          <span className="text-[10px] font-black uppercase text-amber-300">{p.playerCategory}</span>
                        </div>
                        <h3 className="text-sm font-black truncate">{p.fullName}</h3>
                        <p className="text-[11px] text-slate-400">{String(p.role).replace('_', ' ')}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      p.auctionStatus === 'SOLD' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'
                    }`}>
                      {p.auctionStatus}
                    </span>
                  </div>

                  {roleStats.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 p-2 rounded-xl bg-white/5 text-center text-[11px]">
                      {roleStats.map((rs) => (
                        <div key={rs.key}>
                          <span className="text-[9px] uppercase text-slate-400 block truncate">{rs.label}</span>
                          <span className="font-black text-white">{String(rs.value)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                    <div>
                      <span className="text-slate-400">
                        {p.auctionStatus === 'SOLD' ? 'Sold: ' : 'Base: '}
                      </span>
                      <strong className="text-amber-300">
                        ₹{Number(p.auctionStatus === 'SOLD' ? p.soldPrice : p.basePrice).toLocaleString()}
                      </strong>
                      {p.soldToTeam && <span className="text-emerald-400 ml-1.5">({p.soldToTeam.abbreviation})</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerProfile(p)}
                      className="text-blue-300 hover:text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Showcase
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          </section>
        )}

        {/* Auction Results */}
        {!isSeriesLanding && players.length > 0 && <PublicAuctionResults players={players} teams={teams} onSelectTeam={(t) => setSelectedTeamForModal(t)} />}

        {/* Official SOLD Posters */}
        {soldRecords.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-black">Official SOLD Posters ({soldRecords.length})</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {soldRecords.map((rec, i) => (
                <div key={rec.purchaseId || i} className="p-4 rounded-2xl bg-[#071836] border border-white/10 flex items-center justify-between">
                  <div>
                    <h4 className="font-black text-sm">{rec.playerName}</h4>
                    <p className="text-xs text-slate-400">{rec.winningTeamName} • ₹{rec.finalPrice.toLocaleString()}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPosterData(rec)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Poster
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {selectedTeamForModal && (
        <PublicTeamSquadModal
          team={selectedTeamForModal}
          allTeams={teams}
          onSelectTeam={(t) => setSelectedTeamForModal(t)}
          onClose={() => setSelectedTeamForModal(null)}
        />
      )}
      {selectedPosterData && (
        <PublicPosterPreviewModal posterData={selectedPosterData} onClose={() => setSelectedPosterData(null)} />
      )}
      <PlayerShowcaseModal
        isOpen={!!selectedPlayerProfile}
        onClose={() => setSelectedPlayerProfile(null)}
        player={selectedPlayerProfile}
        showcaseConfig={showcaseConfig}
        customFields={customFields}
      />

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
    </div>
  );
}
