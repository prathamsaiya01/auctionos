'use client';

import React from 'react';
import { Trophy, BarChart3, Award, Eye } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicAuctionResultsProps {
  teams: any[];
  players: any[];
  maxSquadLimit?: number | null;
  onSelectTeam: (team: any) => void;
}

export function PublicAuctionResults({
  teams,
  players,
  maxSquadLimit,
  onSelectTeam
}: PublicAuctionResultsProps) {
  const retainedPlayers = players.filter((p) => p.auctionStatus === 'RETAINED' || p.isRetained);
  const soldPlayers = players.filter(
    (p) => (p.auctionStatus === 'SOLD' || p.isSold) && p.auctionStatus !== 'RETAINED' && !p.isRetained
  );
  const unsoldPlayers = players.filter((p) => p.auctionStatus === 'UNSOLD');
  const availablePlayers = players.filter(
    (p) =>
      (p.auctionStatus === 'AVAILABLE' || p.auctionStatus === 'ACTIVE') &&
      p.auctionStatus !== 'RETAINED' &&
      !p.isRetained
  );

  const totalSpent = teams.reduce((sum, t) => {
    const initial = Number(t.initialPurse || 0);
    const rem = Number(t.remainingPurse ?? initial);
    const spent = t.spentPurse !== undefined ? Number(t.spentPurse) : initial - rem;
    return sum + spent;
  }, 0);

  const highestSigning = soldPlayers.reduce<any | null>((best, current) => {
    const curPrice = Number(current.soldPrice || 0);
    const bestPrice = best ? Number(best.soldPrice || 0) : -1;
    return curPrice > bestPrice ? current : best;
  }, null);

  return (
    <section
      id="results"
      className="relative z-10 py-10 px-4 sm:px-6 lg:px-8 border-t border-[#B77B28]/35"
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#F0C56C] mb-1">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Live Standings &amp; Outcomes</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-[#FFF7E6] tracking-tight uppercase font-display">
            Auction Results &amp; Statistics
          </h2>
          <p className="text-xs sm:text-sm text-[#F4D79D]">
            Official tournament auction summary, top acquisitions, and franchise squad standings.
          </p>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-md">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F] block">
              Lot Completion
            </span>
            <span className="text-2xl font-black text-[#452016] tabular-nums mt-1 block">
              {soldPlayers.length}{' '}
              <span className="text-xs font-bold text-[#075C4C]">Sold</span>
              <span className="text-xs font-bold text-[#8F5312] mx-1.5">/</span>
              <span className="text-sm font-bold text-[#8D1619]">{availablePlayers.length} Left</span>
            </span>
            {unsoldPlayers.length > 0 && (
              <span className="text-[10px] text-[#8D1619] font-bold block mt-1">
                {unsoldPlayers.length} Unsold
              </span>
            )}
            {retainedPlayers.length > 0 && (
              <span className="text-[10px] text-[#8F5312] font-bold block mt-0.5">
                {retainedPlayers.length} Retained
              </span>
            )}
          </div>

          <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-md">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F] block">
              Total League Spend
            </span>
            <span className="text-2xl font-black text-[#8D1619] tabular-nums mt-1 block">
              ₹{totalSpent.toLocaleString()}
            </span>
            <span className="text-[10px] text-[#6E3B1F] block mt-1">
              Across {teams.length} franchises
            </span>
          </div>

          <div className="col-span-2 parchment-card p-4 rounded-2xl border-2 border-[#D99A27] flex items-center justify-between gap-3 shadow-md">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-[#D99A27]" />
                <span>Highest Acquisition</span>
              </span>
              {highestSigning ? (
                <>
                  <span className="text-lg sm:text-xl font-black text-[#452016] block mt-0.5 font-display uppercase">
                    {highestSigning.fullName}
                  </span>
                  <span className="text-xs text-[#6E3B1F]">
                    Acquired by{' '}
                    <strong className="text-[#452016]">
                      {highestSigning.soldToTeam?.name || 'Franchise'}
                    </strong>
                  </span>
                </>
              ) : (
                <span className="text-sm font-bold text-[#6E3B1F] block mt-1">
                  Awaiting first completed sale
                </span>
              )}
            </div>
            {highestSigning && (
              <div className="text-right shrink-0">
                <span className="text-xl sm:text-2xl font-black text-[#075C4C] tabular-nums">
                  ₹{Number(highestSigning.soldPrice || 0).toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Team-by-Team Summary Table */}
        <div className="parchment-surface rounded-3xl border-2 border-[#B77B28] overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#B77B28]/40 bg-[#560D12] text-[10px] font-black uppercase tracking-wider text-[#FFF7E6]">
                  <th className="py-3.5 px-4">Franchise</th>
                  <th className="py-3.5 px-4">Squad</th>
                  <th className="py-3.5 px-4">Total Spent</th>
                  <th className="py-3.5 px-4">Remaining Purse</th>
                  <th className="py-3.5 px-4">Top Signing</th>
                  <th className="py-3.5 px-4 text-right">Roster</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B77B28]/25 text-xs">
                {teams.map((team) => {
                  const purchases: any[] = team.purchases || [];
                  const initialPurse = Number(team.initialPurse || 50000);
                  const remainingPurse = Number(team.remainingPurse ?? initialPurse);
                  const spentPurse =
                    team.spentPurse !== undefined
                      ? Number(team.spentPurse)
                      : initialPurse - remainingPurse;
                  const squadCount = team.squadCount ?? purchases.length;
                  const resolvedMaxSquad =
                    team.maxSquadLimit ?? team.maxSquadSize ?? maxSquadLimit ?? null;
                  const topPurchase = purchases.reduce<any | null>((best, p) => {
                    if (!best || Number(p.purchasePrice) > Number(best.purchasePrice)) return p;
                    return best;
                  }, null);

                  return (
                    <tr
                      key={team.id}
                      className="hover:bg-[#FFFDF7] transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <TeamShield
                            abbreviation={team.abbreviation}
                            name={team.name}
                            color={team.color}
                            logoUrl={team.logoUrl}
                            size="sm"
                            customSize={{ width: 32, height: 32 }}
                          />
                          <div>
                            <span className="font-black text-[#452016] block">{team.name}</span>
                            <span className="text-[10px] text-[#6E3B1F] uppercase">
                              {team.abbreviation}
                              {team.ownerName ? ` • ${team.ownerName}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-black text-[#8D1619] tabular-nums">
                        {resolvedMaxSquad ? `${squadCount} / ${resolvedMaxSquad}` : squadCount}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#452016] tabular-nums">
                        ₹{spentPurse.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-black text-[#075C4C] tabular-nums">
                        ₹{remainingPurse.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        {topPurchase ? (
                          <div>
                            <span className="font-bold text-[#452016] block">
                              {topPurchase.player?.fullName}
                            </span>
                            <span className="text-[10px] text-[#075C4C] font-mono">
                              ₹{Number(topPurchase.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#8F5312]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => onSelectTeam(team)}
                          className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFF7E6] border border-[#F0C56C]/50 text-[11px] font-bold inline-flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Squad</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
