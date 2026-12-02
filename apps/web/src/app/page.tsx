'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuctionStore } from '@/stores/auctionStore';
import { TeamShield } from '@/components/ui/TeamShield';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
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
  loadStoredGuestSession
} from '@/components/chat/GuestJoinModal';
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
  Search,
  Download,
  Eye,
  Menu,
  X,
  Radio,
  ExternalLink,
  Wallet,
  Clock,
  Activity,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { AuctionStatus, LotStatus } from '@auctionos/shared';

const TOURNAMENT_ID = '91a2b2c4-681a-40fe-8baf-253405f502f8';
const DEFAULT_AUCTION_ID = '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';

export default function HomePage() {
  const queryClient = useQueryClient();
  const { snapshot: socketSnapshot, connectionState, initSocket } = useAuctionStore();

  // Navigation & Filter UI state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllPlayers, setShowAllPlayers] = useState(false);
  const [selectedTeamForModal, setSelectedTeamForModal] = useState<any | null>(null);
  const [selectedPosterData, setSelectedPosterData] = useState<SoldPosterData | null>(null);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestSession, setGuestSession] = useState<GuestChatSession | null>(null);

  // Restore saved guest session on reload
  useEffect(() => {
    setGuestSession(loadStoredGuestSession(TOURNAMENT_ID));
  }, []);

  // Initialize Socket.IO connection for live public updates
  useEffect(() => {
    initSocket(DEFAULT_AUCTION_ID);
  }, [initSocket]);

  // Keep public REST rosters, player statuses & sold gallery synced on live snapshot versions
  useEffect(() => {
    if (!socketSnapshot?.version) return;
    queryClient.invalidateQueries({ queryKey: ['public-teams', TOURNAMENT_ID] });
    queryClient.invalidateQueries({ queryKey: ['public-players', TOURNAMENT_ID] });
  }, [socketSnapshot?.version, queryClient]);

  // Fetch initial Public Auction Snapshot for instant REST hydration
  const { data: publicSnapshotData } = useQuery({
    queryKey: ['public-auction-snapshot', DEFAULT_AUCTION_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/auctions/${DEFAULT_AUCTION_ID}/public`);
        return res.data;
      } catch {
        return null;
      }
    },
    refetchInterval: 15000
  });

  // Fetch Public Tournament Details
  const { data: tournamentData } = useQuery({
    queryKey: ['public-tournament', TOURNAMENT_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/tournaments/public/${TOURNAMENT_ID}`);
        return res.data;
      } catch {
        return null;
      }
    }
  });

  // Fetch Public Teams & Rosters (authoritative purses + active purchases)
  const { data: teamsData } = useQuery({
    queryKey: ['public-teams', TOURNAMENT_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/teams/tournament/${TOURNAMENT_ID}/public`);
        return res.data;
      } catch {
        return [];
      }
    },
    refetchInterval: 15000
  });

  // Fetch Public Tournament Players (sanitized, with auctionStatus + winning team)
  const { data: playersData } = useQuery({
    queryKey: ['public-players', TOURNAMENT_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/players/tournament/${TOURNAMENT_ID}/public`);
        return res.data;
      } catch {
        return [];
      }
    },
    refetchInterval: 15000
  });

  // Prefer live Socket.IO snapshot when available, fallback to public REST snapshot
  const snapshot = socketSnapshot || publicSnapshotData;

  const tournament = tournamentData || {
    id: TOURNAMENT_ID,
    name: 'Gokul Cup 2027 — Season 2',
    sport: 'Cricket',
    season: '2027',
    location: 'Wankhede Stadium, Mumbai',
    description: 'Premier competitive cricket player auction and franchise championship.'
  };

  // Authoritative teams list merged with live socket purse changes if present
  const teams: any[] = useMemo(() => {
    const baseTeams: any[] =
      Array.isArray(teamsData) && teamsData.length > 0
        ? teamsData
        : snapshot?.teams || [];

    if (!snapshot?.teams || baseTeams === snapshot.teams) {
      return baseTeams;
    }

    // Overlay real-time snapshot purse updates onto full team roster records
    return baseTeams.map((t) => {
      const liveTeam = snapshot.teams?.find((st: any) => (st.teamId || st.id) === t.id);
      if (!liveTeam) return t;
      const initialPurse = Number(t.initialPurse ?? liveTeam.initialPurse ?? 50000);
      const remainingPurse = Number(liveTeam.remainingPurse ?? t.remainingPurse ?? initialPurse);
      return {
        ...t,
        initialPurse,
        remainingPurse,
        spentPurse: initialPurse - remainingPurse,
        squadCount: t.purchases?.length ?? liveTeam.squadCount ?? 0
      };
    });
  }, [teamsData, snapshot]);

  // Authoritative player pool normalized cleanly
  const players: any[] = useMemo(() => {
    if (Array.isArray(playersData) && playersData.length > 0) {
      return playersData.map((p: any) => {
        const activePurchase = p.purchases?.[0] || null;
        const auctionStatus =
          p.auctionStatus ||
          (activePurchase
            ? 'SOLD'
            : snapshot?.currentLot?.player?.id === p.id
            ? 'ACTIVE'
            : p.lots?.[0]?.status === 'UNSOLD'
            ? 'UNSOLD'
            : 'AVAILABLE');
        return {
          ...p,
          auctionStatus,
          isSold: auctionStatus === 'SOLD',
          soldPrice: p.soldPrice ?? (activePurchase ? Number(activePurchase.purchasePrice) : null),
          soldToTeam: p.soldToTeam ?? activePurchase?.team ?? null
        };
      });
    }

    const fallbackLots = (snapshot as any)?.lots || (snapshot as any)?.nextLots || [];
    return fallbackLots.map((l: any) => ({
      id: l.player?.id || l.playerId || l.id,
      fullName: l.player?.fullName || l.playerName,
      role: l.player?.role || l.playerRole,
      playerCategory: l.player?.category || l.player?.playerCategory || 'Regular',
      basePrice: l.basePrice,
      photoUrl: l.player?.photoUrl || l.photoUrl,
      auctionStatus: l.status === LotStatus.SOLD ? 'SOLD' : l.status === LotStatus.UNSOLD ? 'UNSOLD' : 'AVAILABLE',
      isSold: l.status === LotStatus.SOLD,
      soldPrice: l.soldPrice,
      soldToTeam: l.soldToTeam
    }));
  }, [playersData, snapshot]);

  // Multi-faceted filtered players
  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p: any) => {
      const matchesSearch =
        !q ||
        p.fullName?.toLowerCase().includes(q) ||
        p.role?.toLowerCase().replace(/_/g, ' ').includes(q) ||
        p.city?.toLowerCase().includes(q) ||
        p.playerCategory?.toLowerCase().includes(q) ||
        p.soldToTeam?.name?.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      // Group filter (Legends / Men / Women)
      const cat = String(p.playerCategory || '').toLowerCase();
      if (groupFilter === 'LEGENDS' && !cat.includes('legend') && !cat.includes('marquee')) {
        return false;
      }
      if (groupFilter === 'MEN' && (!cat.includes('men') || cat.includes('women'))) {
        return false;
      }
      if (groupFilter === 'WOMEN' && !cat.includes('women')) {
        return false;
      }

      // Role filter
      const role = String(p.role || '').toUpperCase();
      if (roleFilter === 'BATSMAN' && !role.includes('BATSMAN')) return false;
      if (roleFilter === 'BOWLER' && !role.includes('BOWLER')) return false;
      if (roleFilter === 'ALL_ROUNDER' && !role.includes('ALL_ROUNDER')) return false;
      if (roleFilter === 'WICKET_KEEPER' && !role.includes('WICKET_KEEPER')) return false;

      // Status filter
      const status = p.auctionStatus || 'AVAILABLE';
      if (statusFilter === 'AVAILABLE' && status !== 'AVAILABLE' && status !== 'ACTIVE') return false;
      if (statusFilter === 'SOLD' && status !== 'SOLD') return false;
      if (statusFilter === 'UNSOLD' && status !== 'UNSOLD') return false;

      return true;
    });
  }, [players, searchQuery, groupFilter, roleFilter, statusFilter]);

  // Completed SOLD records merged from authoritative players + live snapshot recentSoldLots
  const soldRecords = useMemo(() => {
    const fromPlayers = players
      .filter((p: any) => p.auctionStatus === 'SOLD' || p.isSold)
      .map((p: any) => ({
        purchaseId: p.purchases?.[0]?.id,
        lotId: p.lots?.[0]?.id || p.id,
        lotNumber: p.lots?.[0]?.sequenceOrder,
        playerName: p.fullName,
        playerRole: p.role || 'ALL_ROUNDER',
        playerCategory: p.playerCategory || 'Regular',
        photoUrl: p.photoUrl,
        soldPrice: Number(p.soldPrice || 0),
        teamName: p.soldToTeam?.name || 'Franchise',
        teamAbbr: p.soldToTeam?.abbreviation || 'FRN',
        teamColor: p.soldToTeam?.color || '#1677FF'
      }));

    if (fromPlayers.length > 0) return fromPlayers;

    return (snapshot?.recentSoldLots || []).map((l: any) => ({
      purchaseId: l.purchaseId,
      lotId: l.lotId || l.id,
      lotNumber: l.lotNumber || l.sequenceOrder,
      playerName: l.playerName,
      playerRole: l.playerRole || 'ALL_ROUNDER',
      playerCategory: l.playerCategory || 'Regular',
      photoUrl: l.playerPhoto || l.photoUrl,
      soldPrice: Number(l.soldPrice || 0),
      teamName: l.teamName || 'Franchise',
      teamAbbr: l.teamAbbr || 'FRN',
      teamColor: l.teamColor || '#1677FF'
    }));
  }, [players, snapshot]);

  // Recent bidding activity from live lot + recent bids
  const recentBids = useMemo(() => {
    const currentBids = snapshot?.currentLot?.bidHistory || [];
    if (currentBids.length > 0) return currentBids.slice(0, 6);
    return (snapshot?.recentBids || []).slice(0, 6);
  }, [snapshot]);

  const isLive = snapshot?.status === AuctionStatus.LIVE;
  const currentLot = snapshot?.currentLot;
  const leadingTeam = currentLot?.highestBidderTeamId
    ? teams.find((t) => t.id === currentLot.highestBidderTeamId)
    : null;

  const initialPurseExample = teams[0]?.initialPurse ? Number(teams[0].initialPurse) : 50000;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const resetPlayerFilters = () => {
    setGroupFilter('ALL');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const visiblePlayers = showAllPlayers ? filteredPlayers : filteredPlayers.slice(0, 8);

  const navItems = [
    { id: 'live-arena', label: 'Live', isLive: true },
    { id: 'player-pool', label: 'Players' },
    { id: 'franchises', label: 'Teams' },
    { id: 'budgets', label: 'Budgets' },
    { id: 'sold-gallery', label: 'SOLD Gallery' },
    { id: 'results', label: 'Results' }
  ];

  return (
    <div className="min-h-screen bg-[#06152F] text-white flex flex-col justify-between relative overflow-x-hidden selection:bg-[#1677FF] selection:text-white">
      {/* Stadium Floodlights & Ambient Glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-32 left-1/4 w-[600px] h-[500px] bg-[#1677FF]/15 rounded-full blur-[140px]" />
        <div className="absolute -top-40 right-1/4 w-[500px] h-[500px] bg-[#F5C65A]/10 rounded-full blur-[150px]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] bg-blue-900/10 rounded-full blur-[160px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#06152F]/70 to-[#030B18]" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 50%, #1677FF 1px, transparent 1px), linear-gradient(to right, #FFFFFF 1px, transparent 1px)',
            backgroundSize: '48px 48px, 96px 96px'
          }}
        />
      </div>

      {/* ======================================================== */}
      {/* 1. PUBLIC TOP NAVIGATION BAR                             */}
      {/* ======================================================== */}
      <header className="sticky top-0 z-40 bg-[#06152F]/90 backdrop-blur-xl border-b border-blue-500/15 transition-all">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Logo & Tournament Pill */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
              <AuctionOSLogo variant="color" size="md" className="group-hover:scale-[1.03] transition-transform" />
            </Link>

            <div className="hidden xl:inline-flex items-center gap-2 bg-[#0B2144]/80 px-3 py-1.5 rounded-full border border-[#F5C65A]/30 text-xs font-bold text-[#F5C65A]">
              <Sparkles className="w-3.5 h-3.5 text-[#F5C65A]" />
              <span className="tracking-wide uppercase text-[10px]">Gokul Cup 2027</span>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 text-xs font-bold text-[#AFC4E4]">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => scrollToSection(item.id)}
                className="px-3 py-2 rounded-xl hover:text-white hover:bg-blue-500/10 transition-colors flex items-center gap-1.5"
              >
                {item.isLive && <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Access Portals (Public Directory, Owner & Host Login) */}
          <div className="hidden sm:flex items-center gap-2.5">
            <Link href="/leagues">
              <button className="px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 hover:text-white border border-amber-400/30 text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>All Tournaments</span>
              </button>
            </Link>

            <Link href="/owner/login">
              <button className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 hover:text-white border border-blue-500/30 text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#1677FF]" />
                <span>Owner Login</span>
              </button>
            </Link>

            <Link href="/host/login">
              <button className="px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-300 hover:text-white border border-red-500/30 text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5">
                <Gavel className="w-3.5 h-3.5 text-red-400" />
                <span>Host Login</span>
              </button>
            </Link>
          </div>

          {/* Mobile Menu Hamburger Toggle */}
          <div className="lg:hidden flex items-center gap-2">
            <Link href={`/display/${DEFAULT_AUCTION_ID}`} target="_blank">
              <button className="px-2.5 py-1.5 bg-red-600 text-white rounded-xl text-[11px] font-black uppercase flex items-center gap-1">
                <Radio className="w-3 h-3 animate-pulse" />
                <span>Watch</span>
              </button>
            </Link>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl bg-[#0B2144] border border-blue-500/20 text-[#AFC4E4] hover:text-white"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#06152F] border-b border-blue-500/20 px-4 py-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                onClick={() => scrollToSection('live-arena')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Radio className="w-4 h-4 text-red-500" />
                <span>Live Arena</span>
              </button>
              <button
                onClick={() => scrollToSection('player-pool')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Trophy className="w-4 h-4 text-emerald-400" />
                <span>Player Pool</span>
              </button>
              <button
                onClick={() => scrollToSection('franchises')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Users className="w-4 h-4 text-[#1677FF]" />
                <span>Franchises</span>
              </button>
              <button
                onClick={() => scrollToSection('budgets')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Wallet className="w-4 h-4 text-[#F5C65A]" />
                <span>Budgets</span>
              </button>
              <button
                onClick={() => scrollToSection('sold-gallery')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Sparkles className="w-4 h-4 text-[#F5C65A]" />
                <span>SOLD Posters</span>
              </button>
              <button
                onClick={() => scrollToSection('results')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <BarChart3 className="w-4 h-4 text-blue-300" />
                <span>Results</span>
              </button>
            </div>

            <div className="pt-2 border-t border-blue-500/15 flex flex-col gap-2">
              <Link href="/owner/login" className="w-full">
                <button className="w-full py-3 bg-[#1677FF] hover:bg-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2">
                  <Shield className="w-4 h-4" />
                  <span>Franchise Owner Login</span>
                </button>
              </Link>
              <Link href="/host/login" className="w-full">
                <button className="w-full py-3 bg-[#0B2144] border border-red-500/40 text-red-300 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2">
                  <Gavel className="w-4 h-4 text-red-400" />
                  <span>Auctioneer / Host Login</span>
                </button>
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* ======================================================== */}
      {/* 2. HERO SECTION — THE ULTIMATE CRICKET AUCTION           */}
      {/* ======================================================== */}
      <section className="relative z-10 pt-10 pb-14 lg:pt-14 lg:pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          {/* Official Tournament Pill */}
          <div className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-[#0B2144]/80 border border-[#F5C65A]/40 text-[10px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest text-[#F5C65A] shadow-lg shadow-black/40 max-w-full">
            <span className="w-2 h-2 rounded-full bg-[#F5C65A] animate-ping shrink-0" />
            <span className="truncate">Official Gokul Cup 2027 • Season 2 Hub</span>
          </div>

          {/* Main Title & Subtitle */}
          <div className="space-y-3">
            <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-none">
              AUCTION<span className="text-[#1677FF]">OS</span>
            </h1>
            <p className="text-base sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-[#AFC4E4] to-[#F5C65A] tracking-wide uppercase">
              THE ULTIMATE CRICKET AUCTION EXPERIENCE
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#F5C65A] tracking-wider uppercase">
              &ldquo;Every Bid. Every Team. Every Moment.&rdquo;
            </p>
          </div>

          {/* Supporting Copy */}
          <p className="text-sm sm:text-base text-[#AFC4E4] max-w-2xl mx-auto leading-relaxed font-medium">
            Explore live auction bidding, search the complete player pool, inspect franchise squads and purse comparisons, and download official SOLD posters — no account required.
          </p>

          {/* PRIMARY CTAS: CONTINUE AS GUEST & DIRECT LOGINS */}
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-xl mx-auto">
            <button
              type="button"
              onClick={() => {
                if (!guestSession) {
                  setShowGuestModal(true);
                } else {
                  scrollToSection('live-arena');
                }
              }}
              className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-[#1677FF] via-blue-500 to-[#1677FF] hover:from-blue-600 hover:to-blue-500 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-[#1677FF]/40 hover:shadow-[#1677FF]/60 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2.5 border border-blue-400/30 group cursor-pointer"
            >
              <Zap className="w-4 h-4 text-yellow-300 fill-yellow-300" />
              <span>{guestSession ? `LIVE ARENA (${guestSession.displayName})` : 'CONTINUE AS GUEST'}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>

            <Link href="/owner/login" className="w-full sm:w-auto">
              <button className="w-full px-5 py-4 bg-[#0B2144] hover:bg-[#0E2A56] text-white font-bold text-xs uppercase tracking-wider rounded-2xl border border-blue-500/30 hover:border-[#1677FF] transition-all flex items-center justify-center gap-2">
                <Shield className="w-4 h-4 text-[#1677FF]" />
                <span>Franchise Owner</span>
              </button>
            </Link>

            <Link href="/host/login" className="w-full sm:w-auto">
              <button className="w-full px-5 py-4 bg-[#0B2144] hover:bg-[#0E2A56] text-white font-bold text-xs uppercase tracking-wider rounded-2xl border border-red-500/30 hover:border-red-500 transition-all flex items-center justify-center gap-2">
                <Gavel className="w-4 h-4 text-red-400" />
                <span>Host Login</span>
              </button>
            </Link>
          </div>

          {/* Quick Metrics Bar */}
          <div className="pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto">
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
                Franchise Teams
              </span>
              <span className="text-xl sm:text-2xl font-black text-white">
                {teams.length} Teams
              </span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
                Player Pool
              </span>
              <span className="text-xl sm:text-2xl font-black text-white">
                {players.length} Cricketers
              </span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
                Initial Purse
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#F5C65A]">
                ₹{initialPurseExample.toLocaleString()}
              </span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
                Broadcast Feed
              </span>
              <span className="text-xl sm:text-2xl font-black text-emerald-400">
                {isLive ? 'LIVE NOW' : connectionState === 'CONNECTED' ? 'Synced' : 'Ready'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 3. LIVE AUCTION ARENA & RECENT AUCTION ACTIVITY          */}
      {/* ======================================================== */}
      <section id="live-arena" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                <span className="text-xs font-black uppercase tracking-wider text-red-400">
                  {isLive ? 'Live On Air • Bidding Open' : `Auction Status: ${snapshot?.status || 'READY'}`}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                Gokul Cup 2027 Live Bidding Stage
              </h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4]">
                Real-time lot spotlight, active bidding ticker, and recent hammer drops.
              </p>
            </div>

            <Link href={`/display/${DEFAULT_AUCTION_ID}`} target="_blank">
              <button className="px-5 py-3 bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 flex items-center gap-2 transition-all">
                <Tv className="w-4 h-4" />
                <span>Watch Live Auction (4K Display)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </Link>
          </div>

          {/* Active Spotlight Card */}
          <div className="rounded-3xl bg-gradient-to-r from-[#0B2144] via-[#0D2852] to-[#0B2144] border border-blue-500/25 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            {currentLot ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {/* Player Photo & Details */}
                <div className="md:col-span-5 flex items-center gap-4">
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#06152F] border-2 border-blue-500/30 overflow-hidden shrink-0 shadow-lg relative">
                    {currentLot.player?.photoUrl ? (
                      <img
                        src={currentLot.player.photoUrl}
                        alt={currentLot.player.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-blue-950 text-white font-black text-2xl">
                        {currentLot.player?.fullName?.charAt(0) || '🏏'}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] font-black uppercase tracking-wider inline-block">
                      LOT #{currentLot.sequenceOrder} • {(currentLot.player as any)?.category || (currentLot.player as any)?.playerCategory || 'PLAYER'}
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-white leading-tight truncate">
                      {currentLot.player?.fullName}
                    </h3>
                    <p className="text-xs text-[#AFC4E4] font-bold">
                      {currentLot.player?.role?.replace(/_/g, ' ')}
                      {currentLot.player?.city ? ` • ${currentLot.player.city}` : ''}
                    </p>
                    <p className="text-xs font-mono font-bold text-[#F5C65A]">
                      Base Price: ₹{Number(currentLot.basePrice || 0).toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Live Bid Numerals */}
                <div className="md:col-span-4 bg-[#06152F]/80 p-5 rounded-2xl border border-blue-500/20 text-center">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#AFC4E4] block">
                    Current Highest Bid
                  </span>
                  <span className="text-3xl sm:text-4xl font-black text-white tabular-nums block mt-1">
                    ₹{Number(currentLot.currentBid || currentLot.basePrice || 0).toLocaleString()}
                  </span>
                  {currentLot.highestBidderTeamId ? (
                    <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 bg-blue-500/15 rounded-full border border-blue-500/30 text-xs font-bold text-blue-200">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            leadingTeam?.color ||
                            (currentLot as any).highestBidderTeamColor ||
                            '#1677FF'
                        }}
                      />
                      <span>
                        Leading:{' '}
                        {leadingTeam?.name ||
                          (currentLot as any).highestBidderTeamName ||
                          'Leading Franchise'}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-gray-400 mt-1 block">
                      Awaiting Opening Bid
                    </span>
                  )}
                </div>

                {/* Watch CTA */}
                <div className="md:col-span-3 flex flex-col gap-2.5 justify-center">
                  <Link href={`/display/${DEFAULT_AUCTION_ID}`} target="_blank" className="w-full">
                    <button className="w-full py-3.5 bg-[#1677FF] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                      <Radio className="w-4 h-4 animate-pulse" />
                      <span>Watch Live Auction</span>
                    </button>
                  </Link>
                  <span className="text-[10px] text-center text-[#AFC4E4]/70">
                    Opens 4K broadcast display screen
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#06152F] border border-blue-500/30 flex items-center justify-center">
                    <Trophy className="w-7 h-7 text-[#F5C65A]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#F5C65A]">
                      Auction Podium Standby
                    </span>
                    <h3 className="text-lg font-black text-white">
                      Waiting for Host to Call Next Lot
                    </h3>
                    <p className="text-xs text-[#AFC4E4]">
                      Browse the player pool, franchise squads, and SOLD gallery below while waiting.
                    </p>
                  </div>
                </div>
                <Link href={`/display/${DEFAULT_AUCTION_ID}`} target="_blank">
                  <button className="px-5 py-3 bg-[#1677FF] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2">
                    <Tv className="w-4 h-4" />
                    <span>Open Spectator Display</span>
                  </button>
                </Link>
              </div>
            )}
          </div>

          {/* 6. RECENT AUCTION ACTIVITY (Live Bids + Recently Sold Feed) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Recent Bidding Activity */}
            <div className="bg-[#0B2144]/75 backdrop-blur-md rounded-2xl border border-blue-500/20 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#1677FF]" />
                  <span>Recent Bidding Activity</span>
                </h3>
                <span className="text-[10px] font-bold text-[#AFC4E4]">
                  {recentBids.length} Latest Bids
                </span>
              </div>

              {recentBids.length > 0 ? (
                <div className="space-y-2">
                  {recentBids.map((bid: any, idx: number) => (
                    <div
                      key={bid.id || idx}
                      className="px-3.5 py-2.5 rounded-xl bg-[#06152F] border border-blue-500/15 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: bid.teamColor || '#1677FF' }}
                        />
                        <div className="min-w-0">
                          <span className="font-black text-white truncate block">
                            {bid.teamName || bid.teamAbbr || 'Franchise'}
                          </span>
                          <span className="text-[10px] text-[#AFC4E4] flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {bid.createdAt
                                ? new Date(bid.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit'
                                  })
                                : 'Live'}
                            </span>
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-black text-emerald-400 tabular-nums shrink-0">
                        ₹{Number(bid.bidAmount || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-gray-400 bg-[#06152F] rounded-xl border border-blue-500/10">
                  No active bids recorded on the current lot yet.
                </div>
              )}
            </div>

            {/* Recently Sold Players */}
            <div className="bg-[#0B2144]/75 backdrop-blur-md rounded-2xl border border-blue-500/20 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                  <Gavel className="w-4 h-4 text-[#F5C65A]" />
                  <span>Recently Sold Players</span>
                </h3>
                <button
                  onClick={() => scrollToSection('sold-gallery')}
                  className="text-[10px] font-bold text-[#1677FF] hover:underline"
                >
                  View Full Gallery →
                </button>
              </div>

              {soldRecords.length > 0 ? (
                <div className="space-y-2">
                  {soldRecords.slice(0, 5).map((item: any, idx: number) => (
                    <div
                      key={item.lotId || idx}
                      className="px-3.5 py-2.5 rounded-xl bg-[#06152F] border border-blue-500/15 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#0B2144] border border-blue-500/25 overflow-hidden shrink-0 flex items-center justify-center font-bold text-xs">
                          {item.photoUrl ? (
                            <img
                              src={item.photoUrl}
                              alt={item.playerName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            item.playerName?.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="font-black text-white truncate block">
                            {item.playerName}
                          </span>
                          <span className="text-[10px] text-[#AFC4E4] block truncate">
                            Sold to <strong className="text-white">{item.teamName}</strong>
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-black text-[#F5C65A] tabular-nums shrink-0">
                        ₹{Number(item.soldPrice || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-gray-400 bg-[#06152F] rounded-xl border border-blue-500/10">
                  Completed player sales will appear here as the auction progresses.
                </div>
              )}
            </div>
          </div>

          {/* Shared Live Tournament Chat Room + Floating Reactions (Host + Owners + Named Audience) */}
          <div className="space-y-2.5">
            <ReactionLeaderboardBar tournamentId={TOURNAMENT_ID} />
            <SharedLiveChat
              tournamentId={TOURNAMENT_ID}
              tournamentName={tournament.name}
              auctionId={DEFAULT_AUCTION_ID}
              mode="AUDIENCE"
              collapsible={true}
              defaultExpanded={true}
              guestSessionOverride={guestSession}
              onGuestSessionUpdated={(s) => setGuestSession(s)}
            />
            <FloatingReactionsOverlay tournamentId={TOURNAMENT_ID} />
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 4. COMPLETE PLAYER POOL (SEARCHABLE + MULTI-FILTERED)    */}
      {/* ======================================================== */}
      <section id="player-pool" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15 bg-[#030B18]/40">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#1677FF] mb-1">
                <Users className="w-3.5 h-3.5" />
                <span>Complete Player Directory</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                Gokul Cup 2027 Player Pool
              </h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4]">
                Showing {filteredPlayers.length} of {players.length} registered players with role, base price, and live auction status.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search player, role, city, or team..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#0B2144] border border-blue-500/25 rounded-xl text-xs text-white placeholder-gray-400 focus:outline-none focus:border-[#1677FF]"
              />
            </div>
          </div>

          {/* Multi-Row Filter Controls */}
          <div className="bg-[#0B2144]/60 p-4 rounded-2xl border border-blue-500/15 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#AFC4E4] mr-1">
                Category:
              </span>
              {[
                { id: 'ALL', label: 'All' },
                { id: 'LEGENDS', label: 'Legends' },
                { id: 'MEN', label: 'Men' },
                { id: 'WOMEN', label: 'Women' }
              ].map((grp) => (
                <button
                  key={grp.id}
                  onClick={() => setGroupFilter(grp.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    groupFilter === grp.id
                      ? 'bg-[#1677FF] text-white shadow-sm'
                      : 'bg-[#06152F] text-[#AFC4E4] hover:text-white border border-blue-500/15'
                  }`}
                >
                  {grp.label}
                </button>
              ))}

              <span className="text-[10px] font-black uppercase tracking-wider text-[#AFC4E4] ml-2 mr-1">
                Status:
              </span>
              {[
                { id: 'ALL', label: 'All Status' },
                { id: 'AVAILABLE', label: 'Available' },
                { id: 'SOLD', label: 'Sold' },
                { id: 'UNSOLD', label: 'Unsold' }
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    statusFilter === st.id
                      ? 'bg-[#F5C65A] text-[#06152F] font-black'
                      : 'bg-[#06152F] text-[#AFC4E4] hover:text-white border border-blue-500/15'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-500/10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#AFC4E4] mr-1">
                  Playing Role:
                </span>
                {[
                  { id: 'ALL', label: 'All Roles' },
                  { id: 'BATSMAN', label: 'Batsmen' },
                  { id: 'BOWLER', label: 'Bowlers' },
                  { id: 'ALL_ROUNDER', label: 'All-rounders' },
                  { id: 'WICKET_KEEPER', label: 'Wicketkeepers' }
                ].map((role) => (
                  <button
                    key={role.id}
                    onClick={() => setRoleFilter(role.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      roleFilter === role.id
                        ? 'bg-blue-500/30 text-white border border-blue-400'
                        : 'bg-[#06152F] text-[#AFC4E4] hover:text-white border border-blue-500/15'
                    }`}
                  >
                    {role.label}
                  </button>
                ))}
              </div>

              {(groupFilter !== 'ALL' || roleFilter !== 'ALL' || statusFilter !== 'ALL' || searchQuery) && (
                <button
                  onClick={resetPlayerFilters}
                  className="text-[11px] font-bold text-red-300 hover:text-white underline"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Player Cards Grid */}
          {visiblePlayers.length > 0 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {visiblePlayers.map((player: any) => {
                  const status = player.auctionStatus || 'AVAILABLE';
                  const isSold = status === 'SOLD';
                  const isUnsold = status === 'UNSOLD';
                  const isActive = status === 'ACTIVE';

                  return (
                    <div
                      key={player.id}
                      className="bg-[#0B2144]/70 backdrop-blur-md rounded-2xl border border-blue-500/15 p-4 flex flex-col justify-between hover:border-blue-400/50 transition-all group"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3 gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 text-[9px] font-black uppercase tracking-wider truncate">
                            {player.playerCategory || 'REGULAR'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 border ${
                              isSold
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : isUnsold
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : isActive
                                ? 'bg-red-500/25 text-red-200 border-red-400 animate-pulse'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            }`}
                          >
                            {isActive ? 'ON PODIUM' : status}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-[#06152F] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-base">
                            {player.photoUrl ? (
                              <img
                                src={player.photoUrl}
                                alt={player.fullName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              player.fullName?.charAt(0) || '🏏'
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-sm text-white group-hover:text-[#1677FF] transition-colors truncate">
                              {player.fullName}
                            </h4>
                            <p className="text-[11px] text-[#AFC4E4] font-medium truncate">
                              {player.role?.replace(/_/g, ' ') || 'Cricket Player'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-blue-500/15 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-gray-400 font-bold uppercase">
                            Base Price
                          </span>
                          <span className="font-mono font-bold text-[#F5C65A]">
                            ₹{Number(player.basePrice || 0).toLocaleString()}
                          </span>
                        </div>

                        {isSold && (
                          <div className="flex items-center justify-between pt-1 border-t border-blue-500/10">
                            <span className="text-[10px] font-black text-blue-300 truncate max-w-[130px]">
                              → {player.soldToTeam?.name || 'Sold'}
                            </span>
                            <span className="font-mono font-black text-emerald-400">
                              ₹{Number(player.soldPrice || 0).toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredPlayers.length > 8 && (
                <div className="text-center pt-2">
                  <button
                    onClick={() => setShowAllPlayers(!showAllPlayers)}
                    className="px-5 py-2.5 rounded-xl bg-[#0B2144] hover:bg-[#0E2A56] border border-blue-500/30 text-xs font-black uppercase tracking-wider text-blue-200 inline-flex items-center gap-2 transition-colors"
                  >
                    {showAllPlayers ? (
                      <>
                        <ChevronUp className="w-4 h-4" />
                        <span>Show Fewer Players</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4" />
                        <span>View All {filteredPlayers.length} Players</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="p-10 text-center bg-[#0B2144]/50 rounded-3xl border border-blue-500/15 space-y-2">
              <p className="text-sm font-bold text-white">No players match your current filter selection.</p>
              <p className="text-xs text-[#AFC4E4]">Try resetting filters or searching another player name.</p>
              <button
                onClick={resetPlayerFilters}
                className="mt-2 px-4 py-2 bg-[#1677FF] text-white rounded-xl text-xs font-bold"
              >
                Reset All Filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ======================================================== */}
      {/* 5. FRANCHISE TEAMS & SQUAD EXPLORER                      */}
      {/* ======================================================== */}
      <section id="franchises" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
              Franchise Teams &amp; Squad Explorer
            </h2>
            <p className="text-xs sm:text-sm text-[#AFC4E4]">
              Track remaining purse balances, squad capacities (5–15 players), and inspect full acquired rosters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {teams.map((team) => {
              const initialPurse = Number(team.initialPurse || 50000);
              const remainingPurse = Number(team.remainingPurse ?? initialPurse);
              const spentPurse =
                team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
              const squadCount = team.squadCount ?? team.purchases?.length ?? 0;

              return (
                <div
                  key={team.id}
                  className="bg-[#0B2144]/80 backdrop-blur-md rounded-3xl border border-blue-500/20 p-5 shadow-xl hover:border-[#1677FF] transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    {/* Team Header */}
                    <div className="flex items-center gap-3">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        color={team.color}
                        size="md"
                      />
                      <div className="truncate">
                        <h4 className="font-black text-base text-white truncate">{team.name}</h4>
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase tracking-wider block">
                          {team.abbreviation} Franchise
                        </span>
                      </div>
                    </div>

                    {/* Authoritative Purse Breakdown */}
                    <div className="bg-[#06152F] p-3.5 rounded-2xl border border-blue-500/15 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                          Initial Purse
                        </span>
                        <span className="font-bold text-gray-300 tabular-nums">
                          ₹{initialPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                          Money Spent
                        </span>
                        <span className="font-bold text-[#F5C65A] tabular-nums">
                          ₹{spentPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                          Remaining Purse
                        </span>
                        <span className="font-black text-emerald-400 tabular-nums">
                          ₹{remainingPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-blue-500/15">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                          Players Acquired
                        </span>
                        <span className="font-black text-white">{squadCount} / 15</span>
                      </div>
                    </div>
                  </div>

                  {/* Explore Squad Trigger */}
                  <button
                    onClick={() => setSelectedTeamForModal(team)}
                    className="w-full mt-4 py-2.5 bg-blue-600/20 hover:bg-[#1677FF] text-blue-200 hover:text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border border-blue-500/30"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Squad &amp; Compare</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 6. PURSE & BUDGET COMPARISON BOARD                       */}
      {/* ======================================================== */}
      <PublicBudgetComparison teams={teams} onSelectTeam={setSelectedTeamForModal} />

      {/* ======================================================== */}
      {/* 7. OFFICIAL SOLD GALLERY & POSTER PREVIEW                */}
      {/* ======================================================== */}
      <section id="sold-gallery" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15 bg-[#030B18]/50">
        <div className="max-w-6xl mx-auto space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#F5C65A] mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Social Media Acquisition Posters</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
              Official SOLD Gallery
            </h2>
            <p className="text-xs sm:text-sm text-[#AFC4E4]">
              Preview and download official 1199×1312 acquisition posters for completed Gokul Cup 2027 player sales.
            </p>
          </div>

          {soldRecords.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {soldRecords.map((lot: any, idx: number) => {
                const posterPayload: SoldPosterData = {
                  purchaseId: lot.purchaseId,
                  playerName: lot.playerName,
                  playerRole: lot.playerRole || 'ALL_ROUNDER',
                  playerPhotoUrl: lot.photoUrl,
                  playerCategory: lot.playerCategory,
                  winningTeamName: lot.teamName || 'Franchise',
                  winningTeamAbbr: lot.teamAbbr || 'FRN',
                  winningTeamColor: lot.teamColor || '#1677FF',
                  finalPrice: Number(lot.soldPrice || 0),
                  lotNumber: lot.lotNumber || idx + 1,
                  tournamentName: 'GOKUL CUP 2027'
                };

                return (
                  <div
                    key={lot.lotId || idx}
                    className="bg-[#0B2144]/85 rounded-3xl border border-blue-500/20 p-4 shadow-xl flex flex-col justify-between space-y-4 hover:border-[#F5C65A]/50 transition-all"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 text-[9px] font-black uppercase">
                          OFFICIALLY SOLD
                        </span>
                        <span className="text-[10px] font-mono text-[#AFC4E4]">
                          LOT #{lot.lotNumber || idx + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-2xl bg-[#06152F] border-2 border-[#F5C65A]/40 overflow-hidden shrink-0 flex items-center justify-center font-black text-white">
                          {lot.photoUrl ? (
                            <img
                              src={lot.photoUrl}
                              alt={lot.playerName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            lot.playerName?.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-black text-sm text-white truncate">
                            {lot.playerName}
                          </h4>
                          <span className="text-[10px] font-bold text-[#AFC4E4] uppercase block">
                            {lot.playerRole?.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>

                      <div className="bg-[#06152F] p-3 rounded-2xl border border-blue-500/15 flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamShield
                            abbreviation={lot.teamAbbr}
                            color={lot.teamColor}
                            size="sm"
                          />
                          <span className="text-xs font-bold text-white truncate">
                            {lot.teamName}
                          </span>
                        </div>
                        <span className="font-mono font-black text-emerald-400 text-sm shrink-0">
                          ₹{Number(lot.soldPrice || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedPosterData(posterPayload)}
                      className="w-full py-2.5 bg-gradient-to-r from-[#1677FF] to-blue-600 hover:from-blue-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Preview &amp; Download Poster</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 text-center bg-[#0B2144]/60 rounded-3xl border border-blue-500/15 text-xs text-[#AFC4E4]">
              No completed player sales yet. Official acquisition posters will appear automatically after each hammer confirmation.
            </div>
          )}
        </div>
      </section>

      {/* ======================================================== */}
      {/* 8. AUCTION RESULTS & STATISTICS                          */}
      {/* ======================================================== */}
      <PublicAuctionResults
        teams={teams}
        players={players}
        onSelectTeam={setSelectedTeamForModal}
      />

      {/* ======================================================== */}
      {/* 9. TOURNAMENT ORGANIZERS & OFFICIAL SPONSORS             */}
      {/* ======================================================== */}
      <section className="relative z-10 py-10 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="text-center">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">
              Presented By
            </span>
            <h3 className="text-lg font-black text-white">
              SHREE GOREGAON KVO JAIN PRAGATI MANDAL
            </h3>
            <p className="text-xs text-[#AFC4E4]">GKUG — Goregaon Kutchi United Group</p>
          </div>

          <div className="rounded-2xl bg-white p-4 sm:p-6 shadow-xl flex flex-col sm:flex-row items-center justify-around gap-6">
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                Official Sponsor
              </span>
              <img
                src="/images/gokul/gokul_optics.png"
                alt="Gokul Optics"
                className="h-10 sm:h-12 object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </div>
            <div className="w-px h-8 bg-gray-200 hidden sm:block" />
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                Official Sponsor
              </span>
              <img
                src="/images/gokul/gokul_bags.png"
                alt="Gokul Bags"
                className="h-10 sm:h-12 object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 10. FOOTER WITH ACCESS LINKS                             */}
      {/* ======================================================== */}
      <footer className="relative z-10 py-8 px-6 border-t border-blue-500/15 bg-[#030B18] text-xs text-[#AFC4E4]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AuctionOSLogo variant="color" size="sm" />
            <div>
              <span className="font-bold text-white">Official Platform</span> • Gokul Cup 2027 Season 2
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold">
            <Link href="/owner/login" className="hover:text-white transition-colors">
              Franchise Owner Access
            </Link>
            <span className="text-gray-700">•</span>
            <Link href="/host/login" className="hover:text-white transition-colors">
              Host / Auctioneer Desk
            </Link>
            <span className="text-gray-700">•</span>
            <Link
              href={`/display/${DEFAULT_AUCTION_ID}`}
              target="_blank"
              className="hover:text-white transition-colors"
            >
              4K Spectator Stream
            </Link>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-gray-900 text-center text-[11px] text-gray-500">
          Powered by AuctionOS — Official Sports Tech Platform. All rights reserved.
        </div>
      </footer>

      {/* ======================================================== */}
      {/* MODALS (READ-ONLY SQUAD EXPLORER & POSTER PREVIEW)       */}
      {/* ======================================================== */}
      {selectedTeamForModal && (
        <PublicTeamSquadModal
          team={selectedTeamForModal}
          allTeams={teams}
          onSelectTeam={setSelectedTeamForModal}
          onClose={() => setSelectedTeamForModal(null)}
        />
      )}

      {selectedPosterData && (
        <PublicPosterPreviewModal
          posterData={selectedPosterData}
          onClose={() => setSelectedPosterData(null)}
        />
      )}

      <GuestJoinModal
        isOpen={showGuestModal}
        tournamentId={TOURNAMENT_ID}
        tournamentName={tournament.name}
        existingSession={guestSession}
        onClose={() => setShowGuestModal(false)}
        onJoined={(session) => {
          setGuestSession(session);
          setShowGuestModal(false);
          scrollToSection('live-arena');
        }}
      />
    </div>
  );
}
