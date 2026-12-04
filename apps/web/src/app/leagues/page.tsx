'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { Trophy, Users, UserCheck, ArrowRight, Search, Globe, Radio, Clock, Layers } from 'lucide-react';

function renderSchedulePill(scheduleStatus?: string, lifecycleStage?: string) {
  const status = scheduleStatus || lifecycleStage || 'UPCOMING';
  if (status === 'LIVE NOW' || status === 'LIVE') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black uppercase inline-flex items-center gap-1 shadow-sm shadow-red-600/40 shrink-0">
        <Radio className="w-3 h-3 animate-pulse" />
        LIVE NOW
      </span>
    );
  }
  if (status === 'STARTING SOON') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase inline-flex items-center gap-1 shrink-0">
        <Clock className="w-3 h-3" />
        STARTING SOON
      </span>
    );
  }
  if (status === 'COMPLETED') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black uppercase shrink-0">
        COMPLETED
      </span>
    );
  }
  if (status === 'NOT YET SCHEDULED') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-slate-500/20 text-slate-300 border border-slate-400/25 text-[10px] font-black uppercase shrink-0">
        NOT YET SCHEDULED
      </span>
    );
  }
  return (
    <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/30 text-[10px] font-black uppercase shrink-0">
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
    <div className="min-h-screen bg-[#041024] text-white">
      <header className="border-b border-white/10 bg-[#041024]/90 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <AuctionOSLogo variant="color" size="sm" />
            <span className="text-xs font-bold text-blue-300 hidden sm:inline">Public Tournament Directory</span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link href="/" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] sm:text-xs font-bold whitespace-nowrap">
              Featured
            </Link>
            <Link href="/owner/login" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-[11px] sm:text-xs font-black whitespace-nowrap">
              Owner
            </Link>
            <Link href="/host/login" className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[11px] sm:text-xs font-black whitespace-nowrap">
              Host
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 overflow-x-hidden">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-xs font-black uppercase text-blue-300 mb-3">
              <Globe className="w-3.5 h-3.5" /> Spectator Discovery Hub · No Login Required
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Explore Live Auctions</h1>
            <p className="text-sm text-slate-300 mt-1">
              Choose the tournament you want to experience.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search tournament or season..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#071836] border border-white/15 text-xs text-white placeholder-slate-400"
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
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'bg-[#071836] text-slate-300 border border-white/10 hover:bg-white/10'
              }`}
            >
              {tab === 'ALL' ? 'All Public Tournaments' : `${tab} Tournaments`}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="text-center py-16 text-sm text-slate-400">Loading public tournaments...</div>
        ) : tournaments.length === 0 ? (
          <div className="text-center py-16 rounded-3xl bg-[#071836] border border-white/10 text-sm text-slate-400">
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
                  className={`group rounded-3xl p-6 flex flex-col justify-between transition-all hover:-translate-y-1 border ${
                    isLiveEvent
                      ? 'bg-gradient-to-br from-[#0e1d44] via-[#071836] to-[#08132d] border-red-400/50 hover:border-red-300 shadow-lg shadow-red-950/20'
                      : 'bg-[#071836] border-blue-500/20 hover:border-amber-400/60'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                          {t.logoUrl ? (
                            <img src={t.logoUrl} alt={t.name} className="w-full h-full object-cover" />
                          ) : (
                            <Trophy className="w-6 h-6 text-amber-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-black uppercase text-blue-300 block">
                            {t.sport} • Season {t.season}
                            {t.categoryLabel ? ` • ${t.categoryLabel}` : ''}
                          </span>
                          <h2 className="text-lg font-black leading-snug line-clamp-2 group-hover:text-amber-300 transition-colors">
                            {t.name}
                          </h2>
                          {t.isEventSeries && Array.isArray(t.childAuctions) && t.childAuctions.length > 0 && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black whitespace-nowrap shrink-0">
                              <Layers className="w-3 h-3" />
                              {t.childAuctions.length} Categories
                            </span>
                          )}
                        </div>
                      </div>
                      {renderSchedulePill(t.scheduleStatus, t.lifecycleStage)}
                    </div>

                    <p className="text-xs text-slate-300 line-clamp-2">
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
                                ? 'bg-red-950/35 border-red-400/40'
                                : 'bg-white/5 border-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-black text-white block truncate">
                                {child.categoryLabel || child.name}
                              </span>
                              <span className="text-[10px] text-slate-300 font-medium">
                                {child._count?.players ?? 0} players • {child._count?.teams ?? 0} teams
                              </span>
                            </div>
                            {renderSchedulePill(child.scheduleStatus, child.lifecycleStage)}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-white/5 text-xs">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-400" />
                        <span><strong>{t._count?.teams || 0}</strong> Franchises</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-emerald-400" />
                        <span><strong>{t._count?.players || 0}</strong> Players</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between text-xs font-black text-amber-300">
                    <span>{t.isEventSeries ? 'View Event' : 'View Event'}</span>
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
