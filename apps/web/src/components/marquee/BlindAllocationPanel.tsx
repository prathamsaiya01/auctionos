'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wand2
} from 'lucide-react';
import {
  MarqueeAllocationStageLabel,
  MarqueeDraftCardDto,
  MarqueeDraftSnapshotDto
} from '@auctionos/shared';
import { Button } from '@/components/ui/Button';
import { TeamShield } from '@/components/ui/TeamShield';

export interface BlindAllocationPanelProps {
  draft?: MarqueeDraftSnapshotDto | null;
  categoryKey: string;
  categoryLabel: string;
  busyAction?: string | null;
  onAutoFill: () => void;
  onPrepareCards?: () => void;
  onAssignFranchise?: (card: MarqueeDraftCardDto) => void;
  onOpenReset: () => void;
  onOpenReveal: () => void;
  onOpenFinalize: () => void;
}

export function resolveBlindAllocationStageLabel(
  draft?: MarqueeDraftSnapshotDto | null
): MarqueeAllocationStageLabel {
  if (draft?.blindPool?.allocationStageLabel) {
    return draft.blindPool.allocationStageLabel;
  }
  if (!draft) return 'Waiting for Allocation';
  if (draft.isRevealed || draft.status === 'REVEALED' || draft.status === 'COMPLETED') {
    return 'Revealed';
  }
  if (draft.status === 'READY_FOR_REVEAL' || draft.status === 'REVEAL_IN_PROGRESS') {
    return 'Ready for Grand Reveal';
  }
  const required = draft.requiredHiddenCount ?? draft.totalCards ?? 0;
  const allocated =
    draft.allocatedCount ??
    draft.cards.filter((c) => Boolean(c.isAllocated || c.playerId || c.status !== 'AVAILABLE')).length;
  if (required > 0 && allocated >= required) {
    return 'Allocation Complete';
  }
  if (allocated > 0 || draft.status === 'SELECTION_IN_PROGRESS' || draft.status === 'ORDER_DRAWN') {
    return 'Allocating Players';
  }
  return 'Waiting for Allocation';
}

export function BlindAllocationPanel({
  draft,
  categoryKey,
  categoryLabel,
  busyAction = null,
  onAutoFill,
  onPrepareCards,
  onAssignFranchise,
  onOpenReset,
  onOpenReveal,
  onOpenFinalize
}: BlindAllocationPanelProps) {
  const isRevealed = Boolean(draft?.isRevealed);
  const isFinalized = Boolean(draft?.isFinalized);
  const isConfigurationLocked = draft?.status === 'CONFIGURATION_LOCKED';
  const cards: MarqueeDraftCardDto[] = draft?.cards || [];
  const requiredCount =
    draft?.blindPool?.requiredHiddenCount ??
    draft?.requiredHiddenCount ??
    (cards.length > 0 ? cards.length : categoryKey === 'MEN' ? 9 : categoryKey === 'WOMEN' ? 6 : 3);
  const allocatedCount =
    draft?.blindPool?.allocatedHiddenCount ??
    draft?.allocatedCount ??
    cards.filter((c) => Boolean(c.isAllocated || c.selectedByTeamId || c.status !== 'AVAILABLE')).length;
  const isComplete = requiredCount > 0 && allocatedCount >= requiredCount;
  const stageLabel = resolveBlindAllocationStageLabel(draft);
  const isReadyForReveal = draft?.status === 'READY_FOR_REVEAL' && isComplete && !isRevealed;
  const canAssignCards = Boolean(
    onAssignFranchise && !isRevealed && !isFinalized && !isConfigurationLocked
  );
  const canPrepareSealedCards = Boolean(
    onPrepareCards &&
      !isRevealed &&
      !isFinalized &&
      (!draft?.id || draft.status === 'NOT_CONFIGURED' || draft.status === 'CONFIGURATION_IN_PROGRESS' || cards.length === 0)
  );

  const displayCards: MarqueeDraftCardDto[] =
    cards.length > 0
      ? cards
      : Array.from({ length: requiredCount }, (_, idx) => ({
          id: `placeholder-card-${idx + 1}`,
          cardNumber: idx + 1,
          status: 'AVAILABLE',
          isAllocated: false,
          isMasked: true,
          playerId: null,
          player: null,
          marqueeFee: null
        }));

  const normalizedHeading = `${String(categoryLabel || categoryKey).replace(/'S$/i, '').toUpperCase()} DRAFT`;

  return (
    <div className="parchment-surface rounded-3xl p-5 sm:p-6 border-2 border-[#D99A27] flex flex-col justify-between space-y-5 shadow-xl">
      <div className="space-y-4">
        {/* Header Row: Category Title, Status Label, Progress Pill & Primary Auto-Fill */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B77B28]/35 pb-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#650F13] text-[#F0C56C] border border-[#D99A27] text-[9px] font-black uppercase tracking-wider">
                <Lock className="w-3 h-3" />
                <span>BLIND MYSTERY ALLOCATION</span>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                  isRevealed
                    ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]'
                    : isReadyForReveal || isComplete
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                      : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}
              >
                {stageLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <h3 className="text-base sm:text-lg font-black uppercase text-[#452016] font-display tracking-wide">
                {normalizedHeading}
              </h3>
              <span
                data-testid="blind-allocation-progress"
                className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-black border ${
                  isComplete
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-[#FFF7E6] text-[#8D1619] border-[#B77B28]/60'
                }`}
              >
                {allocatedCount}/{requiredCount} allocated
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canPrepareSealedCards && (
              <Button
                variant="outline"
                size="sm"
                onClick={onPrepareCards}
                isLoading={busyAction === 'prepare-cards'}
                disabled={requiredCount < 2}
                icon={<UserPlus className="w-3.5 h-3.5" />}
                className="font-black uppercase tracking-wider"
              >
                Prepare Cards
              </Button>
            )}

            {!isComplete && !isRevealed && !isFinalized && (
              <Button
                variant="gold"
                size="sm"
                onClick={onAutoFill}
                isLoading={busyAction === 'auto-fill'}
                disabled={requiredCount < 2}
                icon={<Wand2 className="w-3.5 h-3.5" />}
                className="font-black uppercase tracking-wider shadow-md"
              >
                Auto-Fill
              </Button>
            )}

            {draft?.id && (allocatedCount > 0 || cards.length > 0) && !isRevealed && !isFinalized && (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenReset}
                disabled={busyAction === 'reset-blind'}
                icon={<RotateCcw className="w-3.5 h-3.5" />}
              >
                Reset Allocation
              </Button>
            )}
          </div>
        </div>

        {/* Masked Mystery Card Grid (NEVER renders hidden names or dropdowns pre-reveal) */}
        {requiredCount < 2 ? (
          <p className="text-xs font-bold text-[#8D1619] py-6 text-center">
            At least 2 participating franchises are required for blind mystery card allocation.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {displayCards.map((card) => {
              const cardNumPadded = String(card.cardNumber).padStart(2, '0');
              const isCardAssigned = Boolean(
                card.isAllocated || card.selectedByTeamId || card.status !== 'AVAILABLE'
              );
              const assignedTeam = card.selectedByTeam || null;
              const revealedPlayerName = isRevealed ? card.player?.fullName : null;
              const revealedTeamName = isRevealed ? card.selectedByTeam?.name : null;

              return (
                <div
                  key={card.id || cardNumPadded}
                  data-testid={`blind-card-${cardNumPadded}`}
                  className={`p-3.5 rounded-2xl border-2 text-center flex flex-col items-center justify-between gap-2 transition-all min-w-0 ${
                    isRevealed && revealedPlayerName
                      ? 'bg-gradient-to-b from-[#650F13] to-[#3B090D] border-[#F0C56C] text-[#FFF7E6] shadow-md'
                      : isCardAssigned
                        ? 'bg-[#FFFDF7] border-[#075C4C]/45 text-[#452016] shadow-xs'
                        : 'bg-[#FFF7E6]/70 border-[#B77B28]/45 text-[#6E3B1F]'
                  }`}
                >
                  <div className="flex flex-col items-center gap-1.5 w-full min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isRevealed && revealedPlayerName
                          ? 'bg-[#F0C56C] text-[#3B090D]'
                          : isCardAssigned
                            ? 'bg-[#075C4C]/10 text-[#075C4C] border border-[#075C4C]/30'
                            : 'bg-[#650F13]/10 text-[#8D1619] border border-[#B77B28]/40'
                      }`}
                    >
                      {isRevealed && revealedPlayerName ? (
                        <Sparkles className="w-4 h-4" />
                      ) : isCardAssigned ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                    </div>

                    <span className="font-mono text-sm font-black tracking-tight">
                      #{cardNumPadded}
                    </span>

                    {isRevealed && revealedPlayerName ? (
                      <div className="space-y-0.5 min-w-0 w-full">
                        <p className="text-xs font-black text-[#F0C56C] truncate">
                          {revealedPlayerName}
                        </p>
                        <p className="text-[10px] font-bold text-[#FFF7E6]/90 truncate">
                          {revealedTeamName || 'Allocated'}
                        </p>
                      </div>
                    ) : (
                      <>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isCardAssigned
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}
                        >
                          {isCardAssigned ? 'Assigned' : 'Unassigned'}
                        </span>

                        {assignedTeam ? (
                          <div className="flex items-center justify-center gap-1.5 px-2 py-1 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45 max-w-full min-w-0">
                            {assignedTeam.logoUrl ? (
                              <img
                                src={assignedTeam.logoUrl}
                                alt={assignedTeam.name}
                                className="w-4 h-4 rounded object-contain shrink-0"
                              />
                            ) : (
                              <TeamShield
                                abbreviation={assignedTeam.abbreviation}
                                color={assignedTeam.color}
                                size="sm"
                              />
                            )}
                            <span className="text-[10px] font-black text-[#452016] truncate">
                              {assignedTeam.name}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#6E3B1F]/80">
                            {isCardAssigned ? 'Identity Sealed' : 'Pending Franchise'}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {canAssignCards && (
                    <button
                      type="button"
                      data-testid={`assign-franchise-btn-${cardNumPadded}`}
                      disabled={busyAction === 'assign-franchise' || busyAction === 'prepare-cards'}
                      onClick={() => onAssignFranchise?.(card)}
                      className="w-full px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider bg-[#650F13] hover:bg-[#8D1619] text-[#F0C56C] border border-[#D99A27]/70 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {assignedTeam ? 'Change Franchise' : 'Assign Franchise'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[11px] font-semibold text-[#6E3B1F] flex items-center gap-1.5 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#075C4C] shrink-0" />
          <span>
            Player identities remain encrypted/hidden from host-facing responses until authorized reveal.
          </span>
        </p>
      </div>

      {/* Grand Reveal / Finalize Footer Strip matching expected final behaviour */}
      <div className="pt-4 border-t border-[#B77B28]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-black uppercase text-[#452016] font-display">
              Grand Reveal
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                isFinalized
                  ? 'bg-emerald-700 text-white border-emerald-500'
                  : isRevealed
                    ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]'
                    : isReadyForReveal
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-[#FFF7E6] text-[#6E3B1F] border-[#B77B28]/50'
              }`}
            >
              {isFinalized
                ? 'Finalized'
                : isRevealed
                  ? 'Revealed'
                  : isReadyForReveal
                    ? 'Ready'
                    : 'Locked Until Complete'}
            </span>
          </div>
          <p className="text-[11px] text-[#6E3B1F] font-medium">
            {isFinalized
              ? 'All marquee players are revealed, added to squads, and purses deducted once.'
              : isRevealed
                ? 'Authorized reveal published across all screens. Click Finalize Allocations to commit squads and purses.'
                : 'The host knows all cards are allocated, but cannot see the names behind them.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isRevealed && (
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenReveal}
              disabled={!isReadyForReveal || busyAction === 'reveal'}
              isLoading={busyAction === 'reveal'}
              icon={<Sparkles className="w-3.5 h-3.5" />}
              className="font-black uppercase tracking-wider shadow-lg"
            >
              Grand Reveal
            </Button>
          )}
          {isRevealed && !isFinalized && (
            <Button
              variant="emerald"
              size="sm"
              onClick={onOpenFinalize}
              isLoading={busyAction === 'finalize'}
              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              className="font-black uppercase tracking-wider shadow-lg"
            >
              Finalize Allocations
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
