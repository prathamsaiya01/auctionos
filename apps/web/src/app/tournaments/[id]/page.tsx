'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { TeamShield } from '@/components/ui/TeamShield';
import { formatSeasonLabel } from '@auctionos/shared';
import {
  Users,
  UserCheck,
  Gavel,
  Tv,
  FileSpreadsheet,
  ArrowRight,
  MapPin,
  Wallet,
  Settings,
  ShieldCheck,
  History,
  Globe,
  Rocket,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  UserPlus,
  Copy,
  Shuffle,
  Lock,
  Unlock,
  Plus,
  Layers,
  Crown
} from 'lucide-react';

export default function TournamentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;

  const [showPurseModal, setShowPurseModal] = useState(false);
  const [purseModeAction, setPurseModeAction] = useState<'UNIVERSAL' | 'BULK'>('BULK');
  const [universalInput, setUniversalInput] = useState(50000);
  const [bulkDelta, setBulkDelta] = useState(500);
  const [bulkReason, setBulkReason] = useState('Host purse adjustment');
  const [bulkPreview, setBulkPreview] = useState<any>(null);
  const [purseBusy, setPurseBusy] = useState(false);
  const [purseError, setPurseError] = useState<string | null>(null);

  const [showMembersModal, setShowMembersModal] = useState(false);
  const [opEmail, setOpEmail] = useState('');
  const [opName, setOpName] = useState('');
  const [opPass, setOpPass] = useState('');
  const [opRole, setOpRole] = useState('OPERATOR');
  const [opBusy, setOpBusy] = useState(false);

  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showSequenceModal, setShowSequenceModal] = useState(false);
  const [sequenceBusy, setSequenceBusy] = useState(false);
  const [sequenceNotice, setSequenceNotice] = useState<string | null>(null);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [startingLive, setStartingLive] = useState(false);

  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatScheduledAt, setNewCatScheduledAt] = useState('');
  const [newCatSaving, setNewCatSaving] = useState(false);
  const [newCatError, setNewCatError] = useState('');

  const handleAddCategoryAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatLabel.trim()) {
      setNewCatError('Category label is required (e.g. Under-23 Auction).');
      return;
    }
    setNewCatSaving(true);
    setNewCatError('');
    try {
      await api.post(`/tournaments/${id}/category-auctions`, {
        categoryLabel: newCatLabel.trim(),
        scheduledAt: newCatScheduledAt ? new Date(newCatScheduledAt).toISOString() : undefined
      });
      setShowAddCatModal(false);
      setNewCatLabel('');
      setNewCatScheduledAt('');
      refetch();
    } catch (err: any) {
      setNewCatError(err?.response?.data?.message || err.message || 'Failed to add category auction');
    } finally {
      setNewCatSaving(false);
    }
  };

  const { data: tournament, isLoading, refetch } = useQuery({
    queryKey: ['tournament', id],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/${id}`);
      return res.data;
    },
    enabled: !!id
  });

  const { data: auditLogs = [], refetch: refetchLogs } = useQuery({
    queryKey: ['tournament-audit-logs', id],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/${id}/audit-logs`);
      return res.data || [];
    },
    enabled: !!id && showAuditModal
  });

  const auction = tournament?.auctions?.[0];
  const stage = tournament?.lifecycleStage || tournament?.status;

  const { data: sequencePreview, refetch: refetchSequence } = useQuery({
    queryKey: ['tournament-auction-sequence', auction?.id],
    queryFn: async () => {
      if (!auction?.id) return null;
      const res: any = await api.get(`/auctions/${auction.id}/sequence`);
      return res.data || null;
    },
    enabled: !!auction?.id && showSequenceModal
  });

  const handleRandomizeSequence = async (confirmAndLock = false) => {
    if (!auction?.id || sequenceBusy) return;
    setSequenceBusy(true);
    setSequenceNotice(null);
    try {
      const res: any = await api.post(`/auctions/${auction.id}/randomize-sequence`, { confirmAndLock });
      await refetchSequence();
      await refetch();
      setSequenceNotice(res?.message || 'Sequence randomized within each category.');
    } catch (err: any) {
      setSequenceNotice(err.message || 'Failed to randomize sequence.');
    } finally {
      setSequenceBusy(false);
    }
  };

  const handleLockSequence = async () => {
    if (!auction?.id || sequenceBusy) return;
    setSequenceBusy(true);
    setSequenceNotice(null);
    try {
      const res: any = await api.post(`/auctions/${auction.id}/lock-sequence`, {});
      await refetchSequence();
      await refetch();
      setSequenceNotice(res?.message || 'Auction sequence locked.');
    } catch (err: any) {
      setSequenceNotice(err.message || 'Failed to lock sequence.');
    } finally {
      setSequenceBusy(false);
    }
  };

  const handleLifecycle = async (targetStatus: string) => {
    setLifecycleError(null);
    try {
      await api.post(`/tournaments/${id}/lifecycle`, {
        targetStatus,
        reason: `Transition from Tournament Overview`
      });
      await refetch();
    } catch (err: any) {
      setLifecycleError(err.message || 'Transition blocked by lifecycle rules.');
    }
  };

  const handleStartLiveAuction = async () => {
    setLifecycleError(null);
    setStartingLive(true);
    try {
      const res: any = await api.post(`/tournaments/${id}/start-live`, {});
      const targetAuctionId = res?.data?.auctionId || auction?.id;
      await refetch();
      if (targetAuctionId) {
        router.push(`/auctions/${targetAuctionId}/auctioneer`);
      }
    } catch (err: any) {
      setLifecycleError(err.message || 'Unable to start live auction. Check setup prerequisites.');
    } finally {
      setStartingLive(false);
    }
  };

  const handlePreviewBulk = async () => {
    setPurseError(null);
    setPurseBusy(true);
    try {
      const res: any = await api.post(`/tournaments/${id}/purse/bulk-preview`, {
        adjustmentAmount: Number(bulkDelta),
        reason: bulkReason
      });
      setBulkPreview(res.data);
    } catch (err: any) {
      setPurseError(err.message || 'Unable to compute purse preview.');
    } finally {
      setPurseBusy(false);
    }
  };

  const handleApplyPurse = async () => {
    setPurseError(null);
    setPurseBusy(true);
    try {
      if (purseModeAction === 'UNIVERSAL') {
        await api.post(`/tournaments/${id}/purse/universal`, {
          initialPurse: Number(universalInput),
          reason: bulkReason || 'Universal purse update'
        });
      } else {
        await api.post(`/tournaments/${id}/purse/bulk-adjust`, {
          adjustmentAmount: Number(bulkDelta),
          reason: bulkReason || 'Bulk purse adjustment'
        });
      }
      setShowPurseModal(false);
      setBulkPreview(null);
      await refetch();
    } catch (err: any) {
      setPurseError(err.message || 'Purse adjustment failed.');
    } finally {
      setPurseBusy(false);
    }
  };

  const handleAddOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opEmail.trim()) return;
    setOpBusy(true);
    try {
      await api.post(`/tournaments/${id}/members`, {
        email: opEmail.trim(),
        fullName: opName.trim() || undefined,
        temporaryPassword: opPass || undefined,
        role: opRole
      });
      setOpEmail('');
      setOpName('');
      setOpPass('');
      await refetch();
    } catch (err: any) {
      alert(err.message || 'Error adding operator');
    } finally {
      setOpBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen bg-admin-bg">
        <AdminSidebar />
        <div className="flex-1 flex items-center justify-center text-xs font-bold text-admin-muted">
          Loading tournament command center...
        </div>
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="flex min-h-screen bg-admin-bg">
        <AdminSidebar />
        <div className="flex-1 p-8 text-sm font-bold text-red-500">Tournament not found or access denied.</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-admin-bg">
      <AdminSidebar tournamentId={tournament.id} auctionId={auction?.id} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title={tournament.name}
          breadcrumbs={[
            { label: 'Tournaments', href: '/dashboard' },
            { label: tournament.name }
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/tournaments/${tournament.id}/setup`}>
                <Button variant="outline" size="sm" icon={<Settings className="w-3.5 h-3.5" />}>
                  Setup Wizard
                </Button>
              </Link>
              <Link href={`/leagues/${tournament.id}`} target="_blank">
                <Button variant="outline" size="sm" icon={<Globe className="w-3.5 h-3.5" />}>
                  Public Page
                </Button>
              </Link>
              {auction && (
                <>
                  <Link href={`/auctions/${auction.id}/auctioneer`}>
                    <Button variant="primary" size="sm" icon={<Gavel className="w-3.5 h-3.5" />}>
                      Auctioneer Console
                    </Button>
                  </Link>
                  <Link href={`/display/${auction.id}`} target="_blank">
                    <Button variant="dark" size="sm" icon={<Tv className="w-3.5 h-3.5" />}>
                      4K Display
                    </Button>
                  </Link>
                </>
              )}
            </div>
          }
        />

        <div className="p-4 sm:p-6 md:p-8 space-y-7 max-w-7xl mx-auto w-full min-w-0 overflow-x-hidden">
          {/* Hero & Lifecycle Controls */}
          <div className="relative rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4D0B10] to-[#3B090D] p-5 sm:p-7 text-[#FFF7E6] shadow-2xl border-2 border-[#B77B28] overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  {tournament.parentTournament && (
                    <Link
                      href={`/tournaments/${tournament.parentTournament.id}`}
                      className="px-3 py-1 bg-[#D99A27]/25 hover:bg-[#D99A27]/35 rounded-full text-[10px] font-black uppercase tracking-wider text-[#F0C56C] border border-[#F0C56C]/45"
                    >
                      Event: {tournament.parentTournament.name}
                    </Link>
                  )}
                  {tournament.categoryLabel && (
                    <span className="px-3 py-1 bg-gradient-to-b from-[#F0C56C] to-[#D99A27] rounded-full text-[10px] font-black uppercase tracking-wider text-[#452016]">
                      {tournament.categoryLabel}
                    </span>
                  )}
                  <span className="px-3 py-1 bg-[#2A0609]/80 rounded-full text-[10px] font-black uppercase tracking-wider text-[#F4D79D] border border-[#B77B28]/50">
                    {tournament.sport} • {formatSeasonLabel(tournament.season)}
                  </span>
                  <Badge variant={stage === 'LIVE' ? 'live' : 'success'} size="xs" dot>
                    Lifecycle: {stage}
                  </Badge>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40 text-[10px] font-bold">
                    {tournament.isPublic ? 'PUBLIC' : 'PRIVATE'}
                  </span>
                </div>

                <h2 className="text-3xl font-black tracking-tight font-display uppercase text-[#FFF7E6]">{tournament.name}</h2>
                <p className="text-[#F4D79D] text-xs md:text-sm leading-relaxed">
                  {tournament.description || 'Tournament-isolated player auction workspace with configurable categories, Universal Purse rules, and Excel import.'}
                </p>

                <div className="flex flex-wrap gap-3 pt-1">
                  <div className="bg-[#2A0609]/70 px-4 py-2.5 rounded-2xl border border-[#B77B28]/55 flex items-center gap-2.5">
                    <Wallet className="w-4 h-4 text-[#F0C56C]" />
                    <div>
                      <span className="text-[9px] uppercase font-bold text-[#E8C58E] block">Universal Base Purse ({tournament.settings?.purseMode || 'UNIVERSAL'})</span>
                      <span className="text-base font-black text-[#FFF7E6] tabular-nums">
                        ₹{Number(tournament.settings?.initialPurse || 50000).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#2A0609]/70 px-4 py-2.5 rounded-2xl border border-[#B77B28]/55 flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#F0C56C]" />
                    <div>
                      <span className="text-[9px] uppercase font-bold text-[#E8C58E] block">Squad Limits</span>
                      <span className="text-base font-black text-[#FFF7E6]">
                        {tournament.settings?.minSquadLimit && tournament.settings?.maxSquadLimit
                          ? tournament.settings.minSquadLimit === tournament.settings.maxSquadLimit
                            ? `${tournament.settings.maxSquadLimit} Players`
                            : `${tournament.settings.minSquadLimit}–${tournament.settings.maxSquadLimit} Players`
                          : tournament.settings?.maxSquadLimit
                            ? `Up to ${tournament.settings.maxSquadLimit} Players`
                            : 'Configured per tournament'}
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#2A0609]/70 px-4 py-2.5 rounded-2xl border border-[#B77B28]/55 flex items-center gap-2.5">
                    <MapPin className="w-4 h-4 text-emerald-300" />
                    <div>
                      <span className="text-[9px] uppercase font-bold text-[#E8C58E] block">Venue</span>
                      <span className="text-base font-black text-[#FFF7E6]">{tournament.location || 'Central Arena'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lifecycle Transitions Box */}
              <div className="bg-[#2A0609]/75 border border-[#B77B28]/60 rounded-2xl p-4 space-y-3 min-w-[260px]">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#F0C56C] block">
                  Tournament Lifecycle Actions
                </span>
                <div className="flex flex-wrap gap-2">
                  {stage === 'DRAFT' && (
                    <Button
                      size="sm"
                      variant="emerald"
                      onClick={() => handleLifecycle('UPCOMING')}
                      icon={<Rocket className="w-3.5 h-3.5" />}
                    >
                      Publish (UPCOMING)
                    </Button>
                  )}
                  {(stage === 'DRAFT' || stage === 'UPCOMING' || stage === 'PAUSED' || stage === 'LIVE') && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={startingLive}
                      onClick={handleStartLiveAuction}
                      icon={<PlayCircle className="w-3.5 h-3.5" />}
                    >
                      {stage === 'LIVE'
                        ? 'Enter Live Console'
                        : stage === 'PAUSED'
                          ? 'Resume Live Auction'
                          : 'Start Live Auction'}
                    </Button>
                  )}
                  {lifecycleError && (
                    <p className="text-[11px] font-bold text-[#FFF7E6] bg-[#B51E22]/30 border border-[#B51E22]/60 rounded-xl px-2.5 py-1.5 w-full">
                      {lifecycleError}
                    </p>
                  )}
                  {stage === 'LIVE' && (
                    <Button
                      size="sm"
                      variant="gold"
                      onClick={() => handleLifecycle('PAUSED')}
                      icon={<PauseCircle className="w-3.5 h-3.5" />}
                    >
                      Pause
                    </Button>
                  )}
                  {(stage === 'LIVE' || stage === 'PAUSED' || stage === 'UPCOMING') && (
                    <Button
                      size="sm"
                      variant="emerald"
                      onClick={() => handleLifecycle('COMPLETED')}
                      icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                    >
                      Complete
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#B77B28]/35">
                  <Button
                    size="xs"
                    variant="gold"
                    onClick={() => {
                      setUniversalInput(Number(tournament.settings?.initialPurse || 50000));
                      setShowPurseModal(true);
                    }}
                    icon={<Wallet className="w-3 h-3" />}
                  >
                    Purse Adjustments
                  </Button>
                  <Button
                    size="xs"
                    variant="gold"
                    onClick={() => setShowMembersModal(true)}
                    icon={<ShieldCheck className="w-3 h-3" />}
                  >
                    Operators ({tournament.members?.length || 1})
                  </Button>
                  <Button
                    size="xs"
                    variant="gold"
                    onClick={() => {
                      setShowAuditModal(true);
                      refetchLogs();
                    }}
                    icon={<History className="w-3 h-3" />}
                  >
                    Audit Log
                  </Button>
                  {auction?.id && (
                    <Button
                      size="xs"
                      variant="emerald"
                      onClick={() => {
                        setShowSequenceModal(true);
                        refetchSequence();
                      }}
                      icon={<Shuffle className="w-3 h-3" />}
                    >
                      Randomize Player Order
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Child Category Auctions Section (Event Series) */}
          {(tournament.isEventSeries || (tournament.childAuctions && tournament.childAuctions.length > 0)) && (
            <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 shadow-md p-5 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] block">
                    Independent Category Auctions
                  </span>
                  <h3 className="text-lg font-black text-[#452016] flex items-center gap-2 font-display uppercase">
                    <Layers className="w-5 h-5 text-[#B51E22]" />
                    <span>Event Series Auctions ({tournament.childAuctions?.length || 0})</span>
                  </h3>
                  <p className="text-xs text-[#6E3B1F] mt-0.5">
                    Each category auction maintains its own isolated players, franchises, purses, sequence, chat, and live stage.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => {
                    setNewCatError('');
                    setShowAddCatModal(true);
                  }}
                >
                  Add Category Auction
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(tournament.childAuctions || []).map((child: any) => {
                  const childAuction = child.auctions?.[0];
                  const childStatus = childAuction?.status || child.status || 'DRAFT';
                  return (
                    <div
                      key={child.id}
                      className="p-4 rounded-2xl border border-[#B77B28]/55 bg-[#FFFDF7] flex flex-col justify-between gap-3 shadow-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[10px] font-black uppercase">
                            {child.categoryLabel || 'Category'}
                          </span>
                          <Badge variant={childStatus === 'LIVE' ? 'live' : 'neutral'} size="xs">
                            {childStatus}
                          </Badge>
                        </div>
                        <h4 className="font-black text-sm text-[#452016]">{child.name}</h4>
                        <p className="text-[11px] text-[#6E3B1F] mt-1">
                          {child._count?.teams ?? 0} Franchises • {child._count?.players ?? 0} Players
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#B77B28]/25">
                        <Link
                          href={`/tournaments/${child.id}`}
                          className="px-3 py-1.5 rounded-xl bg-[#FFF7E6] hover:bg-[#F4D79D]/60 border border-[#B77B28]/50 text-xs font-bold text-[#452016]"
                        >
                          Manage
                        </Link>
                        {childAuction?.id && (
                          <Link
                            href={`/auctions/${childAuction.id}/auctioneer`}
                            className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/50 text-xs font-black text-[#FFF7E6]"
                          >
                            Console
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Core Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Link href={`/tournaments/${tournament.id}/marquee-draft`} className="parchment-card p-6 rounded-3xl border-2 border-[#D99A27] shadow-sm hover:shadow-xl transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#D99A27]/20 text-[#8D1619] flex items-center justify-center mb-4 border border-[#D99A27]/60">
                  <Crown className="w-6 h-6" />
                </div>
                <h3 className="font-black text-[#452016] text-lg flex items-center justify-between font-display uppercase">
                  Mystery Marquee Draft
                  <ArrowRight className="w-4 h-4 text-[#8D1619]" />
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-1.5">
                  Assign hidden marquee players, draw random franchise order, run strict turn selection &amp; Grand Reveal.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#B77B28]/30 text-xs font-black text-[#8D1619]">Open Marquee Draft →</div>
            </Link>

            <Link href={`/tournaments/${tournament.id}/teams`} className="parchment-card p-6 rounded-3xl border-2 border-[#B77B28]/80 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#B51E22]/10 text-[#8D1619] flex items-center justify-center mb-4 border border-[#B51E22]/30">
                  <Users className="w-6 h-6" />
                </div>
                <h3 className="font-black text-[#452016] text-lg flex items-center justify-between font-display uppercase">
                  Franchises, Purse &amp; Owners
                  <ArrowRight className="w-4 h-4 text-[#8D1619]" />
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-1.5">
                  {tournament.teams?.length || 0} participating franchises. Provision owner accounts and review purse balances.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#B77B28]/30 text-xs font-black text-[#8D1619]">Manage Franchises →</div>
            </Link>

            <Link href={`/tournaments/${tournament.id}/players`} className="parchment-card p-6 rounded-3xl border-2 border-[#B77B28]/80 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#075C4C]/12 text-[#075C4C] flex items-center justify-center mb-4 border border-[#075C4C]/30">
                  <UserCheck className="w-6 h-6" />
                </div>
                <h3 className="font-black text-[#452016] text-lg flex items-center justify-between font-display uppercase">
                  Player Pool &amp; Showcase
                  <ArrowRight className="w-4 h-4 text-[#075C4C]" />
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-1.5">
                  {tournament._count?.players || 0} cricketers registered with role-specific statistics and tournament custom fields.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#B77B28]/30 text-xs font-black text-[#075C4C]">Explore Players →</div>
            </Link>

            <Link href={`/tournaments/${tournament.id}/import`} className="parchment-card p-6 rounded-3xl border-2 border-[#B77B28]/80 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#D99A27]/20 text-[#8F5312] flex items-center justify-center mb-4 border border-[#B77B28]/45">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <h3 className="font-black text-[#452016] text-lg flex items-center justify-between font-display uppercase">
                  Excel Import Centre
                  <ArrowRight className="w-4 h-4 text-[#8F5312]" />
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-1.5">
                  Download separate Franchise &amp; Player Excel templates, validate uploads, and review import logs.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#B77B28]/30 text-xs font-black text-[#8F5312]">Open Import Centre →</div>
            </Link>
          </div>

          {/* Franchise Purse Summary Grid */}
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 shadow-md p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-lg font-black text-[#452016] tracking-tight font-display uppercase">Franchise Purse Reconciliation Ledger</h3>
                <p className="text-xs text-[#6E3B1F]">Initial Purse + Audited Adjustments − Valid Spending = Authoritative Remaining Purse</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowPurseModal(true)} icon={<Wallet className="w-4 h-4" />}>
                Universal / Bulk Purse Adjust
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {tournament.teams?.map((team: any) => (
                <div key={team.id} className="p-4 rounded-2xl border border-[#B77B28]/50 bg-[#FFFDF7] space-y-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <TeamShield
                      abbreviation={team.abbreviation}
                      name={team.name}
                      color={team.color}
                      logoUrl={team.logoUrl}
                      size="sm"
                    />
                    <div className="truncate">
                      <h4 className="font-black text-sm text-[#452016] truncate">{team.name}</h4>
                      <p className="text-[10px] text-[#6E3B1F] font-mono">
                        Init: ₹{Number(team.initialPurse).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#B77B28]/25 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[9px] uppercase font-bold text-[#6E3B1F] block">Remaining</span>
                      <span className="font-black text-[#075C4C] tabular-nums">
                        ₹{Number(team.remainingPurse).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] uppercase font-bold text-[#6E3B1F] block">Squad</span>
                      <span className="font-black text-[#452016]">{team._count?.purchases || 0} Players</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Universal & Bulk Purse Adjustment Modal */}
      {showPurseModal && (
        <Modal
          isOpen={true}
          onClose={() => {
            setShowPurseModal(false);
            setBulkPreview(null);
          }}
          title="Universal & Bulk Purse Management"
          subtitle="All purse changes are atomically validated against historical spending and written to PurseLedger + AuditLog."
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPurseModeAction('BULK');
                  setPurseError(null);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                  purseModeAction === 'BULK' ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7]' : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/40'
                }`}
              >
                Bulk Adjustment (+₹500 / -₹500)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPurseModeAction('UNIVERSAL');
                  setPurseError(null);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                  purseModeAction === 'UNIVERSAL' ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7]' : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/40'
                }`}
              >
                Set Universal Initial Purse
              </button>
            </div>

            {purseModeAction === 'UNIVERSAL' ? (
              <div className="space-y-3">
                <Input
                  label="Universal Initial Purse Per Franchise (₹)"
                  type="number"
                  value={universalInput}
                  onChange={(e) => setUniversalInput(Number(e.target.value) || 0)}
                />
                <Input label="Audit Reason" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {[500, 1000, -500, -1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setBulkDelta(amt);
                        setBulkPreview(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black border cursor-pointer ${
                        bulkDelta === amt ? 'bg-[#075C4C] text-[#FFFDF7] border-[#075C4C]' : 'bg-[#FFFDF7] text-[#452016] border-[#B77B28]/45'
                      }`}
                    >
                      {amt > 0 ? `+₹${amt}` : `-₹${Math.abs(amt)}`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Adjustment Amount (₹)"
                    type="number"
                    value={bulkDelta}
                    onChange={(e) => {
                      setBulkDelta(Number(e.target.value));
                      setBulkPreview(null);
                    }}
                  />
                  <Input label="Reason *" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} />
                </div>

                <Button type="button" variant="outline" size="sm" onClick={handlePreviewBulk} loading={purseBusy}>
                  Preview Impact Before Applying
                </Button>

                {bulkPreview && (
                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-2xl p-3 space-y-2 bg-slate-50 text-xs">
                    <div className="font-black text-slate-800">
                      Preview: {bulkPreview.affectedCount} Franchises • Change: {bulkPreview.adjustmentAmount > 0 ? '+' : ''}₹{bulkPreview.adjustmentAmount}
                    </div>
                    {bulkPreview.teams.map((row: any) => (
                      <div key={row.teamId} className={`flex items-center justify-between p-2 rounded-lg ${row.isValid ? 'bg-white' : 'bg-rose-50 text-rose-800'}`}>
                        <span className="font-bold">{row.name} ({row.abbreviation})</span>
                        <span className="tabular-nums">
                          Init: ₹{row.currentInitialPurse.toLocaleString()} → <strong>₹{row.newInitialPurse.toLocaleString()}</strong> | Rem: ₹{row.newRemainingPurse.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {purseError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                {purseError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <Button variant="outline" size="sm" onClick={() => setShowPurseModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={purseBusy}
                disabled={purseModeAction === 'BULK' && bulkPreview && !bulkPreview.allValid}
                onClick={handleApplyPurse}
              >
                {purseModeAction === 'UNIVERSAL' ? 'Apply Universal Purse' : 'Confirm Bulk Adjustment'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Operators & Co-Hosts Modal */}
      {showSequenceModal && auction?.id && (
        <Modal
          isOpen={true}
          onClose={() => setShowSequenceModal(false)}
          title="Category-Wise Auction Sequence Randomizer"
          subtitle="Unbiased Fisher-Yates shuffle strictly within each category. Locks automatically when live bidding begins."
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2">
                {sequencePreview?.sequenceLocked || stage === 'LIVE' || stage === 'COMPLETED' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                    <Lock className="w-3.5 h-3.5" />
                    Sequence Locked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
                    <Unlock className="w-3.5 h-3.5" />
                    Pre-Auction Unlocked
                  </span>
                )}
                <span className="text-xs text-slate-600 font-semibold">
                  {sequencePreview?.totalLots || 0} lots across {sequencePreview?.categories?.length || 0} categories
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  loading={sequenceBusy}
                  disabled={Boolean(sequencePreview?.sequenceLocked || stage === 'LIVE' || stage === 'PAUSED' || stage === 'COMPLETED')}
                  onClick={() => handleRandomizeSequence(false)}
                  icon={<Shuffle className="w-3.5 h-3.5" />}
                >
                  {sequencePreview?.randomizedAt ? 'Regenerate Order' : 'Randomize Within Categories'}
                </Button>
                {!sequencePreview?.sequenceLocked && stage !== 'LIVE' && stage !== 'PAUSED' && stage !== 'COMPLETED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={sequenceBusy}
                    onClick={handleLockSequence}
                    icon={<Lock className="w-3.5 h-3.5" />}
                  >
                    Confirm &amp; Lock
                  </Button>
                )}
              </div>
            </div>

            {sequenceNotice && (
              <div className="p-2.5 rounded-xl bg-[#FFF3D6] border border-[#B77B28]/45 text-xs font-bold text-[#452016]">
                {sequenceNotice}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
              {(sequencePreview?.categories || []).map((cat: any) => (
                <div key={cat.category} className="p-3 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-slate-900">{cat.category}</span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {(cat.lots || []).filter((l: any) => l.status === 'QUEUED').length}/{cat.count ?? (cat.lots || []).length} queued
                    </span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {(cat.lots || []).map((pl: any) => (
                      <div key={pl.lotId} className="flex items-center justify-between text-xs px-2 py-1 rounded-lg bg-slate-50">
                        <span className="truncate font-semibold text-slate-800">
                          <strong className="text-brand-600 tabular-nums mr-1.5">#{pl.sequenceOrder}</strong>
                          {pl.fullName}
                        </span>
                        <span className="text-[10px] font-bold uppercase text-slate-400 shrink-0">{pl.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Operators & Co-Hosts Modal */}
      {showMembersModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowMembersModal(false)}
          title="Tournament Creators, Auctioneers & Operators"
          subtitle="Invite additional authorized operators using secure host-managed credentials (creator retains authority)."
          maxWidth="lg"
        >
          <div className="space-y-5">
            <form onSubmit={handleAddOperator} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <Input label="Operator Email *" type="email" required value={opEmail} onChange={(e) => setOpEmail(e.target.value)} />
              <Input label="Full Name (for new account)" value={opName} onChange={(e) => setOpName(e.target.value)} />
              <Input label="Temp Password (new account, min 8 chars)" type="password" value={opPass} onChange={(e) => setOpPass(e.target.value)} />
              <Select
                label="Tournament Role"
                value={opRole}
                onChange={(e) => setOpRole(e.target.value)}
                options={[
                  { label: 'Operator (Teams / Players / Run)', value: 'OPERATOR' },
                  { label: 'Auctioneer (Run Auction Only)', value: 'AUCTIONEER' },
                  { label: 'Co-Host (Full Management)', value: 'CO_HOST' }
                ]}
              />
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm" variant="primary" loading={opBusy} icon={<UserPlus className="w-4 h-4" />}>
                  Assign Operator Access
                </Button>
              </div>
            </form>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {(tournament.members || []).map((m: any) => (
                <div key={m.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <strong className="text-slate-900">{m.user?.fullName}</strong>{' '}
                    <span className="text-slate-500">({m.user?.email})</span>
                  </div>
                  <Badge variant="neutral" size="xs">{m.role}</Badge>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Add Category Auction Modal */}
      {showAddCatModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowAddCatModal(false)}
          title="Add Category Auction"
          subtitle="Create a new isolated category auction under this Main Event."
          maxWidth="md"
        >
          <form onSubmit={handleAddCategoryAuction} className="space-y-4">
            {newCatError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                {newCatError}
              </div>
            )}
            <Input
              label="Category Auction Label *"
              required
              value={newCatLabel}
              onChange={(e) => setNewCatLabel(e.target.value)}
              placeholder="e.g. Under-23 Auction"
            />
            <Input
              label="Scheduled Start Time (Optional)"
              type="datetime-local"
              value={newCatScheduledAt}
              onChange={(e) => setNewCatScheduledAt(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowAddCatModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={newCatSaving}>
                Create Category Auction
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Audit Log Modal */}
      {showAuditModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowAuditModal(false)}
          title="Tournament Audit Ledger"
          subtitle="Immutable chronological log of configuration, lifecycle, import, purse & permission actions."
          maxWidth="lg"
        >
          <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
            {auditLogs.length === 0 ? (
              <p className="text-slate-500 p-4">No audit entries recorded yet.</p>
            ) : (
              auditLogs.map((log: any) => (
                <div key={log.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="flex items-center justify-between font-black text-slate-900">
                    <span>{log.action}</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-600 mt-1">
                    Actor: {log.actor?.fullName || 'System'} {log.reason ? `• Reason: ${log.reason}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
