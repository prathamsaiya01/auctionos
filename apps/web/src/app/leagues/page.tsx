'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { Trophy, Users, UserCheck, ArrowRight, Search, Globe } from 'lucide-react';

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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-xs font-black uppercase text-blue-300 mb-3">
              <Globe className="w-3.5 h-3.5" /> No Login Required
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Public Sports Auction Directory</h1>
            <p className="text-sm text-slate-300 mt-1">
              Explore live, upcoming, and completed public cricket leagues running on AuctionOS.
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
            {tournaments.map((t: any) => (
              <Link
                key={t.id}
                href={`/leagues/${t.id}`}
                className="group rounded-3xl bg-[#071836] border border-blue-500/20 hover:border-amber-400/60 p-6 flex flex-col justify-between transition-all hover:-translate-y-1"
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
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black">
                            Event Series • {t.childAuctions.length} Auctions
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black uppercase">
                      {t.lifecycleStage || t.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 line-clamp-2">
                    {t.description || 'Explore franchise budgets, squads, player directory, and official SOLD results.'}
                  </p>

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
                  <span>Open Tournament Public Hub</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
