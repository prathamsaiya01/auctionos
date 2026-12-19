'use client';

import React, { useMemo, useState } from 'react';
import {
  Crown,
  Sparkles,
  CheckCircle2,
  Clock,
  Shuffle,
  Play,
  Minimize2,
  Maximize2,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  Undo2,
  RotateCcw
} from 'lucide-react';
import { MarqueeDraftCardDto, MarqueeDraftSnapshotDto } from '@auctionos/shared';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import {
  canDrawMarqueeRandomOrder,
  canLockMarqueeConfiguration
} from '@/lib/marqueeOrderState';
import { MysteryMarqueeCard } from './MysteryMarqueeCard';
import { TeamShield } from '@/components/ui/TeamShield';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

export interface MarqueeLiveStageFullscreenProps {
  draft: MarqueeDraftSnapshotDto;
  categories?: Array<{
    categoryKey: string;
    categoryLabel: string;
    teamCount: number;
  }>;
  connected?: boolean;
  isHost?: boolean;
  myTeamIds?: string[];
  selectingBusy?: boolean;
  hostActionBusy?: string | null;
  onSelectCategory?: (categoryKey: string) => void;
  onHostAssignCard?: (card: MarqueeDraftCardDto) => Promise<void> | void;
  onHostLockConfig?: () => void;
  onHostDrawOrder?: () => void;
  onHostStartSelection?: () => void;
  onHostUndoSelection?: () => void;
  onHostResetDraft?: () => void;
  onHostTriggerReveal?: () => void;
  onHostFinalizeDraft?: () => void;
  onOwnerSelectCard?: (card: MarqueeDraftCardDto) => Promise<void> | void;
  onHostOpenManualAllocate?: () => void;
  onExit?: () => void;
  exitLabel?: string;
}

export function MarqueeLiveStageFullscreen({
  draft,
  categories = [],
  connected = true,
  isHost = false,
  myTeamIds = [],
  selectingBusy = false,
  hostActionBusy = null,
  onSelectCategory,
  onHostAssignCard,
  onHostLockConfig,
  onHostDrawOrder,
  onHostStartSelection,
  onHostUndoSelection,
  onHostResetDraft,
  onHostTriggerReveal,
  onHostFinalizeDraft,
  onOwnerSelectCard,
  onHostOpenManualAllocate,
  onExit,
  exitLabel = 'Exit Full-Screen Stage'
}: MarqueeLiveStageFullscreenProps) {
  const [confirmCard, setConfirmCard] = useState<MarqueeDraftCardDto | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const assets = useMemo(
    () =>
      getMarqueeAssetConfig({
        cardBackImageUrl: draft.cardBackImageUrl,
        cardFrontImageUrl: draft.cardFrontImageUrl,
        ceremonyBgImageUrl: draft.ceremonyBgImageUrl
      }),
    [draft]
  );

  const myPickedCard = useMemo(
    () =>
      draft.cards.find(
        (c) => c.selectedByTeamId && myTeamIds.includes(c.selectedByTeamId)
      ),
    [draft.cards, myTeamIds]
  );

  const isMyFranchiseTurn = Boolean(
    !isHost &&
      draft.status === 'SELECTION_IN_PROGRESS' &&
      draft.currentTurnTeamId &&
      myTeamIds.includes(draft.currentTurnTeamId) &&
      !myPickedCard
  );

  const hostCanAssignCard = Boolean(
    isHost &&
      draft.status === 'SELECTION_IN_PROGRESS' &&
      draft.currentTurnTeamId &&
      onHostAssignCard
  );

  const ownerCanSelectCard = Boolean(
    !isHost && isMyFranchiseTurn && onOwnerSelectCard
  );

  const canPickCard = hostCanAssignCard || ownerCanSelectCard;

  const totalCards = draft.cards.length;
  const gridColsClass =
    totalCards <= 5
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5';

  const handleConfirmCard = async () => {
    if (!confirmCard) return;
    setConfirmError(null);
    try {
      if (hostCanAssignCard && onHostAssignCard) {
        await onHostAssignCard(confirmCard);
      } else if (ownerCanSelectCard && onOwnerSelectCard) {
        await onOwnerSelectCard(confirmCard);
      }
      setConfirmCard(null);
    } catch (err: any) {
      setConfirmError(err?.message || 'Unable to lock mystery card.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 royal-stage-bg text-[#FFF7E6] overflow-y-auto flex flex-col">
      {/* Stadium Floodlight Flares */}
      <div className="fixed inset-0 floodlight-left pointer-events-none" />
      <div className="fixed inset-0 floodlight-right pointer-events-none" />
      {assets.ceremonyBgImageUrl && (
        <img
          src={assets.ceremonyBgImageUrl}
          alt="Ceremony Backdrop"
          className="fixed inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
        />
      )}

      <div className="relative z-10 flex-1 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 gap-4">
        {/* ================================================================ */}
        {/* TOP BROADCAST HEADER                                             */}
        {/* ================================================================ */}
        <header className="rounded-3xl bg-gradient-to-r from-[#4E0A0E]/95 via-[#650F13]/95 to-[#4E0A0E]/95 border-2 border-[#D99A27] px-4 sm:px-6 py-3.5 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/images/brand/auctionos-logo-color.png"
              alt="AuctionOS"
              className="h-9 sm:h-11 w-auto object-contain shrink-0"
            />
            <div className="h-7 w-px bg-[#D99A27]/45 hidden sm:block" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] border border-[#F0C56C]/60 text-[10px] font-black uppercase tracking-widest text-[#FFF7E6]">
                  MYSTERY MARQUEE PLAYER DRAFT
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#3B090D] text-[10px] font-black uppercase tracking-wider">
                  {draft.categoryLabel} Category
                </span>
              </div>
              <h1 className="text-lg sm:text-2xl font-black font-display uppercase tracking-wide text-[#FFF7E6] truncate mt-0.5">
                {draft.tournamentName}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {categories.length > 1 && onSelectCategory && (
              <div className="flex items-center gap-1.5 mr-1">
                {categories.map((cat) => (
                  <button
                    key={cat.categoryKey}
                    type="button"
                    onClick={() => onSelectCategory(cat.categoryKey)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase border cursor-pointer transition-all ${
                      cat.categoryKey === draft.categoryKey
                        ? 'bg-[#F0C56C] text-[#3B090D] border-[#FFF7E6]'
                        : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50 hover:border-[#F0C56C]'
                    }`}
                  >
                    {cat.categoryLabel}
                  </button>
                ))}
              </div>
            )}

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[10px] font-black uppercase">
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>{connected ? 'LIVE SYNCED' : 'SYNCING'}</span>
            </span>

            {isHost && canLockMarqueeConfiguration(draft) && onHostLockConfig && (
              <Button
                variant="emerald"
                size="sm"
                onClick={onHostLockConfig}
                isLoading={hostActionBusy === 'lock'}
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
              >
                Lock Configuration
              </Button>
            )}

            {isHost && canDrawMarqueeRandomOrder(draft) && onHostDrawOrder && (
              <Button
                variant="gold"
                size="sm"
                onClick={onHostDrawOrder}
                isLoading={hostActionBusy === 'draw'}
                icon={<Shuffle className="w-3.5 h-3.5" />}
              >
                Draw Random Order
              </Button>
            )}

            {isHost && draft.status === 'ORDER_DRAWN' && onHostStartSelection && (
              <Button
                variant="emerald"
                size="sm"
                onClick={onHostStartSelection}
                isLoading={hostActionBusy === 'start-selection'}
                icon={<Play className="w-3.5 h-3.5" />}
              >
                Start Card Selection
              </Button>
            )}

            {isHost && draft.status === 'SELECTION_IN_PROGRESS' && onHostOpenManualAllocate && (
              <button
                type="button"
                onClick={onHostOpenManualAllocate}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#781B20] to-[#410B12] hover:brightness-110 border-2 border-[#D4AF37] text-[#F8E6AE] text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Assign Card (Override)</span>
              </button>
            )}

            {isHost &&
              (draft.status === 'SELECTION_IN_PROGRESS' || draft.status === 'READY_FOR_REVEAL') &&
              draft.selectedCount > 0 &&
              onHostUndoSelection && (
                <button
                  type="button"
                  onClick={onHostUndoSelection}
                  disabled={hostActionBusy === 'undo-selection'}
                  className="px-3 py-2 rounded-xl bg-[#2A0609] hover:bg-[#3B090D] border border-[#F0C56C]/70 text-xs font-black uppercase tracking-wider text-[#F0C56C] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo Last Selection</span>
                </button>
              )}

            {isHost &&
              (draft.status === 'ORDER_DRAWN' ||
                draft.status === 'SELECTION_IN_PROGRESS' ||
                draft.status === 'READY_FOR_REVEAL') &&
              onHostResetDraft && (
                <button
                  type="button"
                  onClick={onHostResetDraft}
                  disabled={hostActionBusy === 'reset'}
                  className="px-3 py-2 rounded-xl bg-[#2A0609] hover:bg-[#3B090D] border border-[#B77B28]/70 text-xs font-black uppercase tracking-wider text-[#F4D79D] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Marquee Draft</span>
                </button>
              )}

            {isHost && draft.status === 'READY_FOR_REVEAL' && onHostTriggerReveal && (
              <Button
                variant="primary"
                size="sm"
                onClick={onHostTriggerReveal}
                isLoading={hostActionBusy === 'reveal'}
                icon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Grand Reveal
              </Button>
            )}

            {isHost && draft.status === 'REVEALED' && !draft.isFinalized && onHostFinalizeDraft && (
              <Button
                variant="emerald"
                size="sm"
                onClick={onHostFinalizeDraft}
                isLoading={hostActionBusy === 'finalize'}
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              >
                Finalize Allocations
              </Button>
            )}

            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="px-3.5 py-2 rounded-xl bg-[#2A0609] hover:bg-[#3B090D] border border-[#B77B28]/70 text-xs font-black uppercase tracking-wider text-[#F4D79D] hover:text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>{exitLabel}</span>
              </button>
            )}
          </div>
        </header>

        {/* ================================================================ */}
        {/* CURRENT FRANCHISE SELECTION SPOTLIGHT BANNER                     */}
        {/* ================================================================ */}
        <section
          className={`rounded-2xl border-2 px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl ${
            hostCanAssignCard
              ? 'bg-gradient-to-r from-[#075C4C] via-[#096E5B] to-[#073D35] border-[#F0C56C]'
              : isMyFranchiseTurn
                ? 'bg-gradient-to-r from-[#075C4C] via-[#096E5B] to-[#073D35] border-[#F0C56C]'
                : draft.isRevealed
                  ? 'bg-gradient-to-r from-[#650F13] via-[#8D1619] to-[#650F13] border-[#F0C56C]'
                  : 'bg-[#2A0609]/92 border-[#B77B28]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F0C56C] text-[#3B090D] flex items-center justify-center shrink-0 shadow">
              {draft.isRevealed ? (
                <Sparkles className="w-5 h-5" />
              ) : draft.status === 'SELECTION_IN_PROGRESS' ? (
                <Crown className="w-5 h-5" />
              ) : (
                <Clock className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F0C56C] block">
                {draft.isFinalized
                  ? 'GRAND REVEAL & FINALIZATION COMPLETE'
                  : draft.isRevealed
                    ? 'SIMULTANEOUS GRAND REVEAL COMPLETE • AWAITING FINALIZATION'
                    : draft.status === 'READY_FOR_REVEAL'
                      ? 'ALL FRANCHISES LOCKED • PREPARING GRAND REVEAL'
                      : hostCanAssignCard
                        ? 'HOST TURN CONTROL • SELECT HIDDEN CARD'
                        : ownerCanSelectCard
                          ? 'YOUR FRANCHISE TURN • SELECT MYSTERY CARD NOW'
                          : isMyFranchiseTurn
                            ? 'YOUR FRANCHISE TURN • LOCK YOUR CARD'
                            : draft.status === 'SELECTION_IN_PROGRESS'
                              ? 'CURRENTLY SELECTING • LIVE TURN'
                              : draft.status.replace(/_/g, ' ')}
              </span>

              {draft.status === 'SELECTION_IN_PROGRESS' && draft.currentTurnTeam ? (
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="text-base sm:text-xl font-black font-display uppercase text-[#FFF7E6] truncate">
                    Position #{draft.currentTurnPosition} — {draft.currentTurnTeam.name}
                  </span>
                  {canPickCard ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F0C56C] text-[#3B090D] text-[10px] font-black uppercase animate-pulse">
                      {hostCanAssignCard
                        ? 'Click Any Available Card to Assign'
                        : 'Click Any Available Card to Lock Your Pick'}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1A0305]/85 border border-[#F0C56C]/60 text-[#F0C56C] text-[10px] font-black uppercase">
                      Selecting Card...
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-sm sm:text-base font-black text-[#FFF7E6] uppercase font-display">
                  {draft.isFinalized
                    ? `All ${draft.allocations.length} ${draft.categoryLabel} Marquee Players Finalized to Squads`
                    : draft.isRevealed
                      ? `All ${draft.cards.length} ${draft.categoryLabel} Mystery Cards Revealed (Confirm Finalize to Commit Purses)`
                      : draft.status === 'READY_FOR_REVEAL'
                        ? 'Waiting for the Host to trigger the Grand Reveal Ceremony'
                        : `${draft.selectedCount} of ${draft.totalCards} Mystery Cards Selected`}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-black shrink-0">
            <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/85 border border-[#B77B28]/60">
              <span className="text-[#F4D79D] mr-1.5">SELECTED:</span>
              <span className="text-emerald-300 tabular-nums">
                {draft.selectedCount}/{draft.totalCards}
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/85 border border-[#B77B28]/60">
              <span className="text-[#F4D79D] mr-1.5">FEE:</span>
              <span className="text-[#F0C56C] tabular-nums">
                ₹{draft.allocationFee.toLocaleString()}
              </span>
            </div>
          </div>
        </section>

        {/* ================================================================ */}
        {/* MAIN FULL-SCREEN STAGE: SELECTION ORDER + MYSTERY CARD GRID      */}
        {/* ================================================================ */}
        <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Selection Order Column */}
          <aside className="xl:col-span-3 rounded-3xl bg-[#260406]/90 border-2 border-[#B77B28]/80 p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-[#B77B28]/35 pb-2">
              <h2 className="text-xs font-black uppercase tracking-widest text-[#F0C56C]">
                Selection Order ({draft.selectionOrder.length})
              </h2>
              <span className="text-[10px] font-mono text-[#F4D79D]">
                {draft.remainingCount} Left
              </span>
            </div>

            {draft.selectionOrder.length === 0 ? (
              <p className="text-xs text-[#F4D79D]/80 py-6 text-center">
                Awaiting random selection order draw.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2 max-h-[65vh] overflow-y-auto pr-1">
                {draft.selectionOrder.map((entry) => {
                  const isCurrent =
                    draft.status === 'SELECTION_IN_PROGRESS' &&
                    draft.currentTurnTeamId === entry.teamId;
                  const isMine = myTeamIds.includes(entry.teamId);
                  return (
                    <div
                      key={entry.id}
                      className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                        isCurrent
                          ? 'bg-gradient-to-r from-[#B51E22] to-[#650F13] border-[#F0C56C] shadow-lg'
                          : isMine
                            ? 'bg-[#075C4C]/40 border-emerald-400/70'
                            : entry.hasSelected
                              ? 'bg-[#1B0305]/90 border-[#D99A27]/60'
                              : 'bg-[#1A0305]/60 border-[#B77B28]/30 opacity-85'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg font-mono font-black text-[11px] flex items-center justify-center shrink-0 ${
                            isCurrent
                              ? 'bg-[#F0C56C] text-[#3B090D]'
                              : 'bg-[#3B090D] text-[#F0C56C] border border-[#B77B28]/50'
                          }`}
                        >
                          {entry.position}
                        </span>
                        <TeamShield abbreviation={entry.team.abbreviation} name={entry.team.name} color={entry.team.color} logoUrl={entry.team.logoUrl} size="sm" customSize={{ width: 24, height: 24 }} />
                        <span className="text-xs font-black truncate text-[#FFF7E6]">
                          {entry.team.name}
                        </span>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                          isCurrent
                            ? 'bg-[#F0C56C] text-[#3B090D] animate-pulse'
                            : entry.hasSelected
                              ? 'bg-[#075C4C] text-emerald-200 border border-emerald-400/50'
                              : 'bg-white/10 text-[#F4D79D]/75'
                        }`}
                      >
                        {isCurrent ? 'SELECTING' : entry.hasSelected ? 'DONE' : 'WAIT'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Official Mystery Cards Grid */}
          <main className="xl:col-span-9 rounded-3xl bg-[#220305]/85 border-2 border-[#B77B28]/80 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#F0C56C]" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-[#FFF7E6] font-display">
                  {draft.isRevealed
                    ? `${draft.categoryLabel} Grand Reveal Showcase`
                    : `${draft.categoryLabel} Official Mystery Cards (${draft.totalCards})`}
                </h2>
              </div>
              <span className="text-[11px] font-bold text-[#F4D79D]">
                {draft.isFinalized
                  ? 'All players revealed & allocated to franchise squads'
                  : draft.isRevealed
                    ? 'Cards revealed — awaiting final host commit to franchise purses'
                    : 'Original mystery artwork preserved — player identities hidden'}
              </span>
            </div>

            {draft.directAllocations && draft.directAllocations.length > 0 && (
              <div className="p-3 rounded-2xl bg-[#1A0305]/85 border border-[#D99A27] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[9px] font-black uppercase tracking-wider text-[#F0C56C] block">
                    Confirmed Direct Marquee Allocation (Excluded from Hidden Cards)
                  </span>
                  {draft.directAllocations.map((d) => (
                    <p key={d.id} className="text-xs font-black text-[#FFF7E6]">
                      {d.player?.fullName || 'Marquee Player'} →{' '}
                      <span className="text-emerald-300">
                        {d.team?.name || d.targetTeamName || 'Pending Franchise'}
                      </span>{' '}
                      <span className="font-mono text-[#F0C56C]">
                        (₹{d.allocationFee.toLocaleString()})
                      </span>
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className={`grid ${gridColsClass} gap-3 sm:gap-4 justify-items-center`}>
              {draft.cards.map((card) => {
                const isMine = Boolean(
                  card.selectedByTeamId && myTeamIds.includes(card.selectedByTeamId)
                );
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
                    showManualBadge={isHost}
                    canSelect={canPickCard && card.status === 'AVAILABLE'}
                    isMySelection={isMine}
                    isSelectingBusy={selectingBusy}
                    onSelectCard={(c) => {
                      if (!canPickCard) return;
                      setConfirmError(null);
                      setConfirmCard(c);
                    }}
                  />
                );
              })}
            </div>
          </main>
        </div>
      </div>

      {/* Confirmation Dialog for Host / Active Owner Card Assignment from Full-Screen Stage */}
      <Modal
        isOpen={Boolean(confirmCard && canPickCard && draft.currentTurnTeam)}
        onClose={() => setConfirmCard(null)}
        title={isHost ? 'Confirm Marquee Card Assignment' : 'Confirm Your Mystery Card Selection'}
      >
        {confirmCard && draft.currentTurnTeam && (
          <div className="space-y-4 text-[#452016]">
            <p className="text-sm font-black text-[#781B20]">
              {isHost
                ? `Assign this Marquee Card (Card #${String(confirmCard.cardNumber).padStart(2, '0')}) to ${draft.currentTurnTeam.name}?`
                : `Lock Mystery Card #${String(confirmCard.cardNumber).padStart(2, '0')} for ${draft.currentTurnTeam.name}?`}
            </p>
            <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#6E3B1F] space-y-1">
              <p>• Card #{String(confirmCard.cardNumber).padStart(2, '0')} will immediately lock with {draft.currentTurnTeam.name}&apos;s logo.</p>
              <p>• Player identity remains sealed until the Host triggers Grand Reveal.</p>
              <p>• The draft will automatically move to the next franchise&apos;s turn.</p>
            </div>
            {confirmError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{confirmError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmCard(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmCard}
                isLoading={selectingBusy}
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                {isHost ? `Assign Card to ${draft.currentTurnTeam.name}` : 'Lock My Card'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
