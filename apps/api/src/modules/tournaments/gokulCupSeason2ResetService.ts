import crypto from 'crypto';
import { AuctionStatus, LotStatus, TournamentStatus } from '@auctionos/shared';
import { prisma } from '@auctionos/database';
import { APPROVED_GOKUL_MARQUEE_ROSTER } from '../marqueeDraft/marqueeRosterHelper';

const CATEGORY_RULES = {
  MEN: { teams: 10, players: 104, maxSquadLimit: 10 },
  WOMEN: { teams: 6, players: 58, maxSquadLimit: 9 },
  LEGENDS: { teams: 3, players: 30, maxSquadLimit: 10 }
} as const;

const PURSE_TARGET = 200_000n;
const ORDERED_CATEGORIES = ['MEN', 'WOMEN', 'LEGENDS'] as const;

type ResetScope = {
  parent: any;
  categories: any[];
};

function normalize(value: unknown): string {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function toAmount(value: unknown): number {
  return Number(value || 0);
}

export function calculateSequentialRefundEntries<T extends { id: string; teamId: string; purchasePrice: bigint | number | string; soldAt?: Date | string }>(
  purchases: T[],
  openingBalances: Map<string, bigint>
): Array<{ purchase: T; balanceAfter: bigint }> {
  const balances = new Map(openingBalances);
  const ordered = [...purchases].sort((a, b) => {
    const teamOrder = a.teamId.localeCompare(b.teamId);
    const timeOrder = new Date(a.soldAt || 0).getTime() - new Date(b.soldAt || 0).getTime();
    return teamOrder || timeOrder || a.id.localeCompare(b.id);
  });
  return ordered.map((purchase) => {
    const balanceAfter = (balances.get(purchase.teamId) || 0n) + BigInt(purchase.purchasePrice);
    balances.set(purchase.teamId, balanceAfter);
    return { purchase, balanceAfter };
  });
}

export class GokulCupSeason2ResetService {
  private static async loadScope(db: any, parentTournamentId: string): Promise<ResetScope> {
    const parent = await db.tournament.findUnique({
      where: { id: parentTournamentId },
      select: {
        id: true,
        name: true,
        isEventSeries: true,
        status: true,
        parentTournamentId: true
      }
    });
    if (!parent) throw Object.assign(new Error('Tournament not found.'), { statusCode: 404 });
    if (!parent.isEventSeries || parent.parentTournamentId) {
      throw Object.assign(new Error('A coordinated GOKUL CUP Season 2 reset requires the parent event tournament.'), {
        statusCode: 400
      });
    }
    const parentLabel = normalize(parent.name);
    if (!parentLabel.includes('gokul cup') || !(parentLabel.includes('season 2') || parentLabel.includes('s2') || parentLabel.includes('2027'))) {
      throw Object.assign(new Error('The selected event is not GOKUL CUP Season 2.'), { statusCode: 400 });
    }

    const categories = await db.tournament.findMany({
      where: { parentTournamentId: parent.id, isEventSeries: false },
      include: {
        settings: true,
        teams: { orderBy: { name: 'asc' } },
        players: { orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }] },
        auctions: {
          include: { lots: { include: { player: true, bids: true } }, _count: { select: { events: true, auditLogs: true } } },
          orderBy: { createdAt: 'asc' }
        },
        marqueeDrafts: {
          include: {
            cards: { orderBy: { cardNumber: 'asc' } },
            directAllocations: true,
            allocations: true,
            selectionOrders: true
          }
        }
      },
      orderBy: { categoryLabel: 'asc' }
    });

    const byCategory = new Map<string, any[]>();
    for (const category of categories) {
      const key = String(category.categoryLabel || '').toUpperCase();
      const current = byCategory.get(key) || [];
      current.push(category);
      byCategory.set(key, current);
    }
    const missingOrDuplicated = ORDERED_CATEGORIES.filter((key) => (byCategory.get(key)?.length || 0) !== 1);
    const unexpected = categories.filter((row: any) => !ORDERED_CATEGORIES.includes(String(row.categoryLabel || '').toUpperCase() as any));
    if (missingOrDuplicated.length || unexpected.length || categories.length !== 3) {
      throw Object.assign(
        new Error(`Expected exactly one MEN, WOMEN, and LEGENDS child tournament; found ${categories.map((c: any) => c.categoryLabel || c.name).join(', ') || 'none'}.`),
        { statusCode: 409 }
      );
    }
    return {
      parent,
      categories: ORDERED_CATEGORIES.map((key) => byCategory.get(key)![0])
    };
  }

  private static resolveApprovedPlayers(category: any) {
    const categoryKey = String(category.categoryLabel).toUpperCase() as keyof typeof CATEGORY_RULES;
    const specs = APPROVED_GOKUL_MARQUEE_ROSTER.filter((spec) => spec.category === categoryKey);
    const resolved = specs.map((spec) => {
      const matches = category.players.filter((p: any) => normalize(p.fullName) === normalize(spec.dbPlayerName));
      if (matches.length !== 1) {
        throw Object.assign(
          new Error(`Expected one ${categoryKey} record for approved marquee player ${spec.dbPlayerName}; found ${matches.length}.`),
          { statusCode: 409 }
        );
      }
      const player = matches[0];
      if (spec.expectedPlayerNumber !== undefined && player.playerNumber !== spec.expectedPlayerNumber) {
        throw Object.assign(
          new Error(`${spec.dbPlayerName} has player number ${player.playerNumber}; expected ${spec.expectedPlayerNumber}.`),
          { statusCode: 409 }
        );
      }
      return { spec, player };
    });
    return resolved;
  }

  private static async loadFinancialRows(db: any, scope: ResetScope) {
    const tournamentIds = scope.categories.map((c) => c.id);
    const auctionIds = scope.categories.flatMap((c) => c.auctions.map((a: any) => a.id));
    const teamIds = scope.categories.flatMap((c) => c.teams.map((t: any) => t.id));
    const draftIds = scope.categories.flatMap((c) => c.marqueeDrafts.map((d: any) => d.id));

    const [purchases, bids, ledgers, teamAdjustments, retainedPlayers] = await Promise.all([
      db.purchase.findMany({
        where: {
          OR: [
            { team: { tournamentId: { in: tournamentIds } } },
            { player: { tournamentId: { in: tournamentIds } } },
            ...(auctionIds.length ? [{ lot: { auctionId: { in: auctionIds } } }] : [])
          ]
        },
        include: {
          team: { select: { id: true, name: true, tournamentId: true } },
          player: { select: { id: true, fullName: true, tournamentId: true } }
        },
        orderBy: [{ soldAt: 'desc' }, { id: 'desc' }]
      }),
      auctionIds.length
        ? db.bid.findMany({
            where: { lot: { auctionId: { in: auctionIds } } },
            include: {
              team: { select: { id: true, name: true, tournamentId: true } },
              lot: { select: { id: true, auctionId: true, player: { select: { id: true, fullName: true } } } }
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
          })
        : [],
      teamIds.length
        ? db.purseLedger.findMany({
            where: { teamId: { in: teamIds } },
            select: { id: true, teamId: true, purchaseId: true, entryType: true, amount: true, balanceAfter: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
          })
        : [],
      teamIds.length
        ? db.purseLedger.findMany({
            where: { teamId: { in: teamIds }, entryType: 'ADJUSTMENT' },
            select: { id: true, teamId: true, amount: true }
          })
        : [],
      db.retainedPlayer?.findMany
        ? db.retainedPlayer.findMany({
            where: { tournamentId: { in: tournamentIds } },
            include: {
              team: { select: { id: true, name: true, tournamentId: true } },
              player: { select: { id: true, fullName: true, tournamentId: true } }
            }
          })
        : []
    ]);

    const outOfScopeTeams = purchases.filter((p: any) => !p.isReversed && !teamIds.includes(p.teamId));
    const outOfScopeBidTeams = bids.filter((bid: any) => !bid.isReversed && !teamIds.includes(bid.teamId));
    if (outOfScopeTeams.length) {
      throw Object.assign(
        new Error(`Found ${outOfScopeTeams.length} GOKUL CUP purchase(s) linked to a franchise outside the 19-category-franchise reset scope. Resolve scope before resetting.`),
        { statusCode: 409 }
      );
    }
    if (outOfScopeBidTeams.length) {
      throw Object.assign(new Error(`Found ${outOfScopeBidTeams.length} active auction bid(s) linked to a franchise outside the 19-category-franchise reset scope.`), { statusCode: 409 });
    }
    return { purchases, bids, ledgers, teamAdjustments, retainedPlayers, teamIds, auctionIds, draftIds };
  }

  private static buildCategoryPreview(category: any, financial: any) {
    const categoryKey = String(category.categoryLabel).toUpperCase() as keyof typeof CATEGORY_RULES;
    const rule = CATEGORY_RULES[categoryKey];
    const approved = GokulCupSeason2ResetService.resolveApprovedPlayers(category);
    const approvedIds = new Set(approved.map((a) => a.player.id));
    const categoryRetentions = (financial.retainedPlayers || []).filter(
      (r: any) => r.tournamentId === category.id || r.team?.tournamentId === category.id
    );
    const retainedIds = new Set<string>(categoryRetentions.map((r: any) => r.playerId));
    const categoryAuctionIds = category.auctions.map((a: any) => a.id);
    const categoryPurchases = financial.purchases.filter((p: any) => p.team.tournamentId === category.id);
    const categoryBids = financial.bids.filter((b: any) => categoryAuctionIds.includes(b.lot.auctionId));
    const categoryLots = category.auctions.flatMap((a: any) => a.lots);
    const categoryDrafts = category.marqueeDrafts;
    const purchasesByTeam = new Map<string, any[]>();
    for (const purchase of categoryPurchases) {
      const list = purchasesByTeam.get(purchase.teamId) || [];
      list.push(purchase);
      purchasesByTeam.set(purchase.teamId, list);
    }
    const retentionsByTeam = new Map<string, any[]>();
    for (const ret of categoryRetentions) {
      const list = retentionsByTeam.get(ret.teamId) || [];
      list.push(ret);
      retentionsByTeam.set(ret.teamId, list);
    }
    const teams = category.teams.map((team: any) => {
      const teamPurchases = purchasesByTeam.get(team.id) || [];
      const activePurchases = teamPurchases.filter((p: any) => !p.isReversed);
      const purchaseRefundTotal = activePurchases.reduce((sum: number, p: any) => sum + toAmount(p.purchasePrice), 0);
      const teamRetentions = retentionsByTeam.get(team.id) || [];
      const retainedTotal = teamRetentions.reduce((sum: number, r: any) => sum + toAmount(r.retentionPrice), 0);
      const adjustmentDelta = financial.teamAdjustments.filter((entry: any) => entry.teamId === team.id).reduce((sum: number, entry: any) => sum + toAmount(entry.amount), 0);
      const teamLedgerRows = financial.ledgers.filter((entry: any) => entry.teamId === team.id);
      const lastLedger = teamLedgerRows[teamLedgerRows.length - 1];
      const draft = category.marqueeDrafts[0];
      const unlinkedAllocationTotal = (draft?.allocations || [])
        .filter((allocation: any) => allocation.status === 'MARQUEE_ALLOCATED' && allocation.teamId === team.id && !allocation.purchaseId && !retainedIds.has(allocation.playerId))
        .reduce((sum: number, allocation: any) => sum + toAmount(allocation.allocationFee), 0);
      const expectedPurseAfterReset = toAmount(team.initialPurse) - retainedTotal - adjustmentDelta;
      return {
        id: team.id,
        name: team.name,
        category: categoryKey,
        initialPurse: toAmount(team.initialPurse),
        currentRemainingPurse: toAmount(team.remainingPurse),
        activePurchaseCount: activePurchases.length,
        activePurchaseTotal: purchaseRefundTotal,
        retainedPlayerCount: teamRetentions.length,
        retainedTotal,
        unlinkedMarqueeAllocationCount: (draft?.allocations || []).filter((allocation: any) => allocation.status === 'MARQUEE_ALLOCATED' && allocation.teamId === team.id && !allocation.purchaseId && !retainedIds.has(allocation.playerId)).length,
        unlinkedMarqueeAllocationTotal: unlinkedAllocationTotal,
        expectedPurseAfterReset,
        purseReconcilesBeforeReset: toAmount(team.remainingPurse) + purchaseRefundTotal + unlinkedAllocationTotal === expectedPurseAfterReset && (!lastLedger || toAmount(lastLedger.balanceAfter) === toAmount(team.remainingPurse))
      };
    });

    const roster = category.players.map((player: any) => {
      const isRetainedAfter = retainedIds.has(player.id);
      const approvedEntry = approved.find((a) => a.player.id === player.id);
      const isMarqueeAfter = Boolean(approvedEntry);
      const isAuctionEligible = Boolean(player.isActive) && !isMarqueeAfter && !isRetainedAfter;
      const isMarqueeEligible = Boolean(player.isActive) && isMarqueeAfter && !isRetainedAfter;
      return {
        playerId: player.id,
        playerNumber: player.playerNumber,
        fullName: player.fullName,
        isActive: Boolean(player.isActive),
        currentAllocationStatus: player.allocationStatus,
        currentIsMarquee: Boolean(player.isMarquee),
        currentMarqueePrice: player.marqueePrice === null ? null : toAmount(player.marqueePrice),
        allocationStatusAfter: isRetainedAfter ? 'RETAINED' : 'AVAILABLE',
        isRetainedAfter,
        isMarqueeAfter,
        marqueePriceAfter: approvedEntry ? approvedEntry.spec.marqueePrice : null,
        eligibilityAfter: isRetainedAfter
          ? 'RETAINED'
          : isAuctionEligible
            ? 'LIVE_AUCTION_POOL'
            : isMarqueeEligible
              ? 'MARQUEE_DRAFT'
              : 'INACTIVE'
      };
    });

    const drafts = categoryDrafts.map((draft: any) => ({
      id: draft.id,
      categoryKey: draft.categoryKey,
      currentStatus: draft.status,
      statusAfter: 'CONFIGURATION_IN_PROGRESS',
      cardCount: draft.cards.length,
      cardRosterBefore: draft.cards.map((card: any) => ({
        cardNumber: card.cardNumber,
        playerId: card.playerId,
        playerName: category.players.find((p: any) => p.id === card.playerId)?.fullName || null,
        fee: card.marqueeFee === null ? null : toAmount(card.marqueeFee),
        status: card.status
      })),
      cardRosterAfter: approved.filter((a) => !a.spec.isDirectAllocation).map((a) => ({
        cardNumber: approved.filter((entry) => !entry.spec.isDirectAllocation).indexOf(a) + 1,
        playerId: a.player.id,
        playerName: a.player.fullName,
        price: a.spec.marqueePrice
      })),
      directRosterAfter: approved.filter((a) => a.spec.isDirectAllocation).map((a) => ({
        playerId: a.player.id,
        playerName: a.player.fullName,
        teamName: a.spec.directTargetTeamName,
        price: a.spec.marqueePrice
      })),
      directRosterBefore: draft.directAllocations.map((row: any) => ({
        playerId: row.playerId,
        playerName: category.players.find((p: any) => p.id === row.playerId)?.fullName || null,
        teamId: row.teamId,
        teamName: category.teams.find((t: any) => t.id === row.teamId)?.name || row.targetTeamName || null,
        price: toAmount(row.allocationFee)
      })),
      activeAllocationsToReverse: draft.allocations.filter((a: any) => a.status === 'MARQUEE_ALLOCATED').map((a: any) => a.id),
      selectionOrdersToClear: draft.selectionOrders.map((o: any) => o.id)
    }));

    return {
      tournamentId: category.id,
      tournamentName: category.name,
      category: categoryKey,
      settings: {
        initialPurse: toAmount(category.settings?.initialPurse),
        minSquadLimit: category.settings?.minSquadLimit,
        maxSquadLimit: category.settings?.maxSquadLimit,
        expectedMaxSquadLimit: rule.maxSquadLimit,
        scheduledAt: category.scheduledAt ? new Date(category.scheduledAt).toISOString() : null
      },
      validations: {
        franchiseCount: category.teams.length,
        expectedFranchiseCount: rule.teams,
        playerCount: category.players.length,
        expectedPlayerCount: rule.players,
        auctionCount: category.auctions.length,
        marqueeDraftCount: categoryDrafts.length,
        approvedMarqueeCount: approved.length,
        lotCount: categoryLots.length,
        lotsAfter: categoryLots.map((lot: any) => ({
          lotId: lot.id,
          playerId: lot.playerId,
          playerName: lot.player?.fullName || null,
          currentStatus: lot.status,
          statusAfter: approvedIds.has(lot.playerId) || retainedIds.has(lot.playerId) ? LotStatus.WITHDRAWN : LotStatus.QUEUED
        })),
        auctionEventHistoryPreserved: category.auctions.reduce((sum: number, auction: any) => sum + Number(auction._count?.events || 0), 0),
        auctionAuditHistoryPreserved: category.auctions.reduce((sum: number, auction: any) => sum + Number(auction._count?.auditLogs || 0), 0)
      },
      purchases: {
        totalRecords: categoryPurchases.length,
        activeToReverse: categoryPurchases.filter((p: any) => !p.isReversed).map((p: any) => ({
          id: p.id,
          player: p.player.fullName,
          franchise: p.team.name,
          acquisitionType: p.acquisitionType,
          amount: toAmount(p.purchasePrice)
        })),
        alreadyReversed: categoryPurchases.filter((p: any) => p.isReversed).length
      },
      bids: {
        totalRecords: categoryBids.length,
        activeToReverse: categoryBids.filter((b: any) => !b.isReversed).map((b: any) => ({
          id: b.id,
          player: b.lot.player.fullName,
          franchise: b.team.name,
          amount: toAmount(b.bidAmount)
        })),
        alreadyReversed: categoryBids.filter((b: any) => b.isReversed).length
      },
      ledgers: {
        existingEntries: financial.ledgers.filter((l: any) => category.teams.some((t: any) => t.id === l.teamId)).length,
        existingEntriesPreserved: true,
        reversalEntriesToAppend: categoryPurchases.filter((p: any) => !p.isReversed).length + teams.filter((team: any) => team.category === categoryKey).reduce((sum: number, team: any) => sum + team.unlinkedMarqueeAllocationCount, 0),
        reversalTotalToAppend: teams.filter((team: any) => team.category === categoryKey).reduce((sum: number, team: any) => sum + team.activePurchaseTotal + team.unlinkedMarqueeAllocationTotal, 0),
        entriesByType: financial.ledgers.filter((l: any) => category.teams.some((t: any) => t.id === l.teamId)).reduce((acc: any, entry: any) => {
          acc[entry.entryType] = (acc[entry.entryType] || 0) + 1;
          return acc;
        }, {})
      },
      marqueeDrafts: drafts,
      marqueeAllocations: categoryDrafts.flatMap((d: any) => d.allocations.map((a: any) => ({
        id: a.id,
        playerId: a.playerId,
        playerName: category.players.find((p: any) => p.id === a.playerId)?.fullName || null,
        teamId: a.teamId,
        teamName: category.teams.find((t: any) => t.id === a.teamId)?.name || null,
        fee: toAmount(a.allocationFee),
        purchaseId: a.purchaseId,
        currentStatus: a.status,
        statusAfter: a.status === 'MARQUEE_ALLOCATED' ? 'CORRECTED_REVERSED' : a.status
      }))),
      franchises: teams,
      playersAfter: roster
    };
  }

  static async preview(parentTournamentId: string, db: any = prisma) {
    const scope = await GokulCupSeason2ResetService.loadScope(db, parentTournamentId);
    const financial = await GokulCupSeason2ResetService.loadFinancialRows(db, scope);
    const categoryPlans = scope.categories.map((category) =>
      GokulCupSeason2ResetService.buildCategoryPreview(category, financial)
    );
    const playersAfter = categoryPlans.flatMap((category) => category.playersAfter);
    const franchises = categoryPlans.flatMap((category) => category.franchises);
    const issues: string[] = [];

    if (franchises.length !== 19) issues.push(`Expected 19 franchises; found ${franchises.length}.`);
    if (playersAfter.length !== 192) issues.push(`Expected 192 players; found ${playersAfter.length}.`);
    for (const category of categoryPlans) {
      if (category.validations.franchiseCount !== category.validations.expectedFranchiseCount) {
        issues.push(`${category.category}: expected ${category.validations.expectedFranchiseCount} franchises, found ${category.validations.franchiseCount}.`);
      }
      if (category.validations.playerCount !== category.validations.expectedPlayerCount) {
        issues.push(`${category.category}: expected ${category.validations.expectedPlayerCount} players, found ${category.validations.playerCount}.`);
      }
      if (category.playersAfter.some((p: any) => !p.isActive)) issues.push(`${category.category}: one or more players are inactive; reset preserves activity flags and cannot promise all ${category.category} players are eligible.`);
      if (category.validations.auctionCount < 1) issues.push(`${category.category}: no auction row exists.`);
      if (category.validations.marqueeDraftCount !== 1) issues.push(`${category.category}: expected one marquee draft, found ${category.validations.marqueeDraftCount}.`);
      if (category.validations.approvedMarqueeCount !== (category.category === 'MEN' ? 10 : category.category === 'WOMEN' ? 6 : 3)) {
        issues.push(`${category.category}: approved marquee roster is incomplete.`);
      }
      if (category.settings.initialPurse !== Number(PURSE_TARGET)) issues.push(`${category.category}: tournament purse configuration is not ₹200,000.`);
      if (category.settings.maxSquadLimit !== category.settings.expectedMaxSquadLimit) issues.push(`${category.category}: squad limit does not match ${category.settings.expectedMaxSquadLimit}.`);
      if (category.franchises.some((team: any) => team.initialPurse !== Number(PURSE_TARGET))) issues.push(`${category.category}: one or more franchise initial purses are not ₹200,000.`);
      if (category.franchises.some((team: any) => !team.purseReconcilesBeforeReset)) issues.push(`${category.category}: one or more current franchise purse balances do not reconcile with active purchases or latest ledger balances.`);
      const draft = scope.categories.find((t) => t.id === category.tournamentId)?.marqueeDrafts?.[0];
      const expectedHiddenCount = APPROVED_GOKUL_MARQUEE_ROSTER.filter(
        (s) => s.category === category.category && !s.isDirectAllocation
      ).length;
      const expectedDirectCount = APPROVED_GOKUL_MARQUEE_ROSTER.filter(
        (s) => s.category === category.category && s.isDirectAllocation
      ).length;
      if (draft && (draft.cards.length !== expectedHiddenCount || draft.directAllocations.length !== expectedDirectCount)) {
        issues.push(`${category.category}: draft has ${draft.cards.length} hidden cards and ${draft.directAllocations.length} direct mappings; expected ${expectedHiddenCount} and ${expectedDirectCount}.`);
      }
      if (draft) {
        const cardNumbers = new Set(draft.cards.map((card: any) => card.cardNumber));
        for (let cardNumber = 1; cardNumber <= expectedHiddenCount; cardNumber += 1) {
          if (!cardNumbers.has(cardNumber)) issues.push(`${category.category}: configured card #${cardNumber} is missing and cannot be reset in place.`);
        }
        const directSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === category.category && s.isDirectAllocation);
        for (const spec of directSpecs) {
          if (!category.franchises.some((team: any) => normalize(team.name) === normalize(spec.directTargetTeamName))) {
            issues.push(`${category.category}: direct marquee franchise ${spec.directTargetTeamName} is missing.`);
          }
        }
      }
    }

    const approvedCount = categoryPlans.reduce((sum, c) => sum + c.validations.approvedMarqueeCount, 0);
    if (approvedCount !== 19) issues.push(`Expected 19 approved marquee definitions; found ${approvedCount}.`);

    return {
      resetScope: 'GOKUL_CUP_SEASON_2_PARENT_AND_ALL_CATEGORIES',
      parentTournamentId: scope.parent.id,
      parentTournamentName: scope.parent.name,
      transactionCategories: categoryPlans.map((c) => ({ category: c.category, tournamentId: c.tournamentId })),
      counts: {
        franchisesPreserved: franchises.length,
        playersPreserved: playersAfter.length,
        activePurchasesToReverse: categoryPlans.reduce((n, c) => n + c.purchases.activeToReverse.length, 0),
        auctionPurchasesToReverse: categoryPlans.reduce((n, c) => n + c.purchases.activeToReverse.filter((p: any) => p.acquisitionType !== 'MARQUEE_DRAFT').length, 0),
        marqueePurchasesToReverse: categoryPlans.reduce((n, c) => n + c.purchases.activeToReverse.filter((p: any) => p.acquisitionType === 'MARQUEE_DRAFT').length, 0),
        totalRefundAmount: categoryPlans.reduce((n, c) => n + c.ledgers.reversalTotalToAppend, 0),
        unlinkedMarqueeAllocationsToReverse: franchises.reduce((n: number, team: any) => n + team.unlinkedMarqueeAllocationCount, 0),
        activeBidsToReverse: categoryPlans.reduce((n, c) => n + c.bids.activeToReverse.length, 0),
        lotsToReset: categoryPlans.reduce((n, c) => n + c.validations.lotsAfter.length, 0),
        activeMarqueeAllocationsToReverse: categoryPlans.reduce((n, c) => n + c.marqueeAllocations.filter((a: any) => a.currentStatus === 'MARQUEE_ALLOCATED').length, 0),
        selectionOrdersToClear: categoryPlans.reduce((n, c) => n + c.marqueeDrafts.reduce((d: number, draft: any) => d + draft.selectionOrdersToClear.length, 0), 0),
        ledgerEntriesPreserved: categoryPlans.reduce((n, c) => n + c.ledgers.existingEntries, 0)
      },
      expectedPursePerFranchise: 200000,
      categories: categoryPlans,
      approvedMarqueeRoster: categoryPlans.flatMap((category) => category.playersAfter.filter((player: any) => player.isMarqueeAfter).map((player: any) => ({
        category: category.category,
        playerId: player.playerId,
        playerNumber: player.playerNumber,
        name: player.fullName,
        price: player.marqueePriceAfter,
        draftEligibility: player.eligibilityAfter
      }))),
      safety: { safeToExecute: issues.length === 0, blockers: issues },
      preserved: [
        'Tournament and category configuration, schedule, and squad limits',
        'All player identities, profiles, activity flags, and player numbers',
        'All franchise and owner rows, memberships, credentials, and login records',
        'All existing Purchase rows (soft-reversed only), PurseLedger history, and auction/draft audit history',
        'Active marquee allocations retained as CORRECTED_REVERSED history; draft selection-order rows are deleted and can be redrawn',
        'Approved 19-player marquee identities and their configured prices; draft card/direct mappings are restored to the approved roster'
      ]
    };
  }

  private static isAlreadyFresh(scope: ResetScope, financial: any): boolean {
    const activePurchases = financial.purchases.some((p: any) => !p.isReversed);
    const activeBids = financial.bids.some((b: any) => !b.isReversed);
    if (activePurchases || activeBids) return false;
    return scope.parent.status === TournamentStatus.UPCOMING && scope.categories.every((category) => {
      const key = String(category.categoryLabel).toUpperCase() as keyof typeof CATEGORY_RULES;
      const approved = GokulCupSeason2ResetService.resolveApprovedPlayers(category);
      const approvedIds = new Set(approved.map((a) => a.player.id));
      const categoryRetentions = (financial.retainedPlayers || []).filter(
        (r: any) => r.tournamentId === category.id || r.team?.tournamentId === category.id
      );
      const retainedIds = new Set<string>(categoryRetentions.map((r: any) => r.playerId));
      const lotsClean = category.auctions.every((auction: any) => auction.status === AuctionStatus.READY && !auction.isPaused && !auction.currentLotId && auction.lots.every((lot: any) => lot.status === (approvedIds.has(lot.playerId) || retainedIds.has(lot.playerId) ? LotStatus.WITHDRAWN : LotStatus.QUEUED)));
      const allBidsReversed = category.auctions.every((auction: any) => auction.lots.every((lot: any) => lot.bids?.every((bid: any) => bid.isReversed)));
      const playersClean = category.players.every((player: any) => {
        if (retainedIds.has(player.id)) {
          return player.allocationStatus === 'RETAINED';
        }
        const spec = approved.find((a) => a.player.id === player.id)?.spec;
        return player.allocationStatus === 'AVAILABLE' && player.isMarquee === Boolean(spec) && (spec ? Number(player.marqueePrice) === spec.marqueePrice : player.marqueePrice === null);
      });
      const draftClean = category.marqueeDrafts.length === 1 && category.marqueeDrafts[0].status === 'CONFIGURATION_IN_PROGRESS' && !category.marqueeDrafts[0].revealedAt && !category.marqueeDrafts[0].finalizedAt && category.marqueeDrafts[0].allocations.every((a: any) => a.status !== 'MARQUEE_ALLOCATED') && category.marqueeDrafts[0].selectionOrders.length === 0;
      const draftSettingsClean = category.marqueeDrafts.length === 1 && category.marqueeDrafts[0].configLockedAt === null && category.marqueeDrafts[0].orderDrawnAt === null && category.marqueeDrafts[0].selectionStartedAt === null && category.marqueeDrafts[0].revealStartedAt === null && category.marqueeDrafts[0].currentTurnPosition === null && category.marqueeDrafts[0].currentTurnTeamId === null;
      const approvedHidden = approved.filter((a) => !a.spec.isDirectAllocation);
      const approvedDirect = approved.filter((a) => a.spec.isDirectAllocation);
      const draftRosterClean = category.marqueeDrafts.length === 1 && approvedHidden.every((entry, index) => {
        const card = category.marqueeDrafts[0].cards.find((row: any) => row.cardNumber === index + 1);
        return card?.playerId === entry.player.id && Number(card?.marqueeFee) === entry.spec.marqueePrice && card?.status === 'AVAILABLE' && !card?.selectedByTeamId && !card?.selectedByUserId;
      }) && approvedDirect.every((entry) => {
        const direct = category.marqueeDrafts[0].directAllocations.find((row: any) => row.playerId === entry.player.id);
        const team = category.teams.find((row: any) => normalize(row.name) === normalize(entry.spec.directTargetTeamName));
        return direct?.teamId === team?.id && Number(direct?.allocationFee) === entry.spec.marqueePrice;
      });
      const purseClean = category.teams.every((team: any) => {
        const teamRetained = categoryRetentions
          .filter((r: any) => r.teamId === team.id)
          .reduce((sum: bigint, r: any) => sum + BigInt(r.retentionPrice ?? 0), 0n);
        return team.initialPurse === PURSE_TARGET && team.remainingPurse === PURSE_TARGET - teamRetained;
      });
      return key in CATEGORY_RULES && category.status === TournamentStatus.UPCOMING && lotsClean && allBidsReversed && playersClean && draftClean && draftSettingsClean && draftRosterClean && purseClean;
    });
  }

  static async execute(params: { parentTournamentId: string; actorId: string; reason: string }) {
    const preview = await GokulCupSeason2ResetService.preview(params.parentTournamentId);
    if (!preview.safety.safeToExecute) {
      throw Object.assign(new Error(`Reset preflight blocked: ${preview.safety.blockers.join(' ')}`), { statusCode: 409, preview });
    }

    const now = new Date();
    const batchId = crypto.randomUUID();
    const result = await prisma.$transaction(async (tx: any) => {
      const scope = await GokulCupSeason2ResetService.loadScope(tx, params.parentTournamentId);
      const lockIds = [scope.parent.id, ...scope.categories.map((c) => c.id)].sort();
      for (const id of lockIds) {
        await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${id} FOR UPDATE`;
      }
      const lockedScope = await GokulCupSeason2ResetService.loadScope(tx, params.parentTournamentId);
      const financial = await GokulCupSeason2ResetService.loadFinancialRows(tx, lockedScope);
      const freshPreview = await GokulCupSeason2ResetService.buildPreviewFromScope(lockedScope, financial);
      if (!freshPreview.safety.safeToExecute) {
        throw Object.assign(new Error(`Reset preflight changed while acquiring locks: ${freshPreview.safety.blockers.join(' ')}`), { statusCode: 409 });
      }
      if (GokulCupSeason2ResetService.isAlreadyFresh(lockedScope, financial)) {
        throw Object.assign(new Error('GOKUL CUP Season 2 already matches the fresh-start state; duplicate reset blocked.'), { statusCode: 409 });
      }

      const resetTournaments = [lockedScope.parent, ...lockedScope.categories];
      const allTeamIds = lockedScope.categories.flatMap((c) => c.teams.map((t: any) => t.id));
      const allAuctionIds = lockedScope.categories.flatMap((c) => c.auctions.map((a: any) => a.id));
      const allDraftIds = lockedScope.categories.flatMap((c) => c.marqueeDrafts.map((d: any) => d.id));
      const retainedPlayerIds = new Set<string>(
        (financial.retainedPlayers || []).map((r: any) => r.playerId)
      );
      const activePurchases = financial.purchases.filter((p: any) => !p.isReversed);
      const allUnlinkedMarqueeAllocations = lockedScope.categories.flatMap((category) => category.marqueeDrafts.flatMap((draft: any) => draft.allocations.filter((allocation: any) => allocation.status === 'MARQUEE_ALLOCATED' && !allocation.purchaseId && !retainedPlayerIds.has(allocation.playerId))));
      const purchasesByTeam = new Map<string, any[]>();
      for (const purchase of activePurchases) {
        const list = purchasesByTeam.get(purchase.teamId) || [];
        list.push(purchase);
        purchasesByTeam.set(purchase.teamId, list);
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: lockedScope.parent.id,
          actorId: params.actorId,
          action: 'AUCTION_RESET_BACKUP_SNAPSHOT',
          reason: params.reason,
          details: { batchId, resetScope: 'GOKUL_CUP_SEASON_2_ALL_CATEGORIES', categoryPlans: freshPreview.categories }
        }
      });

      for (const category of lockedScope.categories) {
        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: category.id,
            actorId: params.actorId,
            action: 'AUCTION_RESET_BACKUP_SNAPSHOT',
            reason: params.reason,
            details: { batchId, parentTournamentId: lockedScope.parent.id, category: category.categoryLabel, categoryPlan: freshPreview.categories.find((c: any) => c.tournamentId === category.id) }
          }
        });
      }

      const resetTimeByTeam = new Map<string, Date>(categoryTeams(lockedScope).map((team: any) => [team.id, now]));
      const balanceByTeam = new Map<string, bigint>(categoryTeams(lockedScope).map((team: any) => [team.id, BigInt(team.remainingPurse)]));
      const reversedPurchaseIds = new Set<string>();
      const sequentialRefunds = calculateSequentialRefundEntries(activePurchases, balanceByTeam);
      for (const { purchase, balanceAfter } of sequentialRefunds) {
        await tx.purchase.update({
          where: { id: purchase.id },
          data: { isReversed: true, reversedAt: now, reversalReason: `AUCTION_RESET: ${params.reason}`, posterStatus: 'REVERSED' }
        });
        balanceByTeam.set(purchase.teamId, balanceAfter);
        await tx.purseLedger.create({
          data: {
            teamId: purchase.teamId,
            actorId: params.actorId,
            entryType: 'REFUND_REVERSAL',
            amount: purchase.purchasePrice,
            balanceAfter,
            description: `GOKUL CUP Season 2 coordinated reset reversal for purchase ${purchase.id}`,
            reason: `Reset batch ${batchId}: ${params.reason}`,
            createdAt: new Date((resetTimeByTeam.get(purchase.teamId) || now).getTime() + 1)
          }
        });
        reversedPurchaseIds.add(purchase.id);
        resetTimeByTeam.set(purchase.teamId, new Date((resetTimeByTeam.get(purchase.teamId) || now).getTime() + 2));
      }
      for (const allocation of allUnlinkedMarqueeAllocations) {
        const balanceAfter = (balanceByTeam.get(allocation.teamId) || 0n) + BigInt(allocation.allocationFee);
        balanceByTeam.set(allocation.teamId, balanceAfter);
        await tx.purseLedger.create({
          data: {
            teamId: allocation.teamId,
            actorId: params.actorId,
            entryType: 'REFUND_REVERSAL',
            amount: allocation.allocationFee,
            balanceAfter,
            description: `GOKUL CUP Season 2 coordinated reset reversal for unlinked marquee allocation ${allocation.id}`,
            reason: `Reset batch ${batchId}: ${params.reason}`,
            createdAt: new Date((resetTimeByTeam.get(allocation.teamId) || now).getTime() + 1)
          }
        });
        resetTimeByTeam.set(allocation.teamId, new Date((resetTimeByTeam.get(allocation.teamId) || now).getTime() + 2));
      }

      for (const team of categoryTeams(lockedScope)) {
        const teamRetainedTotal = BigInt(
          (financial.retainedPlayers || [])
            .filter((r: any) => r.teamId === team.id)
            .reduce((sum: bigint, r: any) => sum + BigInt(r.retentionPrice ?? 0), 0n)
        );
        const expectedFinalBalance =
          BigInt(team.initialPurse) -
          teamRetainedTotal -
          BigInt(
            financial.teamAdjustments
              .filter((entry: any) => entry.teamId === team.id)
              .reduce((sum: bigint, entry: any) => sum + BigInt(entry.amount), 0n)
          );
        const runningBalance = balanceByTeam.get(team.id) ?? BigInt(team.remainingPurse);
        if (runningBalance !== expectedFinalBalance) {
          throw Object.assign(
            new Error(
              `${team.name}: sequential refund ledger balance reached ${runningBalance}; expected ${expectedFinalBalance}. Entire reset rolled back.`
            ),
            { statusCode: 409 }
          );
        }
      }

      if (allAuctionIds.length) {
        await tx.bid.updateMany({
          where: { lot: { auctionId: { in: allAuctionIds } }, isReversed: false },
          data: { isReversed: true, reversedAt: now }
        });
      }

      const teamResults: Array<{ teamId: string; teamName: string; category: string; remainingPurse: number }> = [];
      for (const category of lockedScope.categories) {
        const approved = GokulCupSeason2ResetService.resolveApprovedPlayers(category);
        const approvedById = new Map(approved.map((entry) => [entry.player.id, entry]));
        const approvedIds = Array.from(approvedById.keys());
        const categoryRetentions = (financial.retainedPlayers || []).filter(
          (r: any) => r.tournamentId === category.id || r.team?.tournamentId === category.id
        );
        const retainedIds = categoryRetentions.map((r: any) => r.playerId);
        const retainedIdSet = new Set<string>(retainedIds);

        if (approvedIds.length) {
          await tx.player.updateMany({
            where: { tournamentId: category.id, id: { notIn: approvedIds }, isMarquee: true },
            data: { isMarquee: false, marqueePrice: null }
          });
        }
        await tx.player.updateMany({
          where: {
            tournamentId: category.id,
            ...(retainedIds.length ? { id: { notIn: retainedIds } } : {})
          },
          data: { allocationStatus: 'AVAILABLE' }
        });
        if (retainedIds.length) {
          await tx.player.updateMany({
            where: { tournamentId: category.id, id: { in: retainedIds } },
            data: { allocationStatus: 'RETAINED' }
          });
        }
        for (const entry of approved) {
          await tx.player.update({
            where: { id: entry.player.id },
            data: {
              isMarquee: true,
              marqueePrice: BigInt(entry.spec.marqueePrice),
              allocationStatus: retainedIdSet.has(entry.player.id) ? 'RETAINED' : 'AVAILABLE'
            }
          });
        }

        for (const auction of category.auctions) {
          const withdrawnLotIds = auction.lots
            .filter((lot: any) => approvedById.has(lot.playerId) || retainedIdSet.has(lot.playerId))
            .map((lot: any) => lot.id);
          const regularLotIds = auction.lots
            .filter((lot: any) => !approvedById.has(lot.playerId) && !retainedIdSet.has(lot.playerId))
            .map((lot: any) => lot.id);
          if (regularLotIds.length) {
            await tx.auctionLot.updateMany({
              where: { id: { in: regularLotIds } },
              data: { status: LotStatus.QUEUED, currentBid: 0n, winningTeamId: null, startedAt: null, soldAt: null }
            });
          }
          if (withdrawnLotIds.length) {
            await tx.auctionLot.updateMany({
              where: { id: { in: withdrawnLotIds } },
              data: { status: LotStatus.WITHDRAWN, currentBid: 0n, winningTeamId: null, startedAt: null, soldAt: null }
            });
          }
        }

        for (const draft of category.marqueeDrafts) {
          const hidden = approved.filter((entry) => !entry.spec.isDirectAllocation);
          const direct = approved.filter((entry) => entry.spec.isDirectAllocation);
          // Free the unique (draftId, playerId) slots before remapping a potentially
          // incorrect test roster to the approved definitions.
          await tx.marqueeDraftCard.updateMany({
            where: { draftId: draft.id },
            data: {
              playerId: null,
              marqueeFee: null,
              status: 'AVAILABLE',
              selectedByTeamId: null,
              selectedByUserId: null,
              selectionPosition: null,
              selectedAt: null,
              revealedAt: null
            }
          });
          for (let index = 0; index < hidden.length; index += 1) {
            const card = draft.cards.find((c: any) => c.cardNumber === index + 1);
            if (!card) throw Object.assign(new Error(`${category.categoryLabel}: missing configured card #${index + 1}; reset rolled back.`), { statusCode: 409 });
            await tx.marqueeDraftCard.update({
              where: { id: card.id },
              data: {
                playerId: hidden[index].player.id,
                marqueeFee: BigInt(hidden[index].spec.marqueePrice),
                status: 'AVAILABLE',
                selectedByTeamId: null,
                selectedByUserId: null,
                selectionPosition: null,
                allocationMethod: 'OWNER',
                allocatedByUserId: null,
                allocationReason: null,
                selectedAt: null,
                revealedAt: null
              }
            });
          }
          const unmatchedRows = [...(draft.directAllocations || [])];
          for (const directEntry of direct) {
            const directTeam = category.teams.find((t: any) => normalize(t.name) === normalize(directEntry.spec.directTargetTeamName));
            if (!directTeam) throw Object.assign(new Error(`${category.categoryLabel}: direct marquee franchise ${directEntry.spec.directTargetTeamName} is missing; reset rolled back.`), { statusCode: 409 });
            const matchedIdx = unmatchedRows.findIndex((r: any) => r.playerId === directEntry.player.id);
            const row = matchedIdx >= 0 ? unmatchedRows.splice(matchedIdx, 1)[0] : unmatchedRows.shift();
            if (!row) throw Object.assign(new Error(`${category.categoryLabel}: missing configured direct marquee mapping for ${directEntry.player.fullName}; reset rolled back.`), { statusCode: 409 });
            await tx.marqueeDirectAllocation.update({
              where: { id: row.id },
              data: {
                teamId: directTeam.id,
                targetTeamName: directTeam.name,
                playerId: directEntry.player.id,
                allocationFee: BigInt(directEntry.spec.marqueePrice),
                reason: `Approved GOKUL CUP Season 2 direct marquee assignment (${directTeam.name})`
              }
            });
          }
          await tx.marqueeDraftCard.updateMany({
            where: { draftId: draft.id, cardNumber: { gt: hidden.length } },
            data: { playerId: null, marqueeFee: null, status: 'AVAILABLE', selectedByTeamId: null, selectedByUserId: null, selectionPosition: null, selectedAt: null, revealedAt: null }
          });
          await tx.marqueeSelectionOrder.deleteMany({ where: { draftId: draft.id } });
          await tx.marqueeAllocation.updateMany({
            where: { draftId: draft.id, status: 'MARQUEE_ALLOCATED' },
            data: { status: 'CORRECTED_REVERSED', correctedAt: now, correctedById: params.actorId, correctionReason: `Coordinated AUCTION_RESET batch ${batchId}: ${params.reason}` }
          });
          await tx.marqueeDraft.update({
            where: { id: draft.id },
            data: {
              status: 'CONFIGURATION_IN_PROGRESS',
              revealedAt: null,
              revealedById: null,
              finalizedAt: null,
              finalizedById: null,
              completedAt: null,
              currentTurnPosition: null,
              currentTurnTeamId: null,
              configLockedAt: null,
              configLockedById: null,
              orderDrawnAt: null,
              orderDrawnById: null,
              selectionStartedAt: null,
              revealStartedAt: null,
              version: { increment: 1 }
            }
          });
        }

        for (const team of category.teams) {
          const activePurchaseAggregate = await tx.purchase.aggregate({
            where: { teamId: team.id, isReversed: false },
            _sum: { purchasePrice: true }
          });
          const teamRetainedTotal = BigInt(
            categoryRetentions
              .filter((r: any) => r.teamId === team.id)
              .reduce((sum: bigint, r: any) => sum + BigInt(r.retentionPrice ?? 0), 0n)
          );
          const computedRemaining =
            BigInt(team.initialPurse) -
            BigInt(activePurchaseAggregate._sum.purchasePrice || 0) -
            teamRetainedTotal;
          const expectedPostResetRemaining = PURSE_TARGET - teamRetainedTotal;
          if (computedRemaining !== expectedPostResetRemaining) {
            throw Object.assign(
              new Error(
                `${team.name}: post-reset purse would be ₹${computedRemaining}; expected ₹${expectedPostResetRemaining.toLocaleString('en-IN')}. Entire reset rolled back.`
              ),
              { statusCode: 409 }
            );
          }
          const updated = await tx.team.update({ where: { id: team.id }, data: { remainingPurse: computedRemaining } });
          teamResults.push({ teamId: team.id, teamName: team.name, category: String(category.categoryLabel), remainingPurse: toAmount(updated.remainingPurse) });
        }

        const auctionIds = category.auctions.map((a: any) => a.id);
        if (auctionIds.length) {
          await tx.auction.updateMany({
            where: { id: { in: auctionIds } },
            data: {
              status: AuctionStatus.READY,
              currentLotId: null,
              isPaused: false,
              sequenceLocked: false,
              randomizedAt: null,
              startedAt: null,
              endedAt: null,
              version: { increment: 1 }
            }
          });
        }
        await tx.tournament.update({ where: { id: category.id }, data: { status: TournamentStatus.UPCOMING } });
        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: category.id,
            actorId: params.actorId,
            action: 'AUCTION_RESET_EXECUTED',
            reason: params.reason,
            details: { batchId, parentTournamentId: lockedScope.parent.id, category: category.categoryLabel }
          }
        });
        for (const draft of category.marqueeDrafts) {
          await tx.marqueeDraftAuditLog.create({
            data: {
              draftId: draft.id,
              actorId: params.actorId,
              action: 'COORDINATED_AUCTION_RESET',
              reason: params.reason,
              details: { batchId, parentTournamentId: lockedScope.parent.id, category: category.categoryLabel }
            }
          });
        }
      }

      await tx.tournament.update({ where: { id: lockedScope.parent.id }, data: { status: TournamentStatus.UPCOMING } });
      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: lockedScope.parent.id,
          actorId: params.actorId,
          action: 'AUCTION_RESET_EXECUTED',
          reason: params.reason,
          details: { batchId, resetScope: 'GOKUL_CUP_SEASON_2_ALL_CATEGORIES', teamResults }
        }
      });
      const postScope = await GokulCupSeason2ResetService.loadScope(tx, params.parentTournamentId);
      const postFinancial = await GokulCupSeason2ResetService.loadFinancialRows(tx, postScope);
      if (!GokulCupSeason2ResetService.isAlreadyFresh(postScope, postFinancial)) {
        throw Object.assign(new Error('Post-reset verification did not match the complete fresh-start state; all changes have been rolled back.'), { statusCode: 409 });
      }
      return { batchId, teamResults, categoryTournamentIds: lockedScope.categories.map((c) => c.id), auctionIds: allAuctionIds, draftIds: allDraftIds, tournamentIds: resetTournaments.map((t) => t.id), financial, reversedPurchaseCount: reversedPurchaseIds.size, unlinkedAllocationsReversed: allUnlinkedMarqueeAllocations.length };
    }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000 });

    const eventPayload = {
      tournamentId: params.parentTournamentId,
      tournamentIds: result.tournamentIds,
      auctionIds: result.auctionIds,
      lifecyclePhase: 'MARQUEE_SETUP',
      resetAt: now.toISOString(),
      resetBatchId: result.batchId
    };
    try {
      const { getIO } = await import('../../sockets/socketServer');
      const io = getIO();
      if (io) {
        const { SOCKET_EVENTS, SOCKET_ROOMS } = await import('@auctionos/shared');
        io.to(SOCKET_ROOMS.tournament(params.parentTournamentId)).emit(SOCKET_EVENTS.AUCTION_RESET, eventPayload);
        io.to(SOCKET_ROOMS.tournament(params.parentTournamentId)).emit(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, eventPayload);
        for (const categoryId of result.categoryTournamentIds) {
          io.to(SOCKET_ROOMS.tournament(categoryId)).emit(SOCKET_EVENTS.AUCTION_RESET, eventPayload);
          io.to(SOCKET_ROOMS.tournament(categoryId)).emit(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, eventPayload);
        }
        for (const auctionId of result.auctionIds) {
          io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.AUCTION_RESET, eventPayload);
          io.to(SOCKET_ROOMS.auction(auctionId)).emit(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, eventPayload);
        }
      }
    } catch {
      // The committed reset is authoritative; sockets resynchronize on reconnect.
    }

    return { dryRun: false, executed: true, ...result };
  }

  private static async buildPreviewFromScope(scope: ResetScope, financial: any) {
    const categories = scope.categories.map((category) => GokulCupSeason2ResetService.buildCategoryPreview(category, financial));
    const players = categories.flatMap((c) => c.playersAfter);
    const teams = categories.flatMap((c) => c.franchises);
    const blockers: string[] = [];
    if (teams.length !== 19) blockers.push(`Expected 19 franchises; found ${teams.length}.`);
    if (players.length !== 192) blockers.push(`Expected 192 players; found ${players.length}.`);
    for (const category of categories) {
      if (category.validations.franchiseCount !== category.validations.expectedFranchiseCount) blockers.push(`${category.category}: unexpected franchise count.`);
      if (category.validations.playerCount !== category.validations.expectedPlayerCount) blockers.push(`${category.category}: unexpected player count.`);
      if (category.playersAfter.some((p: any) => !p.isActive)) blockers.push(`${category.category}: inactive player records cannot be made eligible while preserving profiles.`);
      if (category.validations.auctionCount < 1) blockers.push(`${category.category}: no auction exists.`);
      if (category.validations.marqueeDraftCount !== 1) blockers.push(`${category.category}: expected one marquee draft.`);
      const expectedMarquees = category.category === 'MEN' ? 10 : category.category === 'WOMEN' ? 6 : 3;
      if (category.validations.approvedMarqueeCount !== expectedMarquees) blockers.push(`${category.category}: approved marquee identities are incomplete.`);
      if (category.settings.initialPurse !== Number(PURSE_TARGET)) blockers.push(`${category.category}: settings initial purse is not ₹200,000.`);
      if (category.settings.maxSquadLimit !== category.settings.expectedMaxSquadLimit) blockers.push(`${category.category}: max squad limit differs from ${category.settings.expectedMaxSquadLimit}.`);
      if (category.franchises.some((t: any) => t.initialPurse !== Number(PURSE_TARGET))) blockers.push(`${category.category}: franchise initial purse differs from ₹200,000.`);
      if (category.franchises.some((t: any) => !t.purseReconcilesBeforeReset)) blockers.push(`${category.category}: franchise remaining purse does not reconcile with active purchases or latest ledger balances.`);
      if (category.franchises.some((t: any) => t.activePurchaseCount > 0 && t.expectedPurseAfterReset !== t.initialPurse - t.retainedTotal)) blockers.push(`${category.category}: franchise reset purse would differ from initial purse minus retained amount.`);
      const source = scope.categories.find((t) => t.id === category.tournamentId);
      const draft = source?.marqueeDrafts?.[0];
      const expectedCards = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === category.category && !s.isDirectAllocation).length;
      const expectedDirect = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === category.category && s.isDirectAllocation).length;
      if (draft && (draft.cards.length !== expectedCards || draft.directAllocations.length !== expectedDirect)) blockers.push(`${category.category}: draft has ${draft.cards.length} cards and ${draft.directAllocations.length} direct mappings; expected ${expectedCards} and ${expectedDirect}.`);
      if (draft) {
        const hiddenSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === category.category && !s.isDirectAllocation);
        const cardNumbers = new Set(draft.cards.map((card: any) => card.cardNumber));
        if (hiddenSpecs.some((_, index) => !cardNumbers.has(index + 1))) blockers.push(`${category.category}: configured card numbers cannot be restored completely.`);
        const directSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === category.category && s.isDirectAllocation);
        if (directSpecs.some((spec) => !category.franchises.some((team: any) => normalize(team.name) === normalize(spec.directTargetTeamName)))) blockers.push(`${category.category}: approved direct marquee franchise is missing.`);
      }
      if (category.validations.lotsAfter.length !== category.validations.playerCount) blockers.push(`${category.category}: lot count does not match player count.`);
    }
    if (categories.reduce((sum, c) => sum + c.validations.approvedMarqueeCount, 0) !== 19) blockers.push('Expected exactly 19 approved marquee definitions.');
    return {
      resetScope: 'GOKUL_CUP_SEASON_2_PARENT_AND_ALL_CATEGORIES',
      parentTournamentId: scope.parent.id,
      parentTournamentName: scope.parent.name,
      transactionCategories: categories.map((c) => ({ category: c.category, tournamentId: c.tournamentId })),
      counts: {
        franchisesPreserved: teams.length,
        playersPreserved: players.length,
        activePurchasesToReverse: categories.reduce((n, c) => n + c.purchases.activeToReverse.length, 0),
        auctionPurchasesToReverse: categories.reduce((n, c) => n + c.purchases.activeToReverse.filter((p: any) => p.acquisitionType !== 'MARQUEE_DRAFT').length, 0),
        marqueePurchasesToReverse: categories.reduce((n, c) => n + c.purchases.activeToReverse.filter((p: any) => p.acquisitionType === 'MARQUEE_DRAFT').length, 0),
        totalRefundAmount: categories.reduce((n, c) => n + c.ledgers.reversalTotalToAppend, 0),
        unlinkedMarqueeAllocationsToReverse: teams.reduce((n: number, team: any) => n + team.unlinkedMarqueeAllocationCount, 0),
        activeBidsToReverse: categories.reduce((n, c) => n + c.bids.activeToReverse.length, 0),
        lotsToReset: categories.reduce((n, c) => n + c.validations.lotsAfter.length, 0),
        activeMarqueeAllocationsToReverse: categories.reduce((n, c) => n + c.marqueeAllocations.filter((a: any) => a.currentStatus === 'MARQUEE_ALLOCATED').length, 0),
        selectionOrdersToClear: categories.reduce((n, c) => n + c.marqueeDrafts.reduce((d: number, draft: any) => d + draft.selectionOrdersToClear.length, 0), 0),
        ledgerEntriesPreserved: categories.reduce((n, c) => n + c.ledgers.existingEntries, 0)
      },
      expectedPursePerFranchise: Number(PURSE_TARGET),
      categories,
      safety: { safeToExecute: blockers.length === 0, blockers },
      preserved: [
        'Tournament and category configuration, schedule, and squad limits',
        'All player identities, profiles, activity flags, and player numbers',
        'All franchise and owner rows, memberships, credentials, and login records',
        'Purchase and PurseLedger history (purchases soft-reversed and append-only refund entries added); auction/draft audit history and corrected marquee allocations are retained',
        'Approved 19-player marquee identities and prices; card/direct roster is restored to the approved mapping'
      ]
    };
  }
}

function categoryTeams(scope: ResetScope): any[] {
  return scope.categories.flatMap((category) => category.teams);
}
