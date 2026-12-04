'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/lib/api';
import { AuctionStatus, formatPlayerNumber } from '@auctionos/shared';
import { Modal } from '@/components/ui/Modal';
import { TeamShield } from '@/components/ui/TeamShield';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import {
  SoldCelebrationOverlay,
  SoldCelebrationData
} from '@/components/ui/SoldCelebrationOverlay';
import {
  LeagueFinancialsSection,
  LeagueTeamPublic
} from '@/components/owner/LeagueFinancialsSection';
import { LeagueSquadsSection } from '@/components/owner/LeagueSquadsSection';
import { CompletePlayerPoolSection } from '@/components/owner/CompletePlayerPoolSection';
import { LeagueActivitySection } from '@/components/owner/LeagueActivitySection';
import { OwnerOverviewSection } from '@/components/owner/OwnerOverviewSection';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { ReactionLeaderboardBar } from '@/components/chat/ReactionLeaderboardBar';
import {
  Gavel,
  ShieldCheck,
  Wallet,
  Users,
  Wifi,
  WifiOff,
  AlertCircle,
  Trophy,
  CheckCircle2,
  Clock,
  Flame,
  Sparkles,
  ChevronUp,
  X,
  IndianRupee,
  Activity,
  Layers,
  ArrowUpRight,
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  Radio,
  Target,
  ArrowRight,
  Star,
  Trash2,
  LogOut,
  History,
  LayoutDashboard
} from 'lucide-react';

type OwnerTab =
  | 'OVERVIEW'
  | 'LIVE'
  | 'SQUAD'
  | 'STRATEGY'
  | 'LEAGUE_SQUADS'
  | 'LEAGUE_FINANCIALS'
  | 'POOL'
  | 'ACTIVITY';

export default function TeamOwnerLivePage() {
  const params = useParams();
  const auctionId = params?.id as string;
  const router = useRouter();
  const searchParams = useSearchParams();

  const { snapshot, connectionState, initSocket } = useAuctionStore();
  const { user, token, logout } = useAuthStore();

  const [activeTab, setActiveTab] = useState<OwnerTab>('LIVE');
  const [shortlistError, setShortlistError] = useState<string | null>(null);
  const [hasVibrated, setHasVibrated] = useState(false);
  const [shortlistNotes, setShortlistNotes] = useState<Record<string, string>>({});
  const [savingShortlistId, setSavingShortlistId] = useState<string | null>(null);
  const [selectedLeagueTeamModal, setSelectedLeagueTeamModal] =
    useState<LeagueTeamPublic | null>(null);

  // Authoritative APPROVED teams only (never allow switching to unauthorized teams via URL!)
  const approvedTeams = useMemo(
    () => (user?.teams || []).filter((t) => !t.status || t.status === 'APPROVED'),
    [user?.teams]
  );

  const requestedTeamId = searchParams?.get('teamId');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  const userTeam = useMemo(() => {
    if (approvedTeams.length === 0) return null;
    if (selectedTeamId) {
      const found = approvedTeams.find((t) => t.teamId === selectedTeamId);
      if (found) return found;
    }
    if (requestedTeamId) {
      const found = approvedTeams.find((t) => t.teamId === requestedTeamId);
      if (found) return found;
    }
    return approvedTeams[0];
  }, [approvedTeams, selectedTeamId, requestedTeamId]);

  const teamId = userTeam?.teamId;

  // Enforce onboarding / approval guard for TEAM_OWNER accounts
  useEffect(() => {
    if (!token || !user) return;
    if (user.role === 'TEAM_OWNER') {
      if (user.mustChangePassword || approvedTeams.length === 0) {
        router.replace('/owner/onboarding');
      }
    }
  }, [token, user, approvedTeams.length, router]);

  // Fetch isolated private Franchise Command Center data (purse, acquired roster, private shortlist)
  const {
    data: commandCenterData,
    error: commandCenterError,
    refetch: refetchCommandCenter
  } = useQuery({
    queryKey: ['owner-command-center', teamId],
    queryFn: async () => {
      const res: any = await api.get(`/owner-onboarding/command-center/${teamId}`);
      return res.data;
    },
    enabled: !!teamId && !!token,
    retry: false
  });

  // If backend revokes/denies access (403/401), redirect cleanly to onboarding
  useEffect(() => {
    if (commandCenterError && user?.role === 'TEAM_OWNER') {
      router.replace('/owner/onboarding');
    }
  }, [commandCenterError, user?.role, router]);

  const tournamentId =
    userTeam?.tournamentId ||
    commandCenterData?.team?.tournamentId ||
    (snapshot as any)?.tournamentId ||
    '91a2b2c4-681a-40fe-8baf-253405f502f8';

  // Fetch authoritative shared League Intelligence (all franchises, purses, squads, complete pool, activity)
  const {
    data: leagueData,
    refetch: refetchLeagueIntelligence
  } = useQuery({
    queryKey: ['owner-league-intelligence', auctionId],
    queryFn: async () => {
      const res: any = await api.get(`/owner-onboarding/league-intelligence/${auctionId}`);
      return res.data;
    },
    enabled: !!auctionId && !!token,
    refetchInterval: 15000
  });

  // Live Socket.IO snapshot version listener -> automatically reconcile league financials, squads, pool & activity
  const snapshotVersion = (snapshot as any)?.version;
  useEffect(() => {
    if (snapshotVersion !== undefined && token) {
      refetchLeagueIntelligence();
      if (teamId) {
        refetchCommandCenter();
      }
    }
  }, [snapshotVersion, token, teamId, refetchLeagueIntelligence, refetchCommandCenter]);

  const leagueTeams: LeagueTeamPublic[] = leagueData?.teams || [];
  const completePool = leagueData?.completePlayerPool || [];
  const leagueActivity = leagueData?.leagueActivity || [];
  const leagueProgress = leagueData?.progress || {
    totalPool: completePool.length,
    soldCount: 0,
    unsoldCount: 0,
    availableCount: completePool.length,
    activeCount: 0
  };
  const myLeagueTeam = leagueTeams.find((t) => t.id === teamId);

  const handleToggleShortlist = async (playerId: string, isCurrentlyShortlisted: boolean) => {
    if (!teamId) return;
    setSavingShortlistId(playerId);
    try {
      if (isCurrentlyShortlisted) {
        await api.delete(`/owner-onboarding/command-center/${teamId}/shortlist/${playerId}`);
      } else {
        await api.post(`/owner-onboarding/command-center/${teamId}/shortlist`, {
          playerId,
          notes: shortlistNotes[playerId] || 'Priority target'
        });
      }
      setShortlistError(null);
      await refetchCommandCenter();
    } catch (err: any) {
      setShortlistError(err.message || 'Unable to update private target shortlist.');
    } finally {
      setSavingShortlistId(null);
    }
  };

  const handleSaveShortlistNote = async (playerId: string) => {
    if (!teamId) return;
    setSavingShortlistId(playerId);
    try {
      await api.post(`/owner-onboarding/command-center/${teamId}/shortlist`, {
        playerId,
        notes: shortlistNotes[playerId] || ''
      });
      setShortlistError(null);
      await refetchCommandCenter();
    } catch (err: any) {
      setShortlistError(err.message || 'Unable to save note.');
    } finally {
      setSavingShortlistId(null);
    }
  };

  const [soldNotice, setSoldNotice] = useState<{
    sale: SoldCelebrationData;
    variant: 'owner-win' | 'owner-info';
  } | null>(null);
  const hydratedSoldBaselineRef = useRef<boolean>(false);
  const celebratedPurchaseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    hydratedSoldBaselineRef.current = false;
    celebratedPurchaseIdsRef.current.clear();
    setSoldNotice(null);
  }, [auctionId]);

  useEffect(() => {
    if (auctionId) {
      initSocket(auctionId, token || undefined, teamId);
    }
  }, [auctionId, token, teamId, initSocket]);

  // Detect live confirmed SOLD records (celebrate win for myTeam, non-blocking info notice for other sales)
  useEffect(() => {
    if (!snapshot || snapshot.auctionId !== auctionId) return;
    const soldList = snapshot.recentSoldLots || [];

    if (!hydratedSoldBaselineRef.current) {
      for (const s of soldList) {
        celebratedPurchaseIdsRef.current.add(s.purchaseId || s.lotId);
      }
      hydratedSoldBaselineRef.current = true;
      return;
    }

    if (
      soldNotice &&
      !soldList.some((s) => (s.purchaseId || s.lotId) === soldNotice.sale.purchaseId)
    ) {
      setSoldNotice(null);
    }

    const latestSold = soldList[0];
    if (!latestSold) return;

    const saleKey = latestSold.purchaseId || latestSold.lotId;
    if (celebratedPurchaseIdsRef.current.has(saleKey)) return;

    celebratedPurchaseIdsRef.current.add(saleKey);
    const winningTeam = snapshot.teams?.find(
      (t) => t.teamId === latestSold.teamId || t.name === latestSold.teamName
    );
    const isMyWin = Boolean(teamId && latestSold.teamId === teamId);

    setSoldNotice({
      variant: isMyWin ? 'owner-win' : 'owner-info',
      sale: {
        purchaseId: saleKey,
        lotId: latestSold.lotId,
        lotNumber: latestSold.lotNumber ?? null,
        playerName: latestSold.playerName,
        playerRole: latestSold.playerRole,
        playerPhotoUrl: latestSold.playerPhoto || null,
        finalPrice: latestSold.soldPrice,
        winningTeamId: latestSold.teamId,
        winningTeamName: latestSold.teamName,
        winningTeamAbbr: latestSold.teamAbbr || winningTeam?.abbreviation || 'WIN',
        winningTeamColor: latestSold.teamColor || winningTeam?.color || null,
        soldAt: latestSold.soldAt
      }
    });
  }, [snapshot, auctionId, teamId, soldNotice]);

  useEffect(() => {
    if (!soldNotice) return;
    const timer = setTimeout(() => {
      setSoldNotice(null);
    }, 4800);
    return () => clearTimeout(timer);
  }, [soldNotice?.sale.purchaseId]);

  const currentLot = snapshot?.currentLot;
  const player = currentLot?.player;

  // Find my team's live purse & squad snapshot
  const myTeamSnapshot = snapshot?.teams?.find((t) => t.teamId === teamId);
  const ccTeam = commandCenterData?.team;
  const privateShortlists: any[] = commandCenterData?.shortlists || [];

  const isHighestBidder = currentLot?.highestBidderTeamId === teamId;
  const nextBidAmount = snapshot?.nextBidAmount || currentLot?.basePrice || 1000;
  const effectiveRemainingPurse =
    myTeamSnapshot?.remainingPurse ?? ccTeam?.remainingPurse ?? 50000;
  const effectiveInitialPurse = ccTeam?.initialPurse ?? 50000;
  const canAfford = effectiveRemainingPurse >= nextBidAmount;
  const isAuctionPaused = snapshot?.isPaused || snapshot?.status !== AuctionStatus.LIVE;

  // Haptic feedback when outbid (only after user activation so browser blocks never trigger)
  useEffect(() => {
    if (
      currentLot &&
      !isHighestBidder &&
      currentLot.highestBidderTeamId &&
      typeof window !== 'undefined' &&
      (window.navigator as any)?.userActivation?.isActive &&
      window.navigator?.vibrate
    ) {
      window.navigator.vibrate(100);
    }
  }, [isHighestBidder, currentLot?.highestBidderTeamId]);

  // Find players acquired by my team in this auction (merged with authoritative Command Center purchases)
  const myAcquiredLots = useMemo(() => {
    const fromSnapshot =
      snapshot && teamId && snapshot.recentSoldLots
        ? snapshot.recentSoldLots.filter((l) => l.teamId === teamId)
        : [];
    if (fromSnapshot.length > 0) return fromSnapshot;
    return (ccTeam?.purchases || []).map((p: any) => ({
      lotId: p.lotId || p.id,
      teamId: p.teamId,
      playerName: p.player?.fullName,
      playerRole: p.player?.role,
      soldPrice: Number(p.purchasePrice || 0)
    }));
  }, [snapshot, teamId, ccTeam?.purchases]);

  // Squad role composition
  const squadComposition = useMemo(() => {
    return {
      batsmen: myAcquiredLots.filter((l: any) => l.playerRole === 'BATSMAN').length,
      bowlers: myAcquiredLots.filter((l: any) => l.playerRole === 'BOWLER').length,
      allRounders: myAcquiredLots.filter((l: any) => l.playerRole === 'ALL_ROUNDER').length,
      wicketKeepers: myAcquiredLots.filter((l: any) => l.playerRole === 'WICKET_KEEPER').length,
      total: myAcquiredLots.length
    };
  }, [myAcquiredLots]);

  const maxSquad = myTeamSnapshot?.maxSquadLimit || 15;
  const currentSquadCount = myTeamSnapshot?.squadCount ?? myAcquiredLots.length;
  const squadPct = Math.min(100, Math.round((currentSquadCount / maxSquad) * 100));
  const totalSpentPurse = Math.max(0, effectiveInitialPurse - effectiveRemainingPurse);

  const remainingPoolCount =
    leagueProgress.availableCount + leagueProgress.activeCount + leagueProgress.unsoldCount;

  // Bidding recommendation algorithm (advisory only, strictly aligned with authoritative purse & squad state)
  const recommendation = useMemo(() => {
    const remainingPurse = effectiveRemainingPurse;
    const squadCount = currentSquadCount;
    const maxSquadLimit = maxSquad;
    const minRequiredSquad = 5;

    const remainingSlotsNeeded = Math.max(0, maxSquadLimit - squadCount - 1);
    const minReservePerSlot = 1000;
    const safeMaxBid = Math.max(1000, remainingPurse - remainingSlotsNeeded * minReservePerSlot);

    const hypotheticalPurseAfterBid = remainingPurse - nextBidAmount;
    const minPurseNeededForMinSquad = Math.max(0, (minRequiredSquad - (squadCount + 1)) * minReservePerSlot);
    const isSafeToBid = hypotheticalPurseAfterBid >= minPurseNeededForMinSquad;

    return {
      safeMaxBid,
      hypotheticalPurseAfterBid,
      isSafeToBid,
      remainingSlotsNeeded,
      squadDeficit: Math.max(0, minRequiredSquad - squadCount)
    };
  }, [effectiveRemainingPurse, currentSquadCount, maxSquad, nextBidAmount]);

  return (
    <div className="min-h-screen bg-[#020D25] text-white flex flex-col justify-between select-none overflow-x-hidden relative font-sans stadium-bg pb-6">
      {/* Stadium Ambient Flares */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-[500px] floodlight-left opacity-90" />
        <div className="absolute top-0 right-0 w-full h-[500px] floodlight-right opacity-90" />
      </div>

      <div className="relative z-10 flex flex-col min-h-screen justify-between px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* ======================================================== */}
        {/* TOP FRANCHISE IDENTITY HEADER                           */}
        {/* ======================================================== */}
        <header className="pt-4 pb-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-blue-500/20">
          <div className="flex items-center gap-3.5">
            <TeamShield
              abbreviation={userTeam?.abbreviation || 'MY'}
              name={userTeam?.teamName || 'My Franchise'}
              color={userTeam?.color}
              size="lg"
              className="shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white leading-tight">
                  {userTeam?.teamName || 'Franchise Owner Workspace'}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  PRIVATE WORKSPACE
                </span>
              </div>
              <p className="text-xs text-sky-300 font-semibold mt-0.5">
                {snapshot?.tournamentName || 'Mumbai Premier League 2027'} • Franchise ID: {userTeam?.abbreviation || 'FRN'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {approvedTeams.length > 1 && (
              <select
                value={teamId || ''}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                aria-label="Switch authorized franchise"
                className="px-3 py-1.5 rounded-xl bg-[#061638] border border-blue-500/40 text-xs font-bold text-white focus:outline-none focus:border-sky-400"
              >
                {approvedTeams.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.teamName} ({t.abbreviation})
                  </option>
                ))}
              </select>
            )}

            <AuctionOSLogo variant="color" size="xs" className="hidden md:block mr-1 opacity-95" />

            <div className="flex items-center gap-1.5 px-3 py-1 bg-[#061638] border border-blue-500/40 rounded-full text-xs font-black">
              {connectionState === 'CONNECTED' ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                  <span className="text-emerald-400">SYNCED</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
                  <span className="text-amber-400">{connectionState}</span>
                </>
              )}
            </div>

            <button
              onClick={() => router.push('/')}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Public Hub
            </button>

            <button
              onClick={() => {
                logout();
                router.replace('/owner/login');
              }}
              className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* ======================================================== */}
        {/* FRANCHISE FINANCIAL & SQUAD HUD                         */}
        {/* ======================================================== */}
        <section className="my-3 grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
            <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
              REMAINING PURSE
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-400 tabular-nums mt-0.5">
              ₹{effectiveRemainingPurse.toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400 mt-1 font-semibold">
              Initial: ₹{effectiveInitialPurse.toLocaleString()}
            </p>
          </div>

          <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
            <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
              TOTAL SPENT
            </span>
            <div className="text-2xl sm:text-3xl font-black text-rose-400 tabular-nums mt-0.5">
              ₹{Math.max(0, totalSpentPurse).toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400 mt-1 font-semibold">
              Across {squadComposition.total} acquisitions
            </p>
          </div>

          <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
            <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
              SQUAD SLOTS
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white tabular-nums mt-0.5">
              {currentSquadCount} / {maxSquad}
            </div>
            <div className="w-full h-1.5 bg-[#030d22] rounded-full overflow-hidden mt-1.5 border border-white/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${squadPct}%`,
                  backgroundColor: userTeam?.color || '#126BFF'
                }}
              />
            </div>
          </div>

          <div className="bg-[#061638]/90 border border-yellow-500/40 rounded-2xl p-3.5 shadow-xl">
            <span className="text-[9px] uppercase font-black text-yellow-300 block tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-yellow-400" />
              <span>AI SAFE MAX BID</span>
            </span>
            <div className="text-2xl sm:text-3xl font-black text-yellow-300 tabular-nums mt-0.5">
              ₹{recommendation.safeMaxBid.toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400 mt-1 font-semibold">
              Protects budget for remaining slots
            </p>
          </div>
        </section>

        {/* ======================================================== */}
        {/* WORKSPACE NAVIGATION TABS (PRIVATE vs SHARED LEAGUE)     */}
        {/* ======================================================== */}
        <nav className="my-2 bg-[#061638]/95 border border-[#126BFF]/40 rounded-2xl p-2 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-2 select-none">
          {/* MY FRANCHISE — Private Workspace */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="px-2 py-1 text-[9px] font-black uppercase tracking-widest text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg mr-0.5 shrink-0">
              My Franchise
            </span>

            <button
              onClick={() => setActiveTab('OVERVIEW')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'OVERVIEW'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-emerald-400" />
              <span>Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('LIVE')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LIVE'
                  ? 'bg-gradient-to-r from-[#D40026] to-[#FF183D] text-white shadow-[0_0_15px_rgba(255,24,61,0.7)] border border-red-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-white animate-pulse" />
              <span>Live Arena</span>
            </button>

            <button
              onClick={() => setActiveTab('SQUAD')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'SQUAD'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span>My Squad ({squadComposition.total})</span>
            </button>

            <button
              onClick={() => setActiveTab('STRATEGY')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'STRATEGY'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5 text-yellow-400" />
              <span>Strategy</span>
            </button>
          </div>

          {/* LEAGUE INTELLIGENCE — Shared Public Tournament View */}
          <div className="flex flex-wrap items-center gap-1 pt-1.5 lg:pt-0 border-t lg:border-t-0 lg:border-l border-blue-500/20 lg:pl-2">
            <span className="px-2 py-1 text-[9px] font-black uppercase tracking-widest text-sky-300 bg-blue-500/10 border border-blue-400/30 rounded-lg mr-0.5 shrink-0">
              League Intel
            </span>

            <button
              onClick={() => setActiveTab('LEAGUE_SQUADS')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LEAGUE_SQUADS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-[#F5C65A]" />
              <span>Squads ({leagueTeams.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('LEAGUE_FINANCIALS')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LEAGUE_FINANCIALS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Financials</span>
            </button>

            <button
              onClick={() => setActiveTab('POOL')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'POOL'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>Pool ({remainingPoolCount})</span>
            </button>

            <button
              onClick={() => setActiveTab('ACTIVITY')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'ACTIVITY'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <History className="w-3.5 h-3.5 text-amber-300" />
              <span>Activity ({leagueActivity.length})</span>
            </button>
          </div>
        </nav>

        {/* ======================================================== */}
        {/* TAB 0: MY OVERVIEW (PRIVATE POSITION + LEAGUE SNAPSHOT)  */}
        {/* ======================================================== */}
        {activeTab === 'OVERVIEW' && (
          <OwnerOverviewSection
            myTeam={myLeagueTeam}
            allTeams={leagueTeams}
            progress={leagueProgress}
            recentActivity={leagueActivity}
            privateWatchlistCount={privateShortlists.length}
            safeMaxBid={recommendation.safeMaxBid}
            onNavigateTab={setActiveTab}
            onInspectLeagueTeam={(team) => {
              setSelectedLeagueTeamModal(team);
              setActiveTab('LEAGUE_SQUADS');
            }}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 1: LIVE BIDDING ARENA                               */}
        {/* ======================================================== */}
        {activeTab === 'LIVE' && (
          <main className="dashboard-glow-border bg-[#040f26]/95 rounded-3xl p-4 sm:p-6 shadow-2xl relative my-3">
            {currentLot && player ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left: Player Spotlight (5 cols) */}
                <div className="lg:col-span-5 bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-5 shadow-xl flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-blue-500/20">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {player.playerNumber && player.playerNumber > 0 ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-400 text-slate-950 shadow-sm">
                            PLAYER {formatPlayerNumber(player.playerNumber)}
                          </span>
                        ) : null}
                        <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#FF183D] text-white">
                          {player.category || 'MARQUEE'} • LOT #{currentLot.sequenceOrder}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-sky-400">
                        Base: ₹{currentLot.basePrice.toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 my-4">
                      <div className="w-24 h-28 rounded-2xl overflow-hidden bg-gradient-to-tr from-[#020b1f] to-[#0a2352] border-2 border-sky-400 shadow-md shrink-0 flex items-center justify-center">
                        {player.photoUrl ? (
                          <img src={player.photoUrl} alt={player.fullName} className="w-full h-full object-cover" />
                        ) : (
                          <div className="text-4xl font-black text-sky-400">
                            {player.fullName.charAt(0)}
                          </div>
                        )}
                      </div>

                      <div>
                        <h2 className="text-2xl font-black text-white uppercase tracking-tight leading-tight">
                          {player.fullName}
                        </h2>
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#126BFF] text-white mt-1">
                          {player.role.replace(/_/g, ' ')}
                        </span>
                        <p className="text-xs text-slate-300 mt-1.5 font-medium">
                          {player.city ? `${player.city} • ` : ''}Age {player.age || 28}
                        </p>
                      </div>
                    </div>

                    {/* Stats */}
                    {player.stats && (
                      <div className="grid grid-cols-3 gap-2 text-center pt-2">
                        <div className="bg-[#07193b] p-2 rounded-xl border border-blue-500/30">
                          <span className="text-[9px] uppercase font-black text-slate-400 block">Matches</span>
                          <span className="text-base font-black text-white tabular-nums">{player.stats.matches ?? 42}</span>
                        </div>
                        <div className="bg-[#07193b] p-2 rounded-xl border border-blue-500/30">
                          <span className="text-[9px] uppercase font-black text-slate-400 block">Runs</span>
                          <span className="text-base font-black text-white tabular-nums">{player.stats.runs ?? 1286}</span>
                        </div>
                        <div className="bg-[#07193b] p-2 rounded-xl border border-blue-500/30">
                          <span className="text-[9px] uppercase font-black text-slate-400 block">Wickets</span>
                          <span className="text-base font-black text-white tabular-nums">{player.stats.wickets ?? 38}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-blue-500/20 flex items-center justify-between text-xs text-slate-300">
                    <span>Batting: <strong className="text-white">{player.battingStyle?.replace(/_/g, ' ') || 'Right Hand'}</strong></span>
                    <span>Bowling: <strong className="text-white">{player.bowlingStyle?.replace(/_/g, ' ') || 'Right Arm Medium'}</strong></span>
                  </div>
                </div>

                {/* Right: Live Bidding Stage (7 cols) */}
                <div className="lg:col-span-7 bg-[#06183e]/90 border border-[#126BFF]/50 rounded-2xl p-5 shadow-2xl flex flex-col justify-between space-y-4">
                  {/* Highest Bid Banner */}
                  <div className="text-center">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                      CURRENT HIGHEST BID
                    </span>
                    <div className="text-5xl sm:text-6xl font-black text-white tabular-nums my-1.5 drop-shadow-[0_4px_16px_rgba(18,107,255,0.7)]">
                      ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                    </div>

                    {/* Franchise Leader State */}
                    {isHighestBidder ? (
                      <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-500/20 border border-emerald-500/50 rounded-full text-emerald-400 text-xs font-black shadow-lg animate-pulse">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>👑 YOUR FRANCHISE LEADS THIS BID!</span>
                      </div>
                    ) : currentLot.highestBidderTeamName ? (
                      <div className="inline-flex items-center gap-2 px-4 py-1 bg-[#07193b] rounded-full border border-blue-400/40 text-xs font-bold text-white">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: currentLot.highestBidderTeamColor || '#3B82F6' }}
                        />
                        <span>Held by {currentLot.highestBidderTeamName}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 font-semibold">
                        Opening Base Price • Awaiting First Bid
                      </span>
                    )}

                    {shortlistError && (
                      <div className="mt-2 p-2 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs font-bold">
                        {shortlistError}
                      </div>
                    )}
                  </div>

                  {/* Strictly Read-Only Live Floor Status & Private AI Guidance */}
                  <div className="space-y-2.5">
                    <div className="w-full py-3.5 px-4 rounded-2xl bg-[#051330]/95 border border-blue-400/35 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shadow-inner">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-sky-300 shrink-0">
                          <Gavel className="w-4 h-4" />
                        </div>
                        <div className="text-left">
                          <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-sky-300">
                            Read-Only Live Monitor
                          </span>
                          <span className="block text-xs text-slate-300 font-medium">
                            {isAuctionPaused
                              ? 'Auction currently paused by Auctioneer'
                              : 'Bidding conducted physically on the floor & recorded by Auctioneer'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 sm:text-right">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                            recommendation.safeMaxBid >= nextBidAmount && canAfford
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                              : 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                          }`}
                        >
                          AI Safe Max: ₹{recommendation.safeMaxBid.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 px-2 font-medium">
                      <span>
                        Projected purse at next tier:{' '}
                        <strong className="text-white">
                          ₹{Math.max(0, effectiveRemainingPurse - nextBidAmount).toLocaleString()}
                        </strong>
                      </span>
                      <span className="text-sky-300">
                        Next Bid Tier: ₹{nextBidAmount.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Bid Timeline */}
                  <div className="bg-[#051330]/80 rounded-2xl border border-blue-500/20 p-3 max-h-32 overflow-y-auto space-y-1.5">
                    <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
                      LIVE BID TIMELINE ({currentLot.bidHistory.length})
                    </span>
                    {currentLot.bidHistory.length === 0 ? (
                      <p className="text-xs text-slate-400 italic text-center py-2">
                        No bids placed on this lot yet.
                      </p>
                    ) : (
                      currentLot.bidHistory.slice(0, 3).map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between text-xs p-1.5 px-2.5 rounded-lg bg-[#071d47]/80 border border-blue-500/20"
                        >
                          <span className="font-bold text-white flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: b.teamColor || '#3B82F6' }} />
                            {b.teamName}
                          </span>
                          <span className="font-black text-sky-300 tabular-nums">
                            ₹{b.bidAmount.toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-20 text-center text-slate-400">
                <Trophy className="w-16 h-16 mx-auto text-yellow-400/50 mb-3" />
                <h3 className="text-xl font-black text-white">Live Stage on Standby</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  The auctioneer will announce the next cricketer shortly. Keep this screen open for synchronized real-time floor updates.
                </p>
              </div>
            )}
          </main>
        )}

        {/* ======================================================== */}
        {/* TAB 2: MY SQUAD COMPOSITION                             */}
        {/* ======================================================== */}
        {activeTab === 'SQUAD' && (
          <div className="space-y-4 animate-fade-in my-3">
            {/* Squad Role Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-slate-400 block">BATSMEN</span>
                <span className="text-2xl font-black text-white mt-1 tabular-nums">{squadComposition.batsmen}</span>
              </div>
              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-slate-400 block">BOWLERS</span>
                <span className="text-2xl font-black text-white mt-1 tabular-nums">{squadComposition.bowlers}</span>
              </div>
              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-slate-400 block">ALL-ROUNDERS</span>
                <span className="text-2xl font-black text-white mt-1 tabular-nums">{squadComposition.allRounders}</span>
              </div>
              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-slate-400 block">WICKET KEEPERS</span>
                <span className="text-2xl font-black text-white mt-1 tabular-nums">{squadComposition.wicketKeepers}</span>
              </div>
            </div>

            {/* Acquired Players Grid */}
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
                <h3 className="font-black text-base text-white uppercase flex items-center gap-2">
                  <Users className="w-5 h-5 text-sky-400" />
                  <span>OFFICIAL ACQUIRED ROSTER ({squadComposition.total} PLAYERS)</span>
                </h3>
                <span className="text-xs text-emerald-400 font-bold tabular-nums">
                  Total Spent: ₹{totalSpentPurse.toLocaleString()}
                </span>
              </div>

              {myAcquiredLots.length === 0 ? (
                <div className="py-16 text-center text-slate-400">
                  <Users className="w-12 h-12 mx-auto text-slate-600 mb-2" />
                  <h4 className="font-bold text-white">No Players Acquired Yet</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Win live auction lots in the bidding arena to build your franchise squad.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {myAcquiredLots.map((lot: any, idx: number) => (
                    <div
                      key={lot.lotId || idx}
                      className="p-3.5 bg-[#07193b] rounded-2xl border border-blue-500/30 flex items-center justify-between gap-3 shadow-md"
                    >
                      <div>
                        <h4 className="font-black text-sm text-white uppercase">{lot.playerName}</h4>
                        <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#126BFF] text-white mt-1">
                          {String(lot.playerRole).replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[9px] uppercase font-bold text-slate-400 block">PURCHASE PRICE</span>
                        <span className="text-base font-black text-emerald-400 tabular-nums">
                          ₹{lot.soldPrice.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: BIDDING STRATEGY & AI ADVISOR                    */}
        {/* ======================================================== */}
        {activeTab === 'STRATEGY' && (
          <div className="space-y-4 animate-fade-in my-3 max-w-4xl mx-auto">
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-6 shadow-2xl space-y-5">
              <div className="pb-3 border-b border-blue-500/20">
                <h3 className="font-black text-lg text-white uppercase flex items-center gap-2">
                  <Lightbulb className="w-5 h-5 text-yellow-400" />
                  <span>FRANCHISE BIDDING ADVISOR &amp; BUDGET RUNWAY</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Real-time algorithmic calculations based on your private purse and remaining squad requirements.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#07193b] p-4 rounded-2xl border border-yellow-500/40">
                  <span className="text-[9px] uppercase font-black text-yellow-300 block">SUGGESTED MAX BID</span>
                  <div className="text-3xl font-black text-yellow-300 tabular-nums mt-1">
                    ₹{recommendation.safeMaxBid.toLocaleString()}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Maximum bid to ensure budget for remaining {recommendation.remainingSlotsNeeded} squad slots
                  </p>
                </div>

                <div className="bg-[#07193b] p-4 rounded-2xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block">PURSE AFTER NEXT BID</span>
                  <div className="text-3xl font-black text-white tabular-nums mt-1">
                    ₹{Math.max(0, recommendation.hypotheticalPurseAfterBid).toLocaleString()}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Estimated purse if current tier closes at ₹{nextBidAmount.toLocaleString()}
                  </p>
                </div>

                <div className="bg-[#07193b] p-4 rounded-2xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block">MINIMUM SQUAD STATUS</span>
                  <div className="text-3xl font-black text-emerald-400 tabular-nums mt-1">
                    {squadComposition.total >= 5 ? 'COMPLIANT' : `${squadComposition.total}/5 NEEDED`}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Minimum requirement: 5 players per franchise
                  </p>
                </div>
              </div>

              {/* Advisory Guidelines */}
              <div className="p-4 bg-[#071d47]/80 rounded-2xl border border-blue-500/30 space-y-2.5">
                <h4 className="text-xs font-black uppercase text-sky-300 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-sky-400" />
                  <span>SQUAD BALANCE RECOMMENDATION</span>
                </h4>
                <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-4 font-medium">
                  <li>
                    Current composition: <strong>{squadComposition.batsmen} Batsmen</strong>, <strong>{squadComposition.bowlers} Bowlers</strong>, <strong>{squadComposition.allRounders} All-Rounders</strong>, <strong>{squadComposition.wicketKeepers} Keepers</strong>.
                  </li>
                  {squadComposition.bowlers === 0 && (
                    <li className="text-amber-300 font-bold">
                      ⚠️ Priority target: Acquire at least 2 Bowlers in upcoming lots.
                    </li>
                  )}
                  {squadComposition.wicketKeepers === 0 && (
                    <li className="text-sky-300 font-bold">
                      ⚡ Priority target: Ensure at least 1 Wicket Keeper is recruited.
                    </li>
                  )}
                  <li>
                    Avoid bidding beyond ₹{recommendation.safeMaxBid.toLocaleString()} on a single player to avoid purse exhaustion before completing your minimum squad limit.
                  </li>
                </ul>
              </div>
              {/* Private Franchise Target Shortlist (Strictly Isolated) */}
              <div className="p-4 bg-[#051330]/90 rounded-2xl border border-blue-500/25 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <span>PRIVATE FRANCHISE WATCHLIST ({privateShortlists.length})</span>
                  </h4>
                  <span className="text-[10px] font-bold text-slate-400">
                    Encrypted to {userTeam?.teamName || 'your franchise'} only
                  </span>
                </div>

                {privateShortlists.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">
                    No players shortlisted yet. Star players in Upcoming Pool to build your private auction target plan.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {privateShortlists.map((entry: any) => (
                      <div
                        key={entry.id}
                        className="p-3 bg-[#07193b] rounded-xl border border-amber-500/25 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-black text-xs text-white block truncate">
                            {entry.player?.fullName}
                          </span>
                          <span className="text-[10px] text-sky-300 block">
                            {String(entry.player?.role || '').replace(/_/g, ' ')} • Base ₹{Number(entry.player?.basePrice || 0).toLocaleString()}
                          </span>
                          {entry.notes && (
                            <span className="text-[10px] text-amber-200 block mt-0.5 truncate">
                              Note: {entry.notes}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleShortlist(entry.playerId, true)}
                          className="p-1.5 text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 rounded-lg shrink-0 cursor-pointer"
                          title="Remove from private watchlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: COMPLETE PLAYER POOL (SHARED TOURNAMENT POOL)     */}
        {/* ======================================================== */}
        {activeTab === 'POOL' && (
          <CompletePlayerPoolSection
            players={completePool}
            privateShortlists={privateShortlists}
            shortlistNotes={shortlistNotes}
            savingShortlistId={savingShortlistId}
            onChangeNote={(playerId, note) =>
              setShortlistNotes((prev) => ({ ...prev, [playerId]: note }))
            }
            onToggleShortlist={handleToggleShortlist}
            onSaveNote={handleSaveShortlistNote}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 5: LEAGUE SQUADS (ALL PARTICIPATING FRANCHISES)      */}
        {/* ======================================================== */}
        {activeTab === 'LEAGUE_SQUADS' && (
          <LeagueSquadsSection
            teams={leagueTeams}
            myTeamId={teamId}
            selectedTeamModal={selectedLeagueTeamModal}
            onOpenTeamModal={setSelectedLeagueTeamModal}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 6: LEAGUE FINANCIALS (PURSE & BUDGET COMPARISON)     */}
        {/* ======================================================== */}
        {activeTab === 'LEAGUE_FINANCIALS' && (
          <LeagueFinancialsSection
            teams={leagueTeams}
            myTeamId={teamId}
            onSelectTeam={(team) => {
              setSelectedLeagueTeamModal(team);
              setActiveTab('LEAGUE_SQUADS');
            }}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 7: LEAGUE ACTIVITY & PURCHASE HISTORY                */}
        {/* ======================================================== */}
        {activeTab === 'ACTIVITY' && (
          <LeagueActivitySection
            activity={leagueActivity}
            teams={leagueTeams}
            progress={leagueProgress}
          />
        )}

        {/* Persistent Shared Tournament Chat + Live Reactions */}
        {snapshot?.tournamentId && (
          <section className="my-4 space-y-2.5">
            <ReactionLeaderboardBar tournamentId={snapshot.tournamentId} />
            <SharedLiveChat
              tournamentId={snapshot.tournamentId}
              tournamentName={snapshot.tournamentName}
              auctionId={auctionId}
              mode="OWNER"
              collapsible={true}
              defaultExpanded={true}
            />
            <FloatingReactionsOverlay tournamentId={snapshot.tournamentId} />
          </section>
        )}
      </div>

      {/* Owner SOLD Celebration (winning team) / Non-blocking League Sale Update */}
      <SoldCelebrationOverlay
        sale={soldNotice?.sale || null}
        variant={soldNotice?.variant || 'owner-info'}
        onDismiss={() => setSoldNotice(null)}
      />
    </div>
  );
}
