'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Layers,
  Search,
  ArrowUpDown,
  Star,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { formatPlayerNumber } from '@auctionos/shared';

export interface PoolPlayerItem {
  playerId: string;
  playerNumber?: number | null;
  lotId: string | null;
  lotNumber: number;
  fullName: string;
  displayName?: string | null;
  photoUrl?: string | null;
  role: string;
  playerCategory: string;
  basePrice: number;
  currentBid: number;
  city?: string | null;
  auctionStatus: 'ACTIVE' | 'SOLD' | 'UNSOLD' | 'AVAILABLE' | 'REMOVED';
  soldPrice?: number | null;
  winningTeam?: { id: string; name: string; abbreviation: string; color: string } | null;
}

interface CompletePlayerPoolSectionProps {
  players: PoolPlayerItem[];
  privateShortlists: any[];
  shortlistNotes: Record<string, string>;
  savingShortlistId: string | null;
  onChangeNote: (playerId: string, note: string) => void;
  onToggleShortlist: (playerId: string, isShortlisted: boolean) => void;
  onSaveNote: (playerId: string) => void;
}

type StatusView = 'REMAINING' | 'AVAILABLE' | 'ACTIVE' | 'UNSOLD' | 'SOLD' | 'ALL';
type SortOption = 'LOT_ASC' | 'NUMBER_ASC' | 'NAME_ASC' | 'PRICE_DESC' | 'PRICE_ASC';

const PAGE_SIZE = 12;

export function CompletePlayerPoolSection({
  players,
  privateShortlists,
  shortlistNotes,
  savingShortlistId,
  onChangeNote,
  onToggleShortlist,
  onSaveNote
}: CompletePlayerPoolSectionProps) {
  const [statusView, setStatusView] = useState<StatusView>('REMAINING');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('LOT_ASC');
  const [page, setPage] = useState(1);

  // Counts per bucket
  const counts = useMemo(() => {
    const active = players.filter((p) => p.auctionStatus === 'ACTIVE').length;
    const available = players.filter((p) => p.auctionStatus === 'AVAILABLE').length;
    const unsold = players.filter((p) => p.auctionStatus === 'UNSOLD').length;
    const sold = players.filter((p) => p.auctionStatus === 'SOLD').length;
    const remaining = active + available + unsold;
    return { active, available, unsold, sold, remaining, all: players.length };
  }, [players]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = players.filter((p) => {
      // Status view filtering (Remaining strictly excludes SOLD and REMOVED)
      if (
        statusView === 'REMAINING' &&
        p.auctionStatus !== 'AVAILABLE' &&
        p.auctionStatus !== 'ACTIVE' &&
        p.auctionStatus !== 'UNSOLD'
      ) {
        return false;
      }
      if (statusView === 'AVAILABLE' && p.auctionStatus !== 'AVAILABLE') return false;
      if (statusView === 'ACTIVE' && p.auctionStatus !== 'ACTIVE') return false;
      if (statusView === 'UNSOLD' && p.auctionStatus !== 'UNSOLD') return false;
      if (statusView === 'SOLD' && p.auctionStatus !== 'SOLD') return false;

      // Search
      if (q) {
        const numLabel = p.playerNumber ? formatPlayerNumber(p.playerNumber).toLowerCase() : '';
        const matches =
          p.fullName.toLowerCase().includes(q) ||
          p.role.toLowerCase().replace(/_/g, ' ').includes(q) ||
          p.playerCategory.toLowerCase().includes(q) ||
          (p.city || '').toLowerCase().includes(q) ||
          String(p.lotNumber).includes(q) ||
          numLabel.includes(q) ||
          (p.playerNumber ? String(p.playerNumber).includes(q.replace(/^#/, '')) : false) ||
          (p.winningTeam?.name || '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      // Category Filter (Legends, Men, Women, or specific category)
      const cat = (p.playerCategory || '').toLowerCase();
      if (categoryFilter === 'LEGENDS' && !cat.includes('legend') && !cat.includes('marquee')) {
        return false;
      }
      if (categoryFilter === 'MEN' && (!cat.includes('men') || cat.includes('women'))) {
        return false;
      }
      if (categoryFilter === 'WOMEN' && !cat.includes('women')) {
        return false;
      }

      // Role Filter
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'LOT_ASC') return a.lotNumber - b.lotNumber;
      if (sortBy === 'NUMBER_ASC') return (a.playerNumber || 999999) - (b.playerNumber || 999999);
      if (sortBy === 'NAME_ASC') return a.fullName.localeCompare(b.fullName);
      if (sortBy === 'PRICE_DESC') return b.basePrice - a.basePrice;
      return a.basePrice - b.basePrice;
    });
  }, [players, statusView, categoryFilter, roleFilter, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [statusView, categoryFilter, roleFilter, searchQuery, sortBy]);

  const paginatedPlayers = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredAndSorted.slice(start, start + PAGE_SIZE);
  }, [filteredAndSorted, page]);

  const resetFilters = () => {
    setStatusView('REMAINING');
    setCategoryFilter('ALL');
    setRoleFilter('ALL');
    setSearchQuery('');
    setSortBy('LOT_ASC');
  };

  return (
    <div className="space-y-4 animate-fade-in my-3">
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
        {/* Title & Search + Sort */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-blue-500/20">
          <div>
            <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-[9px] font-black uppercase tracking-wider text-sky-300">
              LEAGUE INTELLIGENCE • FULL TOURNAMENT POOL
            </span>
            <h3 className="font-black text-lg text-white uppercase flex items-center gap-2 mt-1">
              <Layers className="w-5 h-5 text-sky-400" />
              <span>
                COMPLETE PLAYER POOL ({filteredAndSorted.length} shown • {counts.remaining} remaining)
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Authoritative auction order across all categories. Sold players are separated from the remaining pool automatically.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search #001, player, lot..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-2 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 w-full sm:w-56"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[#030d22] border border-blue-500/30 rounded-xl px-2.5 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort players"
                className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
              >
                <option value="LOT_ASC" className="bg-[#061638]">
                  Auction Lot Order
                </option>
                <option value="NUMBER_ASC" className="bg-[#061638]">
                  Player Number (#001 →)
                </option>
                <option value="NAME_ASC" className="bg-[#061638]">
                  Name (A–Z)
                </option>
                <option value="PRICE_DESC" className="bg-[#061638]">
                  Base Price (High → Low)
                </option>
                <option value="PRICE_ASC" className="bg-[#061638]">
                  Base Price (Low → High)
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Status, Category & Role Filters */}
        <div className="bg-[#030d22]/85 p-3.5 rounded-2xl border border-blue-500/20 space-y-3">
          {/* Status View Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
              Pool Status:
            </span>
            {[
              { id: 'REMAINING', label: `Remaining Pool (${counts.remaining})` },
              { id: 'ACTIVE', label: `Active Now (${counts.active})` },
              { id: 'AVAILABLE', label: `Available (${counts.available})` },
              { id: 'UNSOLD', label: `Unsold (${counts.unsold})` },
              { id: 'SOLD', label: `Sold (${counts.sold})` },
              { id: 'ALL', label: `All (${counts.all})` }
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusView(st.id as StatusView)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  statusView === st.id
                    ? 'bg-[#126BFF] text-white shadow-sm'
                    : 'bg-[#061638] text-slate-300 hover:text-white border border-blue-500/20'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* Category & Role Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-500/15">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
                Category:
              </span>
              {[
                { id: 'ALL', label: 'All' },
                { id: 'LEGENDS', label: 'Legends' },
                { id: 'MEN', label: 'Men' },
                { id: 'WOMEN', label: 'Women' }
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'bg-[#F5C65A] text-[#06152F] font-black'
                      : 'bg-[#061638] text-slate-300 hover:text-white border border-blue-500/20'
                  }`}
                >
                  {cat.label}
                </button>
              ))}

              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-2 mr-1">
                Role:
              </span>
              {[
                { id: 'ALL', label: 'All Roles' },
                { id: 'BATSMAN', label: 'Batsmen' },
                { id: 'BOWLER', label: 'Bowlers' },
                { id: 'ALL_ROUNDER', label: 'All-rounders' },
                { id: 'WICKET_KEEPER', label: 'Wicketkeepers' }
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleFilter(r.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    roleFilter === r.id
                      ? 'bg-blue-500/35 text-white border border-sky-400'
                      : 'bg-[#061638] text-slate-300 hover:text-white border border-blue-500/20'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {(statusView !== 'REMAINING' ||
              categoryFilter !== 'ALL' ||
              roleFilter !== 'ALL' ||
              searchQuery) && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-bold text-rose-300 hover:text-white underline cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Player Cards Grid */}
        {paginatedPlayers.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {paginatedPlayers.map((p) => {
                const shortlisted = privateShortlists.find(
                  (s: any) => s.playerId === p.playerId
                );
                const isSold = p.auctionStatus === 'SOLD';
                const isActive = p.auctionStatus === 'ACTIVE';
                const isUnsold = p.auctionStatus === 'UNSOLD';

                return (
                  <div
                    key={p.lotId || p.playerId}
                    className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ${
                      isActive
                        ? 'bg-[#0b2355] border-red-400/70 shadow-lg shadow-red-950/30'
                        : isUnsold
                        ? 'bg-[#07193b]/80 border-rose-500/30'
                        : 'bg-[#07193b] border-blue-500/25 hover:border-sky-400/50'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Top Status Row */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {p.playerNumber && p.playerNumber > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                              {formatPlayerNumber(p.playerNumber)}
                            </span>
                          ) : null}
                          <span className="text-[10px] font-mono font-black text-sky-400">
                            LOT #{p.lotNumber}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-200 text-[9px] font-black uppercase">
                            {p.playerCategory || 'Regular'}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                            isActive
                              ? 'bg-red-500/25 text-red-200 border-red-400 animate-pulse'
                              : isSold
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : isUnsold
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {isActive ? 'ACTIVE / BIDDING' : p.auctionStatus}
                        </span>
                      </div>

                      {/* Player Identity */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#030d22] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-black text-white text-base">
                            {p.photoUrl ? (
                              <img
                                src={p.photoUrl}
                                alt={p.fullName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              p.fullName.charAt(0)
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-sm text-white uppercase truncate">
                              {p.fullName}
                            </h4>
                            <span className="text-[11px] font-bold text-slate-300 block truncate">
                              {String(p.role).replace(/_/g, ' ')}
                              {p.city ? ` • ${p.city}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[9px] uppercase font-bold text-slate-400 block">
                            {isSold ? 'Sold Price' : 'Base Price'}
                          </span>
                          <span
                            className={`text-sm font-black tabular-nums ${
                              isSold ? 'text-emerald-400' : 'text-[#F5C65A]'
                            }`}
                          >
                            ₹{Number(isSold ? p.soldPrice : p.basePrice).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {isSold && p.winningTeam && (
                        <div className="px-3 py-1.5 rounded-xl bg-[#030d22] border border-emerald-500/25 flex items-center justify-between text-xs">
                          <span className="text-[10px] font-bold text-slate-400 uppercase">
                            Winning Franchise
                          </span>
                          <span className="font-black text-white flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: p.winningTeam.color }}
                            />
                            <span>
                              {p.winningTeam.name} ({p.winningTeam.abbreviation})
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Private Franchise Watchlist Controls (strictly owner-isolated, hidden for SOLD) */}
                    {!isSold && (
                      <div className="pt-2.5 border-t border-blue-500/15 flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Private max bid / note..."
                          value={
                            shortlistNotes[p.playerId] !== undefined
                              ? shortlistNotes[p.playerId]
                              : shortlisted?.notes || ''
                          }
                          onChange={(e) => onChangeNote(p.playerId, e.target.value)}
                          className="flex-1 px-2.5 py-1 bg-[#030d22] border border-blue-500/20 rounded-lg text-[10px] text-white placeholder-slate-500 focus:outline-none"
                        />
                        {shortlisted ? (
                          <>
                            <button
                              type="button"
                              disabled={savingShortlistId === p.playerId}
                              onClick={() => onSaveNote(p.playerId)}
                              className="px-2 py-1 bg-blue-600/30 text-sky-200 rounded-lg text-[10px] font-bold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              disabled={savingShortlistId === p.playerId}
                              onClick={() => onToggleShortlist(p.playerId, true)}
                              className="p-1 text-amber-400 cursor-pointer"
                              title="Remove from private watchlist"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-400" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={savingShortlistId === p.playerId}
                            onClick={() => onToggleShortlist(p.playerId, false)}
                            className="px-2 py-1 bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Star className="w-3 h-3" />
                            <span>Target</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-blue-500/15 text-xs">
                <span className="text-slate-400 font-bold">
                  Page {page} of {totalPages} ({filteredAndSorted.length} players)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-xl bg-[#030d22] border border-blue-500/25 text-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-xl bg-[#030d22] border border-blue-500/25 text-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-12 text-center bg-[#030d22]/60 rounded-2xl border border-blue-500/15 space-y-2">
            <p className="text-sm font-bold text-white">No players match your active filters.</p>
            <p className="text-xs text-slate-400">
              Adjust status, category, role, or search filters to view other lots.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-1 px-4 py-2 bg-[#126BFF] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
