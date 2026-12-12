'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import {
  Crown,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Wallet,
  Maximize2,
  Eye
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { MarqueeDraftSnapshotDto } from '@auctionos/shared';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import { useMarqueeDraftSocket } from '@/lib/useMarqueeDraftSocket';
import { MysteryMarqueeCard } from './MysteryMarqueeCard';
import { RandomOrderCeremonyModal } from './RandomOrderCeremonyModal';
import { MarqueeLiveStageFullscreen } from './MarqueeLiveStageFullscreen';
import { TeamShield } from '@/components/ui/TeamShield';

interface MarqueeOwnerArenaProps {
  tournamentId: string;
  myTeamId?: string | null;
  defaultCategoryKey?: string | null;
  onDraftRevealed?: () => void;
}

export function MarqueeOwnerArena({
  tournamentId,
  myTeamId,
  defaultCategoryKey,
  onDraftRevealed
}: MarqueeOwnerArenaProps) {
  const { token } = useAuthStore();
  const [selectedCategory, setSelectedCategory] = useState<string>(
    defaultCategoryKey || 'MEN'
  );
  const [showCeremonyModal, setShowCeremonyModal] = useState(false);
  const [showFullscreenStage, setShowFullscreenStage] = useState(false);

  const {
    data: ownerData,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ['marquee-owner-state', tournamentId, selectedCategory],
    queryFn: async () => {
      const res: any = await api.get(
        `/marquee-draft/owner/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`
      );
      return res.data;
    },
    enabled: !!tournamentId && !!token
  });

  const draft: MarqueeDraftSnapshotDto | undefined = ownerData?.draft;
  const context = ownerData?.context;
  const myTeamIds: string[] = ownerData?.myTeamIds || (myTeamId ? [myTeamId] : []);
  const activeTargetTournamentId = context?.activeCategory?.targetTournamentId || tournamentId;

  // Keep selectedCategory synchronized with resolved active category if defaulted
  const effectiveCategoryKey = draft?.categoryKey || selectedCategory;

  const { connected } = useMarqueeDraftSocket({
    tournamentId: activeTargetTournamentId,
    categoryKey: effectiveCategoryKey,
    token,
    teamId: myTeamId || myTeamIds[0] || undefined,
    onCeremonyStarted: () => {
      refetch();
      setShowCeremonyModal(true);
    },
    onRevealCompleted: () => {
      refetch();
      confetti({ particleCount: 120, spread: 85, origin: { y: 0.55 } });
      onDraftRevealed?.();
    },
    onAnyMutation: () => {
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

  // Determine owner's turn & read-only status strictly from server snapshot
  const myCard = useMemo(
    () => (draft?.cards || []).find((c) => c.selectedByTeamId && myTeamIds.includes(c.selectedByTeamId)),
    [draft?.cards, myTeamIds]
  );
  const myOrderEntry = useMemo(
    () => (draft?.selectionOrder || []).find((o) => myTeamIds.includes(o.teamId)),
    [draft?.selectionOrder, myTeamIds]
  );
  const myFranchise = useMemo(
    () =>
      myOrderEntry?.team ||
      myCard?.selectedByTeam ||
      (draft?.participatingTeams || []).find((t) => myTeamIds.includes(t.id)) ||
      null,
    [myOrderEntry, myCard, draft?.participatingTeams, myTeamIds]
  );
  const remainingFranchisesCount = useMemo(
    () =>
      (draft?.selectionOrder || []).filter((o) => !o.hasSelected && !o.isSkipped).length ||
      Math.max(0, (draft?.totalFranchises || 0) - (draft?.selectedCount || 0)),
    [draft?.selectionOrder, draft?.totalFranchises, draft?.selectedCount]
  );
  const isMyFranchiseTurn = Boolean(
    draft &&
      draft.status === 'SELECTION_IN_PROGRESS' &&
      draft.currentTurnTeamId &&
      myTeamIds.includes(draft.currentTurnTeamId) &&
      !myCard
  );

  const turnStatusBanner = useMemo(() => {
    if (!draft || draft.status === 'NOT_CONFIGURED' || draft.status === 'CONFIGURATION_IN_PROGRESS') {
      return {
        tone: 'neutral',
        title: 'DRAFT SETUP IN PROGRESS',
        subtitle: 'The tournament host is preparing the mystery marquee draft.'
      };
    }
    if (draft.status === 'CONFIGURATION_LOCKED') {
      return {
        tone: 'gold',
        title: 'CONFIGURATION LOCKED • VIEW ONLY',
        subtitle: 'Waiting for the Tournament Host to draw the random franchise selection order.'
      };
    }
    if (draft.status === 'ORDER_DRAWN') {
      return {
        tone: 'gold',
        title: 'SELECTION ORDER DRAWN',
        subtitle: myOrderEntry
          ? `Your franchise drew Position #${myOrderEntry.position}. Waiting for Host to start card selection.`
          : 'Random selection order is locked. Waiting for Host to begin selections.'
      };
    }
    if (draft.isRevealed) {
      return {
        tone: 'emerald',
        title: 'GRAND REVEAL COMPLETE',
        subtitle: 'Your marquee player has been revealed and allocated to your squad.'
      };
    }
    if (draft.status === 'READY_FOR_REVEAL' || draft.status === 'REVEAL_IN_PROGRESS') {
      return {
        tone: 'gold',
        title: 'WAITING FOR GRAND REVEAL',
        subtitle: 'All mystery cards are locked. Waiting for the Tournament Host to start the Grand Reveal.'
      };
    }
    if (myCard || myOrderEntry?.hasSelected) {
      return {
        tone: 'emerald',
        title: 'SELECTION STATUS: SELECTED',
        subtitle: `Mystery Card #${String(myCard?.cardNumber || 0).padStart(2, '0')} is locked for your franchise. Waiting for remaining franchises and Grand Reveal.`
      };
    }
    if (isMyFranchiseTurn) {
      return {
        tone: 'action',
        title: 'YOUR FRANCHISE TURN • HOST CONTROLLED',
        subtitle: 'It is your franchise turn! Announce your chosen Mystery Card number to the Tournament Host.'
      };
    }
    return {
      tone: 'waiting',
      title: 'WAITING FOR HOST / CURRENT TURN',
      subtitle: 'Watch live selections below — the Tournament Host selects and locks hidden cards on each turn.'
    };
  }, [draft, myOrderEntry, myCard, isMyFranchiseTurn]);

  if (isLoading && !ownerData) {
    return (
      <div className="parchment-surface rounded-3xl p-8 text-center font-bold text-[#452016] my-3">
        Loading Mystery Marquee Player Draft...
      </div>
    );
  }

  const categories = context?.categories || [];

  return (
    <div className="space-y-5 animate-fade-in my-3">
      {/* ================================================================= */}
      {/* A. DRAFT OVERVIEW HEADER                                          */}
      {/* ================================================================= */}
      <div className="rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4D0B10] to-[#34070A] border-2 border-[#B77B28] p-5 sm:p-6 text-[#FFF7E6] shadow-2xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/60 text-[10px] font-black uppercase tracking-widest">
              <Crown className="w-3.5 h-3.5 text-[#F0C56C]" />
              <span>MYSTERY MARQUEE PLAYER DRAFT</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black font-display uppercase tracking-wide">
              {draft?.tournamentName || 'Tournament'} — {draft?.categoryLabel || effectiveCategoryKey}
            </h2>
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
                      : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50'
                  }`}
                >
                  {c.categoryLabel}
                </button>
              ))}

            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[10px] font-black uppercase text-[#F4D79D]">
              <Eye className="w-3 h-3 text-[#F0C56C]" />
              <span>VIEW ONLY</span>
            </span>

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[10px] font-black uppercase">
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>{connected ? 'LIVE SYNCED' : 'SYNCING'}</span>
            </span>

            {draft && draft.cards.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFullscreenStage(true)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#D99A27] to-[#B77B28] text-[#3B090D] border border-[#FFF7E6] text-[10px] font-black uppercase tracking-wider hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full-Screen Stage</span>
              </button>
            )}
          </div>
        </div>

        {/* Overview KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[#B77B28]/35">
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 block">Status</span>
            <span className="text-xs font-black text-[#F0C56C] uppercase">
              {(draft?.status || 'NOT_CONFIGURED').replace(/_/g, ' ')}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 block">
              Franchises
            </span>
            <span className="text-base font-black text-[#FFF7E6] tabular-nums">
              {draft?.totalFranchises || 0}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 block">
              Mystery Cards
            </span>
            <span className="text-base font-black text-[#FFF7E6] tabular-nums">
              {draft?.totalCards || 0}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 block">
              Selected / Remaining
            </span>
            <span className="text-base font-black text-emerald-300 tabular-nums">
              {draft?.selectedCount || 0} / {draft?.remainingCount || 0}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 block">
              Current Turn
            </span>
            <span className="text-xs font-black text-[#F0C56C] truncate block">
              {draft?.currentTurnPosition
                ? `#${draft.currentTurnPosition} ${draft.currentTurnTeam?.abbreviation || ''}`
                : draft?.isRevealed
                  ? 'Revealed'
                  : '-'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#240406]/80 border border-[#B77B28]/40">
            <span className="text-[9px] font-black uppercase text-[#F4D79D]/80 flex items-center gap-1">
              <Wallet className="w-3 h-3 text-[#F0C56C]" />
              <span>Marquee Fee</span>
            </span>
            <span className="text-base font-black text-[#FFF7E6] tabular-nums">
              ₹{(draft?.allocationFee || 0).toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* FRANCHISE LIVE MARQUEE STATUS PANEL (VIEW-ONLY)                   */}
      {/* ================================================================= */}
      {myFranchise && (
        <div className="parchment-surface rounded-3xl border-2 border-[#D99A27] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center shadow-lg">
          <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-2 min-w-0">
            {myFranchise.logoUrl ? (
              <img
                src={myFranchise.logoUrl}
                alt={myFranchise.name}
                className="w-11 h-11 rounded-xl object-contain bg-[#3B090D]/10 p-1 border border-[#B77B28]/50 shrink-0"
              />
            ) : (
              <TeamShield
                abbreviation={myFranchise.abbreviation}
                color={myFranchise.color}
                size="md"
              />
            )}
            <div className="min-w-0">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#8D1619] block">
                Your Franchise • Read-Only Draft Status
              </span>
              <h3 className="text-base font-black text-[#452016] uppercase truncate font-display">
                {myFranchise.name}
              </h3>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50">
            <span className="text-[10px] font-black uppercase text-[#6E3B1F] block">
              Selection Position
            </span>
            <span className="text-sm font-black font-mono text-[#452016]">
              {myOrderEntry ? `#${myOrderEntry.position}` : 'Pending Draw'}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50">
            <span className="text-[10px] font-black uppercase text-[#6E3B1F] block">
              Assigned Hidden Card
            </span>
            <span className="text-sm font-black font-mono text-[#8D1619]">
              {myCard
                ? draft?.isRevealed && myCard.player
                  ? `${myCard.player.fullName}`
                  : `Card #${String(myCard.cardNumber).padStart(2, '0')} (Sealed)`
                : 'Not Assigned Yet'}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/50 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-black uppercase text-[#6E3B1F] block">
                Selection Status
              </span>
              <span
                className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  draft?.isRevealed
                    ? 'bg-[#075C4C] text-[#FFF7E6]'
                    : myCard || myOrderEntry?.hasSelected
                      ? 'bg-emerald-700 text-white'
                      : 'bg-[#F4D79D] text-[#452016]'
                }`}
              >
                {draft?.isRevealed ? 'Revealed' : myCard || myOrderEntry?.hasSelected ? 'Selected' : 'Pending'}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-black uppercase text-[#6E3B1F] block">Left</span>
              <span className="text-xs font-black text-[#452016] tabular-nums">
                {remainingFranchisesCount}T · {draft?.remainingCount || 0}C
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* D. OWNER TURN STATUS BANNER (VIEW-ONLY)                           */}
      {/* ================================================================= */}
      <div
        className={`rounded-3xl p-5 border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl ${
          turnStatusBanner.tone === 'action'
            ? 'bg-gradient-to-r from-[#075C4C] via-[#096E5B] to-[#073D35] border-[#F0C56C] text-[#FFF7E6]'
            : turnStatusBanner.tone === 'emerald'
              ? 'bg-emerald-950/90 border-emerald-400 text-emerald-50'
              : turnStatusBanner.tone === 'gold'
                ? 'parchment-surface border-[#D99A27] text-[#452016]'
                : 'parchment-surface border-[#B77B28] text-[#452016]'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
              turnStatusBanner.tone === 'action'
                ? 'bg-[#F0C56C] text-[#3B090D] border-[#FFF7E6]'
                : turnStatusBanner.tone === 'emerald'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400'
                  : 'bg-[#650F13] text-[#F0C56C] border-[#D99A27]'
            }`}
          >
            {turnStatusBanner.tone === 'action' ? (
              <Sparkles className="w-5 h-5 animate-pulse" />
            ) : turnStatusBanner.tone === 'emerald' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black font-display uppercase tracking-wide">
              {turnStatusBanner.title}
            </h3>
            <p className="text-xs sm:text-sm font-medium opacity-90">{turnStatusBanner.subtitle}</p>
            {draft?.status === 'SELECTION_IN_PROGRESS' && draft.currentTurnTeam && (
              <p className="text-[11px] font-black uppercase mt-1 opacity-85">
                Current Turn: Position #{draft.currentTurnPosition} — {draft.currentTurnTeam.name}
              </p>
            )}
          </div>
        </div>

        {draft?.selectionOrder && draft.selectionOrder.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCeremonyModal(true)}
            className="px-4 py-2 rounded-xl bg-[#2A0609] border border-[#F0C56C]/70 text-[#F0C56C] text-xs font-black uppercase tracking-wider hover:brightness-110 shrink-0 cursor-pointer"
          >
            View Order Ceremony
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* B & C. SELECTION ORDER BOARD + MYSTERY CARD GRID                  */}
      {/* ================================================================= */}
      {draft && (draft.cards.length > 0 || draft.selectionOrder.length > 0) ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Selection Order */}
          <div className="xl:col-span-4 parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#B77B28]/35 pb-2">
              <h3 className="text-sm font-black uppercase text-[#452016] font-display">
                Selection Order ({draft.selectionOrder.length})
              </h3>
              {myOrderEntry && (
                <span className="px-2 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black">
                  Your Pick: #{myOrderEntry.position}
                </span>
              )}
            </div>

            {draft.selectionOrder.length === 0 ? (
              <p className="text-xs text-[#6E3B1F] py-4">
                The random selection order has not been drawn by the host yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {draft.selectionOrder.map((entry) => {
                  const isMine = myTeamIds.includes(entry.teamId);
                  const isCurrent =
                    draft.status === 'SELECTION_IN_PROGRESS' &&
                    draft.currentTurnTeamId === entry.teamId;
                  return (
                    <div
                      key={entry.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                        isCurrent
                          ? 'bg-gradient-to-r from-[#8D1619] to-[#650F13] text-[#FFF7E6] border-[#F0C56C] shadow-lg'
                          : isMine
                            ? 'bg-[#075C4C]/15 border-[#075C4C] text-[#452016]'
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
                        <TeamShield
                          abbreviation={entry.team.abbreviation}
                          color={entry.team.color}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-black truncate">{entry.team.name}</p>
                          {isMine && (
                            <span
                              className={`text-[9px] font-black uppercase ${
                                isCurrent ? 'text-[#F0C56C]' : 'text-[#075C4C]'
                              }`}
                            >
                              YOUR FRANCHISE
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                          isCurrent
                            ? 'bg-[#F0C56C] text-[#3B090D] animate-pulse'
                            : entry.hasSelected
                              ? 'bg-emerald-700 text-white'
                              : 'bg-[#F4D79D]/60 text-[#6E3B1F]'
                        }`}
                      >
                        {isCurrent ? 'SELECTING' : entry.hasSelected ? 'DONE' : 'WAITING'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mystery Card Grid */}
          <div className="xl:col-span-8 parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-2">
              <h3 className="text-sm font-black uppercase text-[#452016] font-display">
                {draft.isRevealed
                  ? `Grand Reveal — ${draft.categoryLabel} Marquee Squad Allocations`
                  : `Mystery Cards (${draft.remainingCount} Available)`}
              </h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#6E3B1F]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#075C4C]" />
                <span>
                  {draft.isRevealed
                    ? 'Players automatically added to franchise squads'
                    : 'Host-controlled draft — identities stay sealed until Grand Reveal'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {draft.cards.map((card) => {
                const isMine = Boolean(
                  card.selectedByTeamId && myTeamIds.includes(card.selectedByTeamId)
                );
                return (
                  <MysteryMarqueeCard
                    key={card.id}
                    card={draft.isRevealed ? card : { ...card, player: null, playerId: null }}
                    categoryLabel={draft.categoryLabel}
                    assets={assets}
                    allocationFee={draft.allocationFee}
                    canSelect={false}
                    isMySelection={isMine}
                  />
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-8 text-center space-y-2">
          <Crown className="w-10 h-10 text-[#B77B28] mx-auto" />
          <h3 className="text-base font-black uppercase text-[#452016] font-display">
            Mystery Marquee Draft Coming Up
          </h3>
          <p className="text-xs text-[#6E3B1F] max-w-md mx-auto">
            The tournament host has not opened the {draft?.categoryLabel || effectiveCategoryKey} Mystery Marquee cards yet. Check back shortly!
          </p>
        </div>
      )}

      {/* Synchronized Random Order Draw Ceremony */}
      <RandomOrderCeremonyModal
        isOpen={showCeremonyModal}
        categoryLabel={draft?.categoryLabel || effectiveCategoryKey}
        tournamentName={context?.rootTournamentName || draft?.tournamentName || 'Tournament'}
        selectionOrder={draft?.selectionOrder || []}
        ceremonyBgImageUrl={assets.ceremonyBgImageUrl}
        isHost={false}
        onClose={() => setShowCeremonyModal(false)}
      />

      {/* Dedicated Full-Screen Live Selection & Reveal Stage (View-Only) */}
      {showFullscreenStage && draft && (
        <MarqueeLiveStageFullscreen
          draft={draft}
          categories={categories}
          connected={connected}
          isHost={false}
          myTeamIds={myTeamIds}
          onSelectCategory={(catKey) => setSelectedCategory(catKey)}
          onExit={() => setShowFullscreenStage(false)}
        />
      )}
    </div>
  );
}
