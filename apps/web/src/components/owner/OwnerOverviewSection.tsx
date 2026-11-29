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
  onNavigateTab,
  onInspectLeagueTeam
}: OwnerOverviewSectionProps) {
  const purseRank = useMemoRank(allTeams, myTeam?.id);

  return (
    <div className="space-y-5 animate-fade-in my-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: MY FRANCHISE PRIVATE WORKSPACE SUMMARY (5 cols) */}
        <div className="lg:col-span-5 bg-[#061638]/95 border border-emerald-500/40 rounded-3xl p-5 shadow-2xl space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>MY FRANCHISE • PRIVATE POSITION</span>
              </span>
              {purseRank > 0 && (
                <span className="text-[11px] font-black text-[#F5C65A]">
                  Purse Rank #{purseRank} of {allTeams.length}
                </span>
              )}
            </div>

            {myTeam && (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#030d22] border border-blue-500/20">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">
                    Remaining Purse
                  </span>
                  <span className="text-xl font-black text-emerald-400 tabular-nums">
                    ₹{myTeam.remainingPurse.toLocaleString()}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#030d22] border border-blue-500/20">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">
                    Private Safe Max Bid
                  </span>
                  <span className="text-xl font-black text-[#F5C65A] tabular-nums">
                    ₹{safeMaxBid.toLocaleString()}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#030d22] border border-blue-500/20">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">
                    Squad Progress
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {myTeam.squadCount} / {myTeam.maxSquadLimit}
                  </span>
                  <span className="text-[10px] text-sky-300 block">
                    {myTeam.remainingSlots} slots remaining
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#030d22] border border-amber-500/30">
                  <span className="text-[9px] font-black uppercase text-amber-300 block">
                    Private Watchlist
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {privateWatchlistCount} Targets
                  </span>
                  <span className="text-[10px] text-slate-400 block">Isolated to you only</span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab('LIVE')}
              className="py-2.5 bg-gradient-to-r from-[#D40026] to-[#FF183D] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Live Arena</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('STRATEGY')}
              className="py-2.5 bg-[#126BFF] hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Strategy</span>
            </button>
          </div>
        </div>

        {/* RIGHT: LEAGUE INTELLIGENCE SHARED OVERVIEW (7 cols) */}
        <div className="lg:col-span-7 bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
            <div>
              <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-[9px] font-black uppercase tracking-wider text-sky-300">
                LEAGUE INTELLIGENCE • COMPETITOR STANDINGS
              </span>
              <h3 className="text-base font-black text-white uppercase mt-1">
                All Franchises Financial Snapshot
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('LEAGUE_FINANCIALS')}
              className="text-xs font-bold text-sky-300 hover:text-white flex items-center gap-1 cursor-pointer"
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
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    isMine
                      ? 'bg-[#081f4d] border-emerald-400/40'
                      : 'bg-[#030d22]/85 border-blue-500/20 hover:border-[#126BFF]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamShield abbreviation={t.abbreviation} color={t.color} size="sm" />
                    <div className="min-w-0">
                      <span className="font-black text-xs text-white truncate block">
                        {t.name} {isMine ? '(YOU)' : ''}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {t.squadCount} / {t.maxSquadLimit} Players • Spent ₹{t.spentPurse.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[9px] font-bold uppercase text-slate-400 block">
                      Remaining
                    </span>
                    <span className="text-sm font-black text-emerald-400 tabular-nums">
                      ₹{t.remainingPurse.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Jump Footer */}
          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-blue-500/15">
            <button
              type="button"
              onClick={() => onNavigateTab('POOL')}
              className="p-2.5 rounded-xl bg-[#030d22] hover:bg-[#07193b] border border-blue-500/25 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-sky-400 flex items-center gap-1">
                <Layers className="w-3 h-3" />
                <span>Remaining Pool</span>
              </span>
              <span className="text-sm font-black text-white block mt-0.5">
                {progress.availableCount + progress.activeCount + progress.unsoldCount} Players
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('LEAGUE_SQUADS')}
              className="p-2.5 rounded-xl bg-[#030d22] hover:bg-[#07193b] border border-blue-500/25 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-emerald-400 flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span>League Squads</span>
              </span>
              <span className="text-sm font-black text-white block mt-0.5">
                {allTeams.length} Teams
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('ACTIVITY')}
              className="p-2.5 rounded-xl bg-[#030d22] hover:bg-[#07193b] border border-blue-500/25 text-left transition-colors cursor-pointer"
            >
              <span className="text-[9px] font-black uppercase text-[#F5C65A] flex items-center gap-1">
                <History className="w-3 h-3" />
                <span>League Activity</span>
              </span>
              <span className="text-sm font-black text-white block mt-0.5">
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
