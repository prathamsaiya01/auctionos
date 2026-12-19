'use client';

import React from 'react';
import {
  ShieldCheck,
  Wallet,
  Users,
  Layers,
  History,
  ArrowRight,
  Sparkles,
  Trophy
} from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import { formatPurseAmount } from '@auctionos/shared';
import type { LeagueTeamPublic } from './LeagueFinancialsSection';

interface OwnerOverviewSectionProps {
  myTeam: LeagueTeamPublic | undefined;
  allTeams: LeagueTeamPublic[];
  progress: {
    totalPool: number;
    soldCount: number;
    unsoldCount: number;
    availableCount: number;
    activeCount: number;
  };
  recentActivity: any[];
  privateWatchlistCount: number;
  safeMaxBid: number;
  onHoldAmount?: number;
  availableBalance?: number;
  onNavigateTab: (tab: any) => void;
  onInspectLeagueTeam: (team: LeagueTeamPublic) => void;
}

export function OwnerOverviewSection({
  myTeam,
  allTeams,
  progress,
  recentActivity,
  privateWatchlistCount,
  safeMaxBid,
  onHoldAmount,
  availableBalance,
  onNavigateTab,
  onInspectLeagueTeam
}: OwnerOverviewSectionProps) {
  const purseRank = useMemoRank(allTeams, myTeam?.id);
  const effectiveBalance = availableBalance ?? myTeam?.availableBalance ?? myTeam?.remainingPurse ?? 0;
  const effectiveOnHold = onHoldAmount ?? myTeam?.onHold ?? 0;

  return (
    <div className="space-y-5 animate-fade-in my-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: MY FRANCHISE PRIVATE WORKSPACE SUMMARY (5 cols) */}
        <div className="lg:col-span-5 parchment-surface border-2 border-[#075C4C] rounded-3xl p-5 shadow-2xl space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#B77B28]/35">
              <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] border border-[#F0C56C]/50 text-[9px] font-black uppercase tracking-wider text-[#FFF7E6] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[#F0C56C]" />
                <span>MY FRANCHISE • PRIVATE POSITION</span>
              </span>
              {purseRank > 0 && (
                <span className="text-[11px] font-black text-[#8D1619]">
                  Purse Rank #{purseRank} of {allTeams.length}
                </span>
              )}
            </div>

            {myTeam && (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50 shadow-inner">
                  <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                    Available Balance
                  </span>
                  <span className="text-xl font-black text-[#075C4C] tabular-nums">
                    {formatPurseAmount(effectiveBalance)}
                  </span>
                  <span className="text-[10px] text-[#6E3B1F] font-semibold block">
                    On Hold: {formatPurseAmount(effectiveOnHold)}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#075C4C] shadow-inner">
                  <span className="text-[9px] font-black uppercase text-[#075C4C] block">
                    Maximum Bid
                  </span>
                  <span className="text-xl font-black text-[#8D1619] tabular-nums">
                    {formatPurseAmount(safeMaxBid)}
                  </span>
                  <span className="text-[10px] text-[#6E3B1F] font-semibold block">
                    For next player
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50 shadow-inner">
                  <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                    Squad Progress
                  </span>
                  <span className="text-lg font-black text-[#452016] tabular-nums">
                    {myTeam.squadCount} / {myTeam.maxSquadLimit}
                  </span>
                  <span className="text-[10px] text-[#075C4C] font-bold block">
                    {myTeam.remainingSlots} slots remaining
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border border-[#D99A27] shadow-inner">
                  <span className="text-[9px] font-black uppercase text-[#8D1619] block">
                    Private Watchlist
                  </span>
                  <span className="text-lg font-black text-[#452016] tabular-nums">
                    {privateWatchlistCount} Targets
                  </span>
                  <span className="text-[10px] text-[#6E3B1F] block">Isolated to you only</span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab('LIVE')}
              className="py-2.5 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 text-[#FFF7E6] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shadow hover:brightness-110"
            >
              <span>Live Arena</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('STRATEGY')}
              className="py-2.5 bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-[#FFF7E6] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shadow"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F0C56C]" />
              <span>AI Strategy</span>
            </button>
          </div>
        </div>

        {/* RIGHT: LEAGUE INTELLIGENCE SHARED OVERVIEW (7 cols) */}
        <div className="lg:col-span-7 parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#B77B28]/35">
            <div>
              <span className="px-2 py-0.5 rounded-md bg-[#560D12] border border-[#B77B28]/50 text-[9px] font-black uppercase tracking-wider text-[#F0C56C]">
                LEAGUE INTELLIGENCE • COMPETITOR STANDINGS
              </span>
              <h3 className="text-base font-black text-[#452016] uppercase mt-1 font-display">
                All Franchises Financial Snapshot
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('LEAGUE_FINANCIALS')}
              className="text-xs font-black text-[#8D1619] hover:text-[#452016] flex items-center gap-1 cursor-pointer"
            >
              <span>Full Comparison</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {allTeams.map((t) => {
              const isMine = t.id === myTeam?.id;
              return (
                <div
                  key={t.id}
                  onClick={() => onInspectLeagueTeam(t)}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-all shadow-xs ${
                    isMine
                      ? 'bg-[#FFFDF7] border-2 border-[#075C4C]'
                      : 'bg-[#FFFDF7] border-[#B77B28]/50 hover:border-[#8D1619]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamShield abbreviation={t.abbreviation} name={t.name} color={t.color} logoUrl={t.logoUrl} size="sm" />
                    <div className="min-w-0">
                      <span className="font-black text-xs text-[#452016] truncate block">
                        {t.name} {isMine ? '(YOU)' : ''}
                      </span>
                      <span className="text-[10px] text-[#6E3B1F]">
                        {t.squadCount} / {t.maxSquadLimit} Players • Spent ₹{t.spentPurse.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[9px] font-bold uppercase text-[#6E3B1F] block">
                      Remaining
                    </span>
                    <span className="text-sm font-black text-[#075C4C] tabular-nums">
                      ₹{t.remainingPurse.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Jump Footer */}
          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[#B77B28]/30">
            <button
              type="button"
              onClick={() => onNavigateTab('POOL')}
              className="p-2.5 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/50 border border-[#B77B28]/50 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-[#8D1619] flex items-center gap-1">
                <Layers className="w-3 h-3" />
                <span>Remaining Pool</span>
              </span>
              <span className="text-sm font-black text-[#452016] block mt-0.5">
                {progress.availableCount + progress.activeCount + progress.unsoldCount} Players
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('LEAGUE_SQUADS')}
              className="p-2.5 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/50 border border-[#B77B28]/50 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-[#075C4C] flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span>League Squads</span>
              </span>
              <span className="text-sm font-black text-[#452016] block mt-0.5">
                {allTeams.length} Teams
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('ACTIVITY')}
              className="p-2.5 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/50 border border-[#B77B28]/50 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-[#B77B28] flex items-center gap-1">
                <History className="w-3 h-3" />
                <span>League Activity</span>
              </span>
              <span className="text-sm font-black text-[#452016] block mt-0.5">
                {recentActivity.length} Events
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function useMemoRank(teams: LeagueTeamPublic[], myTeamId?: string): number {
  if (!myTeamId || teams.length === 0) return 0;
  const sorted = [...teams].sort((a, b) => b.remainingPurse - a.remainingPurse);
  const idx = sorted.findIndex((t) => t.id === myTeamId);
  return idx >= 0 ? idx + 1 : 0;
}
