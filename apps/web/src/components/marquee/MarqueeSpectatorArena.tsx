'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  Crown,
  Sparkles,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Maximize2,
  Eye,
  Radio
} from 'lucide-react';
import { api } from '@/lib/api';
import { MarqueeDraftSnapshotDto } from '@auctionos/shared';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import { hasOfficialMarqueeOrder } from '@/lib/marqueeOrderState';
import { useMarqueeDraftSocket } from '@/lib/useMarqueeDraftSocket';
import { MysteryMarqueeCard } from './MysteryMarqueeCard';
import { RandomOrderCeremonyModal } from './RandomOrderCeremonyModal';
import { TeamShield } from '@/components/ui/TeamShield';

interface MarqueeSpectatorArenaProps {
  tournamentId: string;
  defaultCategoryKey?: string | null;
}

export function MarqueeSpectatorArena({
  tournamentId,
  defaultCategoryKey
}: MarqueeSpectatorArenaProps) {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState<string>(
    defaultCategoryKey || ''
  );
  const [showCeremonyModal, setShowCeremonyModal] = useState(false);

  const statusPath = selectedCategory
    ? `/marquee-draft/public/tournaments/${tournamentId}/status?category=${encodeURIComponent(selectedCategory)}`
    : `/marquee-draft/public/tournaments/${tournamentId}/status`;

  const { data: availability, refetch: refetchAvailability } = useQuery({
    queryKey: ['marquee-spectator-availability', tournamentId, selectedCategory || 'auto'],
    queryFn: async () => {
      const res: any = await api.get(statusPath);
      return res.data;
    },
    enabled: !!tournamentId,
    retry: false,
    refetchInterval: 30000
  });

  const isPublicDraftAvailable = Boolean(availability?.isPublicVisible);

  const queryPath = selectedCategory
    ? `/marquee-draft/public/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`
    : `/marquee-draft/public/tournaments/${tournamentId}`;

  const { data: publicData, isError, refetch } = useQuery({
    queryKey: ['marquee-spectator-state', tournamentId, selectedCategory || 'auto'],
    queryFn: async () => {
      const res: any = await api.get(queryPath);
      return res.data;
    },
    enabled: !!tournamentId && isPublicDraftAvailable,
    retry: false,
    refetchInterval: isPublicDraftAvailable ? 15000 : false
  });

  const draft: MarqueeDraftSnapshotDto | undefined = publicData?.draft;
  const context = publicData?.context;
  const activeTargetTournamentId =
    context?.activeCategory?.targetTournamentId ||
    draft?.tournamentId ||
    availability?.targetTournamentId ||
    tournamentId;
  const effectiveCategoryKey =
    draft?.categoryKey || availability?.categoryKey || selectedCategory || 'MEN';

  const { connected } = useMarqueeDraftSocket({
    tournamentId: activeTargetTournamentId,
    categoryKey: effectiveCategoryKey,
    onSnapshot: (snap) => {
      if (snap) {
        queryClient.setQueryData(
          ['marquee-spectator-state', tournamentId, selectedCategory || 'auto'],
          (prev: any) => ({
            ...(prev || {}),
            draft: snap
          })
        );
      }
      refetchAvailability();
      refetch();
    },
    onCeremonyStarted: () => {
      refetchAvailability();
      refetch();
      setShowCeremonyModal(true);
    },
    onRevealCompleted: () => {
      refetchAvailability();
      refetch();
      confetti({ particleCount: 130, spread: 85, origin: { y: 0.55 } });
    },
    onAnyMutation: () => {
      refetchAvailability();
      refetch();
    }
  });

  const assets = useMemo(
    () =>
      getMarqueeAssetConfig({
        cardBackImageUrl: draft?.cardBackImageUrl,
        cardFrontImageUrl: draft?.cardFrontImageUrl,
        ceremonyBgImageUrl: draft?.ceremonyBgImageUrl
      }),
    [draft]
  );

  const fallbackCategories: any[] = availability?.categories || [];

  // Hide completely only when no tournament marquee data/categories exist yet
  if (!availability && !draft) {
    return null;
  }

  // If public broadcast was explicitly disabled by Host for the active category, keep category tabs accessible
  if (isError || !draft || !draft.isPublicVisible) {
    if (fallbackCategories.length <= 1 && !availability?.isPublicVisible) {
      return null;
    }
    return (
      <section
        id="marquee-draft-live"
        className="w-full min-w-0 overflow-hidden rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4A0A0F] to-[#2B0508] border-2 border-[#D99A27] p-4 sm:p-6 md:p-8 text-[#FFF7E6] shadow-2xl space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#B77B28]/40 pb-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#B51E22] border border-[#F0C56C]/70 text-[10px] font-black uppercase tracking-widest text-[#FFF7E6]">
              <Radio className="w-3 h-3 animate-pulse" />
              <span>SPECTATOR LIVE • MARQUEE PLAYER DRAFT</span>
            </span>
            <h2 className="text-xl sm:text-2xl font-black font-display uppercase tracking-wide text-[#FFF7E6]">
              {availability?.categoryLabel || effectiveCategoryKey || 'Marquee'} Mystery Cards
            </h2>
          </div>

          {fallbackCategories.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {fallbackCategories.map((c: any) => (
                <button
                  key={c.categoryKey}
                  type="button"
                  onClick={() => setSelectedCategory(c.categoryKey)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase border cursor-pointer transition-all ${
                    c.categoryKey === (availability?.categoryKey || effectiveCategoryKey)
                      ? 'bg-[#F0C56C] text-[#3B090D] border-[#FFF7E6]'
                      : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50 hover:border-[#F0C56C]'
                  }`}
                >
                  {c.categoryLabel}
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="text-xs font-semibold text-[#F4D79D] py-4 text-center">
          Public broadcast for this category is currently paused by the tournament Host. Select another category tab above or check back shortly.
        </p>
      </section>
    );
  }

  const categories = context?.categories || fallbackCategories;
  const totalCards = draft.cards.length;
  const gridColsClass =
    totalCards <= 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : totalCards <= 5
        ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
        : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5';

  return (
    <section
      id="marquee-draft-live"
      className="w-full min-w-0 overflow-hidden rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4A0A0F] to-[#2B0508] border-2 border-[#D99A27] p-4 sm:p-6 md:p-8 text-[#FFF7E6] shadow-2xl space-y-6"
    >
      {/* Broadcast Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#B77B28]/40 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#B51E22] border border-[#F0C56C]/70 text-[10px] font-black uppercase tracking-widest text-[#FFF7E6]">
              <Radio className="w-3 h-3 animate-pulse" />
              <span>SPECTATOR LIVE • MARQUEE PLAYER DRAFT</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[10px] font-black uppercase text-[#F0C56C]">
              <Eye className="w-3 h-3" />
              <span>View Only</span>
            </span>
          </div>
          <h2 className="text-xl sm:text-3xl font-black font-display uppercase tracking-wide text-[#FFF7E6]">
            {context?.rootTournamentName || draft.tournamentName} — {draft.categoryLabel} Marquee Draft
          </h2>
          <p className="text-xs text-[#F4D79D]">
            Watch the random franchise order, Host-controlled hidden Jersey Card picks, and simultaneous Grand Reveal live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {categories.length > 1 &&
            categories.map((c: any) => (
              <button
                key={c.categoryKey}
                type="button"
                onClick={() => setSelectedCategory(c.categoryKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase border cursor-pointer transition-all ${
                  c.categoryKey === effectiveCategoryKey
                    ? 'bg-[#F0C56C] text-[#3B090D] border-[#FFF7E6]'
                    : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50 hover:border-[#F0C56C]'
                }`}
              >
                {c.categoryLabel}
              </button>
            ))}

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[10px] font-black uppercase">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span>{connected ? 'LIVE SYNCED' : 'SYNCING'}</span>
          </span>

          {hasOfficialMarqueeOrder(draft) && (
            <button
              type="button"
              onClick={() => setShowCeremonyModal(true)}
              className="px-3 py-1.5 rounded-xl bg-[#2A0609] border border-[#F0C56C]/60 text-[#F0C56C] text-[10px] font-black uppercase tracking-wider hover:brightness-110 cursor-pointer"
            >
              Order Ceremony
            </button>
          )}

          <Link
            href={`/marquee-draft/${activeTargetTournamentId}/stage?category=${encodeURIComponent(effectiveCategoryKey)}`}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#3B090D] border border-[#FFF7E6] text-[10px] font-black uppercase tracking-wider hover:brightness-110 inline-flex items-center gap-1.5 shadow"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Full-Screen Stage</span>
          </Link>
        </div>
      </div>

      {/* Live Phase Banner (Phase A / Phase B Waiting for Host / Phase C Reveal) */}
      <div
        className={`rounded-2xl border-2 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl ${
          draft.isRevealed
            ? 'bg-gradient-to-r from-[#075C4C] via-[#096E5B] to-[#073D35] border-[#F0C56C]'
            : draft.status === 'SELECTION_IN_PROGRESS'
              ? 'bg-gradient-to-r from-[#8D1619] via-[#650F13] to-[#410B12] border-[#F0C56C]'
              : 'bg-[#240406]/90 border-[#B77B28]/80'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#F0C56C] text-[#3B090D] flex items-center justify-center shrink-0 shadow">
            {draft.isRevealed ? (
              <Sparkles className="w-5 h-5" />
            ) : draft.status === 'SELECTION_IN_PROGRESS' ? (
              <Crown className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F0C56C] block">
              {draft.isFinalized
                ? 'GRAND REVEAL & ALLOCATIONS FINALIZED'
                : draft.isRevealed
                  ? 'GRAND REVEAL COMPLETE • AWAITING HOST FINALIZATION'
                  : draft.selectionMode === 'PENDING_CONFIRMATION'
                    ? 'RULES PENDING ADMINISTRATOR CONFIRMATION'
                    : draft.status === 'READY_FOR_REVEAL'
                      ? 'ALL CARDS LOCKED • WAITING FOR HOST GRAND REVEAL'
                      : draft.status === 'SELECTION_IN_PROGRESS'
                        ? 'LIVE HIDDEN CARD SELECTION • HOST / ACTIVE TURN'
                        : draft.status === 'ORDER_DRAWN'
                          ? 'PHASE A COMPLETE • SELECTION ORDER DRAWN'
                          : draft.status === 'NOT_CONFIGURED'
                            ? 'SEALED MYSTERY CARDS READY • WAITING FOR HOST ALLOCATION'
                            : 'WAITING FOR HOST TO START DRAFT'}
            </span>
            {draft.status === 'SELECTION_IN_PROGRESS' && draft.currentTurnTeam ? (
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <TeamShield abbreviation={draft.currentTurnTeam.abbreviation} name={draft.currentTurnTeam.name} color={draft.currentTurnTeam.color} logoUrl={draft.currentTurnTeam.logoUrl} size="sm" customSize={{ width: 24, height: 24 }} />
                <h3 className="text-base sm:text-xl font-black uppercase font-display text-[#FFF7E6] truncate">
                  Current Turn #{draft.currentTurnPosition}: {draft.currentTurnTeam.name}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-[#1A0305] border border-[#F0C56C]/60 text-[#F0C56C] text-[10px] font-black uppercase animate-pulse">
                  Selecting Hidden Card
                </span>
              </div>
            ) : (
              <h3 className="text-sm sm:text-lg font-black uppercase font-display text-[#FFF7E6]">
                {draft.isFinalized
                  ? `All ${draft.allocations.length} ${draft.categoryLabel} Marquee Players Finalized!`
                  : draft.isRevealed
                    ? `All ${draft.cards.length} ${draft.categoryLabel} Mystery Cards Revealed!`
                    : draft.selectionMode === 'PENDING_CONFIRMATION'
                      ? `${draft.categoryLabel} selection rules await final organizer confirmation`
                      : draft.status === 'READY_FOR_REVEAL'
                        ? 'Every franchise card is sealed and locked — get ready for the Grand Reveal!'
                        : draft.status === 'ORDER_DRAWN'
                          ? 'Official randomized franchise selection order is locked below.'
                          : 'Configuration ready — waiting for Host to draw selection order.'}
              </h3>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-black shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/90 border border-[#B77B28]/60">
            <span className="text-[#F4D79D] mr-1.5">PICKED:</span>
            <span className="text-emerald-300 tabular-nums">
              {draft.selectedCount} / {draft.totalCards}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/90 border border-[#B77B28]/60">
            <span className="text-[#F4D79D] mr-1.5">LEFT:</span>
            <span className="text-[#F0C56C] tabular-nums">{draft.remainingCount}</span>
          </div>
        </div>
      </div>

      {/* Phase A + Phase B / C Content Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start min-w-0">
        {/* Phase A: Selection Order Board */}
        <div className="xl:col-span-4 min-w-0 w-full parchment-surface rounded-3xl p-4 sm:p-5 space-y-3 text-[#452016]">
          <div className="flex items-center justify-between border-b border-[#B77B28]/35 pb-2">
            <h3 className="text-sm font-black uppercase font-display">
              Selection Order ({draft.selectionOrder.length})
            </h3>
            <span className="text-[10px] font-mono font-bold text-[#6E3B1F]">
              {hasOfficialMarqueeOrder(draft) ? 'Official Draw' : 'Pending Draw'}
            </span>
          </div>

          {draft.selectionOrder.length === 0 ? (
            <p className="text-xs font-semibold text-[#6E3B1F] py-6 text-center">
              Waiting for the Host to draw the official franchise selection order.
            </p>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {draft.selectionOrder.map((entry, idx) => {
                const isCurrent =
                  draft.status === 'SELECTION_IN_PROGRESS' &&
                  draft.currentTurnTeamId === entry.teamId;
                return (
                  <motion.div
                    key={entry.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.03 }}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                      isCurrent
                        ? 'bg-gradient-to-r from-[#8D1619] to-[#650F13] text-[#FFF7E6] border-[#F0C56C] shadow-lg'
                        : entry.hasSelected
                          ? 'bg-emerald-50 border-emerald-300 text-[#452016]'
                          : 'bg-[#FFFDF7] border-[#B77B28]/50 text-[#452016]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg font-mono font-black text-xs flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? 'bg-[#F0C56C] text-[#3B090D]'
                            : 'bg-[#650F13] text-[#FFF7E6]'
                        }`}
                      >
                        #{entry.position}
                      </span>
                      <TeamShield abbreviation={entry.team.abbreviation} name={entry.team.name} color={entry.team.color} logoUrl={entry.team.logoUrl} size="sm" customSize={{ width: 28, height: 28 }} />
                      <span className="text-xs font-black truncate">{entry.team.name}</span>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                        isCurrent
                          ? 'bg-[#F0C56C] text-[#3B090D] animate-pulse'
                          : entry.hasSelected
                            ? 'bg-emerald-700 text-white'
                            : 'bg-[#F4D79D]/70 text-[#6E3B1F]'
                      }`}
                    >
                      {isCurrent ? 'SELECTING' : entry.hasSelected ? 'LOCKED' : 'WAITING'}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Phase B & C: Hidden Jersey Cards & Grand Reveal */}
        <div className="xl:col-span-8 min-w-0 w-full parchment-surface rounded-3xl p-4 sm:p-5 space-y-4 text-[#452016]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-2">
            <h3 className="text-sm font-black uppercase font-display">
              {draft.isRevealed
                ? `${draft.categoryLabel} Grand Reveal Showcase`
                : `Mystery Jersey Cards (${draft.remainingCount} Remaining)`}
            </h3>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#6E3B1F]">
              {draft.isRevealed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#075C4C]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[#075C4C]" />
              )}
              <span>
                {draft.isFinalized
                  ? 'All Marquee Players finalized & purses deducted once'
                  : draft.isRevealed
                    ? 'Cards revealed — awaiting final host commit to franchise purses'
                    : draft.selectionMode === 'DIRECT_ONLY'
                      ? 'Public Card Lineup Live — Assigned marquee players sync in real time'
                      : 'Player identities stay strictly sealed until Host Grand Reveal'}
              </span>
            </span>
          </div>

          {draft.directAllocations && draft.directAllocations.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border-2 border-[#D99A27] flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[9px] font-black uppercase tracking-wider text-[#8D1619] block">
                  Confirmed Direct Marquee Allocation (Excluded from Hidden Cards)
                </span>
                {draft.directAllocations.map((d) => (
                  <p key={d.id} className="text-xs font-black text-[#452016] flex items-center gap-1.5 flex-wrap">
                    <span>{d.player?.fullName || 'Marquee Player'} →</span>
                    <span className="text-[#075C4C]">
                      {d.team?.name || d.targetTeamName || 'Pending Franchise'}
                    </span>
                    {d.isLinkedTeam && (
                      <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase">
                        Allotted
                      </span>
                    )}
                    <span className="font-mono text-[#8D1619]">
                      (₹{d.allocationFee.toLocaleString()})
                    </span>
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className={`grid ${gridColsClass} gap-2.5 sm:gap-3.5 justify-items-center w-full min-w-0`}>
            {draft.cards.map((card) => {
              const showPublicPlayers = Boolean(
                draft.isRevealed || draft.selectionMode === 'DIRECT_ONLY'
              );
              return (
                <MysteryMarqueeCard
                  key={card.id}
                  card={showPublicPlayers ? card : { ...card, player: null, playerId: null }}
                  showAssignedPlayer={showPublicPlayers}
                  categoryLabel={draft.categoryLabel}
                  assets={assets}
                  allocationFee={draft.allocationFee}
                  canSelect={false}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Synchronized Order Draw Ceremony Modal */}
      <RandomOrderCeremonyModal
        isOpen={showCeremonyModal}
        categoryLabel={draft.categoryLabel}
        tournamentName={context?.rootTournamentName || draft.tournamentName}
        selectionOrder={draft.selectionOrder}
        ceremonyBgImageUrl={assets.ceremonyBgImageUrl}
        isHost={false}
        isOrderLocked={hasOfficialMarqueeOrder(draft)}
        onClose={() => setShowCeremonyModal(false)}
      />
    </section>
  );
}
