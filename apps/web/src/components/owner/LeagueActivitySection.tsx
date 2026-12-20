'use client';

import React, { useState, useMemo } from 'react';
import { History, Gavel, RotateCcw, XCircle, Clock } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import type { LeagueTeamPublic } from './LeagueFinancialsSection';

interface LeagueActivityItem {
  id: string;
  type: 'SOLD' | 'UNSOLD' | 'REVERSED' | 'MARQUEE_ALLOCATED';
  acquisitionType?: string;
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
  teamLogo?: string | null;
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
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SOLD' | 'UNSOLD' | 'REVERSED' | 'MARQUEE_ALLOCATED'>('ALL');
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
      <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="px-2 py-0.5 rounded-md bg-[#560D12] border border-[#B77B28]/50 text-[9px] font-black uppercase tracking-wider text-[#F0C56C]">
              LEAGUE INTELLIGENCE • LIVE PROGRESS
            </span>
            <h3 className="text-base font-black text-[#452016] uppercase mt-1 font-display">
              Tournament Auction Progress ({completionPct}% Processed)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="text-[#075C4C]">{progress.soldCount} Sold</span>
            <span className="text-[#B51E22]">{progress.activeCount} Active</span>
            <span className="text-[#8F5312]">{progress.availableCount} Remaining</span>
            <span className="text-[#6E3B1F]">{progress.unsoldCount} Unsold</span>
          </div>
        </div>

        <div className="h-3 w-full rounded-full bg-[#EBD29D] overflow-hidden border border-[#B77B28]/50 flex">
          <div
            className="h-full bg-[#075C4C] transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.soldCount / progress.totalPool) * 100 : 0}%`
            }}
          />
          <div
            className="h-full bg-[#B51E22] transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.unsoldCount / progress.totalPool) * 100 : 0}%`
            }}
          />
          <div
            className="h-full bg-[#D99A27] animate-pulse transition-all duration-500"
            style={{
              width: `${progress.totalPool > 0 ? (progress.activeCount / progress.totalPool) * 100 : 0}%`
            }}
          />
        </div>
      </div>

      {/* Authoritative Activity & Purchase History Ledger */}
      <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#B77B28]/35">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#B51E22]" />
            <h3 className="font-black text-base text-[#452016] uppercase font-display">
              Shared Auction Activity &amp; Purchase History ({filteredActivity.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'SOLD', 'MARQUEE_ALLOCATED', 'UNSOLD', 'REVERSED'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  typeFilter === t
                    ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                    : 'bg-[#FFFDF7] text-[#6E3B1F] hover:text-[#452016] border border-[#B77B28]/50'
                }`}
              >
                {t === 'MARQUEE_ALLOCATED' ? 'MARQUEE' : t}
              </button>
            ))}

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="Filter activity by franchise"
              className="px-3 py-1.5 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-[11px] font-bold text-[#452016] focus:outline-none cursor-pointer"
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
          <div className="py-12 text-center text-xs text-[#6E3B1F] bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/40">
            No matching auction transactions recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredActivity.map((item) => {
              const isSold = item.type === 'SOLD' || item.type === 'MARQUEE_ALLOCATED';
              const isMarquee = item.type === 'MARQUEE_ALLOCATED';
              const isUnsold = item.type === 'UNSOLD';

              return (
                <div
                  key={item.id}
                  className="p-3.5 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#3B090D] border border-[#B77B28]/60 overflow-hidden shrink-0 flex items-center justify-center font-black text-[#FFF7E6] text-sm">
                      {item.playerPhoto ? (
                        <ResponsivePlayerImage
                          imageId={item.playerId || item.id}
                          src={item.playerPhoto}
                          alt={item.playerName}
                          fallbackText={item.playerName}
                          className="h-full w-full"
                          objectFit="cover"
                        />
                      ) : isSold ? (
                        <Gavel className="w-5 h-5 text-emerald-300" />
                      ) : isUnsold ? (
                        <XCircle className="w-5 h-5 text-rose-300" />
                      ) : (
                        <RotateCcw className="w-5 h-5 text-[#F0C56C]" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${
                            isMarquee
                              ? 'bg-[#D99A27] text-[#3B090D]'
                              : isSold
                                ? 'bg-[#075C4C] text-[#FFF7E6]'
                                : isUnsold
                                  ? 'bg-[#B51E22] text-[#FFF7E6]'
                                  : 'bg-[#D99A27] text-[#452016]'
                          }`}
                        >
                          {isMarquee ? 'MARQUEE ALLOCATED' : item.type}
                        </span>
                        {item.lotNumber && (
                          <span className="text-[10px] font-mono font-bold text-[#8D1619]">
                            LOT #{item.lotNumber}
                          </span>
                        )}
                        <h4 className="font-black text-sm text-[#452016] truncate">
                          {item.playerName}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E3B1F] mt-0.5">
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
                            name={item.teamName || undefined}
                            color={item.teamColor}
                            logoUrl={
                              item.teamLogo ||
                              teams.find((tm) => tm.id === item.teamId)?.logoUrl ||
                              null
                            }
                            size="sm"
                          />
                        )}
                        <span className="text-xs font-bold text-[#452016]">{item.teamName}</span>
                      </div>
                    )}

                    {item.amount !== null && item.amount !== undefined && (
                      <span
                        className={`font-mono font-black text-sm tabular-nums ${
                          isSold ? 'text-[#075C4C]' : 'text-[#6E3B1F]'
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
