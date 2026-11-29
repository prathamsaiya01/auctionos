'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useAuctionStore } from '@/stores/auctionStore';
import { TeamShield } from '@/components/ui/TeamShield';
import { SoldPoster } from '@/components/ui/SoldPoster';
import {
  Shield,
  ShieldCheck,
  Trophy,
  Users,
  Tv,
  Gavel,
  ArrowRight,
  Sparkles,
  Zap,
  BarChart3,
  Calendar,
  MapPin,
  Flame,
  Search,
  Filter,
  Download,
  Eye,
  CheckCircle2,
  Menu,
  X,
  Radio,
  ExternalLink,
  ChevronDown
} from 'lucide-react';
import { AuctionStatus, LotStatus } from '@auctionos/shared';

const TOURNAMENT_ID = '91a2b2c4-681a-40fe-8baf-253405f502f8';
const DEFAULT_AUCTION_ID = '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';

export default function HomePage() {
  const { user } = useAuthStore();
  const { snapshot, initSocket } = useAuctionStore();

  // Navigation & UI state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeamForModal, setSelectedTeamForModal] = useState<any | null>(null);
  const [selectedPosterPlayer, setSelectedPosterPlayer] = useState<any | null>(null);

  // Initialize Socket.io connection for live public updates
  useEffect(() => {
    initSocket(DEFAULT_AUCTION_ID);
  }, [initSocket]);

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

  // Fetch Public Teams & Rosters
  const { data: teamsData } = useQuery({
    queryKey: ['public-teams', TOURNAMENT_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/teams/tournament/${TOURNAMENT_ID}/public`);
        return res.data;
      } catch {
        return [];
      }
    }
  });

  // Fetch Public Tournament Players
  const { data: playersData } = useQuery({
    queryKey: ['public-players', TOURNAMENT_ID],
    queryFn: async () => {
      try {
        const res: any = await api.get(`/players/tournament/${TOURNAMENT_ID}/public`);
        return res.data;
      } catch {
        return [];
      }
    }
  });

  const tournament = tournamentData || {
    id: TOURNAMENT_ID,
    name: 'Gokul Cup 2027 — Season 2',
    sport: 'Cricket',
    season: '2027',
    location: 'Wankhede Stadium, Mumbai',
    description: 'Premier competitive cricket player auction and franchise championship.'
  };

  const teams: any[] = teamsData && teamsData.length > 0 ? teamsData : (snapshot?.teams || [
    { id: '1', name: 'Coastal Titans', abbreviation: 'CTN', color: '#059669', initialPurse: 50000, remainingPurse: 35000, squadCount: 5 },
    { id: '2', name: 'Deccan Kings', abbreviation: 'DKG', color: '#7C3AED', initialPurse: 50000, remainingPurse: 42500, squadCount: 4 },
    { id: '3', name: 'Mumbai Strikers', abbreviation: 'MBS', color: '#2563EB', initialPurse: 50000, remainingPurse: 28000, squadCount: 6 },
    { id: '4', name: 'Royal Blasters', abbreviation: 'RBL', color: '#DC2626', initialPurse: 50000, remainingPurse: 25000, squadCount: 7 }
  ]);

  const players: any[] = playersData && playersData.length > 0 ? playersData : (
    ((snapshot as any)?.lots || (snapshot as any)?.nextLots || [])?.map((l: any) => ({
      id: l.player?.id || l.playerId || l.id,
      fullName: l.player?.fullName || l.playerName,
      role: l.player?.role || l.playerRole,
      playerCategory: l.player?.category || l.player?.playerCategory || 'Marquee',
      basePrice: l.basePrice,
      photoUrl: l.player?.photoUrl || l.photoUrl,
      isSold: l.status === LotStatus.SOLD,
      soldPrice: l.soldPrice,
      soldToTeam: l.soldToTeam
    })) || []
  );

  // Filtered Players
  const filteredPlayers = useMemo(() => {
    return players.filter((p: any) => {
      const matchesSearch = p.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.role?.toLowerCase().includes(searchQuery.toLowerCase());

      if (selectedCategory === 'ALL') return matchesSearch;
      if (selectedCategory === 'MARQUEE') return matchesSearch && (p.playerCategory === 'Marquee' || p.playerCategory === 'LEGENDS');
      if (selectedCategory === 'BATSMAN') return matchesSearch && p.role?.includes('BATSMAN');
      if (selectedCategory === 'BOWLER') return matchesSearch && p.role?.includes('BOWLER');
      if (selectedCategory === 'ALL_ROUNDER') return matchesSearch && p.role?.includes('ALL_ROUNDER');
      if (selectedCategory === 'WICKET_KEEPER') return matchesSearch && p.role?.includes('WICKET_KEEPER');
      return matchesSearch;
    });
  }, [players, searchQuery, selectedCategory]);

  // Sold Lots for Gallery
  const soldLots = useMemo(() => {
    if (snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0) {
      return snapshot.recentSoldLots;
    }
    return players.filter((p: any) => p.isSold).map((p: any) => ({
      lotId: p.id,
      playerName: p.fullName,
      playerRole: p.role,
      photoUrl: p.photoUrl,
      soldPrice: p.soldPrice || 25000,
      teamName: p.soldToTeam?.name || 'Royal Blasters',
      teamAbbr: p.soldToTeam?.abbreviation || 'RBL',
      teamColor: p.soldToTeam?.color || '#DC2626'
    }));
  }, [snapshot, players]);

  const isLive = snapshot?.status === AuctionStatus.LIVE;
  const currentLot = snapshot?.currentLot;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
          {/* Brand Logo & Tournament Pill */}
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#1677FF] to-blue-400 flex items-center justify-center text-white font-black text-xl shadow-md shadow-[#1677FF]/30 group-hover:scale-105 transition-transform">
                <Shield className="w-5 h-5 text-white fill-white/20" />
              </div>
              <div>
                <div className="flex items-center gap-1 leading-none">
                  <span className="font-black text-xl tracking-tight text-white">AUCTION</span>
                  <span className="font-black text-xl tracking-tight text-[#1677FF]">OS</span>
                </div>
                <span className="text-[10px] font-bold text-[#AFC4E4] uppercase tracking-wider block mt-0.5">
                  Cricket Broadcast Platform
                </span>
              </div>
            </Link>

            <div className="hidden sm:inline-flex items-center gap-2 bg-[#0B2144]/80 px-3 py-1.5 rounded-full border border-[#F5C65A]/30 text-xs font-bold text-[#F5C65A]">
              <Sparkles className="w-3.5 h-3.5 text-[#F5C65A]" />
              <span className="tracking-wide uppercase text-[10px]">Gokul Cup 2027</span>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 text-xs font-bold text-[#AFC4E4]">
            <button
              onClick={() => scrollToSection('live-arena')}
              className="px-3 py-2 rounded-xl hover:text-white hover:bg-blue-500/10 transition-colors flex items-center gap-1.5"
            >
              <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />
              <span>Live Arena</span>
            </button>
            <button
              onClick={() => scrollToSection('franchises')}
              className="px-3 py-2 rounded-xl hover:text-white hover:bg-blue-500/10 transition-colors"
            >
              Franchise Teams
            </button>
            <button
              onClick={() => scrollToSection('player-pool')}
              className="px-3 py-2 rounded-xl hover:text-white hover:bg-blue-500/10 transition-colors"
            >
              Player Directory
            </button>
            <button
              onClick={() => scrollToSection('sold-gallery')}
              className="px-3 py-2 rounded-xl hover:text-white hover:bg-blue-500/10 transition-colors"
            >
              SOLD Gallery
            </button>
          </nav>

          {/* Access Portals (Owner & Host Login) */}
          <div className="hidden sm:flex items-center gap-2.5">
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
            <Link href="/display/91cb7a6d-7f5f-43b5-827e-7862ccb5735e" target="_blank">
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
                onClick={() => scrollToSection('franchises')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Users className="w-4 h-4 text-[#1677FF]" />
                <span>Franchises</span>
              </button>
              <button
                onClick={() => scrollToSection('player-pool')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Trophy className="w-4 h-4 text-emerald-400" />
                <span>Player Directory</span>
              </button>
              <button
                onClick={() => scrollToSection('sold-gallery')}
                className="p-3 bg-[#0B2144] rounded-xl text-left flex items-center gap-2 border border-blue-500/20"
              >
                <Sparkles className="w-4 h-4 text-[#F5C65A]" />
                <span>SOLD Posters</span>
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
      <section className="relative z-10 pt-10 pb-16 lg:pt-16 lg:pb-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          {/* Official Tournament Pill */}
          <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-[#0B2144]/80 border border-[#F5C65A]/40 text-xs font-black uppercase tracking-widest text-[#F5C65A] shadow-lg shadow-black/40">
            <span className="w-2 h-2 rounded-full bg-[#F5C65A] animate-ping" />
            <span>Official Gokul Cup 2027 Broadcast</span>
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
            Experience the excitement of Gokul Cup 2027 Season 2. Follow live auctions, explore franchises, discover players and witness every winning bid in real time.
          </p>

          {/* ==================================================== */}
          {/* PRIMARY CTAS: CONTINUE AS GUEST & DIRECT LOGINS      */}
          {/* ==================================================== */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-xl mx-auto">
            {/* Primary Guest CTA */}
            <button
              onClick={() => scrollToSection('live-arena')}
              className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-[#1677FF] via-blue-500 to-[#1677FF] hover:from-blue-600 hover:to-blue-500 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-[#1677FF]/40 hover:shadow-[#1677FF]/60 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2.5 border border-blue-400/30 group"
            >
              <Zap className="w-4 h-4 text-yellow-300 fill-yellow-300" />
              <span>CONTINUE AS GUEST</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>

            {/* Franchise Owner Login CTA */}
            <Link href="/owner/login" className="w-full sm:w-auto">
              <button className="w-full px-5 py-4 bg-[#0B2144] hover:bg-[#0E2A56] text-white font-bold text-xs uppercase tracking-wider rounded-2xl border border-blue-500/30 hover:border-[#1677FF] transition-all flex items-center justify-center gap-2">
                <Shield className="w-4 h-4 text-[#1677FF]" />
                <span>Franchise Owner</span>
              </button>
            </Link>

            {/* Host Login CTA */}
            <Link href="/host/login" className="w-full sm:w-auto">
              <button className="w-full px-5 py-4 bg-[#0B2144] hover:bg-[#0E2A56] text-white font-bold text-xs uppercase tracking-wider rounded-2xl border border-red-500/30 hover:border-red-500 transition-all flex items-center justify-center gap-2">
                <Gavel className="w-4 h-4 text-red-400" />
                <span>Host Login</span>
              </button>
            </Link>
          </div>

          {/* Quick Metrics Bar */}
          <div className="pt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto">
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">Franchise Teams</span>
              <span className="text-xl sm:text-2xl font-black text-white">{teams.length} Teams</span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">Total Registered</span>
              <span className="text-xl sm:text-2xl font-black text-white">{players.length || 15}+ Cricketers</span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">Initial Purse</span>
              <span className="text-xl sm:text-2xl font-black text-[#F5C65A]">₹50,000 / Team</span>
            </div>
            <div className="bg-[#0B2144]/60 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">Multiplayer Sync</span>
              <span className="text-xl sm:text-2xl font-black text-emerald-400">100% Live</span>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 3. LIVE AUCTION DISCOVERY ARENA (DYNAMIC REAL-TIME STATE) */}
      {/* ======================================================== */}
      <section id="live-arena" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                <span className="text-xs font-black uppercase tracking-wider text-red-400">
                  {isLive ? 'Live On Air' : 'Live Arena Ready'}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                Gokul Cup 2027 Live Bidding Stage
              </h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4]">
                Stream live lot progressions, countdown timers, and hammer bids directly as they happen.
              </p>
            </div>

            <Link href="/display/91cb7a6d-7f5f-43b5-827e-7862ccb5735e" target="_blank">
              <button className="px-5 py-3 bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 flex items-center gap-2 transition-all">
                <Tv className="w-4 h-4" />
                <span>Open Full 4K Spectator Stream</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </Link>
          </div>

          {/* Active Spotlight Card */}
          <div className="rounded-3xl bg-gradient-to-r from-[#0B2144] via-[#0D2852] to-[#0B2144] border border-blue-500/25 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              {/* Player Photo & Details */}
              <div className="md:col-span-5 flex items-center gap-4">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#06152F] border-2 border-blue-500/30 overflow-hidden shrink-0 shadow-lg relative">
                  {currentLot?.player?.photoUrl ? (
                    <img
                      src={currentLot.player.photoUrl}
                      alt={currentLot.player.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-blue-950 text-white font-black text-2xl">
                      {currentLot?.player?.fullName?.charAt(0) || '🏏'}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] font-black uppercase tracking-wider inline-block">
                    {currentLot ? `LOT #${currentLot.sequenceOrder} • ${(currentLot.player as any)?.category || (currentLot.player as any)?.playerCategory || 'MARQUEE'}` : 'UP NEXT ON PODIUM'}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
                    {currentLot?.player?.fullName || 'Hardik Patel'}
                  </h3>
                  <p className="text-xs text-[#AFC4E4] font-bold">
                    {currentLot?.player?.role?.replace(/_/g, ' ') || 'ALL ROUNDER'} • Bats: Right • Bowl: Right
                  </p>
                  <p className="text-xs font-mono font-bold text-[#F5C65A]">
                    Base Price: ₹{Number(currentLot?.basePrice || 5000).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Live Bid Numerals */}
              <div className="md:col-span-4 bg-[#06152F]/80 p-5 rounded-2xl border border-blue-500/20 text-center">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#AFC4E4] block">
                  Current Highest Bid
                </span>
                <span className="text-3xl sm:text-4xl font-black text-white tabular-nums block mt-1">
                  ₹{Number(currentLot?.currentBid || currentLot?.basePrice || 25000).toLocaleString()}
                </span>
                {currentLot?.highestBidderTeamId ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-blue-500/15 rounded-full border border-blue-500/30 text-xs font-bold text-blue-300">
                    <span>👑 Leading: {teams.find(t => t.id === currentLot.highestBidderTeamId)?.name || 'Royal Blasters'}</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-gray-400 mt-1 block">Awaiting First Bid</span>
                )}
              </div>

              {/* Watch CTA */}
              <div className="md:col-span-3 flex flex-col gap-2.5 justify-center">
                <Link href="/display/91cb7a6d-7f5f-43b5-827e-7862ccb5735e" target="_blank" className="w-full">
                  <button className="w-full py-3.5 bg-[#1677FF] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                    <Radio className="w-4 h-4 animate-pulse" />
                    <span>Watch Live Feed</span>
                  </button>
                </Link>
                <span className="text-[10px] text-center text-[#AFC4E4]/70">
                  Read-only spectator broadcast • Projector ready
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 4. FRANCHISE TEAMS & PURSES SHOWCASE                     */}
      {/* ======================================================== */}
      <section id="franchises" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15 bg-[#030B18]/50">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
              Franchise Teams & Public Purse Board
            </h2>
            <p className="text-xs sm:text-sm text-[#AFC4E4]">
              Track remaining purse balances, squad capacities ($5-15$ players), and acquired cricketer rosters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {teams.map((team) => {
              const squadCount = team.squadCount || team.purchases?.length || 0;
              const remainingPurse = Number(team.remainingPurse || team.initialPurse || 50000);
              const spentPurse = Number(team.spentPurse || 0);

              return (
                <div
                  key={team.id}
                  className="bg-[#0B2144]/80 backdrop-blur-md rounded-3xl border border-blue-500/20 p-5 shadow-xl hover:border-[#1677FF] transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    {/* Team Header */}
                    <div className="flex items-center gap-3">
                      <TeamShield abbreviation={team.abbreviation} color={team.color} size="md" />
                      <div className="truncate">
                        <h4 className="font-black text-base text-white truncate">{team.name}</h4>
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase tracking-wider block">
                          {team.abbreviation} Franchise
                        </span>
                      </div>
                    </div>

                    {/* Purse Breakdown */}
                    <div className="bg-[#06152F] p-3.5 rounded-2xl border border-blue-500/15 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">Remaining Purse</span>
                        <span className="font-black text-emerald-400 tabular-nums">
                          ₹{remainingPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">Spent Purse</span>
                        <span className="font-bold text-white tabular-nums">
                          ₹{spentPurse.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-800">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">Squad Size</span>
                        <span className="font-black text-[#F5C65A]">{squadCount} / 15 Players</span>
                      </div>
                    </div>
                  </div>

                  {/* View Squad Trigger */}
                  <button
                    onClick={() => setSelectedTeamForModal(team)}
                    className="w-full mt-4 py-2.5 bg-blue-600/15 hover:bg-blue-600/30 text-blue-300 hover:text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border border-blue-500/20"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Team Squad</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 5. PLAYER DIRECTORY & CATEGORIES (PUBLIC VIEW)           */}
      {/* ======================================================== */}
      <section id="player-pool" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                Gokul Cup 2027 Player Pool
              </h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4]">
                Browse all registered cricketers across categories, base prices and auction status.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search cricketers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-[#0B2144] border border-blue-500/20 rounded-xl text-xs text-white placeholder-gray-400 focus:outline-none focus:border-[#1677FF]"
              />
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'All Players' },
              { id: 'MARQUEE', label: 'Marquee / Legends' },
              { id: 'ALL_ROUNDER', label: 'All Rounders' },
              { id: 'BATSMAN', label: 'Batsmen' },
              { id: 'BOWLER', label: 'Bowlers' },
              { id: 'WICKET_KEEPER', label: 'Wicket Keepers' }
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  selectedCategory === cat.id
                    ? 'bg-[#1677FF] text-white shadow-md shadow-[#1677FF]/30'
                    : 'bg-[#0B2144]/70 text-[#AFC4E4] hover:text-white border border-blue-500/15'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Player Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredPlayers.slice(0, 12).map((player: any) => (
              <div
                key={player.id}
                className="bg-[#0B2144]/60 backdrop-blur-md rounded-2xl border border-blue-500/15 p-4 flex flex-col justify-between hover:border-blue-400/40 transition-all group"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 text-[9px] font-black uppercase tracking-wider">
                      {player.playerCategory || 'REGULAR'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                        player.isSold
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {player.isSold ? 'SOLD' : 'AVAILABLE'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-[#06152F] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-base">
                      {player.photoUrl ? (
                        <img src={player.photoUrl} alt={player.fullName} className="w-full h-full object-cover" />
                      ) : (
                        player.fullName?.charAt(0) || '🏏'
                      )}
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-white group-hover:text-[#1677FF] transition-colors">
                        {player.fullName}
                      </h4>
                      <p className="text-[11px] text-[#AFC4E4] font-medium">
                        {player.role?.replace(/_/g, ' ') || 'Cricket Player'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-800 flex items-center justify-between text-xs">
                  <span className="text-[10px] text-gray-400 font-bold uppercase">Base Price</span>
                  <span className="font-mono font-black text-[#F5C65A]">
                    ₹{Number(player.basePrice || 5000).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 6. OFFICIAL SOLD GALLERY & POSTER GENERATOR              */}
      {/* ======================================================== */}
      <section id="sold-gallery" className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15 bg-[#030B18]/50">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#F5C65A] mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Social Media Acquisition Posters</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                Official SOLD Gallery
              </h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4]">
                Instant high-resolution 1080×1350 acquisition posters with winning bid crests and Gokul Cup branding.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {soldLots.slice(0, 4).map((lot: any, idx: number) => (
              <div
                key={lot.lotId || idx}
                className="bg-[#0B2144]/80 rounded-3xl border border-blue-500/20 p-4 shadow-xl flex flex-col justify-between"
              >
                <div className="relative aspect-[4/5] rounded-2xl bg-[#06152F] overflow-hidden border border-blue-500/25 mb-3 flex items-center justify-center">
                  <SoldPoster
                    data={{
                      playerName: lot.playerName,
                      playerRole: lot.playerRole || 'ALL ROUNDER',
                      playerPhotoUrl: lot.photoUrl || '/images/gokul/master_mockup.jpg',
                      winningTeamName: lot.teamName || 'Royal Blasters',
                      winningTeamAbbr: lot.teamAbbr || 'RBL',
                      winningTeamColor: lot.teamColor || '#DC2626',
                      finalPrice: lot.soldPrice || 25000,
                      tournamentName: 'GOKUL CUP 2027'
                    }}
                    showDownloadButton={true}
                  />
                </div>

                <div className="space-y-1 text-center">
                  <h4 className="font-black text-sm text-white">{lot.playerName}</h4>
                  <p className="text-xs font-mono font-bold text-emerald-400">
                    Hammer Price: ₹{Number(lot.soldPrice || 25000).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-[#AFC4E4]">
                    Acquired by {lot.teamName}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 7. TOURNAMENT ORGANIZERS & OFFICIAL SPONSORS             */}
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

          {/* Official Sponsor Bar */}
          <div className="rounded-2xl bg-white p-4 sm:p-6 shadow-xl flex flex-col sm:flex-row items-center justify-around gap-6">
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">Official Sponsor</span>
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
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">Official Sponsor</span>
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
      {/* 8. FOOTER WITH ACCESS LINKS                              */}
      {/* ======================================================== */}
      <footer className="relative z-10 py-8 px-6 border-t border-blue-500/15 bg-[#030B18] text-xs text-[#AFC4E4]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-[#1677FF] to-blue-400 flex items-center justify-center text-white font-black text-sm">
              <Shield className="w-4 h-4 text-white fill-white/20" />
            </div>
            <div>
              <span className="font-bold text-white">AUCTIONOS</span> • Gokul Cup 2027 Season 2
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
            <Link href="/display/91cb7a6d-7f5f-43b5-827e-7862ccb5735e" target="_blank" className="hover:text-white transition-colors">
              4K Spectator Stream
            </Link>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-gray-900 text-center text-[11px] text-gray-500">
          Powered by AuctionOS — Official Sports Tech Platform. All rights reserved.
        </div>
      </footer>

      {/* ======================================================== */}
      {/* SQUAD ROSTER MODAL (GUEST READ-ONLY)                     */}
      {/* ======================================================== */}
      {selectedTeamForModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#0B2144] border border-blue-500/30 rounded-3xl max-w-lg w-full p-6 shadow-2xl text-left space-y-4 relative max-h-[85vh] flex flex-col">
            <button
              onClick={() => setSelectedTeamForModal(null)}
              className="absolute right-5 top-5 text-[#AFC4E4] hover:text-white transition-colors p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <TeamShield
                abbreviation={selectedTeamForModal.abbreviation}
                color={selectedTeamForModal.color}
                size="md"
              />
              <div>
                <h3 className="text-lg font-black text-white">{selectedTeamForModal.name}</h3>
                <span className="text-[11px] font-bold text-[#AFC4E4] uppercase">
                  Remaining Purse: ₹{Number(selectedTeamForModal.remainingPurse || 0).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#F5C65A]">
                Acquired Players ({selectedTeamForModal.purchases?.length || 0})
              </h4>
              {selectedTeamForModal.purchases && selectedTeamForModal.purchases.length > 0 ? (
                <div className="space-y-2">
                  {selectedTeamForModal.purchases.map((purchase: any) => (
                    <div
                      key={purchase.id}
                      className="p-3 bg-[#06152F] rounded-xl border border-blue-500/15 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-white text-xs block">{purchase.player?.fullName}</span>
                        <span className="text-[10px] text-[#AFC4E4]">
                          {purchase.player?.role?.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-emerald-400 text-xs">
                        ₹{Number(purchase.purchasePrice).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-gray-400 bg-[#06152F] rounded-xl border border-blue-500/15">
                  No players acquired yet. Winning hammer bids will appear here live.
                </div>
              )}
            </div>

            <button
              onClick={() => setSelectedTeamForModal(null)}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase rounded-xl transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
