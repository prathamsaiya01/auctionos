'use client';

import React from 'react';
import { Wallet, TrendingUp, Users } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicBudgetComparisonProps {
  teams: any[];
  onSelectTeam: (team: any) => void;
}

export function PublicBudgetComparison({ teams, onSelectTeam }: PublicBudgetComparisonProps) {
  const totalLeagueInitial = teams.reduce((sum, t) => sum + Number(t.initialPurse || 0), 0);
  const totalLeagueRemaining = teams.reduce((sum, t) => sum + Number(t.remainingPurse || 0), 0);
  const totalLeagueSpent = totalLeagueInitial - totalLeagueRemaining;
  const leagueSpentPct =
    totalLeagueInitial > 0 ? Math.round((totalLeagueSpent / totalLeagueInitial) * 100) : 0;

  return (
    <section
      id="budgets"
      className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15"
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#F5C65A] mb-1">
              <Wallet className="w-3.5 h-3.5" />
              <span>Authoritative Purse Ledger</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
              Purse &amp; Budget Comparison
            </h2>
            <p className="text-xs sm:text-sm text-[#AFC4E4]">
              Compare franchise spending power, remaining budgets, and squad acquisition progress in real time.
            </p>
          </div>

          <div className="flex items-center gap-3 bg-[#0B2144]/80 px-4 py-2.5 rounded-2xl border border-blue-500/20">
            <div>
              <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                League Spend
              </span>
              <span className="text-sm font-black text-[#F5C65A] tabular-nums">
                ₹{totalLeagueSpent.toLocaleString()} ({leagueSpentPct}%)
              </span>
            </div>
            <div className="w-px h-7 bg-blue-500/20" />
            <div>
              <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                Remaining Pool
              </span>
              <span className="text-sm font-black text-emerald-400 tabular-nums">
                ₹{totalLeagueRemaining.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Visual Comparison Bars Board */}
        <div className="bg-[#0B2144]/75 backdrop-blur-md rounded-3xl border border-blue-500/20 p-5 sm:p-7 shadow-xl space-y-5">
          {teams.map((team) => {
            const initialPurse = Number(team.initialPurse || 50000);
            const remainingPurse = Number(team.remainingPurse ?? initialPurse);
            const spentPurse =
              team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
            const spentPct =
              initialPurse > 0 ? Math.min(100, Math.round((spentPurse / initialPurse) * 100)) : 0;
            const remainingPct = Math.max(0, 100 - spentPct);
            const squadCount = team.squadCount ?? team.purchases?.length ?? 0;

            return (
              <div
                key={team.id}
                onClick={() => onSelectTeam(team)}
                className="p-4 rounded-2xl bg-[#06152F]/80 border border-blue-500/15 hover:border-[#1677FF]/60 transition-all cursor-pointer group space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <TeamShield
                      abbreviation={team.abbreviation}
                      color={team.color}
                      size="sm"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-sm sm:text-base text-white group-hover:text-[#1677FF] transition-colors">
                          {team.name}
                        </h4>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300">
                          {squadCount} / 15 Players
                        </span>
                      </div>
                      <span className="text-[11px] text-[#AFC4E4]">
                        Initial Purse: ₹{initialPurse.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 sm:gap-6 text-left sm:text-right">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                        Spent
                      </span>
                      <span className="text-xs sm:text-sm font-black text-[#F5C65A] tabular-nums">
                        ₹{spentPurse.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                        Remaining
                      </span>
                      <span className="text-xs sm:text-sm font-black text-emerald-400 tabular-nums">
                        ₹{remainingPurse.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                        Used %
                      </span>
                      <span className="text-xs sm:text-sm font-black text-white tabular-nums">
                        {spentPct}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Stacked Utilization Progress Bar */}
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-full bg-[#0B2144] overflow-hidden flex border border-blue-500/20">
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${spentPct}%`,
                        background: `linear-gradient(90deg, ${team.color || '#1677FF'}, #F5C65A)`
                      }}
                      title={`Spent: ₹${spentPurse.toLocaleString()} (${spentPct}%)`}
                    />
                    <div
                      className="h-full bg-emerald-500/20 transition-all duration-500"
                      style={{ width: `${remainingPct}%` }}
                      title={`Remaining: ₹${remainingPurse.toLocaleString()} (${remainingPct}%)`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-bold text-[#AFC4E4]/80">
                    <span className="flex items-center gap-1">
                      <TrendingUp className="w-3 h-3 text-[#F5C65A]" />
                      <span>{spentPct}% Budget Utilized</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3 text-emerald-400" />
                      <span>{15 - squadCount} Slots Open</span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
