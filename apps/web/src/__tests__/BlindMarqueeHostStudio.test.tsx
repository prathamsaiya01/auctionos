import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BlindAllocationPanel } from '../components/marquee/BlindAllocationPanel';
import { MysteryMarqueeCard } from '../components/marquee/MysteryMarqueeCard';
import { getMarqueeAssetConfig } from '../lib/marqueeAssets';
import { MarqueeDraftSnapshotDto } from '@auctionos/shared';

function makePreRevealMenDraft(allocated: boolean): MarqueeDraftSnapshotDto {
  return {
    id: allocated ? 'draft-men-1' : null,
    tournamentId: 't-men',
    tournamentName: 'GOKUL CUP – MEN',
    categoryKey: 'MEN',
    categoryLabel: 'MEN',
    status: allocated ? 'READY_FOR_REVEAL' : 'NOT_CONFIGURED',
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 10,
    version: 1,
    viewerRole: 'HOST',
    isRevealed: false,
    isFinalized: false,
    isPublicVisible: true,
    allocationFee: 0,
    participatingTeamIds: [],
    participatingTeams: [],
    totalFranchises: 10,
    totalCards: 9,
    allocatedCount: allocated ? 9 : 0,
    requiredHiddenCount: 9,
    selectedCount: allocated ? 9 : 0,
    remainingCount: allocated ? 0 : 9,
    blindPool: {
      categoryKey: 'MEN',
      strictRosterEnforced: true,
      eligiblePoolCount: 9,
      requiredHiddenCount: 9,
      allocatedHiddenCount: allocated ? 9 : 0,
      unassignedHiddenCount: allocated ? 0 : 9,
      directAllocationCount: 1,
      isAllocationComplete: allocated,
      allocationStageLabel: allocated ? 'Ready for Grand Reveal' : 'Waiting for Allocation'
    },
    currentTurnPosition: null,
    currentTurnTeamId: null,
    currentTurnTeam: null,
    cards: Array.from({ length: 9 }, (_, i) => ({
      id: `card-${i + 1}`,
      cardNumber: i + 1,
      status: allocated ? 'SELECTED' : 'AVAILABLE',
      isAllocated: allocated,
      isMasked: true,
      allocationMethod: 'AUTO_FILL',
      playerId: null,
      player: null,
      marqueeFee: null,
      selectedByTeamId: null,
      selectedByTeam: null
    })),
    directAllocations: [
      {
        id: 'direct-ankur',
        teamId: 'team-gccl',
        targetTeamName: 'GCC Legends',
        playerId: 'p-ankur',
        allocationFee: 30000,
        isLinkedTeam: true
      }
    ],
    selectionOrder: [],
    allocations: []
  };
}

test('BlindAllocationPanel renders Waiting for Allocation + Auto-Fill with zero player dropdowns when unallocated', () => {
  const html = renderToStaticMarkup(
    <BlindAllocationPanel
      draft={makePreRevealMenDraft(false)}
      categoryKey="MEN"
      categoryLabel="MEN"
      onAutoFill={() => {}}
      onOpenReset={() => {}}
      onOpenReveal={() => {}}
      onOpenFinalize={() => {}}
    />
  );

  assert.match(html, /MEN DRAFT/);
  assert.match(html, /0\/9 allocated/);
  assert.match(html, /Waiting for Allocation/);
  assert.match(html, /Auto-Fill/);
  assert.match(html, /#01/);
  assert.match(html, /#09/);
  assert.match(html, /Unassigned/);
  assert.doesNotMatch(html, /<select/);
  assert.doesNotMatch(html, /Fenil|Yug|Ronak|Sameer|Priyank|Dhairya Chheda/);
});

test('BlindAllocationPanel renders 9/9 allocated, Ready for Grand Reveal, masked cards #01..#09, and ZERO hidden player names pre-reveal', () => {
  const html = renderToStaticMarkup(
    <BlindAllocationPanel
      draft={makePreRevealMenDraft(true)}
      categoryKey="MEN"
      categoryLabel="MEN"
      onAutoFill={() => {}}
      onOpenReset={() => {}}
      onOpenReveal={() => {}}
      onOpenFinalize={() => {}}
    />
  );

  assert.match(html, /MEN DRAFT/);
  assert.match(html, /9\/9 allocated/);
  assert.match(html, /Ready for Grand Reveal/);
  assert.match(html, /Assigned/);
  assert.match(html, /Grand Reveal/);
  assert.match(html, /Reset Allocation/);
  assert.match(html, /Player identities remain encrypted\/hidden from host-facing responses until authorized reveal\./);
  assert.doesNotMatch(html, /<select/);
  assert.doesNotMatch(html, /Shashank|Sameer|Vaibhav|Fenil|Yug|Ronak|Nihal|Priyank|Karan|Dhairya/);
});

test('BlindAllocationPanel reveals allocated players and teams only after Grand Reveal', () => {
  const revealedDraft: MarqueeDraftSnapshotDto = {
    ...makePreRevealMenDraft(true),
    status: 'REVEALED',
    isRevealed: true,
    blindPool: {
      categoryKey: 'MEN',
      strictRosterEnforced: true,
      eligiblePoolCount: 9,
      requiredHiddenCount: 9,
      allocatedHiddenCount: 9,
      unassignedHiddenCount: 0,
      directAllocationCount: 1,
      isAllocationComplete: true,
      allocationStageLabel: 'Revealed'
    },
    cards: [
      {
        id: 'card-1',
        cardNumber: 1,
        status: 'REVEALED',
        isAllocated: true,
        isMasked: false,
        playerId: 'p-sameer',
        selectedByTeamId: 't-solar',
        selectedByTeam: { id: 't-solar', name: 'Solar Strikers', abbreviation: 'SLR' },
        player: {
          id: 'p-sameer',
          playerNumber: 40,
          fullName: 'Sameer Bhailal Shah',
          role: 'ALL_ROUNDER',
          playerCategory: 'MEN',
          basePrice: 2000,
          marqueePrice: 20000,
          allocationStatus: 'AVAILABLE'
        }
      }
    ]
  };

  const html = renderToStaticMarkup(
    <BlindAllocationPanel
      draft={revealedDraft}
      categoryKey="MEN"
      categoryLabel="MEN"
      onAutoFill={() => {}}
      onOpenReset={() => {}}
      onOpenReveal={() => {}}
      onOpenFinalize={() => {}}
    />
  );

  assert.match(html, /Revealed/);
  assert.match(html, /Sameer Bhailal Shah/);
  assert.match(html, /Solar Strikers/);
  assert.match(html, /Finalize Allocations/);
});

test('MysteryMarqueeCard masks AUTO_FILL card before reveal without leaking player identity or hidden team', () => {
  const html = renderToStaticMarkup(
    <MysteryMarqueeCard
      card={{
        id: 'c1',
        cardNumber: 3,
        status: 'SELECTED',
        allocationMethod: 'AUTO_FILL',
        playerId: null,
        player: null,
        selectedByTeamId: null,
        selectedByTeam: null
      }}
      categoryLabel="MEN"
      assets={getMarqueeAssetConfig({})}
      canSelect={false}
    />
  );

  assert.match(html, /ASSIGNED/);
  assert.match(html, /Identity Sealed/);
  assert.doesNotMatch(html, /Sameer|Priyank|Fenil|Yug|Ronak/);
});

test('BlindAllocationPanel shows Assign Franchise / Change Franchise and assigned franchise logo/name pre-reveal without leaking players', () => {
  const baseDraft = makePreRevealMenDraft(false);
  const manualDraft: MarqueeDraftSnapshotDto = {
    ...baseDraft,
    id: 'draft-manual-1',
    status: 'SELECTION_IN_PROGRESS',
    allocatedCount: 1,
    selectedCount: 1,
    blindPool: {
      ...baseDraft.blindPool!,
      allocatedHiddenCount: 1,
      unassignedHiddenCount: 8,
      isAllocationComplete: false,
      allocationStageLabel: 'Allocating Players'
    },
    cards: baseDraft.cards.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            status: 'SELECTED',
            isAllocated: true,
            allocationMethod: 'MANUAL',
            selectedByTeamId: 't-solar',
            selectedByTeam: { id: 't-solar', name: 'Solar Strikers', abbreviation: 'SLR' }
          }
        : c
    )
  };

  const html = renderToStaticMarkup(
    <BlindAllocationPanel
      draft={manualDraft}
      categoryKey="MEN"
      categoryLabel="MEN"
      onAutoFill={() => {}}
      onPrepareCards={() => {}}
      onAssignFranchise={() => {}}
      onOpenReset={() => {}}
      onOpenReveal={() => {}}
      onOpenFinalize={() => {}}
    />
  );

  assert.match(html, /Solar Strikers/);
  assert.match(html, /Change Franchise/);
  assert.match(html, /Assign Franchise/);
  assert.match(html, /1\/9 allocated/);
  assert.doesNotMatch(html, /Shashank|Sameer|Vaibhav|Fenil|Yug|Ronak|Nihal|Priyank|Karan|Dhairya/);
});

test('MysteryMarqueeCard mobile/desktop sealed card renders assigned franchise for MANUAL mode and stays full-width aspect locked', () => {
  const html = renderToStaticMarkup(
    <MysteryMarqueeCard
      card={{
        id: 'c-legends-1',
        cardNumber: 2,
        status: 'SELECTED',
        allocationMethod: 'MANUAL',
        playerId: null,
        player: null,
        selectedByTeamId: 't-arjun',
        selectedByTeam: { id: 't-arjun', name: 'Arjun Avengers', abbreviation: 'AAV' }
      }}
      categoryLabel="LEGENDS"
      assets={getMarqueeAssetConfig({})}
      canSelect={false}
    />
  );

  assert.match(html, /min-w-0/);
  assert.match(html, /aspect-\[3\/4\]/);
  assert.match(html, /Arjun Avengers/);
  assert.doesNotMatch(html, /Bharat|Ritesh|Rajesh/);
});
