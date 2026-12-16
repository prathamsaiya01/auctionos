'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import {
  Search,
  Edit3,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ShieldAlert
} from 'lucide-react';
import { formatPlayerNumber } from '@auctionos/shared';

const CATEGORY_TABS = [
  { key: 'ALL', label: 'All Players' },
  { key: 'LEGENDS', label: 'Legends' },
  { key: 'MEN', label: 'Men' },
  { key: 'WOMEN', label: 'Women' }
] as const;

const PROFILE_FILTERS = [
  { key: 'ALL', label: 'All Profiles' },
  { key: 'READY_FOR_AUCTION', label: 'Complete Profiles' },
  { key: 'INCOMPLETE', label: 'Incomplete Profiles' },
  { key: 'MISSING_STATS', label: 'Missing Statistics' },
  { key: 'NOTES_PENDING', label: 'Additional Notes Pending' }
] as const;

export default function PreAuctionPlayerManagementPage() {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [poolStatusFilter, setPoolStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'SOLD' | 'UNSOLD' | 'MARQUEE'>('ALL');
  const [tournamentFilter, setTournamentFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!token && typeof window !== 'undefined' && !localStorage.getItem('auctionos_token')) {
      router.replace('/host/login?redirect=/players');
    }
  }, [token, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: summary } = useQuery({
    queryKey: ['players-admin-summary'],
    queryFn: async () => {
      const res: any = await api.get('/players/admin/summary');
      return res.data;
    }
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['players-admin-manage', categoryFilter, statusFilter, poolStatusFilter, tournamentFilter, debouncedSearch, page],
    queryFn: async () => {
      const qs = new URLSearchParams({
        category: categoryFilter,
        profileStatus: statusFilter,
        status: poolStatusFilter,
        page: String(page),
        limit: '25'
      });
      if (tournamentFilter) qs.set('tournamentId', tournamentFilter);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const res: any = await api.get(`/players/admin/manage?${qs.toString()}`);
      return res.data;
    }
  });

  const players: any[] = data?.players || [];
  const pagination = data?.pagination || { total: 0, page: 1, limit: 25, totalPages: 1 };
  const tournaments: any[] = data?.tournaments || summary?.tournaments || [];

  const isOwner = user?.role === 'TEAM_OWNER' || user?.role === 'TEAM_MANAGER';

  const renderCompletionBadge = (player: any) => {
    const st = player.profileCompletion?.status || player.profileStatus || 'NOT_STARTED';
    const missingStats = Boolean(player.profileCompletion?.missingStatsWarning);
    return (
      <div className="flex flex-col gap-1 items-start">
        {st === 'READY_FOR_AUCTION' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
            <CheckCircle2 className="w-3 h-3" />
            Ready for Auction
          </span>
        ) : st === 'INCOMPLETE' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
            <Clock className="w-3 h-3" />
            Incomplete ({player.profileCompletion?.percent ?? 0}%)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
            Not Started
          </span>
        )}
        {missingStats && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-700">
            <BarChart3 className="w-3 h-3" />
            Optional stats blank
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <AdminSidebar tournamentId={tournamentFilter || tournaments[0]?.id} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Player Management"
          subtitle="Pre-auction profile preparation across Legends, Men, and Women pools"
          breadcrumbs={[
            { label: 'Admin Dashboard', href: '/dashboard' },
            { label: 'Player Management' }
          ]}
          actions={
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-2xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Admin Home</span>
            </Link>
          }
        />

        <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full space-y-6">
          {isOwner || (error as any)?.status === 403 ? (
            <div className="rounded-2xl bg-white border border-rose-200 p-8 text-center space-y-2 shadow-xs">
              <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
              <h2 className="text-base font-black text-slate-900">Restricted to Tournament Hosts &amp; Admins</h2>
              <p className="text-xs text-slate-600">
                Franchise owners and spectators have read-only access during the auction and cannot edit player profiles.
              </p>
            </div>
          ) : (
            <>
              {/* Compact Metrics Header */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <span className="text-[11px] font-semibold text-slate-500 block">Total Players</span>
                  <span className="text-2xl font-black text-slate-900 tabular-nums">{summary?.totalPlayers ?? 0}</span>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <span className="text-[11px] font-semibold text-emerald-700 block">Complete Profiles</span>
                  <span className="text-2xl font-black text-emerald-700 tabular-nums">{summary?.completedProfiles ?? 0}</span>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <span className="text-[11px] font-semibold text-amber-700 block">Incomplete Profiles</span>
                  <span className="text-2xl font-black text-amber-700 tabular-nums">{summary?.incompleteProfiles ?? 0}</span>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <span className="text-[11px] font-semibold text-sky-700 block">Missing Statistics</span>
                  <span className="text-2xl font-black text-sky-700 tabular-nums">{summary?.missingStatistics ?? 0}</span>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <span className="text-[11px] font-semibold text-rose-700 block">Notes Pending</span>
                  <span className="text-2xl font-black text-rose-700 tabular-nums">{summary?.notesPending ?? 0}</span>
                </div>
              </div>

              {/* Filter & Search Toolbar */}
              <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_TABS.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setCategoryFilter(tab.key);
                          setPage(1);
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          categoryFilter === tab.key
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search player name or city..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:bg-white"
                      />
                    </div>

                    <select
                      value={poolStatusFilter}
                      onChange={(e) => {
                        setPoolStatusFilter(e.target.value as any);
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                    >
                      <option value="ALL">All Auction Statuses</option>
                      <option value="AVAILABLE">In Pool (Available)</option>
                      <option value="SOLD">Sold</option>
                      <option value="UNSOLD">Unsold</option>
                      <option value="MARQUEE">Marquee Pool</option>
                    </select>

                    <select
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                    >
                      {PROFILE_FILTERS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>

                    {tournaments.length > 1 && (
                      <select
                        value={tournamentFilter}
                        onChange={(e) => {
                          setTournamentFilter(e.target.value);
                          setPage(1);
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        <option value="">All Tournaments</option>
                        {tournaments.map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Player Listing Table */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
                {isLoading ? (
                  <div className="p-10 text-center text-xs font-semibold text-slate-500">
                    Loading registered player profiles...
                  </div>
                ) : players.length === 0 ? (
                  <div className="p-12 text-center space-y-2">
                    <Users className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-800">No players match your current filters</p>
                    <p className="text-xs text-slate-500">
                      Try clearing the search query or switching between Legends, Men, and Women filters.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-3 px-4">Photo</th>
                          <th className="py-3 px-4">Player Name</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Playing Role</th>
                          <th className="py-3 px-4">Base Price</th>
                          <th className="py-3 px-4">Profile Status</th>
                          <th className="py-3 px-4">Last Updated</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {players.map((player) => (
                          <tr key={player.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-4">
                              <ResponsivePlayerImage
                                imageId={player.id}
                                src={player.photoUrl}
                                alt={player.fullName}
                                fallbackText={player.fullName}
                                subtitle={`${player.playerCategory || 'Player'} • ${String(player.role || '').replace(/_/g, ' ')}`}
                                zoomable={true}
                                className="w-10 h-10 rounded-xl border border-slate-200 shrink-0"
                                objectFit="cover"
                                objectPosition="top"
                              />
                            </td>

                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                                <span>{player.fullName}</span>
                                {player.isMarquee && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[9px] font-black uppercase">
                                    Marquee
                                  </span>
                                )}
                                {!player.isActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold uppercase">
                                    Inactive
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {player.playerNumber > 0 ? `${formatPlayerNumber(player.playerNumber)} · ` : ''}
                                {player.city || 'City not set'}
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-bold">
                                {player.canonicalCategory}
                              </span>
                              <span className="block text-[10px] text-slate-500 mt-0.5 truncate max-w-[160px]">
                                {player.tournament?.name}
                              </span>
                            </td>

                            <td className="py-3 px-4 font-semibold text-slate-700">
                              {String(player.role || '').replace(/_/g, ' ')}
                            </td>

                            <td className="py-3 px-4 font-mono font-bold text-slate-900">
                              ₹{Number(player.basePrice || 0).toLocaleString('en-IN')}
                            </td>

                            <td className="py-3 px-4">{renderCompletionBadge(player)}</td>

                            <td className="py-3 px-4 text-[11px] text-slate-600">
                              <div>{new Date(player.updatedAt).toLocaleDateString()}</div>
                              {player.updatedByUser && (
                                <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                                  by {player.updatedByUser.fullName || player.updatedByUser.email}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-right">
                              <Link
                                href={`/players/${player.id}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pagination Footer */}
                {pagination.total > 0 && (
                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                    <span>
                      Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} players)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={pagination.page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Prev
                      </button>
                      <button
                        type="button"
                        disabled={pagination.page >= pagination.totalPages}
                        onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        Next <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
