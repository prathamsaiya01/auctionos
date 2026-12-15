'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { formatSeasonLabel } from '@auctionos/shared';
import { Trophy, Users, UserCheck, ArrowRight, Search, Globe, Radio, Clock, Layers } from 'lucide-react';

function renderSchedulePill(scheduleStatus?: string, lifecycleStage?: string) {
  const status = scheduleStatus || lifecycleStage || 'UPCOMING';
  if (status === 'LIVE NOW' || status === 'LIVE') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 text-[10px] font-black uppercase inline-flex items-center gap-1 shadow-sm shrink-0">
        <Radio className="w-3 h-3 animate-pulse" />
        LIVE NOW
      </span>
    );
  }
  if (status === 'STARTING SOON') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#452016] border border-[#8F5312]/40 text-[10px] font-black uppercase inline-flex items-center gap-1 shrink-0">
        <Clock className="w-3 h-3" />
        STARTING SOON
      </span>
    );
  }
  if (status === 'COMPLETED') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40 text-[10px] font-black uppercase shrink-0">
        COMPLETED
      </span>
    );
  }
  if (status === 'NOT YET SCHEDULED') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-[#F4D79D]/80 text-[#6E3B1F] border border-[#B77B28]/50 text-[10px] font-black uppercase shrink-0">
        NOT YET SCHEDULED
      </span>
    );
  }
  return (
    <span className="px-2.5 py-0.5 rounded-full bg-[#560D12] text-[#FFF7E6] border border-[#B77B28]/50 text-[10px] font-black uppercase shrink-0">
      {status}
    </span>
  );
}

export default function PublicLeaguesDirectoryPage() {
  const [statusGroup, setStatusGroup] = useState<'ALL' | 'LIVE' | 'UPCOMING' | 'COMPLETED'>('ALL');
  const [search, setSearch] = useState('');

  const { data: tournaments = [], isLoading } = useQuery({
    queryKey: ['public-tournaments-directory', statusGroup, search],
    queryFn: async () => {
      const q = new URLSearchParams();
      if (statusGroup !== 'ALL') q.set('statusGroup', statusGroup);
      if (search.trim()) q.set('search', search.trim());
      const res: any = await api.get(`/tournaments/public?${q.toString()}`);
      return res.data || [];
    }
  });

  return (
    <div className="min-h-screen royal-stage-bg text-[#FFF7E6]">
      <header className="border-b border-[#B77B28]/45 bg-[#3B090D]/95 backdrop-blur-xl sticky top-0 z-30 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <AuctionOSLogo variant="color" size="sm" />
            <span className="text-xs font-bold text-[#F0C56C] hidden sm:inline">Public Tournament Directory</span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link href="/" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/50 text-[#FFF7E6] text-[11px] sm:text-xs font-bold whitespace-nowrap">
              Featured
            </Link>
            <Link href="/owner/login" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-[#FFF7E6] text-[11px] sm:text-xs font-black whitespace-nowrap">
              Owner
            </Link>
            <Link href="/host/login" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#452016] border border-[#FFF7E6]/40 text-[11px] sm:text-xs font-black whitespace-nowrap">
              Host
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 overflow-x-hidden">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/50 text-xs font-black uppercase text-[#FFF7E6] mb-3 shadow">
              <Globe className="w-3.5 h-3.5 text-[#F0C56C]" /> Spectator Discovery Hub · No Login Required
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight font-display uppercase text-[#F0C56C]">
              Explore Live Auctions
            </h1>
            <p className="text-sm text-[#F4D79D] mt-1">
              Choose the tournament you want to experience.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#F0C56C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search tournament or season..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#2A0609] border border-[#B77B28]/60 text-xs text-[#FFF7E6] placeholder-[#E8C58E]/60 focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {(['ALL', 'LIVE', 'UPCOMING', 'COMPLETED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusGroup(tab)}
              className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-all ${
                statusGroup === tab
                  ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#452016] border border-[#FFF7E6]/50 shadow-md'
                  : 'bg-[#2A0609]/85 text-[#F4D79D] border border-[#B77B28]/45 hover:bg-[#560D12]'
              }`}
            >
              {tab === 'ALL' ? 'All Public Tournaments' : `${tab} Tournaments`}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="text-center py-16 text-sm text-[#F4D79D]">Loading public tournaments...</div>
        ) : tournaments.length === 0 ? (
          <div className="text-center py-16 rounded-3xl parchment-surface border-2 border-[#B77B28] text-sm text-[#6E3B1F]">
            No public tournaments match this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tournaments.map((t: any) => {
              const hasLiveChild = (t.childAuctions || []).some((c: any) => c.lifecycleStage === 'LIVE');
              const isLiveEvent = t.lifecycleStage === 'LIVE' || hasLiveChild;
              return (
                <Link
                  key={t.id}
                  href={`/leagues/${t.id}`}
                  className={`group rounded-3xl p-6 flex flex-col justify-between transition-all hover:-translate-y-1 parchment-card border-2 shadow-xl ${
                    isLiveEvent
                      ? 'border-[#D99A27] ring-2 ring-[#B51E22]/50'
                      : 'border-[#B77B28]/80 hover:border-[#8D1619]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-[#FFFDF7] border-2 border-[#B77B28]/70 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                          {t.logoUrl ? (
                            <img src={t.logoUrl} alt={t.name} className="w-full h-full object-cover" />
                          ) : (
                            <Trophy className="w-6 h-6 text-[#B51E22]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-black uppercase text-[#8D1619] block">
                            {t.sport} • {formatSeasonLabel(t.season)}
                            {t.categoryLabel ? ` • ${t.categoryLabel}` : ''}
                          </span>
                          <h2 className="text-lg font-black leading-snug line-clamp-2 text-[#452016] group-hover:text-[#8D1619] transition-colors font-display uppercase">
                            {t.name}
                          </h2>
                          {t.isEventSeries && Array.isArray(t.childAuctions) && t.childAuctions.length > 0 && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#075C4C]/12 text-[#075C4C] border border-[#075C4C]/35 text-[10px] font-black whitespace-nowrap shrink-0">
                              <Layers className="w-3 h-3" />
                              {t.childAuctions.length} Categories
                            </span>
                          )}
                        </div>
                      </div>
                      {renderSchedulePill(t.scheduleStatus, t.lifecycleStage)}
                    </div>

                    <p className="text-xs text-[#6E3B1F] line-clamp-2">
                      {t.description ||
                        (t.isEventSeries
                          ? 'Three categories. One championship. One unforgettable auction.'
                          : 'Explore franchise budgets, squads, player directory, and official SOLD results.')}
                    </p>

                    {t.isEventSeries && Array.isArray(t.childAuctions) && t.childAuctions.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {t.childAuctions.map((child: any) => (
                          <div
                            key={child.id}
                            className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                              child.lifecycleStage === 'LIVE'
                                ? 'bg-[#B51E22]/10 border-[#B51E22]/45'
                                : 'bg-[#FFFDF7] border-[#B77B28]/45'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-black text-[#452016] block truncate">
                                {child.categoryLabel || child.name}
                              </span>
                              <span className="text-[10px] text-[#6E3B1F] font-medium">
                                {child._count?.players ?? 0} players • {child._count?.teams ?? 0} teams
                              </span>
                            </div>
                            {renderSchedulePill(child.scheduleStatus, child.lifecycleStage)}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/45 text-xs text-[#452016] shadow-inner">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#B51E22]" />
                        <span><strong>{t._count?.teams || 0}</strong> Franchises</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#075C4C]" />
                        <span><strong>{t._count?.players || 0}</strong> Players</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-[#B77B28]/35 flex items-center justify-between text-xs font-black text-[#8D1619]">
                    <span>View Event</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
