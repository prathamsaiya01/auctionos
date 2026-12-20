'use client';

import React from 'react';
import { Wallet, TrendingUp, Users } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicBudgetComparisonProps {
  teams: any[];
  maxSquadLimit?: number | null;
  onSelectTeam: (team: any) => void;
}

export function PublicBudgetComparison({
  teams,
  maxSquadLimit,
  onSelectTeam
}: PublicBudgetComparisonProps) {
  const totalLeagueInitial = teams.reduce((sum, t) => sum + Number(t.initialPurse || 0), 0);
  const totalLeagueRemaining = teams.reduce((sum, t) => sum + Number(t.remainingPurse || 0), 0);
  const totalLeagueSpent = totalLeagueInitial - totalLeagueRemaining;
  const leagueSpentPct =
    totalLeagueInitial > 0 ? Math.round((totalLeagueSpent / totalLeagueInitial) * 100) : 0;

  return (
    <section
      id="budgets"
      className="relative z-10 py-10 px-4 sm:px-6 lg:px-8 border-t border-[#B77B28]/35"
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#F0C56C] mb-1">
              <Wallet className="w-3.5 h-3.5" />
              <span>Authoritative Purse Ledger</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#FFF7E6] tracking-tight uppercase font-display">
              Purse &amp; Budget Comparison
            </h2>
            <p className="text-xs sm:text-sm text-[#F4D79D]">
              Compare franchise spending power, remaining budgets, and squad acquisition progress in real time.
            </p>
          </div>

          <div className="flex items-center gap-3 parchment-surface px-4 py-2.5 rounded-2xl border-2 border-[#B77B28] shadow-md">
            <div>
              <span className="text-[10px] font-bold uppercase text-[#6E3B1F] block">
                League Spend
              </span>
              <span className="text-sm font-black text-[#8D1619] tabular-nums">
                ₹{totalLeagueSpent.toLocaleString()} ({leagueSpentPct}%)
              </span>
            </div>
            <div className="w-px h-7 bg-[#B77B28]/35" />
            <div>
              <span className="text-[10px] font-bold uppercase text-[#6E3B1F] block">
                Remaining Pool
              </span>
              <span className="text-sm font-black text-[#075C4C] tabular-nums">
                ₹{totalLeagueRemaining.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Visual Comparison Bars Board */}
        <div className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-5 sm:p-7 shadow-2xl space-y-4">
          {teams.map((team) => {
            const initialPurse = Number(team.initialPurse || 50000);
            const remainingPurse = Number(team.remainingPurse ?? initialPurse);
            const spentPurse =
              team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
            const spentPct =
              initialPurse > 0 ? Math.min(100, Math.round((spentPurse / initialPurse) * 100)) : 0;
            const remainingPct = Math.max(0, 100 - spentPct);
            const squadCount =
              team.squadCount ??
              (team.retainedPlayers?.length || 0) + (team.purchases?.length || 0);
            const retainedCount = team.retainedCount ?? team.retainedPlayers?.length ?? 0;
            const retainedSpent = team.retainedSpent ?? 0;
            const resolvedMaxSquad =
              team.maxSquadLimit ?? team.maxSquadSize ?? maxSquadLimit ?? null;
            const isLogoPending = !team.logoUrl || team.logoStatus === 'PENDING';

            return (
              <div
                key={team.id}
                onClick={() => onSelectTeam(team)}
                className="p-4 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/55 hover:border-[#8D1619] transition-all cursor-pointer group space-y-3 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <TeamShield
                      abbreviation={team.abbreviation}
                      name={team.name}
                      color={team.color}
                      logoUrl={team.logoUrl}
                      size="sm"
                      customSize={{ width: 32, height: 32 }}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-sm sm:text-base text-[#452016] group-hover:text-[#8D1619] transition-colors font-display uppercase">
                          {team.name}
                        </h4>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#075C4C]/12 text-[#075C4C] border border-[#075C4C]/30">
                          {resolvedMaxSquad ? `${squadCount} / ${resolvedMaxSquad}` : squadCount} Players
                        </span>
                        {isLogoPending && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-100 text-[#8F5312] border border-[#B77B28]/40">
                            Logo: Pending
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6E3B1F] block">
                        Initial Purse: ₹{initialPurse.toLocaleString()}
                        {team.ownerName ? ` • Owner: ${team.ownerName}` : ''}
                        {retainedCount > 0
                          ? ` • Retained: ${retainedCount} (₹${Number(retainedSpent).toLocaleString('en-IN')})`
                          : ''}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`grid ${
                      team.onHold !== undefined || team.maximumBid !== undefined
                        ? 'grid-cols-2 sm:grid-cols-5'
                        : 'grid-cols-3'
                    } gap-3 sm:gap-5 text-left sm:text-right`}
                  >
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#8F5312] block">
                        Spent
                      </span>
                      <span className="text-xs sm:text-sm font-black text-[#8D1619] tabular-nums">
                        ₹{spentPurse.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#8F5312] block">
                        Remaining
                      </span>
                      <span className="text-xs sm:text-sm font-black text-[#075C4C] tabular-nums">
                        ₹{remainingPurse.toLocaleString('en-IN')}
                      </span>
                    </div>
                    {team.onHold !== undefined && team.onHold !== null && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#8F5312] block">
                          Hold Bid
                        </span>
                        <span className="text-xs sm:text-sm font-black text-[#8F5312] tabular-nums">
                          ₹{Number(team.onHold).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                    {team.maximumBid !== undefined && team.maximumBid !== null && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#8F5312] block">
                          Max Bid
                        </span>
                        <span className="text-xs sm:text-sm font-black text-[#075C4C] tabular-nums">
                          {team.isSquadFull
                            ? '₹0 (Full)'
                            : `₹${Number(team.maximumBid).toLocaleString('en-IN')}`}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#8F5312] block">
                        Used %
                      </span>
                      <span className="text-xs sm:text-sm font-black text-[#452016] tabular-nums">
                        {spentPct}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Stacked Utilization Progress Bar */}
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-full bg-[#EBD29D] overflow-hidden flex border border-[#B77B28]/50">
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${spentPct}%`,
                        background: `linear-gradient(90deg, ${team.color || '#8D1619'}, #D99A27)`
                      }}
                      title={`Spent: ₹${spentPurse.toLocaleString()} (${spentPct}%)`}
                    />
                    <div
                      className="h-full bg-[#075C4C]/20 transition-all duration-500"
                      style={{ width: `${remainingPct}%` }}
                      title={`Remaining: ₹${remainingPurse.toLocaleString()} (${remainingPct}%)`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-bold text-[#6E3B1F]">
                    <span className="flex items-center gap-1">
                      <TrendingUp className="w-3 h-3 text-[#B77B28]" />
                      <span>{spentPct}% Budget Utilized</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3 text-[#075C4C]" />
                      <span>
                        {resolvedMaxSquad
                          ? `${Math.max(0, resolvedMaxSquad - squadCount)} Slots Open`
                          : `${squadCount} Acquired`}
                      </span>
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
