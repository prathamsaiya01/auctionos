'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { EmptyState, SkeletonCard } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { PreAuctionPlayerManagementCard } from '@/components/players/PreAuctionPlayerManagementCard';
import { formatSeasonLabel } from '@auctionos/shared';
import {
  Trophy,
  Users,
  UserCheck,
  Plus,
  ArrowRight,
  Gavel,
  ShieldAlert,
  Tv,
  Sparkles,
  Copy,
  Archive,
  RotateCcw,
  Settings,
  Clock,
  Layers,
  Globe,
  Lock,
  Play,
  AlertCircle
} from 'lucide-react';

const STAGE_TABS = [
  { key: 'ALL', label: 'My Tournaments' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'LIVE', label: 'Live' },
  { key: 'UPCOMING', label: 'Upcoming' },
  { key: 'DRAFT', label: 'Drafts' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'ARCHIVED', label: 'Archived' },
  { key: 'TEMPLATES', label: 'Templates' }
];

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [stageTab, setStageTab] = useState('ALL');
  const [dupTarget, setDupTarget] = useState<any>(null);
  const [dupName, setDupName] = useState('');
  const [dupAsTemplate, setDupAsTemplate] = useState(false);
  const [dupCopyTeams, setDupCopyTeams] = useState(false);
  const [dupCopyPlayers, setDupCopyPlayers] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: tournamentsData, isLoading, refetch } = useQuery({
    queryKey: ['tournaments', stageTab],
    queryFn: async () => {
      const qs =
        stageTab === 'TEMPLATES'
          ? '?templatesOnly=true'
          : stageTab !== 'ALL'
            ? `?stage=${stageTab}`
            : '';
      const res: any = await api.get(`/tournaments${qs}`);
      return res.data || [];
    }
  });

  const tournaments = tournamentsData || [];
  const operableTournaments = tournaments.filter((t: any) => !t.isEventSeries);
  const totalTeams = operableTournaments.reduce((acc: number, t: any) => acc + (t._count?.teams || 0), 0);
  const totalPlayers = operableTournaments.reduce((acc: number, t: any) => acc + (t._count?.players || 0), 0);
  const totalAuctions = operableTournaments.reduce((acc: number, t: any) => acc + (t._count?.auctions || 0), 0);

  const primaryOperable = operableTournaments.find((t: any) => t.auctions?.[0]?.id) || null;
  const primaryAuctionId: string | undefined = primaryOperable?.auctions?.[0]?.id;
  const isOwner = user?.role === 'TEAM_OWNER';
  const isAuctioneer = user?.role === 'AUCTIONEER';

  const handleDuplicateConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dupTarget) return;
    setBusyId(dupTarget.id);
    try {
      const res: any = await api.post(`/tournaments/${dupTarget.id}/duplicate`, {
        name: dupName.trim() || `${dupTarget.name} (Copy)`,
        isTemplate: dupAsTemplate,
        templateName: dupAsTemplate ? dupName.trim() || dupTarget.name : undefined,
        copyTeams: dupCopyTeams,
        copyPlayers: dupCopyPlayers,
        copyCustomFields: true
      });
      setDupTarget(null);
      await refetch();
      if (res.data?.id && !dupAsTemplate) {
        router.push(`/tournaments/${res.data.id}/setup`);
      }
    } catch (err: any) {
      alert(err.message || 'Unable to duplicate tournament.');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveOrRestore = async (t: any) => {
    const isArchived = t.lifecycleStage === 'ARCHIVED' || t.status === 'ARCHIVED';
    setBusyId(t.id);
    setActionError(null);
    try {
      await api.post(`/tournaments/${t.id}/lifecycle`, {
        targetStatus: isArchived ? 'UPCOMING' : 'ARCHIVED',
        reason: isArchived ? 'Restored from Host Dashboard' : 'Archived from Host Dashboard'
      });
      refetch();
    } catch (err: any) {
      setActionError(err.message || 'Lifecycle update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartLiveAuction = async (t: any) => {
    setBusyId(t.id);
    setActionError(null);
    try {
      const res: any = await api.post(`/tournaments/${t.id}/start-live`, {});
      const targetAuctionId = res?.data?.auctionId || t.auctions?.[0]?.id || primaryAuctionId;
      await refetch();
      if (targetAuctionId) {
        router.push(`/auctions/${targetAuctionId}/auctioneer`);
      } else {
        router.push(`/tournaments/${t.id}/setup`);
      }
    } catch (err: any) {
      setActionError(err?.message || `Unable to start live auction for "${t.name}".`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-admin-bg">
      <AdminSidebar tournamentId={tournaments[0]?.id} auctionId={primaryAuctionId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Multi-Tournament Control Dashboard"
          subtitle="Manage active, upcoming, draft, completed & archived sports auctions on one platform"
          actions={
            !isOwner ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/leagues" target="_blank">
                  <Button variant="outline" size="sm" icon={<Globe className="w-4 h-4" />}>
                    Public Directory
                  </Button>
                </Link>
                <Link href="/tournaments/new">
                  <Button variant="primary" size="sm" icon={<Plus className="w-4 h-4" />}>
                    Create Tournament
                  </Button>
                </Link>
              </div>
            ) : null
          }
        />

        <div className="p-4 sm:p-6 md:p-8 space-y-7 max-w-7xl mx-auto w-full min-w-0 overflow-x-hidden">
          {/* Role Adaptive Royal Command Banner */}
          <div className="relative rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4D0B10] to-[#3B090D] p-5 sm:p-7 text-[#FFF7E6] shadow-2xl overflow-hidden border-2 border-[#B77B28]">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(240,197,108,0.16),transparent_60%)] pointer-events-none" />
            <div className="relative z-10 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#075C4C] rounded-full text-xs font-black uppercase tracking-wider text-[#FFF7E6] border border-[#F0C56C]/50 mb-3 shadow">
                <Sparkles className="w-3.5 h-3.5 text-[#F0C56C]" />
                <span>AuctionOS Multi-Tournament Command Hub</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-black tracking-tight leading-tight font-display uppercase text-[#FFF7E6]">
                {isOwner
                  ? `Welcome, ${user?.fullName || 'Franchise Owner'}`
                  : isAuctioneer
                    ? `Welcome, ${user?.fullName || 'Lead Auctioneer'}`
                    : 'Multi-Tournament Operations Hub'}
              </h2>
              <p className="text-[#F4D79D] text-xs md:text-sm mt-1.5 leading-relaxed font-medium">
                Operate multiple independent leagues with isolated franchises, configurable categories, Universal Purse rules, Excel bulk imports, and live 4K sync.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-5">
                {!isOwner && (
                  <Link href="/tournaments/new">
                    <Button variant="gold" size="sm" className="font-black" icon={<Plus className="w-4 h-4" />}>
                      New Tournament Wizard
                    </Button>
                  </Link>
                )}
                {primaryAuctionId && (
                  <>
                    <Link href={`/auctions/${primaryAuctionId}/${isOwner ? 'owner' : 'auctioneer'}`}>
                      <Button variant="primary" size="sm" className="font-bold" icon={<Gavel className="w-4 h-4" />}>
                        {isOwner ? 'Launch Owner Arena' : 'Launch Lead Auctioneer'}
                      </Button>
                    </Link>
                    <Link href={`/display/${primaryAuctionId}`} target="_blank">
                      <Button variant="emerald" size="sm" icon={<Tv className="w-4 h-4" />}>
                        4K Spectator Display
                      </Button>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <MetricCard label="Visible Tournaments" value={tournaments.length} subtitle={`Filter: ${stageTab}`} icon={<Trophy className="w-5 h-5" />} colorTheme="violet" />
            <MetricCard label="Franchises" value={totalTeams} subtitle="Tournament-isolated rosters" icon={<Users className="w-5 h-5" />} colorTheme="blue" />
            <MetricCard label="Players" value={totalPlayers} subtitle="Configurable showcase stats" icon={<UserCheck className="w-5 h-5" />} colorTheme="emerald" />
            <MetricCard label="Live Rooms" value={totalAuctions} subtitle="Real-time Socket.IO engines" icon={<Gavel className="w-5 h-5" />} colorTheme="amber" />
          </div>

          {/* Pre-Auction Player Management Card (White Admin Landing Section) */}
          {!isOwner && <PreAuctionPlayerManagementCard />}

          {/* Stage Filter Strip */}
          {actionError && (
            <div className="p-4 rounded-2xl bg-[#B51E22]/10 border border-[#B51E22]/40 text-[#8D1619] text-xs font-bold flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#B51E22] shrink-0" />
                <span>{actionError}</span>
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-[#8D1619] hover:text-[#452016] underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B77B28]/35 pb-3">
            <div className="flex flex-wrap gap-1.5">
              {STAGE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStageTab(tab.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    stageTab === tab.key
                      ? 'bg-gradient-to-b from-[#650F13] to-[#3B090D] text-[#FFF7E6] border border-[#D99A27] shadow-xs'
                      : 'bg-[#FFFDF7] border border-[#D4A762]/70 text-[#6E3B1F] hover:bg-[#FFF7E6] hover:text-[#452016]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Badge variant="neutral" size="sm">
              {tournaments.length} matching
            </Badge>
          </div>

          {/* Tournaments Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : tournaments.length === 0 ? (
            <EmptyState
              icon={<Trophy className="w-8 h-8" />}
              title={`No Tournaments in ${stageTab}`}
              description="Create a brand new cricket tournament with our 6-step setup wizard, or switch lifecycle filters above."
              actionLabel={!isOwner ? 'Create Tournament' : undefined}
              onAction={!isOwner ? () => router.push('/tournaments/new') : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {tournaments.map((tournament: any) => {
                const isSeries = Boolean(tournament.isEventSeries);
                const childAuctions: any[] = tournament.childAuctions || [];
                const tAuctionId = !isSeries ? tournament.auctions?.[0]?.id || null : null;
                const displayTeamsCount = isSeries
                  ? childAuctions.reduce((acc, c) => acc + (c._count?.teams || 0), 0)
                  : tournament._count?.teams || 0;
                const displayPlayersCount = isSeries
                  ? childAuctions.reduce((acc, c) => acc + (c._count?.players || 0), 0)
                  : tournament._count?.players || 0;
                const displayCategoriesCount = isSeries
                  ? childAuctions.length || tournament.categoriesCount || 3
                  : tournament.categoriesCount ?? 1;
                const stage = tournament.lifecycleStage || tournament.status;
                const progress = tournament.auctionProgress || { soldLots: 0, totalLots: 0, percent: 0 };
                return (
                  <div
                    key={tournament.id}
                    className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden"
                  >
                    <div className="p-6 space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/60 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                            {tournament.logoUrl ? (
                              <img src={tournament.logoUrl} alt={tournament.name} className="w-full h-full object-cover" />
                            ) : (
                              <Trophy className="w-5 h-5 text-[#B51E22]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] block">
                              {tournament.sport} • {formatSeasonLabel(tournament.season)}
                              {tournament.categoryLabel ? ` • ${tournament.categoryLabel}` : ''}
                            </span>
                            <h4 className="text-base font-black text-[#452016] leading-snug line-clamp-2 font-display uppercase">{tournament.name}</h4>
                            {tournament.isEventSeries && Array.isArray(tournament.childAuctions) && tournament.childAuctions.length > 0 && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#075C4C]/12 text-[#075C4C] border border-[#075C4C]/35 text-[10px] font-black">
                                Event Series • {tournament.childAuctions.length} Category Auctions
                              </span>
                            )}
                            {tournament.parentTournament?.name && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#D99A27]/20 text-[#6E3B1F] border border-[#B77B28]/50 text-[10px] font-bold">
                                Series: {tournament.parentTournament.name}
                              </span>
                            )}
                          </div>
                        </div>

                        <Badge variant={stage === 'LIVE' ? 'live' : stage === 'ARCHIVED' ? 'neutral' : 'success'} size="xs" dot>
                          {stage}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-[#6E3B1F] font-medium">
                        {tournament.isPublic ? (
                          <span className="inline-flex items-center gap-1 text-[#075C4C] font-bold">
                            <Globe className="w-3 h-3" /> Public
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#6E3B1F] font-bold">
                            <Lock className="w-3 h-3" /> Private
                          </span>
                        )}
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {new Date(tournament.updatedAt).toLocaleDateString()}
                        </span>
                      </div>

                      {/* Counts */}
                      <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/45 text-center text-xs shadow-inner">
                        <div>
                          <span className="text-[9px] font-bold uppercase text-[#8F5312] block">Franchises</span>
                          <span className="font-black text-[#452016]">{displayTeamsCount}</span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold uppercase text-[#8F5312] block">Players</span>
                          <span className="font-black text-[#452016]">{displayPlayersCount}</span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold uppercase text-[#8F5312] block">Categories</span>
                          <span className="font-black text-[#452016]">{displayCategoriesCount}</span>
                        </div>
                      </div>

                      {isSeries && childAuctions.length > 0 ? (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F] block">
                            Category Auctions
                          </span>
                          <div className="space-y-1">
                            {childAuctions.map((child: any) => (
                              <Link
                                key={child.id}
                                href={`/tournaments/${child.id}`}
                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFDF7] hover:bg-white border border-[#B77B28]/45 text-xs font-bold text-[#452016] transition-colors"
                              >
                                <span className="truncate">{child.categoryLabel || child.name}</span>
                                <span className="text-[11px] font-black text-[#8D1619] shrink-0">
                                  {child._count?.players ?? 0} Players →
                                </span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Auction Progress */}
                          <div>
                            <div className="flex justify-between text-[10px] font-bold text-[#6E3B1F] mb-1">
                              <span>Auction Progress</span>
                              <span>{progress.soldLots} / {progress.totalLots} Sold ({progress.percent}%)</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#EBD29D] overflow-hidden border border-[#B77B28]/40">
                              <div className="h-full bg-[#075C4C] rounded-full" style={{ width: `${progress.percent}%` }} />
                            </div>
                          </div>

                          {/* Start / Enter Live Auction Primary Host Action */}
                          {!isOwner && stage !== 'COMPLETED' && stage !== 'ARCHIVED' && (
                            <button
                              type="button"
                              disabled={busyId === tournament.id}
                              onClick={() => handleStartLiveAuction(tournament)}
                              className={`w-full py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60 ${
                                stage === 'LIVE'
                                  ? 'bg-[#075C4C] hover:bg-[#096E5B] text-[#FFF7E6] border border-[#F0C56C]/50'
                                  : 'bg-gradient-to-b from-[#C92328] to-[#8D1619] hover:brightness-110 text-[#FFF7E6] border border-[#F0C56C]/60'
                              }`}
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>
                                {busyId === tournament.id
                                  ? 'Starting Live Auction...'
                                  : stage === 'LIVE'
                                    ? 'Live Now · Open Console'
                                    : stage === 'PAUSED'
                                      ? 'Resume Live Auction'
                                      : 'Start Live Auction'}
                              </span>
                            </button>
                          )}

                          {/* Live Consoles Strip */}
                          {tAuctionId && (
                            <div className="grid grid-cols-3 gap-1.5">
                              <Link
                                href={`/auctions/${tAuctionId}/auctioneer`}
                                className="px-2 py-1.5 bg-[#B51E22]/10 hover:bg-[#B51E22]/20 text-[#8D1619] rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-[#B51E22]/30"
                              >
                                <Gavel className="w-3 h-3" />
                                <span>Host Desk</span>
                              </Link>
                              <Link
                                href={`/auctions/${tAuctionId}/owner`}
                                className="px-2 py-1.5 bg-[#075C4C]/10 hover:bg-[#075C4C]/20 text-[#075C4C] rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-[#075C4C]/30"
                              >
                                <ShieldAlert className="w-3 h-3" />
                                <span>Owner</span>
                              </Link>
                              <Link
                                href={`/display/${tAuctionId}`}
                                target="_blank"
                                className="px-2 py-1.5 bg-[#D99A27]/15 hover:bg-[#D99A27]/30 text-[#452016] rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-[#B77B28]/40"
                              >
                                <Tv className="w-3 h-3" />
                                <span>4K TV</span>
                              </Link>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Footer Management Strip */}
                    <div className="p-3.5 bg-[#F4D79D]/35 border-t border-[#B77B28]/40 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/tournaments/${tournament.id}`} className="text-xs font-black text-[#8D1619] hover:text-[#452016] flex items-center gap-1">
                          <span>Open Hub</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link href={`/tournaments/${tournament.id}/setup`} className="px-2 py-1 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-lg text-[10px] font-bold text-[#452016] hover:bg-[#FFF7E6] flex items-center gap-1">
                          <Settings className="w-3 h-3" /> Setup
                        </Link>
                        <Link href={`/tournaments/${tournament.id}/import`} className="px-2 py-1 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-lg text-[10px] font-bold text-[#452016] hover:bg-[#FFF7E6]">
                          Import
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setDupTarget(tournament);
                            setDupName(`${tournament.name} (Copy)`);
                            setDupAsTemplate(false);
                            setDupCopyTeams(false);
                            setDupCopyPlayers(false);
                          }}
                          className="px-2 py-1 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-lg text-[10px] font-bold text-[#452016] hover:bg-[#FFF7E6] flex items-center gap-1 cursor-pointer"
                          title="Duplicate configuration or save template"
                        >
                          <Copy className="w-3 h-3" /> Clone
                        </button>
                        {stage !== 'LIVE' && (
                          <button
                            type="button"
                            disabled={busyId === tournament.id}
                            onClick={() => handleArchiveOrRestore(tournament)}
                            className="px-2 py-1 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-lg text-[10px] font-bold text-[#452016] hover:bg-[#FFF7E6] flex items-center gap-1 cursor-pointer"
                          >
                            {stage === 'ARCHIVED' ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                            <span>{stage === 'ARCHIVED' ? 'Restore' : 'Archive'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Duplicate / Save Template Modal */}
      {dupTarget && (
        <Modal
          isOpen={true}
          onClose={() => setDupTarget(null)}
          title="Duplicate Tournament Configuration"
          subtitle="Copies rules, categories, purse defaults, bid increments, custom showcase fields & branding cleanly — never historical sales or owner credentials."
          maxWidth="md"
        >
          <form onSubmit={handleDuplicateConfirm} className="space-y-4">
            <Input label="New Tournament / Template Name" required value={dupName} onChange={(e) => setDupName(e.target.value)} />
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input type="checkbox" checked={dupAsTemplate} onChange={(e) => setDupAsTemplate(e.target.checked)} />
                <span>Save as Reusable Template (instead of active draft)</span>
              </label>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input type="checkbox" checked={dupCopyTeams} onChange={(e) => setDupCopyTeams(e.target.checked)} />
                <span>Copy Franchise Roster Definitions (fresh purse, zero owner credentials)</span>
              </label>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input type="checkbox" checked={dupCopyPlayers} onChange={(e) => setDupCopyPlayers(e.target.checked)} />
                <span>Copy Unsold Player Pool &amp; Custom Showcase Data</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <Button type="button" variant="outline" size="sm" onClick={() => setDupTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={busyId === dupTarget.id}>
                {dupAsTemplate ? 'Save Template' : 'Duplicate Configuration'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
