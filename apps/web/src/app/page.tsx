'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuctionStore } from '@/stores/auctionStore';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { RoyalStageBackdrop, RoyalDivider } from '@/components/ui/RoyalPrimitives';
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

export default function HomePage() {
  const queryClient = useQueryClient();
  const { snapshot: socketSnapshot, connectionState, initSocket } = useAuctionStore();

  // Dynamic public tournament & category selection state (fetched from API — zero hardcoded IDs)
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);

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

  // Restore saved guest session for the selected tournament
  useEffect(() => {
    if (!activeTournamentId) {
      setGuestSession(null);
      return;
    }
    setGuestSession(loadStoredGuestSession(activeTournamentId));
  }, [activeTournamentId]);

  // Initialize Socket.IO connection dynamically scoped to selected auction
  useEffect(() => {
    if (activeAuctionId) {
      initSocket(activeAuctionId);
    }
  }, [activeAuctionId, initSocket]);

  // Keep public REST rosters, player statuses & sold gallery synced on live snapshot versions
  useEffect(() => {
    if (!socketSnapshot?.version || !activeTournamentId) return;
    queryClient.invalidateQueries({ queryKey: ['public-teams', activeTournamentId] });
    queryClient.invalidateQueries({ queryKey: ['public-players', activeTournamentId] });
  }, [socketSnapshot?.version, activeTournamentId, queryClient]);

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

  // Fetch Public Teams & Rosters (authoritative purses + active purchases)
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

  // Fetch Public Tournament Players (sanitized, with auctionStatus + winning team)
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
    location: 'Mumbai',
    description: 'Premier competitive cricket player auction and franchise championship.',
    settings: activeSelection?.settings || null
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
      const initialPurse = Number(t.initialPurse ?? liveTeam.initialPurse ?? 0);
      const remainingPurse = Number(liveTeam.remainingPurse ?? t.remainingPurse ?? initialPurse);
      return {
        ...t,
        ownerName: t.ownerName ?? liveTeam.ownerName ?? null,
        logoUrl: t.logoUrl ?? liveTeam.logoUrl ?? null,
        logoStatus: t.logoUrl ? (t.logoStatus || 'UPLOADED') : (t.logoStatus || liveTeam.logoStatus || 'PENDING'),
        initialPurse,
        remainingPurse,
        spentPurse: initialPurse - remainingPurse,
        onHold: liveTeam.onHold ?? t.onHold,
        maximumBid: liveTeam.maximumBid ?? t.maximumBid,
        remainingSlots: liveTeam.remainingSlots ?? t.remainingSlots,
        minBasePrice: liveTeam.minBasePrice ?? t.minBasePrice,
        isSquadFull: liveTeam.isSquadFull ?? t.isSquadFull,
        canBid: liveTeam.canBid ?? t.canBid,
        squadCount: t.purchases?.length ?? liveTeam.squadCount ?? 0,
        maxSquadLimit: t.maxSquadLimit ?? liveTeam.maxSquadLimit ?? snapshot.maxSquadLimit,
        minSquadLimit: t.minSquadLimit ?? liveTeam.minSquadLimit ?? snapshot.minSquadLimit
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
        teamId: p.soldToTeam?.id,
        lotId: p.lots?.[0]?.id || p.id,
        lotNumber: p.lots?.[0]?.sequenceOrder,
        playerName: p.fullName,
        playerRole: p.role || 'ALL_ROUNDER',
        playerCategory: p.playerCategory || 'Regular',
        photoUrl: p.photoUrl,
        soldPrice: Number(p.soldPrice || 0),
        teamName: p.soldToTeam?.name || 'Franchise',
        teamAbbr: p.soldToTeam?.abbreviation || 'FRN',
        teamColor: p.soldToTeam?.color || '#B77B28',
        teamLogo:
          p.soldToTeam?.logoUrl ||
          teams.find((t: any) => t.id === p.soldToTeam?.id || t.name === p.soldToTeam?.name)?.logoUrl ||
          null
      }));

    if (fromPlayers.length > 0) return fromPlayers;

    return (snapshot?.recentSoldLots || []).map((l: any) => ({
      purchaseId: l.purchaseId,
      teamId: l.teamId,
      lotId: l.lotId || l.id,
      lotNumber: l.lotNumber || l.sequenceOrder,
      playerName: l.playerName,
      playerRole: l.playerRole || 'ALL_ROUNDER',
      playerCategory: l.playerCategory || 'Regular',
      photoUrl: l.playerPhoto || l.photoUrl,
      soldPrice: Number(l.soldPrice || 0),
      teamName: l.teamName || 'Franchise',
      teamAbbr: l.teamAbbr || 'FRN',
      teamColor: l.teamColor || '#B77B28',
      teamLogo:
        l.teamLogo ||
        teams.find((t: any) => t.id === l.teamId || t.name === l.teamName)?.logoUrl ||
        null
    }));
  }, [players, snapshot, teams]);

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

  const initialPurseExample =
    teams[0]?.initialPurse ??
    tournamentData?.settings?.initialPurse ??
    activeSelection?.settings?.initialPurse ??
    null;
  const tournamentMinSquad =
    teams[0]?.minSquadLimit ??
    tournamentData?.settings?.minSquadLimit ??
    activeSelection?.settings?.minSquadLimit ??
    snapshot?.minSquadLimit ??
    null;
  const tournamentMaxSquad =
    teams[0]?.maxSquadLimit ??
    tournamentData?.settings?.maxSquadLimit ??
    activeSelection?.settings?.maxSquadLimit ??
    snapshot?.maxSquadLimit ??
    null;
  const isMetricsLoading =
    !isMounted ||
    isLoadingTournaments ||
    (Boolean(activeTournamentId) && (isLoadingTeams || isLoadingPlayers));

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
    <div className="min-h-screen royal-stage-bg text-royal-softCream flex flex-col justify-between relative overflow-x-hidden">
      <RoyalStageBackdrop />

      {/* ======================================================== */}
      {/* 1. PUBLIC TOP NAVIGATION BAR                             */}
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
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => scrollToSection(item.id)}
                className="px-3 py-2 rounded-xl hover:text-royal-cream hover:bg-royal-maroon/70 transition-colors flex items-center gap-1.5"
              >
                {item.isLive && <Radio className="w-3.5 h-3.5 text-royal-antique animate-pulse" />}
                <span>{item.label}</span>
              </button>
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
                onClick={() => scrollToSection('live-arena')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Radio className="w-4 h-4 text-royal-antique" />
                <span>Live Arena</span>
              </button>
              <button
                onClick={() => scrollToSection('player-pool')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Trophy className="w-4 h-4 text-emerald-400" />
                <span>Player Pool</span>
              </button>
              <button
                onClick={() => scrollToSection('franchises')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Users className="w-4 h-4 text-royal-antique" />
                <span>Franchises</span>
              </button>
              <button
                onClick={() => scrollToSection('budgets')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Wallet className="w-4 h-4 text-royal-gold" />
                <span>Budgets</span>
              </button>
              <button
                onClick={() => scrollToSection('sold-gallery')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <Sparkles className="w-4 h-4 text-royal-antique" />
                <span>SOLD Posters</span>
              </button>
              <button
                onClick={() => scrollToSection('results')}
                className="p-3 bg-royal-maroon/80 rounded-xl text-left flex items-center gap-2 border border-royal-gold/40"
              >
                <BarChart3 className="w-4 h-4 text-emerald-300" />
                <span>Results</span>
              </button>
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

      {/* ======================================================== */}
      {/* 2. HERO SECTION — THE ROYAL CRICKET AUCTION              */}
      {/* ======================================================== */}
      <section className="relative z-10 pt-10 pb-14 lg:pt-14 lg:pb-20 px-4 sm:px-6 lg:px-8">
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

          {/* Quick Metrics Bar (Parchment Stationery Metrics) */}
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
      {/* 3. LIVE AUCTION ARENA & RECENT AUCTION ACTIVITY          */}
      {/* ======================================================== */}
      <section id="live-arena" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30">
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

            <Link
              href={activeSelection?.parentId ? `/leagues/${activeSelection.parentId}` : '/leagues'}
              className="px-5 py-3 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all cursor-pointer"
            >
              <Tv className="w-4 h-4 text-royal-antique" />
              <span>Explore Tournaments &amp; Categories</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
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
                    onClick={() => {
                      setSelectedTournamentId(item.id);
                      resetPlayerFilters();
                    }}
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

          {/* Active Spotlight Card (Parchment Stage) */}
          <div className="rounded-3xl parchment-surface border-2 border-royal-gold p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            {currentLot ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {/* Player Photo & Details */}
                <div className="md:col-span-5 flex items-center gap-4">
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-royal-cream border-2 border-royal-gold overflow-hidden shrink-0 shadow-lg relative">
                    {currentLot.player?.photoUrl ? (
                      <ResponsivePlayerImage
                        imageId={currentLot.player.id}
                        src={currentLot.player.photoUrl}
                        alt={currentLot.player.fullName}
                        fallbackText={currentLot.player.fullName}
                        className="h-full w-full"
                        objectFit="cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-royal-maroon text-royal-antique font-display font-black text-3xl">
                        {currentLot.player?.fullName?.charAt(0) || '🏏'}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-royal-maroon text-royal-cream border border-royal-gold/70 text-[10px] font-black uppercase tracking-wider inline-block">
                      LOT #{currentLot.sequenceOrder} • {(currentLot.player as any)?.category || (currentLot.player as any)?.playerCategory || 'PLAYER'}
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-royal-brown leading-tight truncate">
                      {currentLot.player?.fullName}
                    </h3>
                    <p className="text-xs text-admin-muted font-bold">
                      {currentLot.player?.role?.replace(/_/g, ' ')}
                      {currentLot.player?.city ? ` • ${currentLot.player.city}` : ''}
                    </p>
                    <p className="text-xs font-mono font-black text-royal-red">
                      Base Price: ₹{Number(currentLot.basePrice || 0).toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Live Bid Numerals */}
                <div className="md:col-span-4 royal-emerald-banner p-5 rounded-2xl text-center">
                  <span className="text-[10px] font-black uppercase tracking-wider text-royal-antique block">
                    Current Highest Bid
                  </span>
                  <span className="text-3xl sm:text-4xl font-black text-royal-softCream tabular-nums block mt-1">
                    ₹{Number(currentLot.currentBid || currentLot.basePrice || 0).toLocaleString()}
                  </span>
                  {currentLot.highestBidderTeamId ? (
                    <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 bg-royal-burgundy/80 rounded-full border border-royal-gold/60 text-xs font-bold text-royal-cream">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            leadingTeam?.color ||
                            (currentLot as any).highestBidderTeamColor ||
                            '#D99A27'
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
                    <span className="text-[11px] text-royal-parchment/85 mt-1 block">
                      Awaiting Opening Bid
                    </span>
                  )}
                </div>

                {/* Watch CTA */}
                <div className="md:col-span-3 flex flex-col gap-2.5 justify-center">
                  <Link
                    href="/leagues"
                    className="w-full py-3.5 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Radio className="w-4 h-4 animate-pulse text-royal-antique" />
                    <span>Choose Category &amp; Watch</span>
                  </Link>
                  <span className="text-[10px] text-center text-admin-muted font-semibold">
                    Browse Gokul Cup &amp; live public events
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-royal-maroon border border-royal-gold flex items-center justify-center shadow-md">
                    <Trophy className="w-7 h-7 text-royal-antique" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-royal-red">
                      Auction Podium Standby
                    </span>
                    <h3 className="text-lg font-black text-royal-brown">
                      Waiting for Host to Call Next Lot
                    </h3>
                    <p className="text-xs text-admin-muted">
                      Browse the player pool, franchise squads, and SOLD gallery below while waiting.
                    </p>
                  </div>
                </div>
                <Link
                  href="/leagues"
                  className="px-5 py-3 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Tv className="w-4 h-4 text-royal-antique" />
                  <span>Open Spectator Directory</span>
                </Link>
              </div>
            )}
          </div>

          {/* 6. RECENT AUCTION ACTIVITY */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Recent Bidding Activity */}
            <div className="parchment-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-royal-borderGold/40 pb-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-royal-brown flex items-center gap-2">
                  <Activity className="w-4 h-4 text-royal-red" />
                  <span>Recent Bidding Activity</span>
                </h3>
                <span className="text-[10px] font-bold text-admin-muted">
                  {recentBids.length} Latest Bids
                </span>
              </div>

              {recentBids.length > 0 ? (
                <div className="space-y-2">
                  {recentBids.map((bid: any, idx: number) => (
                    <div
                      key={bid.id || idx}
                      className="px-3.5 py-2.5 rounded-xl bg-royal-softCream border border-royal-borderGold/50 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: bid.teamColor || '#B51E22' }}
                        />
                        <div className="min-w-0">
                          <span className="font-black text-royal-brown truncate block">
                            {bid.teamName || bid.teamAbbr || 'Franchise'}
                          </span>
                          <span className="text-[10px] text-admin-muted flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {isMounted && bid.createdAt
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
                      <span className="font-mono font-black text-royal-emerald tabular-nums shrink-0">
                        ₹{Number(bid.bidAmount || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-admin-muted bg-royal-softCream rounded-xl border border-royal-borderGold/40">
                  No active bids recorded on the current lot yet.
                </div>
              )}
            </div>

            {/* Recently Sold Players */}
            <div className="parchment-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-royal-borderGold/40 pb-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-royal-brown flex items-center gap-2">
                  <Gavel className="w-4 h-4 text-royal-gold" />
                  <span>Recently Sold Players</span>
                </h3>
                <button
                  onClick={() => scrollToSection('sold-gallery')}
                  className="text-[10px] font-black text-royal-red hover:underline"
                >
                  View Full Gallery →
                </button>
              </div>

              {soldRecords.length > 0 ? (
                <div className="space-y-2">
                  {soldRecords.slice(0, 5).map((item: any) => (
                    <div
                      key={item.purchaseId || item.lotId || item.playerId}
                      className="px-3.5 py-2.5 rounded-xl bg-royal-softCream border border-royal-borderGold/50 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-royal-maroon text-royal-antique border border-royal-gold/60 overflow-hidden shrink-0 flex items-center justify-center font-bold text-xs">
                          {item.photoUrl ? (
                            <ResponsivePlayerImage
                              imageId={item.playerId}
                              src={item.photoUrl}
                              alt={item.playerName}
                              fallbackText={item.playerName}
                              className="h-full w-full"
                              objectFit="cover"
                            />
                          ) : (
                            item.playerName?.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="font-black text-royal-brown truncate block">
                            {item.playerName}
                          </span>
                          <span className="text-[10px] text-admin-muted block truncate">
                            Sold to <strong className="text-royal-brown">{item.teamName}</strong>
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-black text-royal-red tabular-nums shrink-0">
                        ₹{Number(item.soldPrice || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-admin-muted bg-royal-softCream rounded-xl border border-royal-borderGold/40">
                  Completed player sales will appear here as the auction progresses.
                </div>
              )}
            </div>
          </div>

          {/* Shared Live Tournament Chat Room + Floating Reactions (Host + Owners + Named Audience) */}
          {activeTournamentId && (
            <div className="space-y-2.5">
              <ReactionLeaderboardBar tournamentId={activeTournamentId} />
              <SharedLiveChat
                tournamentId={activeTournamentId}
                tournamentName={tournament.name}
                auctionId={activeAuctionId || undefined}
                mode="AUDIENCE"
                collapsible={true}
                defaultExpanded={true}
                guestSessionOverride={guestSession}
                onGuestSessionUpdated={(s) => setGuestSession(s)}
              />
              <FloatingReactionsOverlay tournamentId={activeTournamentId} />
            </div>
          )}
        </div>
      </section>

      {/* ======================================================== */}
      {/* 4. COMPLETE PLAYER POOL (SEARCHABLE + MULTI-FILTERED)    */}
      {/* ======================================================== */}
      <section id="player-pool" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30 bg-royal-burgundy/40">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-royal-antique mb-1">
                <Users className="w-3.5 h-3.5" />
                <span>Complete Player Directory</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-royal-softCream tracking-tight uppercase">
                {tournament.name} Player Pool
              </h2>
              <p className="text-xs sm:text-sm text-royal-parchment/90">
                Showing {filteredPlayers.length} of {players.length} registered players with role, base price, and live auction status.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-admin-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search player, role, city, or team..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-xs font-semibold text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:border-royal-gold focus:bg-white"
              />
            </div>
          </div>

          {/* Multi-Row Filter Controls */}
          <div className="parchment-surface p-4 rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-admin-muted mr-1">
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
                      ? 'bg-royal-maroon text-royal-cream border border-royal-gold shadow-sm'
                      : 'bg-royal-softCream text-royal-brown hover:bg-white border border-royal-borderGold/50'
                  }`}
                >
                  {grp.label}
                </button>
              ))}

              <span className="text-[10px] font-black uppercase tracking-wider text-admin-muted ml-2 mr-1">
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
                      ? 'bg-royal-antique text-royal-brown border border-royal-borderGold font-black'
                      : 'bg-royal-softCream text-royal-brown hover:bg-white border border-royal-borderGold/50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-royal-borderGold/35">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-admin-muted mr-1">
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
                        ? 'bg-royal-emerald text-royal-softCream border border-royal-gold shadow-xs'
                        : 'bg-royal-softCream text-royal-brown hover:bg-white border border-royal-borderGold/50'
                    }`}
                  >
                    {role.label}
                  </button>
                ))}
              </div>

              {(groupFilter !== 'ALL' || roleFilter !== 'ALL' || statusFilter !== 'ALL' || searchQuery) && (
                <button
                  onClick={resetPlayerFilters}
                  className="text-[11px] font-bold text-royal-red hover:text-royal-maroon underline"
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
                      className="parchment-card rounded-2xl p-4 flex flex-col justify-between hover:border-royal-gold hover:-translate-y-0.5 transition-all group"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3 gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-royal-maroon text-royal-cream border border-royal-gold/60 text-[9px] font-black uppercase tracking-wider truncate">
                            {player.playerCategory || 'REGULAR'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 border ${
                              isSold
                                ? 'bg-emerald-100 text-royal-forest border-emerald-500/50'
                                : isUnsold
                                ? 'bg-red-100 text-royal-error border-royal-red/40'
                                : isActive
                                ? 'bg-royal-red text-royal-softCream border-royal-antique animate-pulse'
                                : 'bg-royal-parchment text-royal-brown border-royal-borderGold'
                            }`}
                          >
                            {isActive ? 'ON PODIUM' : status}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-royal-maroon text-royal-antique border border-royal-gold/70 overflow-hidden shrink-0 flex items-center justify-center font-bold text-base">
                            {player.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={player.id}
                                src={player.photoUrl}
                                alt={player.fullName}
                                fallbackText={player.fullName}
                                className="h-full w-full"
                                objectFit="cover"
                              />
                            ) : (
                              player.fullName?.charAt(0) || '🏏'
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-sm text-royal-brown group-hover:text-royal-red transition-colors truncate">
                              {player.fullName}
                            </h4>
                            <p className="text-[11px] text-admin-muted font-semibold truncate">
                              {player.role?.replace(/_/g, ' ') || 'Cricket Player'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-royal-borderGold/40 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-admin-muted font-bold uppercase">
                            Base Price
                          </span>
                          <span className="font-mono font-bold text-royal-brown">
                            ₹{Number(player.basePrice || 0).toLocaleString()}
                          </span>
                        </div>

                        {isSold && (
                          <div className="flex items-center justify-between pt-1 border-t border-royal-borderGold/30">
                            <span className="text-[10px] font-black text-royal-maroon truncate max-w-[130px]">
                              → {player.soldToTeam?.name || 'Sold'}
                            </span>
                            <span className="font-mono font-black text-royal-emerald">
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
                    className="px-5 py-2.5 rounded-xl parchment-card hover:bg-white text-xs font-black uppercase tracking-wider text-royal-brown inline-flex items-center gap-2 transition-colors"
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
            <div className="p-10 text-center parchment-surface rounded-3xl space-y-2">
              <p className="text-sm font-bold text-royal-brown">No players match your current filter selection.</p>
              <p className="text-xs text-admin-muted">Try resetting filters or searching another player name.</p>
              <button
                onClick={resetPlayerFilters}
                className="mt-2 px-4 py-2 btn-royal-crimson rounded-xl text-xs font-bold"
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
      <section id="franchises" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-royal-softCream tracking-tight uppercase">
              Franchise Teams &amp; Squad Explorer
            </h2>
            <p className="text-xs sm:text-sm text-royal-parchment/90">
              Track remaining purse balances, squad capacities (
              {tournamentMinSquad && tournamentMaxSquad
                ? tournamentMinSquad === tournamentMaxSquad
                  ? `${tournamentMaxSquad} players`
                  : `${tournamentMinSquad}–${tournamentMaxSquad} players`
                : tournamentMaxSquad
                  ? `up to ${tournamentMaxSquad} players`
                  : 'per-tournament squad limits'}
              ), and inspect full acquired rosters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {teams.map((team) => {
              const initialPurse = Number(team.initialPurse || 0);
              const remainingPurse = Number(team.remainingPurse ?? initialPurse);
              const spentPurse =
                team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
              const squadCount = team.squadCount ?? team.purchases?.length ?? 0;
              const teamMaxSquad = team.maxSquadLimit ?? team.maxSquadSize ?? tournamentMaxSquad ?? null;
              const isLogoPending = !team.logoUrl || team.logoStatus === 'PENDING';

              return (
                <div
                  key={team.id}
                  className="parchment-surface rounded-3xl p-5 shadow-xl hover:border-royal-gold transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    {/* Team Header */}
                    <div className="flex items-center gap-3">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        name={team.name}
                        color={team.color}
                        logoUrl={team.logoUrl}
                        size="md"
                        customSize={{ width: 40, height: 40 }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <h4 className="font-black text-base text-royal-brown truncate">{team.name}</h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] font-bold text-admin-muted uppercase tracking-wider">
                            {team.abbreviation} Franchise
                          </span>
                          {isLogoPending && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-[#8F5312] border border-[#B77B28]/40 text-[8px] font-black uppercase">
                              Logo: Pending
                            </span>
                          )}
                        </div>
                        {team.ownerName && (
                          <span className="text-[10px] font-semibold text-[#6E3B1F] block truncate mt-0.5">
                            Owner: {team.ownerName}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Authoritative Purse Breakdown */}
                    <div className="bg-royal-softCream p-3.5 rounded-2xl border border-royal-borderGold/60 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-admin-muted uppercase">
                          Initial Purse
                        </span>
                        <span className="font-bold text-royal-brown tabular-nums">
                          ₹{initialPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-admin-muted uppercase">
                          Money Spent
                        </span>
                        <span className="font-bold text-royal-red tabular-nums">
                          ₹{spentPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-admin-muted uppercase">
                          Remaining Purse
                        </span>
                        <span className="font-black text-royal-emerald tabular-nums">
                          ₹{remainingPurse.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {team.onHold !== undefined && team.onHold !== null && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[10px] font-bold text-admin-muted uppercase">
                            Hold Bid
                          </span>
                          <span className="font-bold text-[#8F5312] tabular-nums">
                            ₹{Number(team.onHold).toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                      {team.maximumBid !== undefined && team.maximumBid !== null && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[10px] font-bold text-admin-muted uppercase">
                            Max Bid
                          </span>
                          <span className="font-black text-royal-brown tabular-nums">
                            {team.isSquadFull
                              ? '₹0 (Full)'
                              : `₹${Number(team.maximumBid).toLocaleString('en-IN')}`}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-royal-borderGold/40">
                        <span className="text-[10px] font-bold text-admin-muted uppercase">
                          Players Acquired
                        </span>
                        <span className="font-black text-royal-brown">
                          {teamMaxSquad ? `${squadCount} / ${teamMaxSquad}` : squadCount}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Explore Squad Trigger */}
                  <button
                    onClick={() => setSelectedTeamForModal(team)}
                    className="w-full mt-4 py-2.5 bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border border-royal-gold/75"
                  >
                    <Eye className="w-3.5 h-3.5 text-royal-antique" />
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
      <PublicBudgetComparison
        teams={teams}
        maxSquadLimit={tournamentMaxSquad}
        onSelectTeam={setSelectedTeamForModal}
      />

      {/* ======================================================== */}
      {/* 7. OFFICIAL SOLD GALLERY & POSTER PREVIEW                */}
      {/* ======================================================== */}
      <section id="sold-gallery" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30 bg-royal-burgundy/40">
        <div className="max-w-6xl mx-auto space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-royal-antique mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Social Media Acquisition Posters</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-royal-softCream tracking-tight uppercase">
              Official SOLD Gallery
            </h2>
            <p className="text-xs sm:text-sm text-royal-parchment/90">
              Preview and download official 1199×1312 acquisition posters for completed {tournament.name} player sales.
            </p>
          </div>

          {soldRecords.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {soldRecords.map((lot: any, idx: number) => {
                const posterPayload: SoldPosterData = {
                  playerId: lot.playerId,
                  purchaseId: lot.purchaseId,
                  playerName: lot.playerName,
                  playerRole: lot.playerRole || 'ALL_ROUNDER',
                  playerPhotoUrl: lot.photoUrl,
                  playerCategory: lot.playerCategory,
                  winningTeamId: lot.teamId,
                  winningTeamName: lot.teamName || 'Franchise',
                  winningTeamAbbr: lot.teamAbbr || 'FRN',
                  winningTeamColor: lot.teamColor || '#B51E22',
                  winningTeamLogoUrl: lot.teamLogo || null,
                  finalPrice: Number(lot.soldPrice || 0),
                  lotNumber: lot.lotNumber || idx + 1,
                  tournamentName: tournament.name
                };

                return (
                  <div
                    key={lot.purchaseId || lot.lotId || lot.playerId}
                    className="parchment-surface rounded-3xl p-4 shadow-xl flex flex-col justify-between space-y-4 hover:border-royal-gold transition-all"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full bg-royal-red text-royal-cream border border-royal-gold/70 text-[9px] font-black uppercase">
                          OFFICIALLY SOLD
                        </span>
                        <span className="text-[10px] font-mono text-admin-muted font-bold">
                          LOT #{lot.lotNumber || idx + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-2xl bg-royal-maroon text-royal-antique border-2 border-royal-gold overflow-hidden shrink-0 flex items-center justify-center font-black">
                          {lot.photoUrl ? (
                            <ResponsivePlayerImage
                              imageId={lot.playerId}
                              src={lot.photoUrl}
                              alt={lot.playerName}
                              fallbackText={lot.playerName}
                              className="h-full w-full"
                              objectFit="cover"
                            />
                          ) : (
                            lot.playerName?.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-black text-sm text-royal-brown truncate">
                            {lot.playerName}
                          </h4>
                          <span className="text-[10px] font-bold text-admin-muted uppercase block">
                            {lot.playerRole?.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>

                      <div className="bg-royal-softCream p-3 rounded-2xl border border-royal-borderGold/60 flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamShield
                            abbreviation={lot.teamAbbr}
                            name={lot.teamName}
                            color={lot.teamColor}
                            logoUrl={lot.teamLogo}
                            size="sm"
                          />
                          <span className="text-xs font-bold text-royal-brown truncate">
                            {lot.teamName}
                          </span>
                        </div>
                        <span className="font-mono font-black text-royal-emerald text-sm shrink-0">
                          ₹{Number(lot.soldPrice || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedPosterData(posterPayload)}
                      className="w-full py-2.5 btn-royal-crimson rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all"
                    >
                      <Download className="w-3.5 h-3.5 text-royal-antique" />
                      <span>Preview &amp; Download Poster</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 text-center parchment-surface rounded-3xl text-xs text-admin-muted">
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
        maxSquadLimit={tournamentMaxSquad}
        onSelectTeam={setSelectedTeamForModal}
      />

      {/* ======================================================== */}
      {/* 9. TOURNAMENT ORGANIZERS & OFFICIAL SPONSORS             */}
      {/* ======================================================== */}
      <section className="relative z-10 py-10 px-4 sm:px-6 lg:px-8 border-t border-royal-gold/30">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="text-center">
            <span className="text-[10px] font-black uppercase tracking-widest text-royal-antique block mb-1">
              Presented By
            </span>
            <h3 className="text-lg font-serif-royal font-bold text-royal-softCream">
              SHREE GOREGAON KVO JAIN PRAGATI MANDAL
            </h3>
            <p className="text-xs text-royal-parchment/90">GKUG — Goregaon Kutchi United Group</p>
          </div>

          <div className="rounded-2xl parchment-surface border-2 border-royal-gold p-4 sm:p-6 shadow-xl flex flex-col sm:flex-row items-center justify-around gap-6">
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-admin-muted">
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
            <div className="w-px h-8 bg-royal-borderGold/40 hidden sm:block" />
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-admin-muted">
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
      <footer className="relative z-10 py-8 px-6 border-t border-royal-gold/40 bg-royal-burgundy text-xs text-royal-parchment">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AuctionOSLogo variant="color" size="sm" />
            <div>
              <span className="font-bold text-royal-cream">Official Platform</span> • {tournament.name}
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold">
            <Link href="/owner/login" className="hover:text-royal-antique transition-colors">
              Franchise Owner Access
            </Link>
            <span className="text-royal-gold/50">•</span>
            <Link href="/host/login" className="hover:text-royal-antique transition-colors">
              Host / Auctioneer Desk
            </Link>
            <span className="text-royal-gold/50">•</span>
            <Link
              href="/leagues"
              className="hover:text-royal-antique transition-colors"
            >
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
      </footer>

      {/* ======================================================== */}
      {/* MODALS (READ-ONLY SQUAD EXPLORER & POSTER PREVIEW)       */}
      {/* ======================================================== */}
      {selectedTeamForModal && (
        <PublicTeamSquadModal
          team={selectedTeamForModal}
          allTeams={teams}
          maxSquadLimit={tournamentMaxSquad}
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

      {activeTournamentId && (
        <GuestJoinModal
          isOpen={showGuestModal}
          tournamentId={activeTournamentId}
          tournamentName={tournament.name}
          existingSession={guestSession}
          onClose={() => setShowGuestModal(false)}
          onJoined={(session) => {
            setGuestSession(session);
            setShowGuestModal(false);
            scrollToSection('live-arena');
          }}
        />
      )}
    </div>
  );
}
