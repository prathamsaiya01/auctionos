'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { getSocket } from '@/lib/socket';
import { api } from '@/lib/api';
import {
  AuctionStatus,
  PurseSummary,
  SOCKET_EVENTS,
  formatPurseAmount
} from '@auctionos/shared';
import { calculatePurseState } from '@auctionos/auction-engine';
import { Modal } from '@/components/ui/Modal';
import { TeamShield } from '@/components/ui/TeamShield';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { PlayerSpotlight } from '@/components/players/PlayerSpotlight';
import { PurseOverviewPanel } from '@/components/owner/PurseOverviewPanel';
import { SoldCelebrationOverlay } from '@/components/ui/SoldCelebrationOverlay';
import { useAuctionResultAnnouncement } from '@/lib/useAuctionResultAnnouncement';
import {
  LeagueFinancialsSection,
  LeagueTeamPublic
} from '@/components/owner/LeagueFinancialsSection';
import { LeagueSquadsSection } from '@/components/owner/LeagueSquadsSection';
import { CompletePlayerPoolSection } from '@/components/owner/CompletePlayerPoolSection';
import { LeagueActivitySection } from '@/components/owner/LeagueActivitySection';
import { OwnerOverviewSection } from '@/components/owner/OwnerOverviewSection';
import { MarqueeOwnerArena } from '@/components/marquee/MarqueeOwnerArena';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { resolveSquadPlayerDetails } from '@/lib/squadPlayerDisplay';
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
  LayoutDashboard,
  Crown
} from 'lucide-react';

type OwnerTab =
  | 'OVERVIEW'
  | 'LIVE'
  | 'MARQUEE'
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
  const { user, token, logout, setAuth } = useAuthStore();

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
      const found = approvedTeams.find(
        (t) => t.teamId === selectedTeamId && (!t.auctionId || t.auctionId === auctionId)
      );
      if (found) return found;
    }
    if (requestedTeamId) {
      const found = approvedTeams.find(
        (t) => t.teamId === requestedTeamId && (!t.auctionId || t.auctionId === auctionId)
      );
      if (found) return found;
    }
    return approvedTeams.find((t) => t.auctionId === auctionId) || null;
  }, [approvedTeams, selectedTeamId, requestedTeamId, auctionId]);

  const isUnauthorizedOwnerAuction =
    user?.role === 'TEAM_OWNER' &&
    approvedTeams.length > 0 &&
    !approvedTeams.some((t) => t.auctionId === auctionId);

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
    enabled: !!teamId && !!token && !isUnauthorizedOwnerAuction,
    retry: false
  });

  // If backend revokes/denies access (403/401), redirect cleanly to onboarding
  useEffect(() => {
    if (commandCenterError && user?.role === 'TEAM_OWNER') {
      router.replace('/owner/onboarding');
    }
  }, [commandCenterError, user?.role, router]);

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
    enabled: !!auctionId && !!token && !isUnauthorizedOwnerAuction
  });

  const tournamentId =
    userTeam?.tournamentId ||
    commandCenterData?.team?.tournamentId ||
    leagueData?.tournament?.id ||
    (snapshot as any)?.tournamentId ||
    null;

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

  const {
    announcement: resultAnnouncement,
    dismiss: dismissResultAnnouncement
  } = useAuctionResultAnnouncement({
    auctionId,
    snapshot,
    token,
    teamId,
    autoDismissMs: 6500,
    triggerConfettiOnSold: false
  });

  useEffect(() => {
    if (auctionId && !isUnauthorizedOwnerAuction) {
      initSocket(auctionId, token || undefined, teamId);
    }
  }, [auctionId, token, teamId, isUnauthorizedOwnerAuction, initSocket]);

  useEffect(() => {
    if (!auctionId || isUnauthorizedOwnerAuction) return;
    const socket = getSocket(token || undefined, teamId);
    const onOwnerUpdated = (payload: any) => {
      refetchLeagueIntelligence();
      if (teamId) {
        refetchCommandCenter();
      }
      if (payload?.teamId && payload.teamId === teamId && payload.ownerName && user && token) {
        setAuth({ ...user, fullName: String(payload.ownerName) }, token);
      }
    };
    socket.on(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    return () => {
      socket.off(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    };
  }, [
    auctionId,
    token,
    teamId,
    isUnauthorizedOwnerAuction,
    user,
    setAuth,
    refetchLeagueIntelligence,
    refetchCommandCenter
  ]);

  const currentLot = snapshot?.currentLot;
  const player = currentLot?.player;

  // Find my team's live purse & squad snapshot
  const myTeamSnapshot = snapshot?.teams?.find((t) => t.teamId === teamId);
  const ccTeam = commandCenterData?.team;
  const privateShortlists: any[] = commandCenterData?.shortlists || [];

  const isHighestBidder = currentLot?.highestBidderTeamId === teamId;
  const nextBidAmount = snapshot?.nextBidAmount || currentLot?.basePrice || 0;
  const isAuctionPaused = snapshot?.isPaused || snapshot?.status !== AuctionStatus.LIVE;

  // Authoritative real-time Purse Summary (Socket.IO snapshot first, Command Center / League Intel fallback)
  const purseSummary: PurseSummary = useMemo(() => {
    if (
      myTeamSnapshot &&
      typeof myTeamSnapshot.totalKitty === 'number' &&
      typeof myTeamSnapshot.maximumBid === 'number'
    ) {
      return {
        totalKitty: myTeamSnapshot.totalKitty,
        amountSpent: myTeamSnapshot.amountSpent,
        onHold: myTeamSnapshot.onHold,
        maximumBid: myTeamSnapshot.maximumBid,
        availableBalance: myTeamSnapshot.availableBalance,
        playersPurchased: myTeamSnapshot.squadCount,
        maxSquadSize: myTeamSnapshot.maxSquadLimit,
        minSquadSize: myTeamSnapshot.minSquadLimit,
        remainingSlots: myTeamSnapshot.remainingSlots,
        minBasePrice: myTeamSnapshot.minBasePrice,
        utilizationPercent: myTeamSnapshot.utilizationPercent,
        isSquadFull: myTeamSnapshot.isSquadFull,
        canBid: myTeamSnapshot.canBid,
        retainedCount: myTeamSnapshot.retainedCount ?? ccTeam?.retainedCount ?? myLeagueTeam?.retainedCount ?? 0,
        retainedSpent: myTeamSnapshot.retainedSpent ?? ccTeam?.retainedSpent ?? myLeagueTeam?.retainedSpent ?? 0,
        auctionCount: myTeamSnapshot.auctionCount ?? ccTeam?.auctionCount ?? myLeagueTeam?.auctionCount ?? myTeamSnapshot.squadCount,
        auctionSpent: myTeamSnapshot.auctionSpent ?? ccTeam?.auctionSpent ?? myLeagueTeam?.auctionSpent ?? myTeamSnapshot.amountSpent
      };
    }

    const totalKitty =
      myTeamSnapshot?.initialPurse ??
      ccTeam?.totalKitty ??
      ccTeam?.initialPurse ??
      myLeagueTeam?.totalKitty ??
      myLeagueTeam?.initialPurse ??
      0;
    const amountSpent =
      myTeamSnapshot?.spentPurse ??
      ccTeam?.amountSpent ??
      ccTeam?.spentPurse ??
      myLeagueTeam?.amountSpent ??
      myLeagueTeam?.spentPurse ??
      0;
    const playersPurchased =
      myTeamSnapshot?.squadCount ??
      ccTeam?.playersPurchased ??
      (ccTeam ? (ccTeam.retainedPlayers?.length || 0) + (ccTeam.purchases?.length || 0) : undefined) ??
      myLeagueTeam?.squadCount ??
      0;
    const retainedCount =
      myTeamSnapshot?.retainedCount ??
      ccTeam?.retainedCount ??
      ccTeam?.retainedPlayers?.length ??
      myLeagueTeam?.retainedCount ??
      myLeagueTeam?.retainedPlayers?.length ??
      0;
    const retainedSpent =
      myTeamSnapshot?.retainedSpent ??
      ccTeam?.retainedSpent ??
      myLeagueTeam?.retainedSpent ??
      0;
    const auctionCount =
      myTeamSnapshot?.auctionCount ??
      ccTeam?.auctionCount ??
      ccTeam?.purchases?.length ??
      myLeagueTeam?.auctionCount ??
      Math.max(0, playersPurchased - retainedCount);
    const auctionSpent =
      myTeamSnapshot?.auctionSpent ??
      ccTeam?.auctionSpent ??
      myLeagueTeam?.auctionSpent ??
      Math.max(0, amountSpent - retainedSpent);
    const maxSquadSize =
      myTeamSnapshot?.maxSquadLimit ??
      ccTeam?.maxSquadLimit ??
      myLeagueTeam?.maxSquadLimit ??
      snapshot?.maxSquadLimit ??
      0;
    const minSquadSize =
      myTeamSnapshot?.minSquadLimit ??
      ccTeam?.minSquadLimit ??
      myLeagueTeam?.minSquadLimit ??
      snapshot?.minSquadLimit ??
      0;
    const minBasePrice =
      myTeamSnapshot?.minBasePrice ??
      ccTeam?.minBasePrice ??
      myLeagueTeam?.minBasePrice ??
      snapshot?.minBasePrice ??
      0;

    return calculatePurseState({
      totalKitty,
      amountSpent,
      playersPurchased,
      maxSquadSize,
      minBasePrice,
      minSquadSize,
      retainedCount,
      retainedSpent,
      auctionCount,
      auctionSpent
    });
  }, [myTeamSnapshot, ccTeam, myLeagueTeam, snapshot?.maxSquadLimit, snapshot?.minSquadLimit, snapshot?.minBasePrice]);

  const effectiveRemainingPurse = purseSummary.availableBalance;
  const effectiveInitialPurse = purseSummary.totalKitty;
  const canAfford = !purseSummary.isSquadFull && purseSummary.maximumBid >= nextBidAmount;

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

  // Complete acquired roster for my team (merges full authoritative Command Center / League Intel with live snapshot sales)
  const myAcquiredLots = useMemo(() => {
    const basePurchases = (
      ccTeam?.purchases ||
      myLeagueTeam?.purchases ||
      []
    ).map((p: any) => ({
      purchaseId: p.id,
      lotId: p.lotId || p.id,
      teamId: p.teamId || teamId,
      acquisitionType: p.acquisitionType || 'AUCTION',
      playerName: p.player?.fullName,
      playerRole: p.player?.role,
      soldPrice: Number(p.purchasePrice || 0)
    }));

    const liveSoldForTeam = (snapshot?.recentSoldLots || [])
      .filter((l) => l.teamId === teamId)
      .map((l) => ({
        purchaseId: l.purchaseId,
        lotId: l.lotId,
        teamId: l.teamId,
        playerName: l.playerName,
        playerRole: l.playerRole,
        soldPrice: Number(l.soldPrice || 0)
      }));

    if (basePurchases.length === 0) return liveSoldForTeam;

    const seenKeys = new Set(
      basePurchases.map((p: any) => p.purchaseId || p.lotId)
    );
    const merged = [...basePurchases];
    for (const s of liveSoldForTeam) {
      const key = s.purchaseId || s.lotId;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.unshift(s);
      }
    }
    return merged;
  }, [snapshot?.recentSoldLots, teamId, ccTeam?.purchases, myLeagueTeam?.purchases]);

  const myRetainedRoster = useMemo(() => {
    const raw =
      ccTeam?.retainedPlayers ||
      myLeagueTeam?.retainedPlayers ||
      myTeamSnapshot?.retainedPlayers ||
      [];
    return Array.isArray(raw) ? raw : [];
  }, [ccTeam?.retainedPlayers, myLeagueTeam?.retainedPlayers, myTeamSnapshot?.retainedPlayers]);

  // Squad role composition (includes both retained players and auction acquisitions)
  const squadComposition = useMemo(() => {
    const allRoles = [
      ...myRetainedRoster.map((r: any) => r.playerRole || r.player?.role),
      ...myAcquiredLots.map((l: any) => l.playerRole)
    ];
    return {
      batsmen: allRoles.filter((r) => r === 'BATSMAN').length,
      bowlers: allRoles.filter((r) => r === 'BOWLER').length,
      allRounders: allRoles.filter((r) => r === 'ALL_ROUNDER').length,
      wicketKeepers: allRoles.filter((r) => r === 'WICKET_KEEPER').length,
      total: allRoles.length
    };
  }, [myRetainedRoster, myAcquiredLots]);

  const maxSquad = purseSummary.maxSquadSize;
  const currentSquadCount = purseSummary.playersPurchased;
  const totalSpentPurse = purseSummary.amountSpent;

  const remainingPoolCount =
    leagueProgress.availableCount + leagueProgress.activeCount + leagueProgress.unsoldCount;

  // Bidding recommendation aligned strictly with authoritative server-calculated Maximum Bid & On Hold
  const recommendation = useMemo(() => {
    const hypotheticalPurseAfterBid = Math.max(0, purseSummary.availableBalance - nextBidAmount);
    const isSafeToBid =
      !purseSummary.isSquadFull && nextBidAmount <= purseSummary.maximumBid;

    return {
      safeMaxBid: purseSummary.maximumBid,
      hypotheticalPurseAfterBid,
      isSafeToBid,
      remainingSlotsNeeded: purseSummary.remainingSlots,
      squadDeficit: Math.max(0, purseSummary.minSquadSize - purseSummary.playersPurchased)
    };
  }, [purseSummary, nextBidAmount]);

  if (isUnauthorizedOwnerAuction) {
    const primaryApproved = approvedTeams[0];
    return (
      <div className="min-h-screen royal-stage-bg text-[#FFF7E6] flex items-center justify-center p-6">
        <div className="max-w-md w-full parchment-surface border-2 border-[#B77B28] rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <AlertCircle className="w-12 h-12 text-[#B51E22] mx-auto" />
          <h1 className="text-xl font-black text-[#452016] uppercase font-display">
            Unauthorized Tournament Access
          </h1>
          <p className="text-xs text-[#6E3B1F] font-medium">
            Your franchise owner account is not authorized to access this auction tournament. Return to your assigned tournament workspace below.
          </p>
          {primaryApproved?.auctionId ? (
            <button
              type="button"
              onClick={() =>
                router.replace(
                  `/auctions/${primaryApproved.auctionId}/owner?teamId=${primaryApproved.teamId}`
                )
              }
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFF7E6] text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Open {primaryApproved.teamName} Workspace →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => router.replace('/owner/onboarding')}
              className="w-full py-2.5 px-4 rounded-xl bg-[#075C4C] text-[#FFF7E6] text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Go to Owner Onboarding
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen royal-stage-bg text-[#FFF7E6] flex flex-col justify-between select-none overflow-x-hidden relative font-sans pb-6">
      <div className="relative z-10 flex flex-col min-h-screen justify-between px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* ======================================================== */}
        {/* TOP FRANCHISE IDENTITY HEADER                           */}
        {/* ======================================================== */}
        <header className="pt-4 pb-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-[#B77B28]/40">
          <div className="flex items-center gap-3.5">
            <TeamShield
              abbreviation={userTeam?.abbreviation || 'MY'}
              name={userTeam?.teamName || 'My Franchise'}
              color={userTeam?.color}
              logoUrl={commandCenterData?.team?.logoUrl || userTeam?.logoUrl || null}
              size="lg"
              className="shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#FFF7E6] leading-tight font-display">
                  {userTeam?.teamName || 'Franchise Owner Workspace'}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/50">
                  PRIVATE WORKSPACE
                </span>
              </div>
              <p className="text-xs text-[#F0C56C] font-semibold mt-0.5">
                {snapshot?.tournamentName || 'Tournament Auction'} • Franchise ID: {userTeam?.abbreviation || 'FRN'}
                {(commandCenterData?.team?.ownerName || myLeagueTeam?.ownerName)
                  ? ` • Owner: ${commandCenterData?.team?.ownerName || myLeagueTeam?.ownerName}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {approvedTeams.length > 1 && (
              <select
                value={teamId || ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const picked = approvedTeams.find((t) => t.teamId === nextId);
                  setSelectedTeamId(nextId);
                  if (picked?.auctionId && picked.auctionId !== auctionId) {
                    router.push(`/auctions/${picked.auctionId}/owner?teamId=${picked.teamId}`);
                  }
                }}
                aria-label="Switch authorized franchise"
                className="px-3 py-1.5 rounded-xl bg-[#2A0609] border border-[#B77B28]/60 text-xs font-bold text-[#FFF7E6] focus:outline-none focus:border-[#F0C56C]"
              >
                {approvedTeams.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.teamName} ({t.abbreviation}){t.tournamentName ? ` — ${t.tournamentName}` : ''}
                  </option>
                ))}
              </select>
            )}

            <AuctionOSLogo variant="color" size="xs" className="hidden md:block mr-1 opacity-95" />

            <div className="flex items-center gap-1.5 px-3 py-1 bg-[#2A0609] border border-[#B77B28]/60 rounded-full text-xs font-black">
              {connectionState === 'CONNECTED' ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                  <span className="text-emerald-300">SYNCED</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D99A27] animate-ping" />
                  <span className="text-[#F0C56C]">{connectionState}</span>
                </>
              )}
            </div>

            <button
              onClick={() => router.push('/')}
              className="px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/50 text-[#FFF7E6] text-xs font-bold transition-colors cursor-pointer"
            >
              Public Hub
            </button>

            <button
              onClick={() => {
                logout();
                router.replace('/owner/login');
              }}
              className="px-3 py-1.5 rounded-xl bg-[#B51E22] hover:bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* ======================================================== */}
        {/* AUTOMATED PURSE MANAGEMENT OVERVIEW                      */}
        {/* ======================================================== */}
        <PurseOverviewPanel
          purse={purseSummary}
          currency={snapshot?.currency || 'INR'}
          teamColor={userTeam?.color}
          nextBidAmount={nextBidAmount}
          hasActiveLot={Boolean(currentLot)}
        />

        {/* ======================================================== */}
        {/* WORKSPACE NAVIGATION TABS (PRIVATE vs SHARED LEAGUE)     */}
        {/* ======================================================== */}
        <nav className="my-2 parchment-surface border-2 border-[#B77B28] rounded-2xl p-2 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-2 select-none">
          {/* MY FRANCHISE — Private Workspace */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="px-2 py-1 text-[9px] font-black uppercase tracking-widest text-[#FFF7E6] bg-[#075C4C] border border-[#F0C56C]/45 rounded-lg mr-0.5 shrink-0">
              My Franchise
            </span>

            <button
              onClick={() => setActiveTab('OVERVIEW')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'OVERVIEW'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('LIVE')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LIVE'
                  ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFF7E6] shadow border border-[#F0C56C]/60'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>Live Arena</span>
            </button>

            <button
              onClick={() => setActiveTab('MARQUEE')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'MARQUEE'
                  ? 'bg-gradient-to-b from-[#D99A27] to-[#B77B28] text-[#3B090D] shadow border border-[#FFF7E6]'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Marquee Draft</span>
            </button>

            <button
              onClick={() => setActiveTab('SQUAD')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'SQUAD'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>My Squad ({squadComposition.total})</span>
            </button>

            <button
              onClick={() => setActiveTab('STRATEGY')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'STRATEGY'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Strategy</span>
            </button>
          </div>

          {/* LEAGUE INTELLIGENCE — Shared Public Tournament View */}
          <div className="flex flex-wrap items-center gap-1 pt-1.5 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[#B77B28]/35 lg:pl-2">
            <span className="px-2 py-1 text-[9px] font-black uppercase tracking-widest text-[#FFF7E6] bg-[#560D12] border border-[#B77B28]/50 rounded-lg mr-0.5 shrink-0">
              League Intel
            </span>

            <button
              onClick={() => setActiveTab('LEAGUE_SQUADS')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LEAGUE_SQUADS'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Squads ({leagueTeams.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('LEAGUE_FINANCIALS')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'LEAGUE_FINANCIALS'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Financials</span>
            </button>

            <button
              onClick={() => setActiveTab('POOL')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'POOL'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Pool ({remainingPoolCount})</span>
            </button>

            <button
              onClick={() => setActiveTab('ACTIVITY')}
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                activeTab === 'ACTIVITY'
                  ? 'bg-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 shadow'
                  : 'text-[#452016] hover:bg-[#F4D79D]/60'
              }`}
            >
              <History className="w-3.5 h-3.5" />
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
            safeMaxBid={purseSummary.maximumBid}
            onHoldAmount={purseSummary.onHold}
            availableBalance={purseSummary.availableBalance}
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
          <main className="rounded-3xl p-1 sm:p-2 relative my-3">
            {currentLot && player ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Left: Player Spotlight (5 cols) */}
                <PlayerSpotlight
                  variant="owner"
                  player={player}
                  lot={currentLot}
                  className="lg:col-span-5"
                />

                {/* Right: Live Bidding Stage (7 cols) */}
                <div className="lg:col-span-7 parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl flex flex-col justify-between space-y-4">
                  {/* Highest Bid Banner */}
                  <div className="text-center">
                    <span className="inline-block px-4 py-1 rounded-full royal-emerald-banner text-[10px] font-black uppercase tracking-widest text-[#FFF7E6]">
                      CURRENT HIGHEST BID
                    </span>
                    <div className="scoreboard-marquee rounded-2xl py-3 px-4 my-2">
                      <div className="text-5xl sm:text-6xl font-black text-[#FFF7E6] tabular-nums font-display">
                        ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                      </div>
                    </div>

                    {/* Franchise Leader State */}
                    {isHighestBidder ? (
                      <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-[#075C4C] border border-[#F0C56C]/60 rounded-full text-[#FFF7E6] text-xs font-black shadow-lg animate-pulse">
                        <CheckCircle2 className="w-4 h-4 text-[#F0C56C]" />
                        <span>YOUR FRANCHISE LEADS THIS BID!</span>
                      </div>
                    ) : currentLot.highestBidderTeamName ? (
                      <div className="inline-flex items-center gap-2 px-4 py-1 bg-[#FFFDF7] rounded-full border border-[#B77B28]/70 text-xs font-bold text-[#452016]">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: currentLot.highestBidderTeamColor || '#8D1619' }}
                        />
                        <span>Held by {currentLot.highestBidderTeamName}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-[#6E3B1F] font-semibold">
                        Opening Base Price • Awaiting First Bid
                      </span>
                    )}

                    {shortlistError && (
                      <div className="mt-2 p-2 bg-[#B51E22]/15 border border-[#B51E22]/40 rounded-xl text-[#8D1619] text-xs font-bold">
                        {shortlistError}
                      </div>
                    )}
                  </div>

                  {/* Strictly Read-Only Live Floor Status & Private AI Guidance */}
                  <div className="space-y-2.5">
                    <div className="w-full py-3.5 px-4 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/55 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shadow-inner">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-[#560D12] border border-[#B77B28]/60 flex items-center justify-center text-[#F0C56C] shrink-0">
                          <Gavel className="w-4 h-4" />
                        </div>
                        <div className="text-left">
                          <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#8D1619]">
                            Read-Only Live Monitor
                          </span>
                          <span className="block text-xs text-[#6E3B1F] font-medium">
                            {isAuctionPaused
                              ? 'Auction currently paused by Auctioneer'
                              : 'Bidding conducted physically on the floor & recorded by Auctioneer'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 sm:text-right">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                            canAfford
                              ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]/50'
                              : 'bg-[#D99A27] text-[#452016] border-[#8F5312]/40'
                          }`}
                        >
                          Max Bid: {formatPurseAmount(purseSummary.maximumBid, snapshot?.currency || 'INR')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#6E3B1F] px-2 font-medium">
                      <span>
                        Balance after next bid:{' '}
                        <strong className="text-[#452016]">
                          {formatPurseAmount(Math.max(0, effectiveRemainingPurse - nextBidAmount), snapshot?.currency || 'INR')}
                        </strong>
                      </span>
                      <span className="text-[#8D1619] font-bold">
                        Next Bid Tier: {formatPurseAmount(nextBidAmount, snapshot?.currency || 'INR')}
                      </span>
                    </div>
                  </div>

                  {/* Bid Timeline */}
                  <div className="bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 p-3 max-h-32 overflow-y-auto space-y-1.5 shadow-inner">
                    <span className="text-[9px] uppercase font-black text-[#6E3B1F] block tracking-wider">
                      LIVE BID TIMELINE ({currentLot.bidHistory.length})
                    </span>
                    {currentLot.bidHistory.length === 0 ? (
                      <p className="text-xs text-[#8F5312] italic text-center py-2">
                        No bids placed on this lot yet.
                      </p>
                    ) : (
                      currentLot.bidHistory.slice(0, 3).map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between text-xs p-1.5 px-2.5 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/35"
                        >
                          <span className="font-bold text-[#452016] flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: b.teamColor || '#8D1619' }} />
                            {b.teamName}
                          </span>
                          <span className="font-black text-[#075C4C] tabular-nums">
                            ₹{b.bidAmount.toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl py-20 text-center text-[#6E3B1F] shadow-2xl">
                <Trophy className="w-16 h-16 mx-auto text-[#B77B28] mb-3" />
                <h3 className="text-xl font-black text-[#452016] font-display uppercase">Live Stage on Standby</h3>
                <p className="text-xs text-[#6E3B1F] mt-1 max-w-sm mx-auto">
                  The auctioneer will announce the next cricketer shortly. Keep this screen open for synchronized real-time floor updates.
                </p>
              </div>
            )}
          </main>
        )}

        {/* ======================================================== */}
        {/* TAB 1B: MYSTERY MARQUEE PLAYER DRAFT                     */}
        {/* ======================================================== */}
        {activeTab === 'MARQUEE' && tournamentId && (
          <MarqueeOwnerArena
            tournamentId={tournamentId}
            myTeamId={teamId}
            defaultCategoryKey={
              snapshot?.categoryLabel &&
              /women/i.test(snapshot.categoryLabel)
                ? 'WOMEN'
                : 'MEN'
            }
            onDraftRevealed={() => {
              refetchCommandCenter();
              refetchLeagueIntelligence();
            }}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 2: MY SQUAD COMPOSITION                             */}
        {/* ======================================================== */}
        {activeTab === 'SQUAD' && (
          <div className="space-y-4 animate-fade-in my-3">
            {/* Squad Role Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">BATSMEN</span>
                <span className="text-2xl font-black text-[#452016] mt-1 tabular-nums">{squadComposition.batsmen}</span>
              </div>
              <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">BOWLERS</span>
                <span className="text-2xl font-black text-[#452016] mt-1 tabular-nums">{squadComposition.bowlers}</span>
              </div>
              <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">ALL-ROUNDERS</span>
                <span className="text-2xl font-black text-[#452016] mt-1 tabular-nums">{squadComposition.allRounders}</span>
              </div>
              <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-3.5 shadow-xl">
                <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">WICKET KEEPERS</span>
                <span className="text-2xl font-black text-[#452016] mt-1 tabular-nums">{squadComposition.wicketKeepers}</span>
              </div>
            </div>

            {/* Retained Players Grid */}
            {myRetainedRoster.length > 0 && (
              <div className="parchment-surface border-2 border-[#D99A27] rounded-3xl p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#B77B28]/30">
                  <h3 className="font-black text-base text-[#452016] uppercase flex items-center gap-2 font-display">
                    <ShieldCheck className="w-5 h-5 text-[#D99A27]" />
                    <span>RETAINED PLAYERS ({myRetainedRoster.length})</span>
                  </h3>
                  <span className="text-xs text-[#8D1619] font-bold tabular-nums">
                    Retained Spend: ₹{(purseSummary.retainedSpent ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {myRetainedRoster.map((ret: any, idx: number) => {
                    const playerInfo = resolveSquadPlayerDetails(ret, snapshot?.categoryLabel);
                    return (
                      <div
                        key={ret.id || playerInfo.id || idx}
                        className="p-3.5 bg-[#FFFDF7] rounded-2xl border border-[#D99A27] flex items-center justify-between gap-3 shadow-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-[#3B090D] text-[#F0C56C] font-black text-xs flex items-center justify-center shrink-0 border border-[#D99A27]/60 overflow-hidden">
                            {playerInfo.initials}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="font-black text-sm text-[#452016] uppercase truncate">
                              {playerInfo.name}
                            </h4>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#D99A27] text-[#3B090D]">
                                {playerInfo.acquisitionBadgeLabel}
                              </span>
                              <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#B51E22] text-[#FFF7E6]">
                                {playerInfo.roleLabel}
                              </span>
                              {playerInfo.category && (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#075C4C] text-[#FFF7E6]">
                                  {playerInfo.category}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[9px] uppercase font-bold text-[#8D1619] block">
                            RETENTION PRICE
                          </span>
                          <span className="text-base font-black text-[#8D1619] tabular-nums">
                            ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Acquired Players Grid */}
            <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#B77B28]/30">
                <h3 className="font-black text-base text-[#452016] uppercase flex items-center gap-2 font-display">
                  <Users className="w-5 h-5 text-[#B51E22]" />
                  <span>OFFICIAL AUCTION ACQUISITIONS ({myAcquiredLots.length} PLAYERS)</span>
                </h3>
                <span className="text-xs text-[#075C4C] font-bold tabular-nums">
                  Total Squad Spent: ₹{totalSpentPurse.toLocaleString()}
                </span>
              </div>

              {myAcquiredLots.length === 0 ? (
                <div className="py-16 text-center text-[#6E3B1F]">
                  <Users className="w-12 h-12 mx-auto text-[#B77B28] mb-2" />
                  <h4 className="font-bold text-[#452016]">No Players Acquired Yet</h4>
                  <p className="text-xs text-[#6E3B1F] mt-1">
                    Win live auction lots in the bidding arena to build your franchise squad.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {myAcquiredLots.map((lot: any, idx: number) => (
                    <div
                      key={lot.lotId || idx}
                      className="p-3.5 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 flex items-center justify-between gap-3 shadow-sm"
                    >
                      <div>
                        <h4 className="font-black text-sm text-[#452016] uppercase">{lot.playerName}</h4>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#B51E22] text-[#FFF7E6]">
                            {String(lot.playerRole).replace(/_/g, ' ')}
                          </span>
                          {lot.acquisitionType === 'MARQUEE_DRAFT' && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#D99A27] text-[#3B090D]">
                              MARQUEE DRAFT
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[9px] uppercase font-bold text-[#6E3B1F] block">
                          {lot.acquisitionType === 'MARQUEE_DRAFT' ? 'MARQUEE FEE' : 'PURCHASE PRICE'}
                        </span>
                        <span className="text-base font-black text-[#075C4C] tabular-nums">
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
            <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-6 shadow-2xl space-y-5">
              <div className="pb-3 border-b border-[#B77B28]/30">
                <h3 className="font-black text-lg text-[#452016] uppercase flex items-center gap-2 font-display">
                  <Lightbulb className="w-5 h-5 text-[#B51E22]" />
                  <span>FRANCHISE BIDDING ADVISOR &amp; BUDGET RUNWAY</span>
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-0.5">
                  Real-time algorithmic calculations based on your private purse and remaining squad requirements.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#FFFDF7] p-4 rounded-2xl border border-[#D99A27] shadow-inner">
                  <span className="text-[9px] uppercase font-black text-[#8D1619] block">MAXIMUM ALLOWED BID</span>
                  <div className="text-3xl font-black text-[#452016] tabular-nums mt-1 font-display">
                    {formatPurseAmount(purseSummary.maximumBid, snapshot?.currency || 'INR')}
                  </div>
                  <p className="text-[10px] text-[#6E3B1F] mt-1">
                    Reserves {formatPurseAmount(purseSummary.onHold, snapshot?.currency || 'INR')} on hold for {purseSummary.remainingSlots} remaining slots ({formatPurseAmount(purseSummary.minBasePrice, snapshot?.currency || 'INR')}/slot)
                  </p>
                </div>

                <div className="bg-[#FFFDF7] p-4 rounded-2xl border border-[#B77B28]/50 shadow-inner">
                  <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">BALANCE AFTER NEXT BID</span>
                  <div className="text-3xl font-black text-[#452016] tabular-nums mt-1 font-display">
                    {formatPurseAmount(recommendation.hypotheticalPurseAfterBid, snapshot?.currency || 'INR')}
                  </div>
                  <p className="text-[10px] text-[#6E3B1F] mt-1">
                    Available balance if current tier closes at {formatPurseAmount(nextBidAmount, snapshot?.currency || 'INR')}
                  </p>
                </div>

                <div className="bg-[#FFFDF7] p-4 rounded-2xl border border-[#B77B28]/50 shadow-inner">
                  <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">SQUAD PROGRESS</span>
                  <div className="text-3xl font-black text-[#075C4C] tabular-nums mt-1 font-display">
                    {purseSummary.playersPurchased} / {purseSummary.maxSquadSize}
                  </div>
                  <p className="text-[10px] text-[#6E3B1F] mt-1">
                    Minimum target: {purseSummary.minSquadSize} • {purseSummary.remainingSlots} slots remaining
                  </p>
                </div>
              </div>

              {/* Advisory Guidelines */}
              <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 space-y-2.5 shadow-inner">
                <h4 className="text-xs font-black uppercase text-[#8D1619] flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-[#B51E22]" />
                  <span>SQUAD BALANCE RECOMMENDATION</span>
                </h4>
                <ul className="text-xs text-[#452016] space-y-1.5 list-disc pl-4 font-medium">
                  <li>
                    Current composition: <strong>{squadComposition.batsmen} Batsmen</strong>, <strong>{squadComposition.bowlers} Bowlers</strong>, <strong>{squadComposition.allRounders} All-Rounders</strong>, <strong>{squadComposition.wicketKeepers} Keepers</strong>.
                  </li>
                  {squadComposition.bowlers === 0 && (
                    <li className="text-[#8D1619] font-bold">
                      Priority target: Acquire at least 2 Bowlers in upcoming lots.
                    </li>
                  )}
                  {squadComposition.wicketKeepers === 0 && (
                    <li className="text-[#075C4C] font-bold">
                      Priority target: Ensure at least 1 Wicket Keeper is recruited.
                    </li>
                  )}
                  <li>
                    Avoid bidding beyond your calculated Maximum Bid ({formatPurseAmount(purseSummary.maximumBid, snapshot?.currency || 'INR')}) so {formatPurseAmount(purseSummary.onHold, snapshot?.currency || 'INR')} remains on hold for your {purseSummary.remainingSlots} remaining squad slot{purseSummary.remainingSlots === 1 ? '' : 's'}.
                  </li>
                </ul>
              </div>
              {/* Private Franchise Target Shortlist (Strictly Isolated) */}
              <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 space-y-3 shadow-inner">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-[#8D1619] flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-[#D99A27] fill-[#D99A27]" />
                    <span>PRIVATE FRANCHISE WATCHLIST ({privateShortlists.length})</span>
                  </h4>
                  <span className="text-[10px] font-bold text-[#6E3B1F]">
                    Encrypted to {userTeam?.teamName || 'your franchise'} only
                  </span>
                </div>

                {privateShortlists.length === 0 ? (
                  <p className="text-xs text-[#6E3B1F] italic py-2">
                    No players shortlisted yet. Star players in Upcoming Pool to build your private auction target plan.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {privateShortlists.map((entry: any) => (
                      <div
                        key={entry.id}
                        className="p-3 bg-[#FFF7E6] rounded-xl border border-[#B77B28]/55 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-black text-xs text-[#452016] block truncate">
                            {entry.player?.fullName}
                          </span>
                          <span className="text-[10px] text-[#075C4C] font-bold block">
                            {String(entry.player?.role || '').replace(/_/g, ' ')} • Base ₹{Number(entry.player?.basePrice || 0).toLocaleString()}
                          </span>
                          {entry.notes && (
                            <span className="text-[10px] text-[#6E3B1F] block mt-0.5 truncate">
                              Note: {entry.notes}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleShortlist(entry.playerId, true)}
                          className="p-1.5 text-[#8D1619] hover:text-white hover:bg-[#B51E22] rounded-lg shrink-0 cursor-pointer"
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

      {/* Synchronised Broadcast SOLD / UNSOLD Overlay (Zero admin controls) */}
      <SoldCelebrationOverlay
        sale={resultAnnouncement}
        variant={
          resultAnnouncement &&
          resultAnnouncement.outcome !== 'UNSOLD' &&
          teamId &&
          resultAnnouncement.winningTeamId === teamId
            ? 'owner-win'
            : 'broadcast'
        }
        showAdminActions={false}
        onDismiss={dismissResultAnnouncement}
      />
    </div>
  );
}
