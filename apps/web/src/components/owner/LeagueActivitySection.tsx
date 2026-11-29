'use client';

import React, { useState, useMemo } from 'react';
import { History, Gavel, RotateCcw, XCircle, Clock } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import type { LeagueTeamPublic } from './LeagueFinancialsSection';

interface LeagueActivityItem {
  id: string;
  type: 'SOLD' | 'UNSOLD' | 'REVERSED';
  lotId: string | null;
  lotNumber: number | null;
  playerId: string | null;
  playerName: string;
  playerPhoto?: string | null;
  playerRole?: string | null;
  playerCategory?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  teamAbbr?: string | null;
  teamColor?: string | null;
  amount?: number | null;
  timestamp: string;
}

interface LeagueActivitySectionProps {
  activity: LeagueActivityItem[];
  teams: LeagueTeamPublic[];
  progress: {
    totalPool: number;
    soldCount: number;
    unsoldCount: number;
    availableCount: number;
    activeCount: number;
  };
}

export function LeagueActivitySection({
  activity,
  teams,
  progress
}: LeagueActivitySectionProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SOLD' | 'UNSOLD' | 'REVERSED'>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');

  // Deduplicate strictly by deterministic ID so reconnects never produce duplicates
  const filteredActivity = useMemo(() => {
    const seen = new Set<string>();
    const deduped: LeagueActivityItem[] = [];
    for (const item of activity) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);

      if (typeFilter !== 'ALL' && item.type !== typeFilter) continue;
      if (teamFilter !== 'ALL' && item.teamId !== teamFilter) continue;

      deduped.push(item);
    }
    return deduped;
  }, [activity, typeFilter, teamFilter]);

  const completionPct =
    progress.totalPool > 0
      ? Math.round(((progress.soldCount + progress.unsoldCount) / progress.totalPool) * 100)
      : 0;

  return (
    <div className="space-y-5 animate-fade-in my-3">
      {/* Auction Progress Bar */}
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-[9px] font-black uppercase tracking-wider text-sky-300">
              LEAGUE INTELLIGENCE • LIVE PROGRESS
            </span>
            <h3 className="text-base font-black text-white uppercase mt-1">
              Tournament Auction Progress ({completionPct}% Processed)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="text-emerald-400">{progress.soldCount} Sold</span>
            <span className="text-red-400">{progress.activeCount} Active</span>
            <span className="text-amber-300">{progress.availableCount} Remaining</span>
            <span className="text-rose-300">{progress.unsoldCount} Unsold</span>
          </div>
        </div>

        <div className="h-3 w-full rounded-full bg-[#030d22] overflow-hidden border border-blue-500/20 flex">
          <div
            className="h-full bg-emerald-500 transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.soldCount / progress.totalPool) * 100 : 0}%`
            }}
          />
          <div
            className="h-full bg-rose-500 transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.unsoldCount / progress.totalPool) * 100 : 0}%`
            }}
          />
          <div
            className="h-full bg-sky-500 animate-pulse transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.activeCount / progress.totalPool) * 100 : 0}%`
            }}
          />
        </div>
      </div>

      {/* Authoritative Activity & Purchase History Ledger */}
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-blue-500/20">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-sky-400" />
            <h3 className="font-black text-base text-white uppercase">
              Shared Auction Activity &amp; Purchase History ({filteredActivity.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'SOLD', 'UNSOLD', 'REVERSED'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  typeFilter === t
                    ? 'bg-[#126BFF] text-white'
                    : 'bg-[#030d22] text-slate-300 hover:text-white border border-blue-500/20'
                }`}
              >
                {t}
              </button>
            ))}

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="Filter activity by franchise"
              className="px-3 py-1.5 bg-[#030d22] border border-blue-500/25 rounded-xl text-[11px] font-bold text-white focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Franchises</option>
              {teams.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.name} ({tm.abbreviation})
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredActivity.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 bg-[#030d22]/60 rounded-2xl border border-blue-500/15">
            No matching auction transactions recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredActivity.map((item) => {
              const isSold = item.type === 'SOLD';
              const isUnsold = item.type === 'UNSOLD';

              return (
                <div
                  key={item.id}
                  className="p-3.5 bg-[#030d22]/90 rounded-2xl border border-blue-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#061638] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-black text-white text-sm">
                      {item.playerPhoto ? (
                        <img
                          src={item.playerPhoto}
                          alt={item.playerName}
                          className="w-full h-full object-cover"
                        />
                      ) : isSold ? (
                        <Gavel className="w-5 h-5 text-emerald-400" />
                      ) : isUnsold ? (
                        <XCircle className="w-5 h-5 text-rose-400" />
                      ) : (
                        <RotateCcw className="w-5 h-5 text-amber-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${
                            isSold
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : isUnsold
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {item.type}
                        </span>
                        {item.lotNumber && (
                          <span className="text-[10px] font-mono font-bold text-sky-400">
                            LOT #{item.lotNumber}
                          </span>
                        )}
                        <h4 className="font-black text-sm text-white truncate">
                          {item.playerName}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                        {item.playerRole && (
                          <span>{String(item.playerRole).replace(/_/g, ' ')}</span>
                        )}
                        {item.playerCategory && <span>• {item.playerCategory}</span>}
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>
                            {new Date(item.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit'
                            })}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    {item.teamName && (
                      <div className="flex items-center gap-2">
                        {item.teamAbbr && item.teamColor && isSold && (
                          <TeamShield
                            abbreviation={item.teamAbbr}
                            color={item.teamColor}
                            size="sm"
                          />
                        )}
                        <span className="text-xs font-bold text-white">{item.teamName}</span>
                      </div>
                    )}

                    {item.amount !== null && item.amount !== undefined && (
                      <span
                        className={`font-mono font-black text-sm tabular-nums ${
                          isSold ? 'text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        ₹{Number(item.amount).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
