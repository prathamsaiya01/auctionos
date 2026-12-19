import { MarqueeDraftSnapshotDto } from '@auctionos/shared';

/**
 * Returns true only when a persisted, officially locked/drawn selection order exists
 * for the marquee draft category (never for empty arrays or pre-draw placeholders).
 */
export function hasOfficialMarqueeOrder(draft?: MarqueeDraftSnapshotDto | null): boolean {
  if (!draft) return false;
  if (!Array.isArray(draft.selectionOrder) || draft.selectionOrder.length === 0) {
    return false;
  }

  return Boolean(
    draft.orderDrawnAt ||
      draft.status === 'ORDER_DRAWN' ||
      draft.status === 'READY_FOR_REVEAL' ||
      draft.status === 'REVEAL_IN_PROGRESS' ||
      draft.status === 'REVEALED' ||
      draft.status === 'COMPLETED' ||
      (draft.selectedCount || 0) > 0
  );
}

/**
 * Returns true when an authorized host can trigger Draw Random Order for the category:
 * - Configuration is locked and no official selection order has been drawn yet, OR
 * - Cards were prepared into SELECTION_IN_PROGRESS with zero selection order entries and zero selections.
 */
export function canDrawMarqueeRandomOrder(draft?: MarqueeDraftSnapshotDto | null): boolean {
  if (!draft?.id) return false;
  if (draft.isRevealed || draft.isFinalized) return false;
  if (draft.selectionMode === 'PENDING_CONFIRMATION') return false;

  const participatingCount =
    draft.participatingTeamIds?.length || draft.participatingTeams?.length || 0;
  if (participatingCount < 2) return false;

  if (draft.status === 'CONFIGURATION_LOCKED') {
    return !hasOfficialMarqueeOrder(draft);
  }

  if (draft.status === 'SELECTION_IN_PROGRESS') {
    return (
      !hasOfficialMarqueeOrder(draft) &&
      (draft.selectionOrder?.length || 0) === 0 &&
      (draft.selectedCount || 0) === 0 &&
      !draft.currentTurnTeamId
    );
  }

  return false;
}

/**
 * Returns true when a draft in CONFIGURATION_IN_PROGRESS already has matching cards and
 * participating franchises ready to lock before drawing a random order.
 */
export function canLockMarqueeConfiguration(draft?: MarqueeDraftSnapshotDto | null): boolean {
  if (!draft?.id) return false;
  if (draft.isRevealed || draft.isFinalized) return false;
  if (draft.selectionMode === 'PENDING_CONFIRMATION') return false;
  if (draft.status !== 'CONFIGURATION_IN_PROGRESS') return false;

  const participatingCount =
    draft.participatingTeamIds?.length || draft.participatingTeams?.length || 0;
  if (participatingCount < 2) return false;

  return (draft.cards?.length || 0) === participatingCount;
}
