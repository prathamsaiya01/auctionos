'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/lib/api';
import { BidSource, AuctionStatus } from '@auctionos/shared';
import { Modal } from '@/components/ui/Modal';
import { TeamShield } from '@/components/ui/TeamShield';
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
  ArrowRight
} from 'lucide-react';

type OwnerTab = 'LIVE' | 'SQUAD' | 'STRATEGY' | 'POOL';

export default function TeamOwnerLivePage() {
  const params = useParams();
  const auctionId = params?.id as string;
  const router = useRouter();

  const { snapshot, connectionState, initSocket } = useAuctionStore();
  const { user, token } = useAuthStore();

  const [activeTab, setActiveTab] = useState<OwnerTab>('LIVE');
  const [submitting, setSubmitting] = useState(false);
  const [bidError, setBidError] = useState<string | null>(null);
  const [hasVibrated, setHasVibrated] = useState(false);

  // User's active team in this tournament
  const userTeam = user?.teams?.[0];
  const teamId = userTeam?.teamId;

  useEffect(() => {
    if (auctionId) {
      initSocket(auctionId, token || undefined, teamId);
    }
  }, [auctionId, token, teamId, initSocket]);

  const currentLot = snapshot?.currentLot;
  const player = currentLot?.player;

  // Find my team's live purse & squad snapshot
  const myTeamSnapshot = snapshot?.teams?.find((t) => t.teamId === teamId);

  const isHighestBidder = currentLot?.highestBidderTeamId === teamId;
  const nextBidAmount = snapshot?.nextBidAmount || currentLot?.basePrice || 1000;
  const canAfford = myTeamSnapshot ? myTeamSnapshot.remainingPurse >= nextBidAmount : false;
  const isSquadFull = myTeamSnapshot ? myTeamSnapshot.squadCount >= myTeamSnapshot.maxSquadLimit : false;
  const isAuctionPaused = snapshot?.isPaused || snapshot?.status !== AuctionStatus.LIVE;

  // Haptic feedback when outbid
  useEffect(() => {
    if (currentLot && !isHighestBidder && currentLot.highestBidderTeamId && typeof window !== 'undefined' && window.navigator?.vibrate) {
      window.navigator.vibrate(100);
    }
  }, [isHighestBidder, currentLot?.highestBidderTeamId]);

  const handlePlaceBid = async () => {
    if (!currentLot || !teamId || isHighestBidder || !canAfford || isAuctionPaused || submitting) return;

    setSubmitting(true);
    setBidError(null);

    try {
      await api.post(`/auctions/${auctionId}/bids`, {
        lotId: currentLot.lotId,
        teamId,
        bidAmount: nextBidAmount,
        bidSource: BidSource.ONLINE_OWNER,
        idempotencyKey: `bid_${Date.now()}_${Math.random().toString(36).substring(7)}`
      });

      if (typeof window !== 'undefined' && window.navigator?.vibrate) {
        window.navigator.vibrate([40, 60, 40]);
      }
    } catch (err: any) {
      setBidError(err.message || 'Bid rejected by server');
    } finally {
      setSubmitting(false);
    }
  };

  // Find players acquired by my team in this auction
  const myAcquiredLots = useMemo(() => {
    if (!snapshot || !teamId || !snapshot.recentSoldLots) return [];
    return snapshot.recentSoldLots.filter((l) => l.teamId === teamId);
  }, [snapshot, teamId]);

  // Squad role composition
  const squadComposition = useMemo(() => {
    return {
      batsmen: myAcquiredLots.filter((l) => l.playerRole === 'BATSMAN').length,
      bowlers: myAcquiredLots.filter((l) => l.playerRole === 'BOWLER').length,
      allRounders: myAcquiredLots.filter((l) => l.playerRole === 'ALL_ROUNDER').length,
      wicketKeepers: myAcquiredLots.filter((l) => l.playerRole === 'WICKET_KEEPER').length,
      total: myAcquiredLots.length
    };
  }, [myAcquiredLots]);

  // Bidding recommendation algorithm (advisory only, does not alter backend)
  const recommendation = useMemo(() => {
    const remainingPurse = myTeamSnapshot?.remainingPurse ?? 50000;
    const squadCount = myTeamSnapshot?.squadCount ?? 0;
    const maxSquadLimit = myTeamSnapshot?.maxSquadLimit ?? 15;
    const minRequiredSquad = 5;

    const remainingSlotsNeeded = Math.max(0, maxSquadLimit - squadCount - 1);
    const minReservePerSlot = 1000;
    const safeMaxBid = Math.max(1000, remainingPurse - (remainingSlotsNeeded * minReservePerSlot));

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
  }, [myTeamSnapshot, nextBidAmount]);

  const maxSquad = myTeamSnapshot?.maxSquadLimit || 15;
  const currentSquadCount = myTeamSnapshot?.squadCount || myAcquiredLots.length;
  const squadPct = Math.min(100, Math.round((currentSquadCount / maxSquad) * 100));
  const totalSpentPurse = 50000 - (myTeamSnapshot?.remainingPurse ?? 50000);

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
              <div className="flex items-center gap-2">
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

          <div className="flex items-center gap-3">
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
              onClick={() => router.push('/dashboard')}
              className="px-3 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Dashboard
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
              ₹{(myTeamSnapshot?.remainingPurse ?? 50000).toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400 mt-1 font-semibold">
              Initial: ₹50,000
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
        {/* WORKSPACE NAVIGATION TABS                               */}
        {/* ======================================================== */}
        <nav className="my-2 bg-[#061638]/95 border border-[#126BFF]/40 rounded-2xl p-1.5 shadow-xl flex items-center justify-between gap-1 overflow-x-auto select-none">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setActiveTab('LIVE')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'LIVE'
                  ? 'bg-gradient-to-r from-[#D40026] to-[#FF183D] text-white shadow-[0_0_15px_rgba(255,24,61,0.7)] border border-red-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-white animate-pulse" />
              <span>LIVE BIDDING ARENA</span>
            </button>

            <button
              onClick={() => setActiveTab('SQUAD')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'SQUAD'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span>MY SQUAD ({squadComposition.total})</span>
            </button>

            <button
              onClick={() => setActiveTab('STRATEGY')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'STRATEGY'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5 text-yellow-400" />
              <span>BIDDING STRATEGY</span>
            </button>

            <button
              onClick={() => setActiveTab('POOL')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'POOL'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>UPCOMING POOL ({snapshot?.nextLots?.length || 0})</span>
            </button>
          </div>
        </nav>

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
                    <div className="flex items-center justify-between pb-2 border-b border-blue-500/20">
                      <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#FF183D] text-white">
                        {player.category || 'MARQUEE'} • LOT #{currentLot.sequenceOrder}
                      </span>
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

                    {bidError && (
                      <div className="mt-2 p-2 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs font-bold">
                        {bidError}
                      </div>
                    )}
                  </div>

                  {/* Tactile Big Paddle Bid Button */}
                  <div className="space-y-2">
                    <button
                      onClick={handlePlaceBid}
                      disabled={!currentLot || isHighestBidder || !canAfford || isSquadFull || isAuctionPaused || submitting}
                      className={`w-full py-4 px-6 rounded-2xl font-black text-sm sm:text-base uppercase tracking-wider shadow-2xl flex items-center justify-center gap-3 transition-all select-none active:scale-[0.98] cursor-pointer ${
                        isHighestBidder
                          ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 cursor-not-allowed shadow-none'
                          : !canAfford
                          ? 'bg-rose-600/30 text-rose-300 border border-rose-500/40 cursor-not-allowed shadow-none'
                          : isSquadFull
                          ? 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed shadow-none'
                          : isAuctionPaused
                          ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40 cursor-not-allowed shadow-none'
                          : 'btn-neon-red text-white'
                      }`}
                    >
                      <Gavel className="w-5 h-5 shrink-0" />
                      <span>
                        {isHighestBidder
                          ? 'YOU LEAD THE BIDDING'
                          : !canAfford
                          ? 'INSUFFICIENT PURSE FOR BID'
                          : isSquadFull
                          ? 'SQUAD FULL (LIMIT REACHED)'
                          : isAuctionPaused
                          ? 'AUCTION PAUSED BY HOST'
                          : `RAISE BID TO ₹${nextBidAmount.toLocaleString()} >>`}
                      </span>
                    </button>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 px-2 font-medium">
                      <span>Hypothetical Purse after bid: <strong className="text-white">₹{Math.max(0, (myTeamSnapshot?.remainingPurse ?? 50000) - nextBidAmount).toLocaleString()}</strong></span>
                      <span className="text-sky-300">Increment: +₹{Math.max(1000, nextBidAmount - (currentLot.currentBid || currentLot.basePrice)).toLocaleString()}</span>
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
                  The auctioneer will announce the next cricketer shortly. Keep this screen open to participate in live multiplayer bidding.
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
                  {myAcquiredLots.map((lot, idx) => (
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
                    If you place the next valid bid of ₹{nextBidAmount.toLocaleString()}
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
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: UPCOMING POOL                                    */}
        {/* ======================================================== */}
        {activeTab === 'POOL' && (
          <div className="space-y-4 animate-fade-in my-3">
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-blue-500/20 mb-3">
                <h3 className="font-black text-base text-white uppercase flex items-center gap-2">
                  <Layers className="w-5 h-5 text-sky-400" />
                  <span>UPCOMING AUCTION LOTS ({snapshot?.nextLots?.length || 0})</span>
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  Order configured by tournament committee
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {snapshot?.nextLots && snapshot.nextLots.length > 0 ? (
                  snapshot.nextLots.map((lot, idx) => (
                    <div
                      key={lot.lotId || idx}
                      className="p-3.5 bg-[#07193b] rounded-2xl border border-blue-500/25 flex items-center justify-between gap-3 shadow-md"
                    >
                      <div>
                        <span className="text-[9px] font-mono font-bold text-sky-400">LOT #{lot.sequenceOrder || idx + 1}</span>
                        <h4 className="font-black text-sm text-white uppercase">{lot.playerName}</h4>
                        <span className="text-[10px] font-bold text-slate-300 block mt-0.5">
                          {String(lot.playerRole).replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] uppercase font-bold text-slate-400 block">BASE PRICE</span>
                        <span className="text-sm font-black text-white tabular-nums">
                          ₹{lot.basePrice.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-3 py-12 text-center text-slate-400 italic text-xs">
                    No upcoming lots in the queue.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
