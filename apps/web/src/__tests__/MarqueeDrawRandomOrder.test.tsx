import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarqueeDraftSnapshotDto, MarqueeSelectionOrderDto } from '@auctionos/shared';
import {
  canDrawMarqueeRandomOrder,
  canLockMarqueeConfiguration,
  hasOfficialMarqueeOrder
} from '../lib/marqueeOrderState';
import { RandomOrderCeremonyModal } from '../components/marquee/RandomOrderCeremonyModal';
import { MarqueeLiveStageFullscreen } from '../components/marquee/MarqueeLiveStageFullscreen';

function makeTeams(count: number, prefix: string) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-team-${idx + 1}`,
    name: `${prefix} Franchise ${idx + 1}`,
    abbreviation: `${prefix[0]}${idx + 1}`,
    color: '#650F13',
    logoUrl: null
  }));
}

function makeOrderEntries(
  teams: ReturnType<typeof makeTeams>,
  hasSelected = false
): MarqueeSelectionOrderDto[] {
  return teams.map((team, idx) => ({
    id: `order-${team.id}`,
    position: idx + 1,
    teamId: team.id,
    team,
    hasSelected,
    isSkipped: false,
    selectedAt: hasSelected ? '2026-12-20T00:00:00.000Z' : null
  }));
}

function makeCategoryDraft(params: {
  categoryKey: 'MEN' | 'WOMEN' | 'LEGENDS';
  status: MarqueeDraftSnapshotDto['status'];
  participatingCount: number;
  directCount?: number;
  orderDrawnAt?: string | null;
  withSelectionOrder?: boolean;
  selectedCount?: number;
  currentTurnTeamId?: string | null;
}): MarqueeDraftSnapshotDto {
  const teams = makeTeams(params.participatingCount, params.categoryKey);
  const selectedCount = params.selectedCount || 0;
  const selectionOrder = params.withSelectionOrder ? makeOrderEntries(teams, false) : [];
  const totalCards = params.participatingCount;

  return {
    id: `draft-${params.categoryKey.toLowerCase()}`,
    tournamentId: `t-${params.categoryKey.toLowerCase()}`,
    tournamentName: `GOKUL CUP - ${params.categoryKey}`,
    categoryKey: params.categoryKey,
    categoryLabel: params.categoryKey,
    status: params.status,
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: params.participatingCount + (params.directCount || 0),
    version: 1,
    viewerRole: 'HOST',
    isRevealed: false,
    isFinalized: false,
    isPublicVisible: true,
    allocationFee: 0,
    participatingTeamIds: teams.map((t) => t.id),
    participatingTeams: teams,
    totalFranchises: params.participatingCount + (params.directCount || 0),
    totalCards,
    allocatedCount: selectedCount,
    requiredHiddenCount: totalCards,
    selectedCount,
    remainingCount: totalCards - selectedCount,
    orderDrawnAt: params.orderDrawnAt ?? null,
    currentTurnPosition: params.currentTurnTeamId ? 1 : null,
    currentTurnTeamId: params.currentTurnTeamId ?? null,
    currentTurnTeam: params.currentTurnTeamId ? teams[0] : null,
    cards: Array.from({ length: totalCards }, (_, i) => ({
      id: `${params.categoryKey}-card-${i + 1}`,
      cardNumber: i + 1,
      status: i < selectedCount ? 'SELECTED' : 'AVAILABLE',
      isAllocated: i < selectedCount,
      isMasked: true,
      allocationMethod: 'MANUAL',
      playerId: null,
      player: null,
      marqueeFee: null,
      selectedByTeamId: null,
      selectedByTeam: null
    })),
    directAllocations: Array.from({ length: params.directCount || 0 }, (_, idx) => ({
      id: `direct-${params.categoryKey}-${idx + 1}`,
      teamId: `direct-team-${idx + 1}`,
      targetTeamName: idx === 0 ? 'GCC Legends' : `Direct Franchise ${idx + 1}`,
      playerId: `direct-player-${idx + 1}`,
      allocationFee: 30000,
      isLinkedTeam: true
    })),
    selectionOrder,
    allocations: []
  };
}

test('marqueeOrderState accurately handles empty MEN, pre-draw WOMEN/LEGENDS, and locked drawn states', () => {
  const menPreparedEmpty = makeCategoryDraft({
    categoryKey: 'MEN',
    status: 'SELECTION_IN_PROGRESS',
    participatingCount: 9,
    directCount: 1,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  assert.equal(hasOfficialMarqueeOrder(menPreparedEmpty), false);
  assert.equal(canDrawMarqueeRandomOrder(menPreparedEmpty), true);
  assert.equal(canLockMarqueeConfiguration(menPreparedEmpty), false);

  const womenUnordered = makeCategoryDraft({
    categoryKey: 'WOMEN',
    status: 'CONFIGURATION_IN_PROGRESS',
    participatingCount: 4,
    directCount: 2,
    orderDrawnAt: null,
    withSelectionOrder: true
  });
  assert.equal(hasOfficialMarqueeOrder(womenUnordered), false);
  assert.equal(canLockMarqueeConfiguration(womenUnordered), true);
  assert.equal(canDrawMarqueeRandomOrder(womenUnordered), false);

  const womenLockedReady = makeCategoryDraft({
    categoryKey: 'WOMEN',
    status: 'CONFIGURATION_LOCKED',
    participatingCount: 4,
    directCount: 2,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  assert.equal(hasOfficialMarqueeOrder(womenLockedReady), false);
  assert.equal(canLockMarqueeConfiguration(womenLockedReady), false);
  assert.equal(canDrawMarqueeRandomOrder(womenLockedReady), true);

  const legendsDrawn = makeCategoryDraft({
    categoryKey: 'LEGENDS',
    status: 'ORDER_DRAWN',
    participatingCount: 3,
    orderDrawnAt: '2026-12-20T01:00:00.000Z',
    withSelectionOrder: true,
    currentTurnTeamId: 'LEGENDS-team-1'
  });
  assert.equal(hasOfficialMarqueeOrder(legendsDrawn), true);
  assert.equal(canDrawMarqueeRandomOrder(legendsDrawn), false);
});

test('RandomOrderCeremonyModal NEVER claims locked/synchronized when selectionOrder is empty', () => {
  const html = renderToStaticMarkup(
    <RandomOrderCeremonyModal
      isOpen={true}
      categoryLabel="MEN"
      tournamentName="Gokul Cup - Season 2"
      selectionOrder={[]}
      isHost={true}
      isOrderLocked={false}
      canDrawOrder={true}
      onDrawOrder={() => {}}
      onClose={() => {}}
    />
  );

  assert.doesNotMatch(html, /Official MEN Selection Order Locked/i);
  assert.doesNotMatch(html, /Persisted on server/i);
  assert.doesNotMatch(html, /Continue to Draft Board/i);
  assert.match(html, /Selection Order Not Drawn Yet/);
  assert.match(html, /Draw Random Order/);
  assert.match(html, />Close</);
});

test('RandomOrderCeremonyModal rejects pre-draw unverified WOMEN order without fake lock message', () => {
  const teams = makeTeams(4, 'WOMEN');
  const html = renderToStaticMarkup(
    <RandomOrderCeremonyModal
      isOpen={true}
      categoryLabel="WOMEN"
      tournamentName="Gokul Cup - Season 2"
      selectionOrder={makeOrderEntries(teams)}
      isHost={true}
      isOrderLocked={false}
      canDrawOrder={false}
      onClose={() => {}}
    />
  );

  assert.doesNotMatch(html, /Official WOMEN Selection Order Locked/i);
  assert.doesNotMatch(html, /Continue to Draft Board/i);
  assert.match(html, /Pending Official WOMEN Random Draw/i);
  assert.match(html, />Close</);
});

test('MarqueeLiveStageFullscreen renders Draw Random Order across MEN, WOMEN, LEGENDS and prevents re-draw once locked', () => {
  const menEmpty = makeCategoryDraft({
    categoryKey: 'MEN',
    status: 'SELECTION_IN_PROGRESS',
    participatingCount: 9,
    directCount: 1,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  const menHtml = renderToStaticMarkup(
    <MarqueeLiveStageFullscreen
      draft={menEmpty}
      isHost={true}
      onHostDrawOrder={() => {}}
      onHostLockConfig={() => {}}
    />
  );
  assert.match(menHtml, /Draw Random Order/);
  assert.match(menHtml, /MEN Official Mystery Cards \(9\)/);

  const womenUnordered = makeCategoryDraft({
    categoryKey: 'WOMEN',
    status: 'CONFIGURATION_IN_PROGRESS',
    participatingCount: 4,
    directCount: 2,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  const womenUnlockHtml = renderToStaticMarkup(
    <MarqueeLiveStageFullscreen
      draft={womenUnordered}
      isHost={true}
      onHostDrawOrder={() => {}}
      onHostLockConfig={() => {}}
    />
  );
  assert.match(womenUnlockHtml, /Lock Configuration/);

  const womenLocked = makeCategoryDraft({
    categoryKey: 'WOMEN',
    status: 'CONFIGURATION_LOCKED',
    participatingCount: 4,
    directCount: 2,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  const womenHtml = renderToStaticMarkup(
    <MarqueeLiveStageFullscreen
      draft={womenLocked}
      isHost={true}
      onHostDrawOrder={() => {}}
    />
  );
  assert.match(womenHtml, /Draw Random Order/);

  const legendsLocked = makeCategoryDraft({
    categoryKey: 'LEGENDS',
    status: 'CONFIGURATION_LOCKED',
    participatingCount: 3,
    orderDrawnAt: null,
    withSelectionOrder: false
  });
  const legendsHtml = renderToStaticMarkup(
    <MarqueeLiveStageFullscreen
      draft={legendsLocked}
      isHost={true}
      onHostDrawOrder={() => {}}
    />
  );
  assert.match(legendsHtml, /Draw Random Order/);

  const menAlreadyDrawn = makeCategoryDraft({
    categoryKey: 'MEN',
    status: 'ORDER_DRAWN',
    participatingCount: 9,
    directCount: 1,
    orderDrawnAt: '2026-12-20T01:00:00.000Z',
    withSelectionOrder: true,
    currentTurnTeamId: 'MEN-team-1'
  });
  const menDrawnHtml = renderToStaticMarkup(
    <MarqueeLiveStageFullscreen
      draft={menAlreadyDrawn}
      isHost={true}
      onHostDrawOrder={() => {}}
      onHostStartSelection={() => {}}
    />
  );
  assert.doesNotMatch(menDrawnHtml, /Draw Random Order/);
  assert.match(menDrawnHtml, /Start Card Selection/);
});
