'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, SkeletonCard } from '@/components/ui/EmptyState';
import { PreAuctionPlayerManagementCard } from '@/components/players/PreAuctionPlayerManagementCard';
import { formatSeasonLabel } from '@auctionos/shared';
import { HOST_DISPLAY_NAME } from '@/lib/hostIdentity';
import {
  Gavel,
  Play,
  Radio,
  Users,
  UserCheck,
  Calendar,
  ArrowRight,
  Search,
  Trophy,
  AlertCircle,
  Layers,
  CheckCircle2,
  PauseCircle,
  Settings,
  LayoutDashboard
} from 'lucide-react';

interface AuctioneerHubItem {
  tournamentId: string;
  name: string;
  categoryLabel?: string | null;
  parentTournamentId?: string | null;
  parentTournamentName?: string | null;
  sport: string;
  season: string;
  logoUrl?: string | null;
  scheduledAt?: string | null;
  tournamentStatus: string;
  lifecycleStage: 'DRAFT' | 'UPCOMING' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
  auctionId: string | null;
  auctionName: string;
  auctionStatus: string;
  isPaused: boolean;
  playersCount: number;
  teamsCount: number;
  canStart: boolean;
}

export default function AuctioneerSelectionDashboardPage() {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'LIVE' | 'READY' | 'COMPLETED'>('ALL');
  const [startingId, setStartingId] = useState<string | null>(null);
  const [startError, setStartError] = useState<{ tournamentId: string; message: string } | null>(null);

  useEffect(() => {
    if (!token && typeof window !== 'undefined' && !localStorage.getItem('auctionos_token')) {
      router.replace('/host/login?redirect=/auctioneer');
    }
  }, [token, router]);

  const { data: items = [], isLoading, refetch } = useQuery<AuctioneerHubItem[]>({
    queryKey: ['auctioneer-hub'],
    queryFn: async () => {
      const res: any = await api.get('/tournaments/auctioneer-hub');
      return res.data || [];
    }
  });

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'LIVE' && item.lifecycleStage !== 'LIVE' && item.lifecycleStage !== 'PAUSED') {
        return false;
      }
      if (filter === 'READY' && item.lifecycleStage !== 'UPCOMING' && item.lifecycleStage !== 'DRAFT') {
        return false;
      }
      if (filter === 'COMPLETED' && item.lifecycleStage !== 'COMPLETED') {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${item.parentTournamentName || ''} ${item.name} ${item.categoryLabel || ''} ${item.auctionName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filter, search]);

  // Group category auctions cleanly under their Main Event parent
  const groupedSections = useMemo(() => {
    const groups = new Map<string, { title: string; parentId: string | null; season: string; sport: string; items: AuctioneerHubItem[] }>();
    for (const item of filtered) {
      const groupKey = item.parentTournamentId || `single:${item.tournamentId}`;
      const existing = groups.get(groupKey);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(groupKey, {
          title: item.parentTournamentName || item.name,
          parentId: item.parentTournamentId || null,
          season: item.season,
          sport: item.sport,
          items: [item]
        });
      }
    }
    return Array.from(groups.values());
  }, [filtered]);

  const handleStartAuction = async (item: AuctioneerHubItem) => {
    setStartError(null);
    setStartingId(item.tournamentId);
    try {
      const res: any = await api.post(`/tournaments/${item.tournamentId}/start-live`, {});
      const targetAuctionId = res?.data?.auctionId || item.auctionId;
      if (!targetAuctionId) {
        throw new Error('Server did not confirm an active auction session ID.');
      }
      await refetch();
      router.push(`/auctions/${targetAuctionId}/auctioneer`);
    } catch (err: any) {
      setStartError({
        tournamentId: item.tournamentId,
        message: err?.message || `Unable to start ${item.auctionName}.`
      });
    } finally {
      setStartingId(null);
    }
  };

  const renderStatusBadge = (item: AuctioneerHubItem) => {
    const isCompleted = item.lifecycleStage === 'COMPLETED' || item.auctionStatus === 'COMPLETED';
    const isPaused = !isCompleted && (item.lifecycleStage === 'PAUSED' || item.isPaused);
    const isLive = !isCompleted && !isPaused && (item.lifecycleStage === 'LIVE' || item.auctionStatus === 'LIVE');
    if (isLive) {
      return (
        <Badge variant="live" size="xs" dot>
          LIVE
        </Badge>
      );
    }
    if (isPaused) {
      return (
        <Badge variant="warning" size="xs">
          PAUSED
        </Badge>
      );
    }
    if (isCompleted) {
      return (
        <Badge variant="success" size="xs">
          COMPLETED
        </Badge>
      );
    }
    if (item.canStart) {
      return (
        <Badge variant="info" size="xs">
          READY TO START
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" size="xs">
        {item.tournamentStatus.replace(/_/g, ' ')}
      </Badge>
    );
  };

  return (
    <div className="flex min-h-screen bg-admin-bg">
      <AdminSidebar />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Welcome to AuctionOS"
          subtitle="Select an auction to manage"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/dashboard">
                <Button variant="outline" size="sm" icon={<LayoutDashboard className="w-4 h-4" />}>
                  Host Operations
                </Button>
              </Link>
              {user?.role !== 'AUCTIONEER' && user?.role !== 'ASSISTANT_AUCTIONEER' && (
                <Link href="/tournaments/new">
                  <Button variant="primary" size="sm" icon={<Gavel className="w-4 h-4" />}>
                    New Event / Auction
                  </Button>
                </Link>
              )}
            </div>
          }
        />

        <div className="p-4 sm:p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full min-w-0 overflow-x-hidden">
          {/* Welcome Banner */}
          <div className="rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4D0B10] to-[#3B090D] text-[#FFF7E6] p-5 sm:p-7 shadow-2xl border-2 border-[#B77B28]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/50 text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider mb-2">
                  <Gavel className="w-3.5 h-3.5 text-[#F0C56C]" />
                  <span>Auctioneer Command Center</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight font-display uppercase text-[#FFF7E6]">
                  Welcome to AuctionOS, {HOST_DISPLAY_NAME}
                </h2>
                <p className="text-xs sm:text-sm text-[#F4D79D] mt-1">
                  Select an independent tournament or category auction below (Legends, Men&apos;s, Women&apos;s). Switching categories preserves each room&apos;s players, purses, chat, and reactions independently.
                </p>
              </div>

              <div className="relative w-full md:w-72 shrink-0">
                <Search className="w-4 h-4 text-[#F0C56C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search event or auction..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#2A0609]/85 border border-[#B77B28]/60 text-xs text-[#FFF7E6] placeholder-[#E8C58E]/60 focus:outline-none focus:ring-2 focus:ring-[#F0C56C] min-h-[44px]"
                />
              </div>
            </div>
          </div>

          {/* Pre-Auction Player Management Section */}
          <PreAuctionPlayerManagementCard />

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {([
                { key: 'ALL', label: `All Auctions (${items.length})` },
                { key: 'LIVE', label: 'Live & Paused' },
                { key: 'READY', label: 'Upcoming & Draft' },
                { key: 'COMPLETED', label: 'Completed' }
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all min-h-[40px] cursor-pointer ${
                    filter === tab.key
                      ? 'bg-gradient-to-b from-[#650F13] to-[#3B090D] text-[#FFF7E6] border border-[#D99A27] shadow-xs'
                      : 'bg-[#FFFDF7] border border-[#D4A762]/70 text-[#6E3B1F] hover:bg-[#FFF7E6] hover:text-[#452016]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {startError && (
            <div className="p-4 rounded-2xl bg-[#B51E22]/10 border border-[#B51E22]/40 text-[#8D1619] text-xs font-bold flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#B51E22] shrink-0" />
                <span>{startError.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setStartError(null)}
                className="underline font-black cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : groupedSections.length === 0 ? (
            <EmptyState
              icon={<Trophy className="w-8 h-8" />}
              title="No Auctions Assigned"
              description="No tournament or category auctions match your current filter."
              actionLabel="Back to Dashboard"
              onAction={() => router.push('/dashboard')}
            />
          ) : (
            <div className="space-y-8">
              {groupedSections.map((group) => (
                <section key={group.parentId || group.items[0].tournamentId} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#B77B28]/40">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#650F13] to-[#3B090D] border border-[#D99A27]/60 text-[#F0C56C] flex items-center justify-center shrink-0">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base sm:text-lg font-black text-[#452016] uppercase tracking-tight truncate font-display">
                          {group.title}
                        </h3>
                        <p className="text-[11px] font-semibold text-[#6E3B1F]">
                          {group.sport} • {formatSeasonLabel(group.season)} • {group.items.length} {group.items.length === 1 ? 'Auction Instance' : 'Independent Category Auctions'}
                        </p>
                      </div>
                    </div>

                    {group.parentId && (
                      <Link href={`/tournaments/${group.parentId}`}>
                        <Button variant="outline" size="xs" icon={<Settings className="w-3.5 h-3.5" />}>
                          Manage Main Event
                        </Button>
                      </Link>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {group.items.map((item) => {
                      const isCompleted = item.lifecycleStage === 'COMPLETED' || item.auctionStatus === 'COMPLETED';
                      const isPaused = !isCompleted && (item.lifecycleStage === 'PAUSED' || item.isPaused);
                      const isLive = !isCompleted && !isPaused && (item.lifecycleStage === 'LIVE' || item.auctionStatus === 'LIVE');
                      const displayTitle = item.categoryLabel || item.auctionName || item.name;
                      const cardError = startError?.tournamentId === item.tournamentId ? startError.message : null;

                      return (
                        <div
                          key={item.tournamentId}
                          className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 p-5 shadow-md hover:shadow-xl transition-all flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] block truncate">
                                  {item.parentTournamentName ? `${item.parentTournamentName}` : `${item.sport} • ${formatSeasonLabel(item.season)}`}
                                </span>
                                <h4 className="text-lg font-black text-[#452016] leading-snug break-words mt-0.5 font-display uppercase">
                                  {displayTitle}
                                </h4>
                              </div>
                              <div className="shrink-0">{renderStatusBadge(item)}</div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div className="p-2.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/45 flex items-center gap-2 shadow-inner">
                                <UserCheck className="w-4 h-4 text-[#075C4C] shrink-0" />
                                <div>
                                  <span className="text-[10px] font-bold text-[#8F5312] uppercase block">Players</span>
                                  <span className="font-black text-[#452016] tabular-nums">{item.playersCount}</span>
                                </div>
                              </div>
                              <div className="p-2.5 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/45 flex items-center gap-2 shadow-inner">
                                <Users className="w-4 h-4 text-[#B51E22] shrink-0" />
                                <div>
                                  <span className="text-[10px] font-bold text-[#8F5312] uppercase block">Franchises</span>
                                  <span className="font-black text-[#452016] tabular-nums">{item.teamsCount}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E3B1F]">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-[#8F5312]" />
                                {item.scheduledAt
                                  ? new Date(item.scheduledAt).toLocaleDateString()
                                  : 'Flexible Schedule'}
                              </span>
                              {!isCompleted && (
                                <span
                                  className={`font-bold inline-flex items-center gap-1 ${
                                    item.canStart ? 'text-[#075C4C]' : 'text-[#B51E22]'
                                  }`}
                                >
                                  {item.canStart ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Can Start
                                    </>
                                  ) : (
                                    <span>Needs ≥2 teams &amp; ≥1 player</span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          {cardError && (
                            <div className="p-2.5 rounded-xl bg-[#B51E22]/10 border border-[#B51E22]/40 text-[#8D1619] text-[11px] font-bold flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#B51E22]" />
                              <span>{cardError}</span>
                            </div>
                          )}

                          <div className="pt-3 border-t border-[#B77B28]/30 flex flex-wrap gap-2">
                            {isLive && item.auctionId ? (
                              <Link href={`/auctions/${item.auctionId}/auctioneer`} className="flex-1 min-w-[140px]">
                                <Button
                                  variant="danger"
                                  size="sm"
                                  className="w-full min-h-[42px]"
                                  icon={<Radio className="w-4 h-4 animate-pulse" />}
                                >
                                  Enter Live Auction
                                </Button>
                              </Link>
                            ) : isPaused ? (
                              <Button
                                variant="gold"
                                size="sm"
                                className="flex-1 min-w-[140px] min-h-[42px]"
                                loading={startingId === item.tournamentId}
                                onClick={() => handleStartAuction(item)}
                                icon={<PauseCircle className="w-4 h-4" />}
                              >
                                Resume Auction
                              </Button>
                            ) : isCompleted && item.auctionId ? (
                              <Link href={`/auctions/${item.auctionId}/auctioneer`} className="flex-1 min-w-[140px]">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="w-full min-h-[42px]"
                                  icon={<Trophy className="w-4 h-4 text-[#B77B28]" />}
                                >
                                  View Results
                                </Button>
                              </Link>
                            ) : (
                              <Button
                                variant="primary"
                                size="sm"
                                className="flex-1 min-w-[140px] min-h-[42px]"
                                disabled={!item.canStart}
                                loading={startingId === item.tournamentId}
                                onClick={() => handleStartAuction(item)}
                                icon={<Play className="w-4 h-4" />}
                              >
                                Start Live Auction
                              </Button>
                            )}

                            <Link href={`/tournaments/${item.tournamentId}`}>
                              <Button variant="outline" size="sm" className="min-h-[42px]" icon={<Layers className="w-3.5 h-3.5" />}>
                                Manage
                              </Button>
                            </Link>
                            <Link href={`/tournaments/${item.tournamentId}/players`}>
                              <Button variant="ghost" size="sm" className="min-h-[42px]" icon={<ArrowRight className="w-3.5 h-3.5" />}>
                                Players
                              </Button>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
