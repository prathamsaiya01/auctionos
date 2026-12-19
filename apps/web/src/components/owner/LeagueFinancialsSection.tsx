'use client';

import React, { useState, useMemo } from 'react';
import { Wallet, TrendingUp, Users, Search, ArrowUpDown, Trophy, Eye } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

export interface LeagueTeamPublic {
  id: string;
  name: string;
  abbreviation: string;
  ownerName?: string | null;
  logoUrl?: string | null;
  color: string;
  initialPurse: number;
  remainingPurse: number;
  spentPurse: number;
  spendingPercent: number;
  totalKitty?: number;
  amountSpent?: number;
  onHold?: number;
  maximumBid?: number;
  availableBalance?: number;
  minBasePrice?: number;
  isSquadFull?: boolean;
  squadCount: number;
  retainedCount?: number;
  retainedSpent?: number;
  auctionCount?: number;
  auctionSpent?: number;
  maxSquadLimit: number;
  minSquadLimit: number;
  remainingSlots: number;
  squadComposition: {
    batsmen: number;
    bowlers: number;
    allRounders: number;
    wicketKeepers: number;
  };
  retainedPlayers?: any[];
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
          <div className="parchment-surface border-2 border-[#075C4C] rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#075C4C] flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              <span>Highest Remaining Purse</span>
            </span>
            <div className="text-xl font-black text-[#452016] mt-1 truncate font-display uppercase">
              {highlights.highestRemaining.name}
            </div>
            <div className="text-sm font-black text-[#075C4C] tabular-nums">
              ₹{highlights.highestRemaining.remainingPurse.toLocaleString()}
            </div>
          </div>

          <div className="parchment-surface border-2 border-[#D99A27] rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Highest Total Spending</span>
            </span>
            <div className="text-xl font-black text-[#452016] mt-1 truncate font-display uppercase">
              {highlights.highestSpending.name}
            </div>
            <div className="text-sm font-black text-[#8D1619] tabular-nums">
              ₹{highlights.highestSpending.spentPurse.toLocaleString()} ({highlights.highestSpending.spendingPercent}%)
            </div>
          </div>

          <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#B51E22]" />
              <span>Largest Squad Built</span>
            </span>
            <div className="text-xl font-black text-[#452016] mt-1 truncate font-display uppercase">
              {highlights.largestSquad.name}
            </div>
            <div className="text-sm font-black text-[#075C4C] tabular-nums">
              {highlights.largestSquad.squadCount} / {highlights.largestSquad.maxSquadLimit} Players
            </div>
          </div>

          <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-4 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#D99A27]" />
              <span>League Capital Deployed</span>
            </span>
            <div className="text-xl font-black text-[#8D1619] mt-1 tabular-nums">
              ₹{highlights.totalLeagueSpent.toLocaleString()}
            </div>
            <div className="text-[11px] font-bold text-[#075C4C] tabular-nums">
              Remaining Pool: ₹{highlights.totalLeagueRemaining.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Search, Sort & Side-by-Side Comparison Board */}
      <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#B77B28]/35">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#560D12] border border-[#B77B28]/50 text-[9px] font-black uppercase tracking-wider text-[#F0C56C]">
                LEAGUE INTELLIGENCE • SHARED VIEW
              </span>
            </div>
            <h3 className="text-lg font-black text-[#452016] uppercase tracking-tight mt-1 font-display">
              Franchise Purse &amp; Budget Comparison
            </h3>
            <p className="text-xs text-[#6E3B1F]">
              Authoritative real-time purse balances across all participating franchises. Click any franchise to inspect its public squad.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8F5312] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search franchise..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs text-[#452016] placeholder-[#8F5312]/60 focus:outline-none focus:border-[#8D1619] w-full sm:w-44"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl px-2.5 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#8D1619] shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort franchises"
                className="bg-transparent text-xs font-bold text-[#452016] focus:outline-none cursor-pointer"
              >
                <option value="REMAINING_DESC">
                  Highest Remaining Purse
                </option>
                <option value="SPENT_DESC">
                  Highest Total Spent
                </option>
                <option value="SQUAD_DESC">
                  Largest Squad Size
                </option>
                <option value="NAME_ASC">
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
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer group space-y-3 bg-[#FFFDF7] ${
                  isMine
                    ? 'border-[#075C4C] shadow-lg'
                    : 'border-[#B77B28]/55 hover:border-[#8D1619]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <TeamShield
                      abbreviation={team.abbreviation}
                      name={team.name}
                      color={team.color}
                      logoUrl={team.logoUrl}
                      size="md"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-base text-[#452016] group-hover:text-[#8D1619] transition-colors font-display uppercase">
                          {team.name}
                        </h4>
                        <span className="px-2 py-0.5 rounded-md bg-[#F4D79D] text-[10px] font-black text-[#452016]">
                          {team.abbreviation}
                        </span>
                        {isMine && (
                          <span className="px-2 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/50 text-[9px] font-black uppercase">
                            MY FRANCHISE
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6E3B1F]">
                        Initial Purse: ₹{team.initialPurse.toLocaleString()} •{' '}
                        <strong className="text-[#452016]">{team.squadCount}</strong> / {team.maxSquadLimit} Acquired ({team.remainingSlots} slots left)
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 text-left md:text-right items-center">
                    <div>
                      <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                        Amount Spent
                      </span>
                      <span className="text-sm font-black text-[#8D1619] tabular-nums">
                        ₹{(team.amountSpent ?? team.spentPurse).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                        On Hold
                      </span>
                      <span className="text-sm font-black text-[#8F5312] tabular-nums">
                        ₹{(team.onHold ?? 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                        Available
                      </span>
                      <span className="text-sm font-black text-[#075C4C] tabular-nums">
                        ₹{(team.availableBalance ?? team.remainingPurse).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-[#6E3B1F] block">
                        Max Bid
                      </span>
                      <span className="text-sm font-black text-[#075C4C] tabular-nums">
                        ₹{(team.maximumBid ?? team.remainingPurse).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="hidden sm:flex justify-end">
                      <span className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 text-[11px] font-bold flex items-center gap-1 transition-all shadow-xs">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Squad</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2.5 w-full rounded-full bg-[#EBD29D] overflow-hidden border border-[#B77B28]/45 flex">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${team.spendingPercent}%`,
                      background: `linear-gradient(90deg, ${team.color || '#8D1619'}, #D99A27)`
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
