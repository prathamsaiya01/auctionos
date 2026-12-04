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
  const totalTeams = tournaments.reduce((acc: number, t: any) => acc + (t._count?.teams || 0), 0);
  const totalPlayers = tournaments.reduce((acc: number, t: any) => acc + (t._count?.players || 0), 0);
  const totalAuctions = tournaments.reduce((acc: number, t: any) => acc + (t._count?.auctions || 0), 0);

  const primaryAuctionId = tournaments[0]?.auctions?.[0]?.id || '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';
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
      router.push(`/auctions/${targetAuctionId}/auctioneer`);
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
          {/* Role Adaptive Banner */}
          <div className="relative rounded-3xl bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 p-5 sm:p-7 text-white shadow-xl overflow-hidden border border-blue-900/40">
            <div className="relative z-10 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-500/15 backdrop-blur-md rounded-full text-xs font-black uppercase tracking-wider text-blue-300 border border-blue-400/20 mb-3">
                <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                <span>AuctionOS Multi-Tournament Command Hub</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-black tracking-tight leading-tight">
                {isOwner
                  ? `Welcome, ${user?.fullName || 'Franchise Owner'}`
                  : isAuctioneer
                    ? `Welcome, ${user?.fullName || 'Lead Auctioneer'}`
                    : 'Multi-Tournament Operations Hub'}
              </h2>
              <p className="text-blue-100/80 text-xs md:text-sm mt-1.5 leading-relaxed font-medium">
                Operate multiple independent leagues with isolated franchises, configurable categories, Universal Purse rules, Excel bulk imports, and live 4K sync.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-5">
                {!isOwner && (
                  <Link href="/tournaments/new">
                    <Button variant="primary" size="sm" className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black" icon={<Plus className="w-4 h-4" />}>
                      New Tournament Wizard
                    </Button>
                  </Link>
                )}
                <Link href={`/auctions/${primaryAuctionId}/${isOwner ? 'owner' : 'auctioneer'}`}>
                  <Button variant="primary" size="sm" className="bg-blue-600 hover:bg-blue-500 text-white font-bold" icon={<Gavel className="w-4 h-4" />}>
                    {isOwner ? 'Launch Owner Arena' : 'Launch Lead Auctioneer'}
                  </Button>
                </Link>
                <Link href={`/display/${primaryAuctionId}`} target="_blank">
                  <Button variant="outline" size="sm" className="bg-white/10 hover:bg-white/20 text-white border-white/20" icon={<Tv className="w-4 h-4" />}>
                    4K Spectator Display
                  </Button>
                </Link>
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

          {/* Stage Filter Strip */}
          {actionError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{actionError}</span>
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-rose-700 hover:text-rose-900 underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap gap-1.5">
              {STAGE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStageTab(tab.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    stageTab === tab.key
                      ? 'bg-[#0D234B] text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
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
                const tAuctionId = tournament.auctions?.[0]?.id || primaryAuctionId;
                const stage = tournament.lifecycleStage || tournament.status;
                const progress = tournament.auctionProgress || { soldLots: 0, totalLots: 0, percent: 0 };
                return (
                  <div
                    key={tournament.id}
                    className="bg-white rounded-3xl border border-admin-border/80 shadow-xs hover:shadow-premium transition-all duration-300 flex flex-col justify-between overflow-hidden"
                  >
                    <div className="p-6 space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                            {tournament.logoUrl ? (
                              <img src={tournament.logoUrl} alt={tournament.name} className="w-full h-full object-cover" />
                            ) : (
                              <Trophy className="w-5 h-5 text-brand-600" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-wider text-brand-600 block">
                              {tournament.sport} • Season {tournament.season}
                              {tournament.categoryLabel ? ` • ${tournament.categoryLabel}` : ''}
                            </span>
                            <h4 className="text-base font-black text-admin-text leading-snug line-clamp-2">{tournament.name}</h4>
                            {tournament.isEventSeries && Array.isArray(tournament.childAuctions) && tournament.childAuctions.length > 0 && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black">
                                Event Series • {tournament.childAuctions.length} Category Auctions
                              </span>
                            )}
                            {tournament.parentTournament?.name && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                Series: {tournament.parentTournament.name}
                              </span>
                            )}
                          </div>
                        </div>

                        <Badge variant={stage === 'LIVE' ? 'live' : stage === 'ARCHIVED' ? 'neutral' : 'success'} size="xs" dot>
                          {stage}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
                        {tournament.isPublic ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <Globe className="w-3 h-3" /> Public
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-600 font-bold">
                            <Lock className="w-3 h-3" /> Private
                          </span>
                        )}
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {new Date(tournament.updatedAt).toLocaleDateString()}
                        </span>
                      </div>

                      {/* Counts */}
                      <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center text-xs">
                        <div>
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">Franchises</span>
                          <span className="font-black text-slate-900">{tournament._count?.teams || 0}</span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">Players</span>
                          <span className="font-black text-slate-900">{tournament._count?.players || 0}</span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">Categories</span>
                          <span className="font-black text-slate-900">{tournament.categoriesCount ?? 3}</span>
                        </div>
                      </div>

                      {/* Auction Progress */}
                      <div>
                        <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                          <span>Auction Progress</span>
                          <span>{progress.soldLots} / {progress.totalLots} Sold ({progress.percent}%)</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${progress.percent}%` }} />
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
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-gradient-to-r from-[#D40026] to-[#FF183D] hover:from-red-700 hover:to-red-600 text-white'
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
                      <div className="grid grid-cols-3 gap-1.5">
                        <Link
                          href={`/auctions/${tAuctionId}/auctioneer`}
                          className="px-2 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-red-200/60"
                        >
                          <Gavel className="w-3 h-3" />
                          <span>Host Desk</span>
                        </Link>
                        <Link
                          href={`/auctions/${tAuctionId}/owner`}
                          className="px-2 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-blue-200/60"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          <span>Owner</span>
                        </Link>
                        <Link
                          href={`/display/${tAuctionId}`}
                          target="_blank"
                          className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-slate-200"
                        >
                          <Tv className="w-3 h-3" />
                          <span>4K TV</span>
                        </Link>
                      </div>
                    </div>

                    {/* Footer Management Strip */}
                    <div className="p-3.5 bg-gray-50/80 border-t border-admin-border flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/tournaments/${tournament.id}`} className="text-xs font-black text-brand-600 hover:text-brand-700 flex items-center gap-1">
                          <span>Open Hub</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link href={`/tournaments/${tournament.id}/setup`} className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1">
                          <Settings className="w-3 h-3" /> Setup
                        </Link>
                        <Link href={`/tournaments/${tournament.id}/import`} className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 hover:bg-slate-50">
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
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                          title="Duplicate configuration or save template"
                        >
                          <Copy className="w-3 h-3" /> Clone
                        </button>
                        {stage !== 'LIVE' && (
                          <button
                            type="button"
                            disabled={busyId === tournament.id}
                            onClick={() => handleArchiveOrRestore(tournament)}
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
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
