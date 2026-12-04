'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuctionStore } from '@/stores/auctionStore';
import {
  Trophy,
  Users,
  Gavel,
  Sparkles,
  CheckCircle2,
  Clock,
  Layers,
  Flame,
  Activity,
  IndianRupee,
  ShieldCheck,
  Crown,
  Radio,
  Tv,
  Pause,
  Volume2,
  VolumeX,
  MessageSquare
} from 'lucide-react';
import { AuctionStatus, formatPlayerNumber } from '@auctionos/shared';
import confetti from 'canvas-confetti';
import { TeamShield } from '@/components/ui/TeamShield';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import {
  SoldCelebrationOverlay,
  SoldCelebrationData
} from '@/components/ui/SoldCelebrationOverlay';
import { playSoldSound } from '@/lib/audioEffects';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { ReactionLeaderboardBar } from '@/components/chat/ReactionLeaderboardBar';
import {
  GuestJoinModal,
  GuestChatSession,
  loadStoredGuestSession,
  ensureGuestSessionForTournament
} from '@/components/chat/GuestJoinModal';

export default function PublicAuctionDisplayPage() {
  const params = useParams();
  const auctionId = params?.id as string;

  const { snapshot, connectionState, initSocket } = useAuctionStore();
  const [countdown, setCountdown] = useState<number>(15);
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [soldCelebration, setSoldCelebration] = useState<SoldCelebrationData | null>(null);
  const [showLiveChat, setShowLiveChat] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestSession, setGuestSession] = useState<GuestChatSession | null>(null);
  const hydratedSoldBaselineRef = useRef<boolean>(false);
  const celebratedPurchaseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const tid = snapshot?.tournamentId;
    if (!tid) return;
    let cancelled = false;
    const stored = loadStoredGuestSession(tid);
    if (stored) {
      setGuestSession(stored);
      return;
    }
    ensureGuestSessionForTournament(tid)
      .then((res) => {
        if (!cancelled && res) setGuestSession(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [snapshot?.tournamentId]);

  useEffect(() => {
    if (auctionId) {
      initSocket(auctionId);
    }
  }, [auctionId, initSocket]);

  // Authoritative countdown timer derived from server deadline
  useEffect(() => {
    if (!snapshot || snapshot.status !== AuctionStatus.LIVE || !snapshot.currentLot) {
      setCountdown(15);
      return;
    }

    if (snapshot.isPaused) {
      const remaining = typeof snapshot.countdownRemainingSeconds === 'number' ? snapshot.countdownRemainingSeconds : 0;
      setCountdown(Math.max(0, remaining));
      return;
    }

    const updateTimer = () => {
      if (!snapshot.countdownEndsAt) {
        const remaining = typeof snapshot.countdownRemainingSeconds === 'number' ? snapshot.countdownRemainingSeconds : 15;
        setCountdown(Math.max(0, remaining));
        return;
      }

      const deadline = new Date(snapshot.countdownEndsAt).getTime();
      const now = Date.now();
      const diffMs = deadline - now;
      const diffSec = Math.max(0, Math.ceil(diffMs / 1000));

      setCountdown(diffSec);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 200);

    const handleVisibility = () => {
      if (!document.hidden) updateTimer();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    snapshot?.countdownEndsAt,
    snapshot?.countdownRemainingSeconds,
    snapshot?.isPaused,
    snapshot?.status,
    snapshot?.currentLot?.lotId
  ]);

  // Reset deduplication baseline if switching auctions
  useEffect(() => {
    hydratedSoldBaselineRef.current = false;
    celebratedPurchaseIdsRef.current.clear();
    setSoldCelebration(null);
  }, [auctionId]);

  // Detect newly confirmed backend SOLD records (deduplicated by purchaseId; never fires on initial load/reconnect)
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

    // Dismiss active celebration if Host reversed that purchase
    if (
      soldCelebration &&
      !soldList.some((s) => (s.purchaseId || s.lotId) === soldCelebration.purchaseId)
    ) {
      setSoldCelebration(null);
    }

    const latestSold = soldList[0];
    if (!latestSold) return;

    const saleKey = latestSold.purchaseId || latestSold.lotId;
    if (celebratedPurchaseIdsRef.current.has(saleKey)) return;

    // Confirm no active identical lot bid cycle accidentally lingers; trigger celebration once per saleId
    celebratedPurchaseIdsRef.current.add(saleKey);
    const winningTeam = snapshot.teams?.find(
      (t) => t.teamId === latestSold.teamId || t.name === latestSold.teamName
    );

    setSoldCelebration({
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
    });

    if (
      typeof window !== 'undefined' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      confetti({
        particleCount: 95,
        spread: 78,
        origin: { y: 0.48 },
        colors: ['#FBBF24', '#F59E0B', '#D40026', '#FFFFFF']
      });
    }

    playSoldSound(isSoundMuted);
  }, [snapshot, auctionId, isSoundMuted, soldCelebration]);

  // Smooth auto-dismiss back to live auction state
  useEffect(() => {
    if (!soldCelebration) return;
    const timer = setTimeout(() => {
      setSoldCelebration(null);
    }, 5200);
    return () => clearTimeout(timer);
  }, [soldCelebration?.purchaseId]);

  const currentLot = snapshot?.currentLot;
  const player = currentLot?.player;
  const teams = snapshot?.teams || [];

  const highestBidderTeam = teams.find((t) => t.teamId === currentLot?.highestBidderTeamId);

  // Countdown dial math (15s basis)
  const countdownRadius = 38;
  const circumference = 2 * Math.PI * countdownRadius;
  const countdownRatio = Math.min(15, Math.max(0, countdown)) / 15;
  const countdownOffset = circumference - countdownRatio * circumference;

  return (
    <div className="min-h-screen bg-[#020D25] text-white flex flex-col justify-between p-3 sm:p-6 lg:p-8 select-none overflow-x-hidden relative font-sans stadium-bg">
      {/* Stadium Ambient Floodlights */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-[600px] floodlight-left opacity-90" />
        <div className="absolute top-0 right-0 w-full h-[600px] floodlight-right opacity-90" />
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[900px] h-[500px] stadium-center-flare opacity-80" />
      </div>

      {/* ======================================================== */}
      {/* 1. TOP HEADER: TOURNAMENT & BROADCAST IDENTITY           */}
      {/* ======================================================== */}
      <header className="flex flex-col md:flex-row items-center justify-between gap-4 pb-4 border-b border-blue-500/20 relative z-10">
        {!snapshot?.tournamentId || snapshot.tournamentId === '91a2b2c4-681a-40fe-8baf-253405f502f8' ? (
          <>
            <div className="flex items-center gap-3.5">
              <img
                src="/images/gokul/kvo_mandal_logo.png"
                alt="Shree Goregaon KVO Jain Pragati Mandal"
                className="w-12 h-12 object-contain drop-shadow-[0_0_12px_rgba(255,255,255,0.4)]"
              />
              <div>
                <h2 className="text-xs sm:text-sm font-black tracking-wider uppercase text-white leading-tight">
                  SHREE GOREGAON KVO JAIN PRAGATI MANDAL
                </h2>
                <p className="text-[10px] text-sky-200/90 italic font-semibold tracking-wide">
                  GKUG – Goregaon Kutchi United Group • PRESENTS
                </p>
              </div>
            </div>

            {/* Center: Tournament Logo Banner */}
            <div className="flex items-center gap-2 text-center">
              <h1 className="text-3xl sm:text-4xl font-black italic tracking-tighter text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
                GOKUL CUP
              </h1>
              <span className="px-3 py-0.5 bg-[#FF183D] text-white text-xs font-black italic rounded-full shadow-[0_0_10px_rgba(255,24,61,0.6)]">
                SEASON 2
              </span>
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-300 hidden sm:inline">
                CRICKET AUCTION
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center shrink-0 overflow-hidden">
                {snapshot.tournamentBranding?.logoUrl ? (
                  <img src={snapshot.tournamentBranding.logoUrl} alt={snapshot.tournamentName} className="w-full h-full object-cover" />
                ) : (
                  <Trophy className="w-6 h-6 text-amber-300" />
                )}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 block truncate">
                  {snapshot.tournamentBranding?.organizerName || 'AuctionOS Live Stream'}
                </span>
                <h2 className="text-xs sm:text-sm font-black uppercase text-white truncate">
                  {snapshot.tournamentName}
                </h2>
              </div>
            </div>

            <div className="flex flex-col items-center text-center min-w-0">
              <h1 className="text-2xl sm:text-3xl font-black italic tracking-tight text-white uppercase break-words">
                {snapshot.tournamentName}
              </h1>
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                OFFICIAL 4K BROADCAST DISPLAY
              </span>
            </div>
          </>
        )}

        {/* Right: Platform Identity, Live Feed Indicator & Sound Toggle */}
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 sm:gap-3">
          <AuctionOSLogo variant="color" size="xs" className="hidden sm:block" />
          <div className="flex items-center gap-2 px-3.5 py-1.5 bg-[#061638] border border-blue-500/40 rounded-full shadow-lg">
            {connectionState === 'CONNECTED' ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_rgba(255,24,61,0.8)]" />
                <span className="text-xs font-black uppercase tracking-wider text-white">LIVE FEED</span>
              </>
            ) : (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
                <span className="text-xs font-black uppercase tracking-wider text-amber-400">{connectionState}</span>
              </>
            )}
          </div>

          {snapshot?.tournamentId && (
            <button
              type="button"
              onClick={() => {
                if (!guestSession) {
                  setShowGuestModal(true);
                } else {
                  setShowLiveChat((v) => !v);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#1677FF]/25 hover:bg-[#1677FF]/40 border border-blue-400/40 text-xs font-black text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{guestSession ? (showLiveChat ? 'Hide Chat' : `Live Chat (${guestSession.displayName})`) : 'Join as Guest'}</span>
            </button>
          )}

          <button
            onClick={() => setIsSoundMuted(!isSoundMuted)}
            className="p-1.5 rounded-xl bg-[#0a1e45] border border-blue-500/30 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title={isSoundMuted ? 'Unmute' : 'Mute'}
          >
            {isSoundMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. MAIN BROADCAST ARENA (Split Proportions)              */}
      {/* ======================================================== */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 my-4 items-stretch min-h-0 relative z-10">
        {/* Left: Player Spotlight & Cricket Performance Matrix (5 cols) */}
        <div className="lg:col-span-5 bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-6 flex flex-col justify-between shadow-2xl relative overflow-hidden">
          {player && currentLot ? (
            <div className="space-y-4">
              {/* Photo Showcase with Gold Laurel Frame */}
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-gradient-to-tr from-[#020b1f] to-[#0a2352] border-2 border-sky-400 shadow-inner flex items-center justify-center">
                {player.photoUrl ? (
                  <img src={player.photoUrl} alt={player.fullName} className="w-full h-full object-cover relative z-10" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-7xl font-black text-sky-400 bg-gradient-to-tr from-[#020b1e] via-[#092250] to-[#0e3170] relative z-10">
                    {player.fullName.charAt(0)}
                  </div>
                )}

                <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white rounded-full text-xs font-black uppercase tracking-wider shadow-lg border border-red-300/40">
                    <Crown className="w-3.5 h-3.5 text-yellow-300 fill-current" />
                    <span>LOT #{currentLot.sequenceOrder} • {player.category || 'MARQUEE'}</span>
                  </div>
                  {player.playerNumber && player.playerNumber > 0 ? (
                    <span className="px-3 py-1 bg-amber-400 text-slate-950 rounded-full text-xs font-black uppercase tracking-wider shadow-lg border border-amber-200/60">
                      PLAYER {formatPlayerNumber(player.playerNumber)}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Player Identity */}
              <div>
                <h2 className="text-3xl sm:text-4xl font-black text-white leading-tight uppercase tracking-tight drop-shadow-md">
                  {player.fullName}
                </h2>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="px-3 py-0.5 rounded-full text-xs font-black uppercase bg-[#126BFF] text-white shadow-[0_0_10px_rgba(18,107,255,0.5)]">
                    {player.role.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs text-slate-300 font-medium">
                    • Bats: <strong className="text-white">{player.battingStyle?.replace(/_/g, ' ') || 'Right Hand'}</strong> • Bowl: <strong className="text-white">{player.bowlingStyle?.replace(/_/g, ' ') || 'Right Arm Medium'}</strong>
                  </span>
                </div>
              </div>

              {/* 3x2 Cricket Statistics Grid */}
              <div className="grid grid-cols-3 gap-2 text-center pt-2">
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">MATCHES</span>
                  <span className="text-xl font-black text-white tabular-nums">{player.stats?.matches ?? 42}</span>
                </div>
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">RUNS</span>
                  <span className="text-xl font-black text-white tabular-nums">{(player.stats?.runs ?? 1286).toLocaleString()}</span>
                </div>
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">WICKETS</span>
                  <span className="text-xl font-black text-white tabular-nums">{player.stats?.wickets ?? 38}</span>
                </div>
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">AVG</span>
                  <span className="text-lg font-black text-white tabular-nums">{player.stats?.battingAverage ?? '34.76'}</span>
                </div>
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">STRIKE RATE</span>
                  <span className="text-lg font-black text-white tabular-nums">{player.stats?.strikeRate ?? '142.3'}</span>
                </div>
                <div className="bg-[#07193b] p-2.5 rounded-xl border border-blue-500/30">
                  <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">ECONOMY</span>
                  <span className="text-lg font-black text-white tabular-nums">{player.stats?.economy ?? '7.98'}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
              <Trophy className="w-20 h-20 mb-3 text-sky-400/50 animate-pulse" />
              <h3 className="text-2xl font-black text-white uppercase">Live Bidding Stage</h3>
              <p className="text-xs text-slate-400 mt-2 max-w-sm">
                Next cricketer lot will appear on this broadcast display automatically when called by the auctioneer.
              </p>
            </div>
          )}

          {currentLot && (
            <div className="mt-4 gold-base-price-box px-4 py-2.5 rounded-xl flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#FFC928]">BASE PRICE</span>
              <span className="text-2xl font-black text-[#FFC928] tabular-nums">
                ₹{currentLot.basePrice.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        {/* Right: Giant Winning Bid Scoreboard, Leading Team & Countdown (7 cols) */}
        <div className="lg:col-span-7 bg-[#06183e]/95 border border-[#126BFF]/50 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-48 bg-gradient-to-b from-[#126BFF]/20 to-transparent blur-3xl pointer-events-none" />

          {currentLot ? (
            <div className="space-y-6 flex-1 flex flex-col justify-between relative z-10 text-center">
              {/* Marquee Scoreboard Display */}
              <div className="relative pt-3 flex flex-col items-center">
                <div className="px-5 py-1 bg-[#126BFF] border border-sky-300/40 rounded-full text-xs font-black uppercase tracking-[0.2em] text-white shadow-lg mb-2">
                  CURRENT HIGHEST BID
                </div>

                <div className="scoreboard-marquee w-full rounded-3xl px-3 sm:px-6 py-4 sm:py-6 flex items-center justify-between relative shadow-2xl">
                  {/* Left Bulbs */}
                  <div className="hidden xs:flex sm:flex flex-col justify-between h-24 sm:h-28 py-1 shrink-0">
                    <div className="scoreboard-bulb" />
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.3s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.6s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.9s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '1.2s' }} />
                  </div>

                  {/* Gigantic Digits & Laurel Wreaths */}
                  <div className="flex-1 flex items-center justify-center gap-2 sm:gap-3 min-w-0">
                    <svg viewBox="0 0 40 80" className="w-6 sm:w-10 h-12 sm:h-20 text-slate-300 drop-shadow-[0_0_8px_rgba(255,255,255,0.4)] fill-current shrink-0 opacity-80">
                      <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                      <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                      <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                      <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                      <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                    </svg>

                    <div className="text-4xl sm:text-7xl md:text-8xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] truncate">
                      ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                    </div>

                    <svg viewBox="0 0 40 80" className="w-8 sm:w-10 h-16 sm:h-20 text-slate-300 drop-shadow-[0_0_8px_rgba(255,255,255,0.4)] fill-current transform scale-x-[-1] shrink-0 opacity-80">
                      <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                      <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                      <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                      <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                      <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                    </svg>
                  </div>

                  {/* Right Bulbs */}
                  <div className="flex flex-col justify-between h-28 py-1 shrink-0">
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.15s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.45s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '0.75s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '1.05s' }} />
                    <div className="scoreboard-bulb" style={{ animationDelay: '1.35s' }} />
                  </div>
                </div>

                {/* Leading Franchise Card */}
                <div className="mt-4">
                  {currentLot.highestBidderTeamName ? (
                    <div className="inline-flex items-center gap-3 px-6 py-2 bg-[#092250] rounded-full border-2 border-blue-400/50 shadow-2xl">
                      <Crown className="w-5 h-5 text-yellow-400 fill-current" />
                      <TeamShield
                        abbreviation={highestBidderTeam?.abbreviation || 'WIN'}
                        color={highestBidderTeam?.color}
                        size="md"
                        className="shrink-0"
                      />
                      <span className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide">
                        {currentLot.highestBidderTeamName}
                      </span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 px-5 py-1.5 bg-[#092250]/80 rounded-full border border-blue-400/30 text-slate-300 font-semibold text-sm">
                      Opening Base Price • Awaiting First Paddle
                    </div>
                  )}
                </div>
              </div>

              {/* Circular Countdown Timer */}
              <div className="flex items-center justify-center gap-4 my-2">
                <div className="relative w-20 h-20 flex items-center justify-center">
                  <svg className="w-full h-full transform -rotate-90">
                    <circle
                      cx="40"
                      cy="40"
                      r={countdownRadius}
                      stroke="#0c285d"
                      strokeWidth="5"
                      fill="transparent"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r={countdownRadius}
                      stroke="currentColor"
                      strokeWidth="5"
                      fill="transparent"
                      strokeDasharray={circumference}
                      strokeDashoffset={countdownOffset}
                      strokeLinecap="round"
                      className={`transition-all duration-300 ${
                        snapshot.isPaused
                          ? 'text-amber-400'
                          : countdown <= 5
                          ? 'text-[#FF183D] drop-shadow-[0_0_12px_rgba(255,24,61,0.9)]'
                          : 'text-sky-400 drop-shadow-[0_0_10px_rgba(56,189,248,0.8)]'
                      }`}
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center leading-none">
                    <span className={`text-2xl font-black tabular-nums ${countdown <= 5 && !snapshot.isPaused ? 'text-[#FF183D] animate-pulse' : 'text-white'}`}>
                      {snapshot.isPaused ? 'HOLD' : `${countdown}s`}
                    </span>
                    <span className="text-[7px] font-black uppercase tracking-widest text-slate-400 mt-0.5">
                      COUNTDOWN
                    </span>
                  </div>
                </div>

                <div className="text-left">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-400 block">
                    AUCTION HAMMER
                  </span>
                  <span className={`text-xs font-bold ${countdown <= 5 && !snapshot.isPaused ? 'text-red-400 animate-pulse' : 'text-slate-300'}`}>
                    {snapshot.isPaused ? 'Auction Paused' : countdown <= 5 ? '⚠️ Hammer Falling Soon!' : 'Active Bidding Cycle'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
              <Gavel className="w-16 h-16 mx-auto text-sky-400 mb-3 opacity-60" />
              <h3 className="text-2xl font-black text-white uppercase">Live Broadcast Standby</h3>
              <p className="text-xs text-slate-400 mt-2 max-w-sm mx-auto">
                Real-time cricket player bidding synchronized across projectors, franchise paddles, and streaming clients.
              </p>
            </div>
          )}

          {/* Bottom Franchise Purse & Squad Board */}
          <div className="pt-4 border-t border-blue-500/20">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {teams.map((t) => (
                <div
                  key={t.teamId}
                  className="bg-[#07193b]/80 p-3 rounded-2xl border border-blue-500/30 flex items-center gap-2.5"
                >
                  <TeamShield
                    abbreviation={t.abbreviation}
                    name={t.name}
                    color={t.color}
                    size="sm"
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <h5 className="font-black text-xs text-white truncate uppercase">{t.name}</h5>
                    <p className="text-[10px] text-emerald-400 font-black tabular-nums">
                      ₹{t.remainingPurse.toLocaleString()}
                    </p>
                    <span className="text-[9px] text-slate-400 font-semibold block">
                      Squad: {t.squadCount}/{t.maxSquadLimit || 15}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* ======================================================== */}
      {/* 3. RECENT ACQUISITIONS TICKER                            */}
      {/* ======================================================== */}
      <footer className="min-h-12 py-2 bg-[#061638]/95 border border-blue-500/30 rounded-2xl px-4 sm:px-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 relative z-10 shadow-xl overflow-hidden">
        <div className="flex items-center gap-4 overflow-hidden">
          <span className="text-[10px] font-black uppercase tracking-widest text-[#FF183D] shrink-0 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
            <span>RECENT HAMMER DROPS:</span>
          </span>
          <div className="flex items-center gap-6 overflow-x-auto whitespace-nowrap">
            {snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
              snapshot.recentSoldLots.map((s, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="font-black text-white uppercase">{s.playerName}</span>
                  <span className="text-emerald-400 font-black tabular-nums">₹{s.soldPrice.toLocaleString()}</span>
                  <span className="text-slate-400">to <strong className="text-white">{s.teamName}</strong></span>
                </div>
              ))
            ) : (
              <span className="text-slate-500 italic text-xs">Awaiting first successful sale in this session</span>
            )}
          </div>
        </div>

        <span className="font-black text-slate-400 shrink-0 text-[10px] uppercase tracking-wider hidden sm:inline">
          {!snapshot?.tournamentId || snapshot.tournamentId === '91a2b2c4-681a-40fe-8baf-253405f502f8'
            ? 'Gokul Cup 2027 • Official Display'
            : `${snapshot.tournamentName} • Official Display`}
        </span>
      </footer>

      {/* ======================================================== */}
      {/* 4. SIGNATURE ANIMATED SOLD CELEBRATION OVERLAY           */}
      {/* ======================================================== */}
      <SoldCelebrationOverlay
        sale={soldCelebration}
        variant="broadcast"
        onDismiss={() => setSoldCelebration(null)}
      />

      {/* Live Reaction Leaderboard Strip + Toggleable Audience Chat Drawer */}
      {snapshot?.tournamentId && (
        <div className="mt-2 relative z-10">
          <ReactionLeaderboardBar tournamentId={snapshot.tournamentId} />
        </div>
      )}

      {snapshot?.tournamentId && showLiveChat && (
        <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] sm:w-[400px] shadow-2xl">
          <SharedLiveChat
            tournamentId={snapshot.tournamentId}
            tournamentName={snapshot.tournamentName}
            auctionId={auctionId}
            mode="AUDIENCE"
            collapsible={true}
            defaultExpanded={true}
            guestSessionOverride={guestSession}
            onGuestSessionUpdated={(s) => setGuestSession(s)}
          />
        </div>
      )}

      {snapshot?.tournamentId && (
        <FloatingReactionsOverlay tournamentId={snapshot.tournamentId} />
      )}

      {snapshot?.tournamentId && (
        <GuestJoinModal
          isOpen={showGuestModal}
          tournamentId={snapshot.tournamentId}
          tournamentName={snapshot.tournamentName}
          existingSession={guestSession}
          onClose={() => setShowGuestModal(false)}
          onJoined={(s) => {
            setGuestSession(s);
            setShowGuestModal(false);
            setShowLiveChat(true);
          }}
        />
      )}
    </div>
  );
}
