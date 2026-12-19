'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuctionStore } from '@/stores/auctionStore';
import { getSocket } from '@/lib/socket';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { RoyalStageBackdrop, RoyalDivider } from '@/components/ui/RoyalPrimitives';
import {
  Shield,
  Trophy,
  Users,
  Tv,
  Gavel,
  ArrowRight,
  Sparkles,
  Zap,
  BarChart3,
  Menu,
  X,
  Radio,
  ExternalLink,
  Wallet
} from 'lucide-react';
import { AuctionStatus, LotStatus, SOCKET_EVENTS } from '@auctionos/shared';

export default function HomePage() {
  const queryClient = useQueryClient();
  const { snapshot: socketSnapshot, connectionState, initSocket } = useAuctionStore();

  // Dynamic public tournament & category selection state (fetched from API — zero hardcoded IDs)
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Fetch all public tournaments & child category auctions dynamically
  const { data: publicTournamentsList = [], isLoading: isLoadingTournaments } = useQuery<any[]>({
    queryKey: ['public-tournaments-home'],
    queryFn: async () => {
      try {
        const res: any = await api.get('/tournaments/public?includeChildren=true');
        return res.data || [];
      } catch {
        return [];
      }
    }
  });

  // Build deduplicated list of selectable category / standalone tournaments
  const selectableTournaments = useMemo(() => {
    const map = new Map<string, any>();
    for (const t of publicTournamentsList) {
      if (t.isEventSeries && Array.isArray(t.childAuctions) && t.childAuctions.length > 0) {
        for (const c of t.childAuctions) {
          map.set(c.id, {
            ...c,
            season: t.season,
            sport: t.sport,
            parentName: t.name,
            parentId: t.id
          });
        }
      } else if (!t.isEventSeries) {
        map.set(t.id, t);
      }
    }
    const items = Array.from(map.values());
    const catRank = (item: any) => {
      const cat = String(item.categoryLabel || item.name || '').toUpperCase();
      if (cat.includes('LEGEND')) return 1;
      if (cat.includes('WOMEN')) return 3;
      if (cat.includes('MEN')) return 2;
      return 4;
    };
    return items.sort((a, b) => catRank(a) - catRank(b));
  }, [publicTournamentsList]);

  // Auto-select LIVE category first, otherwise first available category
  useEffect(() => {
    if (selectableTournaments.length === 0) return;
    if (selectedTournamentId && selectableTournaments.some((t) => t.id === selectedTournamentId)) {
      return;
    }
    const urlTid =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tournamentId')
        : null;
    const fromUrl = urlTid ? selectableTournaments.find((t) => t.id === urlTid) : null;
    const liveItem = selectableTournaments.find(
      (t) => t.lifecycleStage === 'LIVE' || t.auctions?.[0]?.status === 'LIVE'
    );
    setSelectedTournamentId((fromUrl || liveItem || selectableTournaments[0]).id);
  }, [selectableTournaments, selectedTournamentId]);

  const activeSelection = useMemo(
    () => selectableTournaments.find((t) => t.id === selectedTournamentId) || selectableTournaments[0] || null,
    [selectableTournaments, selectedTournamentId]
  );

  const activeTournamentId: string | null = activeSelection?.id || null;
  const activeAuctionId: string | null = activeSelection?.auctions?.[0]?.id || null;

  // Initialize Socket.IO connection dynamically scoped to selected auction
  useEffect(() => {
    if (activeAuctionId) {
      initSocket(activeAuctionId);
    }
  }, [activeAuctionId, initSocket]);

  // Keep dynamic public stats synced on live snapshot versions
  useEffect(() => {
    if (!socketSnapshot?.version || !activeTournamentId) return;
    queryClient.invalidateQueries({ queryKey: ['public-teams', activeTournamentId] });
    queryClient.invalidateQueries({ queryKey: ['public-players', activeTournamentId] });
  }, [socketSnapshot?.version, activeTournamentId, queryClient]);

  useEffect(() => {
    if (!activeTournamentId) return;
    const socket = getSocket();
    const onOwnerUpdated = (payload: any) => {
      if (payload?.tournamentId && payload.tournamentId !== activeTournamentId) return;
      queryClient.invalidateQueries({ queryKey: ['public-teams', activeTournamentId] });
    };
    socket.on(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    return () => {
      socket.off(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    };
  }, [activeTournamentId, queryClient]);

  // Fetch Public Auction Snapshot for instant REST hydration
  const { data: publicSnapshotData } = useQuery({
    queryKey: ['public-auction-snapshot', activeAuctionId],
    queryFn: async () => {
      if (!activeAuctionId) return null;
      try {
        const res: any = await api.get(`/auctions/${activeAuctionId}/public`);
        return res.data;
      } catch {
        return null;
      }
    },
    enabled: Boolean(activeAuctionId),
    refetchInterval: 15000
  });

  // Fetch Public Tournament Details
  const { data: tournamentData } = useQuery({
    queryKey: ['public-tournament', activeTournamentId],
    queryFn: async () => {
      if (!activeTournamentId) return null;
      try {
        const res: any = await api.get(`/tournaments/public/${activeTournamentId}`);
        return res.data;
      } catch {
        return null;
      }
    },
    enabled: Boolean(activeTournamentId)
  });

  // Fetch Public Teams & Rosters
  const { data: teamsData, isLoading: isLoadingTeams } = useQuery({
    queryKey: ['public-teams', activeTournamentId],
    queryFn: async () => {
      if (!activeTournamentId) return [];
      try {
        const res: any = await api.get(`/teams/tournament/${activeTournamentId}/public`);
        return res.data;
      } catch {
        return [];
      }
    },
    enabled: Boolean(activeTournamentId),
    refetchInterval: 15000
  });

  // Fetch Public Tournament Players
  const { data: playersData, isLoading: isLoadingPlayers } = useQuery({
    queryKey: ['public-players', activeTournamentId],
    queryFn: async () => {
      if (!activeTournamentId) return [];
      try {
        const res: any = await api.get(`/players/tournament/${activeTournamentId}/public`);
        return res.data;
      } catch {
        return [];
      }
    },
    enabled: Boolean(activeTournamentId),
    refetchInterval: 15000
  });

  // Prefer live Socket.IO snapshot when scoped to the currently selected auction
  const scopedSocketSnapshot =
    socketSnapshot && (!activeAuctionId || socketSnapshot.auctionId === activeAuctionId)
      ? socketSnapshot
      : null;
  const snapshot = scopedSocketSnapshot || publicSnapshotData;

  const tournament = tournamentData || {
    id: activeTournamentId || '',
    name: activeSelection?.name || 'GOKUL CUP — SEASON 2',
    sport: activeSelection?.sport || 'Cricket',
    season: activeSelection?.season || 'Season 2',
    settings: activeSelection?.settings || null
  };

  const teams: any[] = useMemo(() => {
    if (Array.isArray(teamsData) && teamsData.length > 0) return teamsData;
    return snapshot?.teams || [];
  }, [teamsData, snapshot]);

  const players: any[] = useMemo(() => {
    if (Array.isArray(playersData) && playersData.length > 0) return playersData;
    const fallbackLots = (snapshot as any)?.lots || (snapshot as any)?.nextLots || [];
    return fallbackLots.map((l: any) => ({
      id: l.player?.id || l.playerId || l.id,
      status: l.status === LotStatus.SOLD ? 'SOLD' : 'AVAILABLE'
    }));
  }, [playersData, snapshot]);

  const isLive = snapshot?.status === AuctionStatus.LIVE;
  const initialPurseExample =
    teams[0]?.initialPurse ??
    tournamentData?.settings?.initialPurse ??
    activeSelection?.settings?.initialPurse ??
    null;

  const isMetricsLoading =
    !isMounted ||
    isLoadingTournaments ||
    (Boolean(activeTournamentId) && (isLoadingTeams || isLoadingPlayers));

  const categoryHubHref = activeTournamentId ? `/leagues/${activeTournamentId}` : '/leagues';

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const navLinks = [
    { id: 'players', label: 'Players', href: categoryHubHref },
    { id: 'teams', label: 'Teams', href: categoryHubHref },
    { id: 'budgets', label: 'Budgets', href: categoryHubHref },
    { id: 'sold-gallery', label: 'SOLD Gallery', href: categoryHubHref },
    { id: 'results', label: 'Results', href: categoryHubHref }
  ];

  return (
    <div className="min-h-screen royal-stage-bg text-royal-softCream flex flex-col justify-between relative overflow-x-hidden">
      <RoyalStageBackdrop />

      {/* ======================================================== */}
      {/* 1. TOP NAVIGATION BAR                                    */}
      {/* ======================================================== */}
      <header className="sticky top-0 z-40 royal-burgundy-bar backdrop-blur-xl transition-all">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Logo & Tournament Pill */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
              <AuctionOSLogo variant="color" size="md" className="group-hover:scale-[1.03] transition-transform" />
            </Link>

            <div className="hidden xl:inline-flex items-center gap-2 bg-royal-maroon/90 px-3 py-1.5 rounded-full border border-royal-gold/60 text-xs font-bold text-royal-antique shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-royal-antique" />
              <span className="tracking-wide uppercase text-[10px]">{tournament.name}</span>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 text-xs font-bold text-royal-parchment/90">
            <button
              type="button"
              onClick={() => scrollToSection('live-arena')}
              className="px-3 py-2 rounded-xl hover:text-royal-cream hover:bg-royal-maroon/70 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5 text-royal-antique animate-pulse" />
              <span>Live</span>
            </button>
            {navLinks.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="px-3 py-2 rounded-xl hover:text-royal-cream hover:bg-royal-maroon/70 transition-colors flex items-center gap-1.5"
              >
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>

          {/* Access Portals (Public Directory, Owner & Host Login) */}
          <div className="hidden sm:flex items-center gap-2.5">
            <Link
              href="/leagues"
              className="px-3.5 py-2 rounded-xl bg-royal-antique/15 hover:bg-royal-antique/25 text-royal-antique hover:text-white border border-royal-gold/60 text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5"
            >
              <Trophy className="w-3.5 h-3.5 text-royal-antique" />
              <span>All Tournaments</span>
            </Link>

            <Link
              href="/owner/login"
              className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream border border-royal-gold/60 text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-royal-antique" />
              <span>Owner Login</span>
            </Link>

            <Link
              href="/host/login"
              className="px-3.5 py-2 rounded-xl btn-royal-crimson text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5"
            >
              <Gavel className="w-3.5 h-3.5 text-royal-antique" />
              <span>Host Login</span>
            </Link>
          </div>

          {/* Mobile Menu Hamburger Toggle */}
          <div className="lg:hidden flex items-center gap-2">
            <Link
              href="/leagues"
              className="px-2.5 py-1.5 btn-royal-crimson rounded-xl text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer"
            >
              <Radio className="w-3 h-3 animate-pulse text-royal-antique" />
              <span>Spectator</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl bg-royal-maroon border border-royal-gold/50 text-royal-cream hover:bg-royal-red"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-royal-burgundy border-b border-royal-gold/50 px-4 py-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 text-xs font-bold text-royal-cream">
              <button
                type="button"
                onClick={() => scrollToSection('live-arena')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Radio className="w-4 h-4 text-royal-antique" />
                <span>Live Arena</span>
              </button>
              <Link
                href={categoryHubHref}
                onClick={() => setMobileMenuOpen(false)}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Trophy className="w-4 h-4 text-emerald-400" />
                <span>Player Pool</span>
              </Link>
              <Link
                href={categoryHubHref}
                onClick={() => setMobileMenuOpen(false)}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Users className="w-4 h-4 text-royal-antique" />
                <span>Franchises</span>
              </Link>
              <Link
                href={categoryHubHref}
                onClick={() => setMobileMenuOpen(false)}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Wallet className="w-4 h-4 text-royal-gold" />
                <span>Budgets</span>
              </Link>
              <Link
                href={categoryHubHref}
                onClick={() => setMobileMenuOpen(false)}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Sparkles className="w-4 h-4 text-royal-antique" />
                <span>SOLD Posters</span>
              </Link>
              <Link
                href={categoryHubHref}
                onClick={() => setMobileMenuOpen(false)}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <BarChart3 className="w-4 h-4 text-emerald-300" />
                <span>Results</span>
              </Link>
            </div>

            <div className="pt-2 border-t border-royal-gold/30 flex flex-col gap-2">
              <Link
                href="/owner/login"
                className="w-full py-3 bg-gradient-to-b from-royal-emerald to-royal-forest border border-royal-gold text-royal-softCream rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2"
              >
                <Shield className="w-4 h-4 text-royal-antique" />
                <span>Franchise Owner Login</span>
              </Link>
              <Link
                href="/host/login"
                className="w-full py-3 btn-royal-crimson rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2"
              >
                <Gavel className="w-4 h-4 text-royal-antique" />
                <span>Auctioneer / Host Login</span>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 flex flex-col">
        {/* ======================================================== */}
        {/* 2. HERO SECTION + 3. LIVE STATISTICS CARDS               */}
        {/* ======================================================== */}
        <section className="relative z-10 pt-10 pb-14 lg:pt-14 lg:pb-16 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto text-center space-y-6">
            {/* Official Tournament Pill */}
            <div className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-royal-burgundy/85 border border-royal-gold/70 text-[10px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest text-royal-antique shadow-lg max-w-full">
              <span className="w-2 h-2 rounded-full bg-royal-antique animate-ping shrink-0" />
              <span className="truncate">Official {tournament.name} Hub</span>
            </div>

            {/* Main Title & Subtitle */}
            <div className="space-y-3">
              <h1 className="text-4xl sm:text-6xl lg:text-7xl font-display font-black tracking-tight text-royal-softCream leading-none uppercase">
                AUCTION<span className="text-royal-antique">OS</span>
              </h1>
              <p className="text-base sm:text-2xl font-serif-royal font-bold text-transparent bg-clip-text bg-gradient-to-r from-royal-cream via-royal-antique to-royal-gold tracking-wide uppercase">
                THE ULTIMATE CRICKET AUCTION EXPERIENCE
              </p>
              <p className="text-xs sm:text-sm font-bold text-royal-antique tracking-wider uppercase">
                &ldquo;Every Bid. Every Team. Every Moment.&rdquo;
              </p>
            </div>

            <RoyalDivider className="max-w-md mx-auto" />

            {/* Supporting Copy */}
            <p className="text-sm sm:text-base text-royal-parchment/90 max-w-2xl mx-auto leading-relaxed font-medium">
              Explore live auction bidding, search the complete player pool, inspect franchise squads and purse comparisons, and download official SOLD posters — no account required.
            </p>

            {/* PRIMARY CTAS: SPECTATOR DISCOVERY & DIRECT LOGINS */}
            <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-xl mx-auto">
              <Link
                href="/leagues"
                className="w-full sm:w-auto px-8 py-4 btn-royal-crimson font-black text-sm uppercase tracking-wider rounded-2xl shadow-glow-gold hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2.5 group cursor-pointer"
              >
                <Zap className="w-4 h-4 text-royal-antique fill-royal-antique" />
                <span>Spectator • Explore Live Auctions</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/owner/login"
                className="w-full sm:w-auto px-5 py-4 bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream font-bold text-xs uppercase tracking-wider rounded-2xl border border-royal-gold/75 transition-all flex items-center justify-center gap-2 shadow-md"
              >
                <Shield className="w-4 h-4 text-royal-antique" />
                <span>Franchise Owner</span>
              </Link>

              <Link
                href="/host/login"
                className="w-full sm:w-auto px-5 py-4 parchment-card hover:bg-white text-royal-brown font-black text-xs uppercase tracking-wider rounded-2xl transition-all flex items-center justify-center gap-2"
              >
                <Gavel className="w-4 h-4 text-royal-red" />
                <span>Host Login</span>
              </Link>
            </div>

            {/* 3. LIVE STATISTICS BAR */}
            <div className="pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto">
              <div className="parchment-card p-4 rounded-2xl text-center">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-admin-muted block">
                  Franchise Teams
                </span>
                <span className="text-xl sm:text-2xl font-black text-royal-brown">
                  {isMetricsLoading ? '—' : `${teams.length} Teams`}
                </span>
              </div>
              <div className="parchment-card p-4 rounded-2xl text-center">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-admin-muted block">
                  Player Pool
                </span>
                <span className="text-xl sm:text-2xl font-black text-royal-brown">
                  {isMetricsLoading ? '—' : `${players.length} Cricketers`}
                </span>
              </div>
              <div className="parchment-card p-4 rounded-2xl text-center">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-admin-muted block">
                  Initial Purse
                </span>
                <span className="text-xl sm:text-2xl font-black text-royal-red">
                  {isMetricsLoading || initialPurseExample === null
                    ? '—'
                    : `₹${Number(initialPurseExample).toLocaleString()}`}
                </span>
              </div>
              <div className="parchment-card p-4 rounded-2xl text-center">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-admin-muted block">
                  Broadcast Feed
                </span>
                <span className="text-xl sm:text-2xl font-black text-royal-emerald">
                  {isLive ? 'LIVE NOW' : connectionState === 'CONNECTED' ? 'Synced' : 'Ready'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================== */}
        {/* 4. LIVE AUCTION SECTION                                  */}
        {/* ======================================================== */}
        <section id="live-arena" className="relative z-10 py-10 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30">
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-royal-antique animate-ping" />
                  <span className="text-xs font-black uppercase tracking-wider text-royal-antique">
                    {isLive ? 'Live On Air • Bidding Open' : `Auction Status: ${snapshot?.status || 'READY'}`}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-display font-bold text-royal-softCream tracking-tight uppercase">
                  {tournament.name} Live Bidding Stage
                </h2>
                <p className="text-xs sm:text-sm text-royal-parchment/90">
                  Real-time lot spotlight, active bidding ticker, and recent hammer drops.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {activeTournamentId && (
                  <Link
                    href={categoryHubHref}
                    className="px-4 py-3 parchment-card hover:bg-white text-royal-brown font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all"
                  >
                    <Radio className="w-4 h-4 text-royal-red" />
                    <span>Open Category Hub</span>
                  </Link>
                )}
                <Link
                  href={activeSelection?.parentId ? `/leagues/${activeSelection.parentId}` : '/leagues'}
                  className="px-5 py-3 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Tv className="w-4 h-4 text-royal-antique" />
                  <span>Explore Tournaments &amp; Categories</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Spectator Category / Tournament Switcher */}
            {selectableTournaments.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-2xl bg-[#2A0609]/90 border border-[#B77B28]/50">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#F0C56C] px-2">
                  Select Auction:
                </span>
                {selectableTournaments.map((item: any) => {
                  const isSelected = item.id === activeTournamentId;
                  const isCatLive =
                    item.lifecycleStage === 'LIVE' || item.auctions?.[0]?.status === 'LIVE';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedTournamentId(item.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#452016] shadow-md'
                          : 'bg-[#560D12] hover:bg-[#650F13] text-[#FFF7E6] border border-[#B77B28]/45'
                      }`}
                    >
                      {isCatLive && (
                        <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-[#B51E22]' : 'bg-red-400'} animate-pulse`} />
                      )}
                      <span>{item.name}</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isSelected ? 'bg-[#452016]/15 text-[#452016]' : 'bg-black/25 text-[#F0C56C]'}`}>
                        {item._count?.players ?? 0} Players
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* ======================================================== */}
      {/* 5. FOOTER WITH ORGANIZERS & OFFICIAL ACCESS LINKS        */}
      {/* ======================================================== */}
      <footer className="relative z-10 border-t border-royal-gold/30 bg-royal-burgundy/95 text-xs text-royal-parchment">
        <div className="py-8 sm:py-10 px-4 sm:px-6 lg:px-8 border-b border-royal-gold/30">
          <div className="max-w-5xl mx-auto text-center space-y-1.5">
            <span className="text-[10px] font-black uppercase tracking-widest text-royal-antique block mb-1">
              Presented By
            </span>
            <h3 className="text-lg font-serif-royal font-bold text-royal-softCream">
              SHREE GOREGAON KVO JAIN PRAGATI MANDAL
            </h3>
            <p className="text-lg font-serif-royal font-bold text-royal-softCream">
              GKUG — Goregaon Kutchi United Group
            </p>
          </div>
        </div>

        <div className="py-7 px-6">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AuctionOSLogo variant="color" size="sm" />
              <div>
                <span className="font-bold text-royal-cream">Official Platform</span> • {tournament.name}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-bold">
              <Link href="/owner/login" className="hover:text-royal-antique transition-colors">
                Franchise Owner Access
              </Link>
              <span className="text-royal-gold/50">•</span>
              <Link href="/host/login" className="hover:text-royal-antique transition-colors">
                Host / Auctioneer Desk
              </Link>
              <span className="text-royal-gold/50">•</span>
              <Link href="/leagues" className="hover:text-royal-antique transition-colors">
                Spectator Directory
              </Link>
              <span className="text-royal-gold/50">•</span>
              <a
                href="https://www.instagram.com/auctionos?knvt=MXN2d2JhZDVlOXpocw=="
                target="_blank"
                rel="noopener noreferrer"
                aria-label="AuctionOS on Instagram"
                className="inline-flex items-center gap-1 hover:text-royal-antique transition-colors"
              >
                AuctionOS Instagram
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-royal-gold/25 text-center text-[11px] text-royal-parchment/70">
            Powered by AuctionOS — Official Royal Cricket Auction Platform. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
