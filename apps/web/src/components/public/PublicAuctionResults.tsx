'use client';

import React from 'react';
import { Trophy, BarChart3, Award, Eye } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicAuctionResultsProps {
  teams: any[];
  players: any[];
  onSelectTeam: (team: any) => void;
}

export function PublicAuctionResults({
  teams,
  players,
  onSelectTeam
}: PublicAuctionResultsProps) {
  const soldPlayers = players.filter((p) => p.auctionStatus === 'SOLD' || p.isSold);
  const unsoldPlayers = players.filter((p) => p.auctionStatus === 'UNSOLD');
  const availablePlayers = players.filter(
    (p) => p.auctionStatus === 'AVAILABLE' || p.auctionStatus === 'ACTIVE'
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
      className="relative z-10 py-12 px-4 sm:px-6 lg:px-8 border-t border-blue-500/15"
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-emerald-400 mb-1">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Live Standings &amp; Outcomes</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
            Auction Results &amp; Statistics
          </h2>
          <p className="text-xs sm:text-sm text-[#AFC4E4]">
            Official tournament auction summary, top acquisitions, and franchise squad standings.
          </p>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-[#0B2144]/80 p-4 rounded-2xl border border-blue-500/20">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Lot Completion
            </span>
            <span className="text-2xl font-black text-white tabular-nums mt-1 block">
              {soldPlayers.length}{' '}
              <span className="text-xs font-bold text-emerald-400">Sold</span>
              <span className="text-xs font-bold text-gray-500 mx-1.5">/</span>
              <span className="text-sm font-bold text-amber-300">{availablePlayers.length} Left</span>
            </span>
            {unsoldPlayers.length > 0 && (
              <span className="text-[10px] text-rose-300 font-bold block mt-1">
                {unsoldPlayers.length} Unsold
              </span>
            )}
          </div>

          <div className="bg-[#0B2144]/80 p-4 rounded-2xl border border-blue-500/20">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Total League Spend
            </span>
            <span className="text-2xl font-black text-[#F5C65A] tabular-nums mt-1 block">
              ₹{totalSpent.toLocaleString()}
            </span>
            <span className="text-[10px] text-[#AFC4E4] block mt-1">
              Across {teams.length} franchises
            </span>
          </div>

          <div className="col-span-2 bg-gradient-to-r from-[#0B2144] to-[#0E2854] p-4 rounded-2xl border border-[#F5C65A]/30 flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-[#F5C65A] flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                <span>Highest Acquisition</span>
              </span>
              {highestSigning ? (
                <>
                  <span className="text-lg sm:text-xl font-black text-white block mt-0.5">
                    {highestSigning.fullName}
                  </span>
                  <span className="text-xs text-[#AFC4E4]">
                    Acquired by{' '}
                    <strong className="text-white">
                      {highestSigning.soldToTeam?.name || 'Franchise'}
                    </strong>
                  </span>
                </>
              ) : (
                <span className="text-sm font-bold text-[#AFC4E4] block mt-1">
                  Awaiting first completed sale
                </span>
              )}
            </div>
            {highestSigning && (
              <div className="text-right shrink-0">
                <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">
                  ₹{Number(highestSigning.soldPrice || 0).toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Team-by-Team Summary Table */}
        <div className="bg-[#0B2144]/75 backdrop-blur-md rounded-3xl border border-blue-500/20 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-blue-500/20 bg-[#06152F]/70 text-[10px] font-black uppercase tracking-wider text-[#AFC4E4]">
                  <th className="py-3.5 px-4">Franchise</th>
                  <th className="py-3.5 px-4">Squad</th>
                  <th className="py-3.5 px-4">Total Spent</th>
                  <th className="py-3.5 px-4">Remaining Purse</th>
                  <th className="py-3.5 px-4">Top Signing</th>
                  <th className="py-3.5 px-4 text-right">Roster</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-500/10 text-xs">
                {teams.map((team) => {
                  const purchases: any[] = team.purchases || [];
                  const initialPurse = Number(team.initialPurse || 50000);
                  const remainingPurse = Number(team.remainingPurse ?? initialPurse);
                  const spentPurse =
                    team.spentPurse !== undefined
                      ? Number(team.spentPurse)
                      : initialPurse - remainingPurse;
                  const squadCount = team.squadCount ?? purchases.length;
                  const topPurchase = purchases.reduce<any | null>((best, p) => {
                    if (!best || Number(p.purchasePrice) > Number(best.purchasePrice)) return p;
                    return best;
                  }, null);

                  return (
                    <tr
                      key={team.id}
                      className="hover:bg-blue-500/5 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <TeamShield
                            abbreviation={team.abbreviation}
                            color={team.color}
                            size="sm"
                          />
                          <div>
                            <span className="font-black text-white block">{team.name}</span>
                            <span className="text-[10px] text-[#AFC4E4] uppercase">
                              {team.abbreviation}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-black text-[#F5C65A] tabular-nums">
                        {squadCount} / 15
                      </td>
                      <td className="py-3.5 px-4 font-bold text-white tabular-nums">
                        ₹{spentPurse.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-black text-emerald-400 tabular-nums">
                        ₹{remainingPurse.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        {topPurchase ? (
                          <div>
                            <span className="font-bold text-white block">
                              {topPurchase.player?.fullName}
                            </span>
                            <span className="text-[10px] text-emerald-400 font-mono">
                              ₹{Number(topPurchase.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-500">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => onSelectTeam(team)}
                          className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 hover:text-white border border-blue-500/25 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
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
