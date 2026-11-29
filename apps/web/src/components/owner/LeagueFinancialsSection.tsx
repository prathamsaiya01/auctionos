'use client';

import React, { useState, useMemo } from 'react';
import { Wallet, TrendingUp, Users, Search, ArrowUpDown, Trophy, Eye } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

export interface LeagueTeamPublic {
  id: string;
  name: string;
  abbreviation: string;
  logoUrl?: string | null;
  color: string;
  initialPurse: number;
  remainingPurse: number;
  spentPurse: number;
  spendingPercent: number;
  squadCount: number;
  maxSquadLimit: number;
  minSquadLimit: number;
  remainingSlots: number;
  squadComposition: {
    batsmen: number;
    bowlers: number;
    allRounders: number;
    wicketKeepers: number;
  };
  purchases: any[];
}

interface LeagueFinancialsSectionProps {
  teams: LeagueTeamPublic[];
  myTeamId?: string;
  onSelectTeam: (team: LeagueTeamPublic) => void;
}

type SortOption = 'REMAINING_DESC' | 'SPENT_DESC' | 'SQUAD_DESC' | 'NAME_ASC';

export function LeagueFinancialsSection({
  teams,
  myTeamId,
  onSelectTeam
}: LeagueFinancialsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('REMAINING_DESC');

  const highlights = useMemo(() => {
    if (teams.length === 0) return null;
    const highestRemaining = [...teams].sort((a, b) => b.remainingPurse - a.remainingPurse)[0];
    const highestSpending = [...teams].sort((a, b) => b.spentPurse - a.spentPurse)[0];
    const largestSquad = [...teams].sort((a, b) => b.squadCount - a.squadCount)[0];
    const totalLeagueSpent = teams.reduce((sum, t) => sum + t.spentPurse, 0);
    const totalLeagueRemaining = teams.reduce((sum, t) => sum + t.remainingPurse, 0);

    return {
      highestRemaining,
      highestSpending,
      largestSquad,
      totalLeagueSpent,
      totalLeagueRemaining
    };
  }, [teams]);

  const filteredAndSortedTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = teams.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.abbreviation.toLowerCase().includes(q)
    );

    return [...filtered].sort((a, b) => {
      if (sortBy === 'REMAINING_DESC') return b.remainingPurse - a.remainingPurse;
      if (sortBy === 'SPENT_DESC') return b.spentPurse - a.spentPurse;
      if (sortBy === 'SQUAD_DESC') return b.squadCount - a.squadCount;
      return a.name.localeCompare(b.name);
    });
  }, [teams, searchQuery, sortBy]);

  return (
    <div className="space-y-5 animate-fade-in my-3">
      {/* Authoritative League Financial KPI Cards */}
      {highlights && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-[#061638]/95 border border-emerald-500/35 rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              <span>Highest Remaining Purse</span>
            </span>
            <div className="text-xl font-black text-white mt-1 truncate">
              {highlights.highestRemaining.name}
            </div>
            <div className="text-sm font-black text-emerald-400 tabular-nums">
              ₹{highlights.highestRemaining.remainingPurse.toLocaleString()}
            </div>
          </div>

          <div className="bg-[#061638]/95 border border-amber-500/35 rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Highest Total Spending</span>
            </span>
            <div className="text-xl font-black text-white mt-1 truncate">
              {highlights.highestSpending.name}
            </div>
            <div className="text-sm font-black text-[#F5C65A] tabular-nums">
              ₹{highlights.highestSpending.spentPurse.toLocaleString()} ({highlights.highestSpending.spendingPercent}%)
            </div>
          </div>

          <div className="bg-[#061638]/95 border border-[#126BFF]/45 rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Largest Squad Built</span>
            </span>
            <div className="text-xl font-black text-white mt-1 truncate">
              {highlights.largestSquad.name}
            </div>
            <div className="text-sm font-black text-sky-300 tabular-nums">
              {highlights.largestSquad.squadCount} / {highlights.largestSquad.maxSquadLimit} Players
            </div>
          </div>

          <div className="bg-[#061638]/95 border border-blue-500/30 rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#F5C65A]" />
              <span>League Capital Deployed</span>
            </span>
            <div className="text-xl font-black text-[#F5C65A] mt-1 tabular-nums">
              ₹{highlights.totalLeagueSpent.toLocaleString()}
            </div>
            <div className="text-[11px] font-bold text-emerald-400 tabular-nums">
              Remaining Pool: ₹{highlights.totalLeagueRemaining.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Search, Sort & Side-by-Side Comparison Board */}
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-blue-500/20">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-[9px] font-black uppercase tracking-wider text-sky-300">
                LEAGUE INTELLIGENCE • SHARED VIEW
              </span>
            </div>
            <h3 className="text-lg font-black text-white uppercase tracking-tight mt-1">
              Franchise Purse &amp; Budget Comparison
            </h3>
            <p className="text-xs text-slate-400">
              Authoritative real-time purse balances across all participating franchises. Click any franchise to inspect its public squad.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search franchise..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-2 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 w-full sm:w-44"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[#030d22] border border-blue-500/30 rounded-xl px-2.5 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort franchises"
                className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
              >
                <option value="REMAINING_DESC" className="bg-[#061638]">
                  Highest Remaining Purse
                </option>
                <option value="SPENT_DESC" className="bg-[#061638]">
                  Highest Total Spent
                </option>
                <option value="SQUAD_DESC" className="bg-[#061638]">
                  Largest Squad Size
                </option>
                <option value="NAME_ASC" className="bg-[#061638]">
                  Franchise Name (A–Z)
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Comparison Progress Cards */}
        <div className="space-y-3">
          {filteredAndSortedTeams.map((team) => {
            const isMine = team.id === myTeamId;
            return (
              <div
                key={team.id}
                onClick={() => onSelectTeam(team)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer group space-y-3 ${
                  isMine
                    ? 'bg-[#081f4d] border-emerald-400/50 shadow-lg shadow-emerald-950/30'
                    : 'bg-[#030d22]/90 border-blue-500/20 hover:border-[#126BFF]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <TeamShield
                      abbreviation={team.abbreviation}
                      color={team.color}
                      size="md"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-base text-white group-hover:text-sky-300 transition-colors">
                          {team.name}
                        </h4>
                        <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-[10px] font-black text-sky-300">
                          {team.abbreviation}
                        </span>
                        {isMine && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-black uppercase text-emerald-300">
                            MY FRANCHISE
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Initial Purse: ₹{team.initialPurse.toLocaleString()} •{' '}
                        <strong className="text-white">{team.squadCount}</strong> / {team.maxSquadLimit} Acquired ({team.remainingSlots} slots left)
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-5 text-left md:text-right items-center">
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Total Spent
                      </span>
                      <span className="text-sm font-black text-[#F5C65A] tabular-nums">
                        ₹{team.spentPurse.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Remaining Purse
                      </span>
                      <span className="text-sm font-black text-emerald-400 tabular-nums">
                        ₹{team.remainingPurse.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Spent %
                      </span>
                      <span className="text-sm font-black text-white tabular-nums">
                        {team.spendingPercent}%
                      </span>
                    </div>
                    <div className="hidden sm:flex justify-end">
                      <span className="px-3 py-1.5 rounded-xl bg-blue-600/20 group-hover:bg-[#126BFF] text-sky-300 group-hover:text-white border border-blue-500/30 text-[11px] font-bold flex items-center gap-1 transition-colors">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Squad</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2.5 w-full rounded-full bg-[#061638] overflow-hidden border border-blue-500/20 flex">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${team.spendingPercent}%`,
                      background: `linear-gradient(90deg, ${team.color || '#126BFF'}, #F5C65A)`
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
