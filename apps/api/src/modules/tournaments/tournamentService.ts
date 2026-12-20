import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma, TournamentStatus, AuctionStatus, LotStatus, UserRole } from '@auctionos/database';
import {
  DEFAULT_FIXED_BID_INCREMENT,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  resolveUnifiedLifecyclePhase
} from '@auctionos/shared';
import { config } from '../../config/env';
import { GokulCupSeason2ResetService } from './gokulCupSeason2ResetService';

export interface CategoryConfigItem {
  key: string;
  label: string;
  enabled: boolean;
  order: number;
  basePriceMin?: number;
  maxPlayersPerTeam?: number | null;
}

export const DEFAULT_CRICKET_CATEGORIES: CategoryConfigItem[] = [
  { key: 'LEGENDS', label: 'Legends', enabled: true, order: 1 },
  { key: 'MEN', label: 'Men', enabled: true, order: 2 },
  { key: 'WOMEN', label: 'Women', enabled: true, order: 3 }
];

export const DEFAULT_SHOWCASE_CONFIG = {
  hideMissingStatsAsZero: true,
  roleStats: {
    BATSMAN: ['matches', 'innings', 'runs', 'highestScore', 'battingAverage', 'strikeRate', 'centuries', 'fifties', 'fours', 'sixes'],
    BOWLER: ['matches', 'innings', 'wickets', 'overs', 'runsConceded', 'bowlingAverage', 'economy', 'bestBowling', 'fiveWicketHauls'],
    ALL_ROUNDER: ['matches', 'runs', 'battingAverage', 'strikeRate', 'highestScore', 'wickets', 'bowlingAverage', 'economy', 'catches'],
    WICKET_KEEPER: ['matches', 'runs', 'highestScore', 'battingAverage', 'strikeRate', 'catches', 'stumpings', 'dismissals', 'wicketkeepingExperience']
  },
  categoryOverrides: {} as Record<string, string[]>
};

export function normalizeLifecycleStage(status: string): 'DRAFT' | 'UPCOMING' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED' {
  switch (status) {
    case 'DRAFT':
      return 'DRAFT';
    case 'UPCOMING':
    case 'REGISTRATION_OPEN':
    case 'REGISTRATION_CLOSED':
    case 'AUCTION_READY':
      return 'UPCOMING';
    case 'LIVE':
    case 'AUCTION_LIVE':
    case 'TOURNAMENT_ACTIVE':
      return 'LIVE';
    case 'PAUSED':
      return 'PAUSED';
    case 'COMPLETED':
    case 'AUCTION_COMPLETED':
      return 'COMPLETED';
    case 'ARCHIVED':
      return 'ARCHIVED';
    default:
      return 'DRAFT';
  }
}

export function resolveEffectiveLifecycleStage(
  tournamentStatus: string,
  auctionStatus?: string | null,
  isPaused?: boolean
): 'DRAFT' | 'UPCOMING' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED' {
  if (tournamentStatus === 'ARCHIVED') return 'ARCHIVED';
  if (auctionStatus === 'COMPLETED') return 'COMPLETED';
  if (auctionStatus === 'LIVE') return isPaused ? 'PAUSED' : 'LIVE';
  if (auctionStatus === 'PAUSED') return 'PAUSED';
  return normalizeLifecycleStage(tournamentStatus);
}

export type ScheduleBadgeStatus =
  | 'LIVE NOW'
  | 'PAUSED'
  | 'STARTING SOON'
  | 'UPCOMING'
  | 'COMPLETED'
  | 'NOT YET SCHEDULED';

export function resolveScheduleStatus(
  tournamentStatus: string,
  auctionStatus?: string | null,
  isPaused?: boolean,
  scheduledAt?: Date | string | null
): ScheduleBadgeStatus {
  const stage = resolveEffectiveLifecycleStage(tournamentStatus, auctionStatus, isPaused);
  if (stage === 'LIVE') return 'LIVE NOW';
  if (stage === 'PAUSED') return 'PAUSED';
  if (stage === 'COMPLETED') return 'COMPLETED';

  if (scheduledAt) {
    const msUntil = new Date(scheduledAt).getTime() - Date.now();
    if (Number.isFinite(msUntil) && msUntil <= 24 * 60 * 60 * 1000 && msUntil > -2 * 60 * 60 * 1000) {
      return 'STARTING SOON';
    }
    return 'UPCOMING';
  }

  if (tournamentStatus === 'AUCTION_READY' || auctionStatus === 'SCHEDULED') {
    return 'UPCOMING';
  }

  return 'NOT YET SCHEDULED';
}

export class TournamentService {
  static async recordAudit(
    tournamentId: string,
    actorId: string | null | undefined,
    action: string,
    details?: Record<string, any> | null,
    reason?: string | null
  ) {
    return prisma.tournamentAuditLog.create({
      data: {
        tournamentId,
        actorId: actorId || null,
        action,
        details: details ?? undefined,
        reason: reason || null
      }
    });
  }

  static getCategoriesFromSettings(settings: any): CategoryConfigItem[] {
    if (Array.isArray(settings?.categoriesConfigJson) && settings.categoriesConfigJson.length > 0) {
      return settings.categoriesConfigJson;
    }
    return DEFAULT_CRICKET_CATEGORIES;
  }

  static async computeValidationSummary(tournamentId: string) {
    const t = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        settings: true,
        auctions: { include: { rules: true }, take: 1 },
        childAuctions: {
          include: {
            _count: { select: { teams: true, players: true } }
          }
        },
        _count: { select: { teams: true, players: true } }
      }
    });

    if (!t) throw new Error('Tournament not found');

    const categories = TournamentService.getCategoriesFromSettings(t.settings).filter((c) => c.enabled !== false);
    const initialPurse = Number(t.settings?.initialPurse || 0);
    const minSquad = t.settings?.minSquadLimit || 0;
    const maxSquad = t.settings?.maxSquadLimit || 0;
    const childTeams = (t.childAuctions || []).reduce((acc, c) => acc + c._count.teams, 0);
    const childPlayers = (t.childAuctions || []).reduce((acc, c) => acc + c._count.players, 0);
    const teamsCount = t.isEventSeries ? Math.max(t._count.teams, childTeams) : t._count.teams;
    const playersCount = t.isEventSeries ? Math.max(t._count.players, childPlayers) : t._count.players;

    const ownerMembershipsCount = await prisma.teamMembership.count({
      where: { team: { tournamentId }, status: 'APPROVED' }
    });

    const checks = [
      {
        key: 'basic_info',
        label: 'Tournament Name & Sport Configured',
        passed: Boolean(t.name && t.name.trim().length >= 3 && t.sport),
        required: true
      },
      {
        key: 'categories',
        label: t.isEventSeries
          ? `Category Auctions Configured (${t.childAuctions.length} auctions)`
          : `Auction Categories (${categories.length} enabled)`,
        passed: t.isEventSeries ? t.childAuctions.length >= 1 : categories.length >= 1,
        required: true
      },
      {
        key: 'purse_rules',
        label: `Initial Purse & Squad Limits (₹${initialPurse.toLocaleString()}, ${minSquad}-${maxSquad} players)`,
        passed: initialPurse > 0 && minSquad >= 1 && maxSquad >= minSquad,
        required: true
      },
      {
        key: 'franchises',
        label: `Franchises Registered (${teamsCount} franchises)`,
        passed: t.isEventSeries ? true : teamsCount >= 2,
        required: !t.isEventSeries
      },
      {
        key: 'players',
        label: `Player Pool Imported/Added (${playersCount} players)`,
        passed: t.isEventSeries ? true : playersCount >= 1,
        required: !t.isEventSeries
      },
      {
        key: 'owners',
        label: `Franchise Owners Assigned (${ownerMembershipsCount} active memberships)`,
        passed: ownerMembershipsCount > 0,
        required: false
      }
    ];

    const isReadyToPublish = checks.filter((c) => c.required).every((c) => c.passed);

    return {
      isReadyToPublish,
      isReadyToStartAuction: isReadyToPublish && t.auctions.length > 0,
      checks,
      counts: {
        teams: teamsCount,
        players: playersCount,
        ownersAssigned: ownerMembershipsCount,
        categoriesEnabled: categories.length
      }
    };
  }

  static async transitionLifecycle(
    tournamentId: string,
    actorId: string,
    targetStatus: TournamentStatus,
    reason?: string
  ) {
    const tournament = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: { auctions: { orderBy: { createdAt: 'asc' }, take: 1 } }
    });
    if (!tournament) {
      throw new Error('Tournament not found.');
    }

    const fromStage = normalizeLifecycleStage(tournament.status);
    const toStage = normalizeLifecycleStage(targetStatus);

    const allowedTransitions: Record<string, string[]> = {
      DRAFT: ['DRAFT', 'UPCOMING', 'ARCHIVED'],
      UPCOMING: ['DRAFT', 'UPCOMING', 'LIVE', 'COMPLETED', 'ARCHIVED'],
      LIVE: ['LIVE', 'PAUSED', 'COMPLETED'],
      PAUSED: ['LIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'],
      COMPLETED: ['COMPLETED', 'ARCHIVED'],
      ARCHIVED: ['UPCOMING', 'COMPLETED', 'ARCHIVED']
    };

    if (!allowedTransitions[fromStage]?.includes(toStage)) {
      throw new Error(
        `Invalid lifecycle transition from ${fromStage} to ${toStage}. Please follow valid stage ordering.`
      );
    }

    if ((toStage === 'UPCOMING' || toStage === 'LIVE') && fromStage !== 'PAUSED' && fromStage !== 'ARCHIVED') {
      const validation = await TournamentService.computeValidationSummary(tournamentId);
      if (!validation.isReadyToPublish) {
        const failed = validation.checks.filter((c) => c.required && !c.passed).map((c) => c.label);
        throw new Error(`Tournament setup incomplete before ${toStage}: ${failed.join('; ')}`);
      }
    }

    const primaryAuction = tournament.auctions[0];

    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          status: targetStatus,
          archivedAt: toStage === 'ARCHIVED' ? new Date() : fromStage === 'ARCHIVED' ? null : undefined
        }
      });

      if (primaryAuction) {
        if (toStage === 'PAUSED') {
          await tx.auction.update({
            where: { id: primaryAuction.id },
            data: { status: AuctionStatus.PAUSED, isPaused: true }
          });
        } else if (toStage === 'COMPLETED') {
          await tx.auction.update({
            where: { id: primaryAuction.id },
            data: { status: AuctionStatus.COMPLETED, isPaused: false, endedAt: new Date() }
          });
        }
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId,
          actorId,
          action: toStage === 'ARCHIVED' ? 'TOURNAMENT_ARCHIVED' : fromStage === 'ARCHIVED' ? 'TOURNAMENT_RESTORED' : 'LIFECYCLE_TRANSITION',
          details: { fromStatus: tournament.status, toStatus: targetStatus, fromStage, toStage },
          reason: reason || null
        }
      });

      return t;
    });

    if (toStage === 'LIVE' && primaryAuction) {
      const { AuctionService } = await import('../auctions/auctionService');
      await AuctionService.startAuction(primaryAuction.id, actorId);
    }

    return updated;
  }

  /**
   * Canonical entry point to Start Live Auction from Host Dashboard, Overview, or Setup Wizard.
   * Ensures tournament & auction readiness, syncs lifecycle states atomically, emits Socket snapshot + chat event.
   */
  static async startLiveAuction(tournamentId: string, actorId: string) {
    const tournament = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        settings: true,
        auctions: { orderBy: { createdAt: 'asc' }, take: 1 }
      }
    });

    if (!tournament) {
      throw new Error('Tournament not found.');
    }

    const stage = normalizeLifecycleStage(tournament.status);
    if (stage === 'ARCHIVED') {
      throw new Error('Archived tournaments cannot be started. Restore the tournament first.');
    }
    if (stage === 'COMPLETED') {
      throw new Error('Completed tournament auctions cannot be restarted.');
    }

    let primaryAuction = tournament.auctions[0];
    if (!primaryAuction) {
      primaryAuction = await prisma.auction.create({
        data: {
          tournamentId,
          name: `${tournament.name} Auction`,
          mode: 'HYBRID',
          currency: tournament.currency || 'INR',
          rules: {
            create: {
              minSquadLimit: tournament.settings?.minSquadLimit || 11,
              maxSquadLimit: tournament.settings?.maxSquadLimit || 15,
              minBasePrice: tournament.settings?.minBasePrice ?? null
            }
          }
        }
      });
    }

    const { AuctionService } = await import('../auctions/auctionService');
    const snapshot = await AuctionService.startAuction(primaryAuction.id, actorId);

    return {
      tournamentId,
      auctionId: primaryAuction.id,
      alreadyLive: Boolean((snapshot as any)?.alreadyLive),
      snapshot
    };
  }

  /**
   * Authoritative remaining purse formula:
   * Initial purse + valid adjustment ledgers - valid non-reversed purchase spending = remaining purse
   */
  static async reconcileTeamFinancials(
    tx: any,
    teamId: string
  ): Promise<{ team: any; validSpending: bigint; validAdjustments: bigint; computedRemaining: bigint }> {
    const [team, activePurchasesAgg, retainedAgg, adjustmentsAgg] = await Promise.all([
      tx.team.findUnique({ where: { id: teamId } }),
      tx.purchase.aggregate({
        where: { teamId, isReversed: false },
        _sum: { purchasePrice: true }
      }),
      tx.retainedPlayer?.aggregate
        ? tx.retainedPlayer.aggregate({
            where: { teamId },
            _sum: { retentionPrice: true }
          })
        : Promise.resolve({ _sum: { retentionPrice: 0 } }),
      tx.purseLedger.aggregate({
        where: { teamId, entryType: 'ADJUSTMENT' },
        _sum: { amount: true }
      })
    ]);

    if (!team) throw new Error('Franchise not found');
    const validSpending =
      BigInt(activePurchasesAgg._sum.purchasePrice ?? 0) +
      BigInt(retainedAgg?._sum?.retentionPrice ?? 0);
    const validAdjustments = BigInt(adjustmentsAgg._sum.amount ?? 0);
    return {
      team,
      validSpending,
      validAdjustments,
      // team.initialPurse already reflects base allocation + prior audited ADJUSTMENT deltas
      computedRemaining: BigInt(team.initialPurse) - validSpending
    };
  }

  static async applyUniversalPurse(
    tournamentId: string,
    actorId: string,
    newInitialPurse: number,
    reason?: string
  ) {
    if (!Number.isFinite(newInitialPurse) || newInitialPurse <= 0) {
      throw new Error('Universal initial purse must be a positive number.');
    }

    const purseBig = BigInt(Math.round(newInitialPurse));

    return prisma.$transaction(async (tx) => {
      const teams = await tx.team.findMany({
        where: { tournamentId },
        orderBy: { name: 'asc' }
      });

      const updatedTeams = [];
      for (const team of teams) {
        const fin = await TournamentService.reconcileTeamFinancials(tx, team.id);
        const targetEffectivePurse = purseBig + fin.validAdjustments;
        const newRemaining = targetEffectivePurse - fin.validSpending;
        if (targetEffectivePurse <= BigInt(0) || newRemaining < BigInt(0)) {
          throw new Error(
            `Cannot apply universal purse ₹${newInitialPurse.toLocaleString()}: '${team.name}' already has ₹${Number(fin.validSpending).toLocaleString()} committed in valid purchases.`
          );
        }

        const delta = targetEffectivePurse - BigInt(team.initialPurse);
        const saved = await tx.team.update({
          where: { id: team.id },
          data: {
            initialPurse: targetEffectivePurse,
            remainingPurse: newRemaining
          }
        });

        if (delta !== BigInt(0)) {
          await tx.purseLedger.create({
            data: {
              teamId: team.id,
              actorId,
              entryType: 'UNIVERSAL_ALLOCATION',
              amount: delta,
              balanceAfter: newRemaining,
              description: `Universal initial purse set to ₹${newInitialPurse.toLocaleString()}`,
              reason: reason || 'Universal purse update'
            }
          });
        }

        updatedTeams.push({
          ...saved,
          initialPurse: Number(saved.initialPurse),
          remainingPurse: Number(saved.remainingPurse)
        });
      }

      await tx.tournamentSettings.upsert({
        where: { tournamentId },
        update: { initialPurse: purseBig, purseMode: 'UNIVERSAL' },
        create: { tournamentId, initialPurse: purseBig, purseMode: 'UNIVERSAL' }
      });

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId,
          actorId,
          action: 'UNIVERSAL_PURSE_APPLIED',
          details: {
            newInitialPurse,
            affectedFranchises: teams.length
          },
          reason: reason || 'Universal initial purse update'
        }
      });

      return { affectedFranchises: teams.length, initialPurse: newInitialPurse, teams: updatedTeams };
    });
  }

  static async previewBulkPurseAdjustment(tournamentId: string, adjustmentAmount: number) {
    if (!Number.isFinite(adjustmentAmount) || adjustmentAmount === 0) {
      throw new Error('Adjustment amount must be a non-zero number.');
    }
    const delta = BigInt(Math.round(adjustmentAmount));
    const teams = await prisma.team.findMany({
      where: { tournamentId },
      orderBy: { name: 'asc' }
    });

    const rows = [];
    let allValid = true;

    for (const t of teams) {
      const fin = await TournamentService.reconcileTeamFinancials(prisma, t.id);
      const currentInitial = Number(t.initialPurse);
      const newInitial = Number(t.initialPurse + delta);
      const newRemaining = Number(fin.computedRemaining + delta);
      const isValid = newInitial > 0 && newRemaining >= 0;
      if (!isValid) allValid = false;

      rows.push({
        teamId: t.id,
        name: t.name,
        abbreviation: t.abbreviation,
        currentInitialPurse: currentInitial,
        currentRemainingPurse: Number(fin.computedRemaining),
        adjustmentAmount,
        newInitialPurse: newInitial,
        newRemainingPurse: newRemaining,
        validSpending: Number(fin.validSpending),
        isValid,
        error: isValid ? null : 'Resulting remaining or initial purse would be negative/zero.'
      });
    }

    return {
      adjustmentAmount,
      affectedCount: rows.length,
      allValid,
      teams: rows
    };
  }

  static async applyBulkPurseAdjustment(
    tournamentId: string,
    actorId: string,
    adjustmentAmount: number,
    reason?: string
  ) {
    if (!Number.isFinite(adjustmentAmount) || adjustmentAmount === 0) {
      throw new Error('Adjustment amount must be non-zero.');
    }
    const delta = BigInt(Math.round(adjustmentAmount));

    return prisma.$transaction(async (tx) => {
      const teams = await tx.team.findMany({
        where: { tournamentId },
        orderBy: { name: 'asc' }
      });

      const updated = [];
      for (const team of teams) {
        const fin = await TournamentService.reconcileTeamFinancials(tx, team.id);
        const newRemaining = fin.computedRemaining + delta;
        const newInitial = team.initialPurse + delta;
        if (newRemaining < BigInt(0) || newInitial <= BigInt(0)) {
          throw new Error(
            `Adjustment rejected: '${team.name}' would fall to invalid balance (remaining ₹${Number(newRemaining).toLocaleString()}).`
          );
        }

        const saved = await tx.team.update({
          where: { id: team.id },
          data: {
            initialPurse: newInitial,
            remainingPurse: newRemaining
          }
        });

        await tx.purseLedger.create({
          data: {
            teamId: team.id,
            actorId,
            entryType: 'ADJUSTMENT',
            amount: delta,
            balanceAfter: newRemaining,
            description: `Bulk purse adjustment (${adjustmentAmount > 0 ? '+' : ''}₹${adjustmentAmount.toLocaleString()})`,
            reason: reason || 'Bulk purse adjustment'
          }
        });

        updated.push({
          ...saved,
          initialPurse: Number(saved.initialPurse),
          remainingPurse: Number(saved.remainingPurse)
        });
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId,
          actorId,
          action: 'BULK_PURSE_ADJUSTMENT',
          details: { adjustmentAmount, affectedFranchises: teams.length },
          reason: reason || 'Bulk purse adjustment'
        }
      });

      return { affectedFranchises: teams.length, adjustmentAmount, teams: updated };
    });
  }

  static async adjustIndividualTeamPurse(
    teamId: string,
    actorId: string,
    adjustmentAmount: number,
    reason?: string
  ) {
    if (!Number.isFinite(adjustmentAmount) || adjustmentAmount === 0) {
      throw new Error('Adjustment amount must be non-zero.');
    }
    const delta = BigInt(Math.round(adjustmentAmount));

    return prisma.$transaction(async (tx) => {
      const fin = await TournamentService.reconcileTeamFinancials(tx, teamId);
      const newRemaining = fin.computedRemaining + delta;
      const newInitial = fin.team.initialPurse + delta;
      if (newRemaining < BigInt(0) || newInitial <= BigInt(0)) {
        throw new Error(
          `Adjustment rejected: '${fin.team.name}' would fall to negative/invalid balance (₹${Number(newRemaining).toLocaleString()}).`
        );
      }

      const saved = await tx.team.update({
        where: { id: teamId },
        data: {
          initialPurse: newInitial,
          remainingPurse: newRemaining
        }
      });

      await tx.purseLedger.create({
        data: {
          teamId,
          actorId,
          entryType: 'ADJUSTMENT',
          amount: delta,
          balanceAfter: newRemaining,
          description: `Individual purse adjustment (${adjustmentAmount > 0 ? '+' : ''}₹${adjustmentAmount.toLocaleString()})`,
          reason: reason || 'Host purse adjustment'
        }
      });

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: fin.team.tournamentId,
          actorId,
          action: 'INDIVIDUAL_PURSE_ADJUSTMENT',
          details: {
            teamId,
            teamName: fin.team.name,
            adjustmentAmount,
            newInitialPurse: Number(newInitial),
            newRemainingPurse: Number(newRemaining)
          },
          reason: reason || 'Host purse adjustment'
        }
      });

      return {
        ...saved,
        initialPurse: Number(saved.initialPurse),
        remainingPurse: Number(saved.remainingPurse)
      };
    });
  }

  static async duplicateTournament(
    sourceId: string,
    actorId: string,
    opts: {
      name?: string;
      season?: string;
      isTemplate?: boolean;
      templateName?: string;
      copyTeams?: boolean;
      copyPlayers?: boolean;
      copyCustomFields?: boolean;
    }
  ) {
    const source = await prisma.tournament.findUnique({
      where: { id: sourceId },
      include: {
        settings: true,
        customFields: { orderBy: { displayOrder: 'asc' } },
        teams: opts.copyTeams ? true : false,
        players: opts.copyPlayers ? { include: { stats: true } } : false,
        auctions: { include: { rules: true }, take: 1 }
      }
    });

    if (!source) throw new Error('Source tournament not found.');

    const newName = (opts.name || `${source.name} (Copy)`).trim();
    const baseSlug = newName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const slug = `${baseSlug || 'tournament'}-${Date.now().toString().slice(-5)}`;
    const sourceAuction = source.auctions[0];

    const created = await prisma.$transaction(async (tx) => {
      const t = await tx.tournament.create({
        data: {
          organizationId: source.organizationId,
          createdById: actorId,
          name: newName,
          slug,
          logoUrl: source.logoUrl,
          bannerUrl: source.bannerUrl,
          description: source.description,
          organizerName: source.organizerName,
          sport: source.sport,
          season: opts.season || source.season,
          location: source.location,
          currency: source.currency,
          status: TournamentStatus.DRAFT,
          isPublic: opts.isTemplate ? false : source.isPublic,
          isTemplate: Boolean(opts.isTemplate),
          templateName: opts.isTemplate ? (opts.templateName || newName) : null,
          themeJson: source.themeJson ?? undefined,
          settings: {
            create: {
              initialPurse: source.settings?.initialPurse ?? BigInt(50000),
              purseMode: source.settings?.purseMode || 'UNIVERSAL',
              minSquadLimit: source.settings?.minSquadLimit ?? 11,
              maxSquadLimit: source.settings?.maxSquadLimit ?? 15,
              minBasePrice: source.settings?.minBasePrice ?? null,
              categoryLimitsJson: source.settings?.categoryLimitsJson ?? undefined,
              categoriesConfigJson: source.settings?.categoriesConfigJson ?? (DEFAULT_CRICKET_CATEGORIES as any),
              bidIncrementRulesJson: source.settings?.bidIncrementRulesJson ?? undefined,
              basePriceRulesJson: source.settings?.basePriceRulesJson ?? undefined,
              playerOrderMode: source.settings?.playerOrderMode || 'CATEGORY_SEQUENCE',
              allowUnsoldRound: source.settings?.allowUnsoldRound ?? true,
              showcaseConfigJson: source.settings?.showcaseConfigJson ?? (DEFAULT_SHOWCASE_CONFIG as any),
              requireConsentForSMS: source.settings?.requireConsentForSMS ?? true,
              showPriceInPublic: source.settings?.showPriceInPublic ?? true,
              autoNotifySold: source.settings?.autoNotifySold ?? true
            }
          },
          members: {
            create: {
              userId: actorId,
              role: 'CREATOR',
              invitedById: actorId,
              permissionsJson: {
                canConfigure: true,
                canManageTeams: true,
                canManagePlayers: true,
                canRunAuction: true,
                canAdjustPurse: true,
                canManageOwners: true
              }
            }
          }
        },
        include: { settings: true }
      });

      const auction = await tx.auction.create({
        data: {
          tournamentId: t.id,
          name: `${newName} Live Auction`,
          mode: (sourceAuction?.mode as any) || 'HYBRID',
          status: AuctionStatus.DRAFT,
          currency: t.currency,
          countdownSeconds: sourceAuction?.countdownSeconds || 30,
          bidExtensionSeconds: sourceAuction?.bidExtensionSeconds || 10,
          extensionThresholdSeconds: sourceAuction?.extensionThresholdSeconds || 5,
          rules: {
            create: {
              incrementType: sourceAuction?.rules?.incrementType || 'PRICE_TIER',
              fixedIncrement:
                sourceAuction?.rules?.fixedIncrement || BigInt(DEFAULT_FIXED_BID_INCREMENT),
              tiersJson: sourceAuction?.rules?.tiersJson ?? undefined,
              minSquadLimit: source.settings?.minSquadLimit ?? 11,
              maxSquadLimit: source.settings?.maxSquadLimit ?? 15,
              minBasePrice: sourceAuction?.rules?.minBasePrice ?? source.settings?.minBasePrice ?? null
            }
          }
        }
      });

      if (opts.copyCustomFields !== false && source.customFields.length > 0) {
        await tx.tournamentCustomField.createMany({
          data: source.customFields.map((f) => ({
            tournamentId: t.id,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            isRequired: f.isRequired,
            displayOrder: f.displayOrder,
            isVisible: f.isVisible,
            applicableCategory: f.applicableCategory,
            applicableRole: f.applicableRole,
            showInShowcase: f.showInShowcase,
            showInLiveAuction: f.showInLiveAuction,
            importFromExcel: f.importFromExcel,
            optionsJson: f.optionsJson ?? undefined
          }))
        });
      }

      if (opts.copyTeams && Array.isArray(source.teams)) {
        for (const team of source.teams as any[]) {
          await tx.team.create({
            data: {
              tournamentId: t.id,
              name: team.name,
              abbreviation: team.abbreviation,
              logoUrl: team.logoUrl,
              bannerUrl: team.bannerUrl,
              description: team.description,
              color: team.color,
              initialPurse: team.initialPurse,
              remainingPurse: team.initialPurse,
              minSquadSize: team.minSquadSize,
              maxSquadSize: team.maxSquadSize,
              purseLedgers: {
                create: {
                  actorId,
                  entryType: 'INITIAL',
                  amount: team.initialPurse,
                  balanceAfter: team.initialPurse,
                  description: `Initial purse copied from configuration template`
                }
              }
            }
          });
        }
      }

      if (opts.copyPlayers && Array.isArray(source.players)) {
        let seq = 0;
        for (const player of source.players as any[]) {
          seq += 1;
          const clonedPlayer = await tx.player.create({
            data: {
              tournamentId: t.id,
              fullName: player.fullName,
              displayName: player.displayName,
              dateOfBirth: player.dateOfBirth,
              age: player.age,
              photoUrl: player.photoUrl,
              city: player.city,
              state: player.state,
              role: player.role,
              battingStyle: player.battingStyle,
              bowlingStyle: player.bowlingStyle,
              playerCategory: player.playerCategory,
              previousTeam: player.previousTeam,
              notes: player.notes,
              customFieldsJson: player.customFieldsJson ?? undefined,
              basePrice: player.basePrice,
              isVerified: true,
              stats: player.stats
                ? {
                    create: {
                      matches: player.stats.matches,
                      innings: player.stats.innings,
                      runs: player.stats.runs,
                      highestScore: player.stats.highestScore,
                      battingAverage: player.stats.battingAverage,
                      strikeRate: player.stats.strikeRate,
                      centuries: player.stats.centuries,
                      fifties: player.stats.fifties,
                      fours: player.stats.fours,
                      sixes: player.stats.sixes,
                      wickets: player.stats.wickets,
                      overs: player.stats.overs,
                      runsConceded: player.stats.runsConceded,
                      bowlingAverage: player.stats.bowlingAverage,
                      economy: player.stats.economy,
                      bestBowling: player.stats.bestBowling,
                      fiveWicketHauls: player.stats.fiveWicketHauls,
                      catches: player.stats.catches,
                      stumpings: player.stats.stumpings,
                      dismissals: player.stats.dismissals,
                      wicketkeepingExperience: player.stats.wicketkeepingExperience,
                      fieldingAchievements: player.stats.fieldingAchievements,
                      achievements: player.stats.achievements,
                      playerIntro: player.stats.playerIntro,
                      strengths: player.stats.strengths,
                      experience: player.stats.experience,
                      captaincyExperience: player.stats.captaincyExperience,
                      auctioneerNotes: player.stats.auctioneerNotes
                    }
                  }
                : undefined
            }
          });

          await tx.auctionLot.create({
            data: {
              auctionId: auction.id,
              playerId: clonedPlayer.id,
              sequenceOrder: seq,
              basePrice: clonedPlayer.basePrice,
              currentBid: BigInt(0),
              status: LotStatus.QUEUED
            }
          });
        }
      }

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: t.id,
          actorId,
          action: opts.isTemplate ? 'TEMPLATE_CREATED_FROM_TOURNAMENT' : 'TOURNAMENT_DUPLICATED',
          details: {
            sourceTournamentId: sourceId,
            sourceTournamentName: source.name,
            copyTeams: Boolean(opts.copyTeams),
            copyPlayers: Boolean(opts.copyPlayers),
            copyCustomFields: opts.copyCustomFields !== false
          }
        }
      });

      return t;
    });

    return created;
  }

  static async addOrInviteMember(
    tournamentId: string,
    actorId: string,
    payload: {
      email: string;
      fullName?: string;
      temporaryPassword?: string;
      role: string;
      permissions?: Record<string, boolean>;
    }
  ) {
    const email = payload.email.trim().toLowerCase();
    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      if (!payload.fullName || !payload.temporaryPassword) {
        throw new Error('Full name and temporary password (>= 8 chars) are required for a new operator account.');
      }
      const passwordHash = await bcrypt.hash(payload.temporaryPassword, 10);
      const sysRole =
        payload.role === 'AUCTIONEER'
          ? UserRole.AUCTIONEER
          : payload.role === 'ASSISTANT_AUCTIONEER'
            ? UserRole.ASSISTANT_AUCTIONEER
            : UserRole.TOURNAMENT_ADMIN;

      user = await prisma.user.create({
        data: {
          email,
          fullName: payload.fullName.trim(),
          passwordHash,
          role: sysRole,
          isVerified: true,
          isActive: true,
          mustChangePassword: true,
          authorizedTournamentId: tournamentId
        }
      });
    }

    const defaultPermissions = {
      canConfigure: payload.role === 'CO_HOST',
      canManageTeams: payload.role === 'CO_HOST' || payload.role === 'OPERATOR',
      canManagePlayers: payload.role === 'CO_HOST' || payload.role === 'OPERATOR',
      canRunAuction: payload.role === 'CO_HOST' || payload.role === 'AUCTIONEER' || payload.role === 'OPERATOR',
      canAdjustPurse: payload.role === 'CO_HOST',
      canManageOwners: payload.role === 'CO_HOST'
    };

    const member = await prisma.tournamentMember.upsert({
      where: {
        tournamentId_userId: { tournamentId, userId: user.id }
      },
      update: {
        role: payload.role,
        permissionsJson: payload.permissions || defaultPermissions,
        isActive: true,
        invitedById: actorId
      },
      create: {
        tournamentId,
        userId: user.id,
        role: payload.role,
        permissionsJson: payload.permissions || defaultPermissions,
        invitedById: actorId,
        isActive: true
      },
      include: {
        user: { select: { id: true, email: true, fullName: true, role: true, isActive: true } }
      }
    });

    await TournamentService.recordAudit(tournamentId, actorId, 'OPERATOR_ASSIGNED', {
      memberUserId: user.id,
      memberEmail: user.email,
      role: payload.role,
      permissions: member.permissionsJson
    });

    return member;
  }

  private static resetFailureTracker = new Map<string, { failures: number; windowStart: number }>();
  private static readonly RESET_MAX_FAILURES = 5;
  private static readonly RESET_WINDOW_MS = 15 * 60 * 1000;

  static clearResetRateLimit(actorId?: string, tournamentId?: string) {
    if (actorId && tournamentId) {
      TournamentService.resetFailureTracker.delete(`${actorId}:${tournamentId}`);
    } else {
      TournamentService.resetFailureTracker.clear();
    }
  }

  private static httpResetError(statusCode: number, message: string) {
    const err: any = new Error(message);
    err.statusCode = statusCode;
    return err;
  }

  static async verifyResetSecret(actorId: string, tournamentId: string, suppliedPassword: string): Promise<void> {
    const key = `${actorId}:${tournamentId}`;
    const now = Date.now();
    const entry = TournamentService.resetFailureTracker.get(key);
    if (entry) {
      if (now - entry.windowStart > TournamentService.RESET_WINDOW_MS) {
        TournamentService.resetFailureTracker.delete(key);
      } else if (entry.failures >= TournamentService.RESET_MAX_FAILURES) {
        throw TournamentService.httpResetError(
          429,
          'Too many failed auction reset password attempts. Please wait 15 minutes before trying again.'
        );
      }
    }

    const hashCfg = config.auctionResetPasswordHash;
    const plainCfg = config.auctionResetPassword;
    if (!hashCfg && !plainCfg) {
      throw TournamentService.httpResetError(
        503,
        'Server reset secret is not configured (AUCTION_RESET_PASSWORD_HASH or AUCTION_RESET_PASSWORD).'
      );
    }

    const candidate = String(suppliedPassword || '');
    let matched = false;

    if (hashCfg) {
      if (hashCfg.startsWith('scrypt$')) {
        const parts = hashCfg.split('$');
        if (parts.length === 3 && parts[1] && parts[2]) {
          const salt = Buffer.from(parts[1], 'hex');
          const expected = Buffer.from(parts[2], 'hex');
          const derived = crypto.scryptSync(candidate, salt, expected.length || 64);
          if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
            matched = true;
          }
        }
      } else if (hashCfg.startsWith('$2')) {
        matched = await bcrypt.compare(candidate, hashCfg);
      } else if (hashCfg.startsWith('sha256$')) {
        const expectedHex = hashCfg.slice('sha256$'.length).trim();
        const candidateBuf = crypto.createHash('sha256').update(candidate).digest();
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
          matched = true;
        }
      }
    } else if (plainCfg) {
      const a = crypto.createHash('sha256').update(candidate).digest();
      const b = crypto.createHash('sha256').update(plainCfg).digest();
      matched = crypto.timingSafeEqual(a, b);
    }

    if (!matched) {
      const current = TournamentService.resetFailureTracker.get(key);
      const nextFailures =
        current && now - current.windowStart <= TournamentService.RESET_WINDOW_MS ? current.failures + 1 : 1;
      TournamentService.resetFailureTracker.set(key, {
        failures: nextFailures,
        windowStart: current && now - current.windowStart <= TournamentService.RESET_WINDOW_MS ? current.windowStart : now
      });
      const remaining = Math.max(0, TournamentService.RESET_MAX_FAILURES - nextFailures);
      throw TournamentService.httpResetError(
        401,
        remaining > 0
          ? `Invalid reset authorization password. ${remaining} attempt(s) remaining before lockout.`
          : 'Invalid reset authorization password. Maximum failed attempts reached; reset locked for 15 minutes.'
      );
    }

    TournamentService.resetFailureTracker.delete(key);
  }

  static async previewAuctionReset(tournamentId: string) {
    const resetTarget = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: { id: true, isEventSeries: true }
    });
    if (resetTarget?.isEventSeries) {
      return GokulCupSeason2ResetService.preview(tournamentId);
    }

    const tournament = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        settings: true,
        auctions: { select: { id: true, name: true, status: true, isPaused: true } },
        teams: {
          select: {
            id: true,
            name: true,
            abbreviation: true,
            initialPurse: true,
            remainingPurse: true,
            ownerName: true
          },
          orderBy: { name: 'asc' }
        },
        marqueeDrafts: {
          select: {
            id: true,
            categoryKey: true,
            status: true,
            _count: { select: { cards: true, directAllocations: true, allocations: true } }
          }
        }
      }
    });

    if (!tournament) {
      throw TournamentService.httpResetError(404, 'Tournament not found.');
    }
    if (tournament.isEventSeries) {
      throw TournamentService.httpResetError(
        400,
        'Please select a specific category tournament (Men, Women, or Legends) to preview or reset.'
      );
    }

    const auctionIds = tournament.auctions.map((a) => a.id);
    const [
      activePurchases,
      retainedPlayers,
      activeBidsCount,
      soldOrUnsoldLotsCount,
      totalLotsCount,
      playersSummary
    ] = await Promise.all([
      prisma.purchase.findMany({
        where: { team: { tournamentId }, isReversed: false },
        select: { id: true, teamId: true, playerId: true, purchasePrice: true, acquisitionType: true }
      }),
      (prisma as any).retainedPlayer?.findMany
        ? (prisma as any).retainedPlayer.findMany({
            where: { tournamentId },
            select: { id: true, teamId: true, playerId: true, retentionPrice: true }
          })
        : Promise.resolve([]),
      auctionIds.length
        ? prisma.bid.count({ where: { lot: { auctionId: { in: auctionIds } }, isReversed: false } })
        : Promise.resolve(0),
      auctionIds.length
        ? prisma.auctionLot.count({
            where: { auctionId: { in: auctionIds }, status: { not: LotStatus.QUEUED } }
          })
        : Promise.resolve(0),
      auctionIds.length
        ? prisma.auctionLot.count({ where: { auctionId: { in: auctionIds } } })
        : Promise.resolve(0),
      prisma.player.groupBy({
        by: ['allocationStatus'],
        where: { tournamentId },
        _count: { _all: true }
      })
    ]);

    const totalRefundAmount = activePurchases.reduce((acc, p) => acc + Number(p.purchasePrice), 0);
    const retainedPlayersPreserved = retainedPlayers.length;
    const retainedSpentPreserved = retainedPlayers.reduce(
      (acc: number, r: any) => acc + Number(r.retentionPrice ?? 0),
      0
    );

    return {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      categoryLabel: tournament.categoryLabel || null,
      currentStatus: tournament.status,
      counts: {
        franchisesPreserved: tournament.teams.length,
        playersPreserved: playersSummary.reduce((acc, r) => acc + r._count._all, 0),
        retainedPlayersPreserved,
        retainedSpentPreserved,
        activePurchasesToReverse: activePurchases.length,
        auctionPurchasesToReverse: activePurchases.filter((p) => p.acquisitionType !== 'MARQUEE_DRAFT').length,
        marqueePurchasesToReverse: activePurchases.filter((p) => p.acquisitionType === 'MARQUEE_DRAFT').length,
        totalRefundAmount,
        activeBidsToReverse: activeBidsCount,
        lotsToReset: soldOrUnsoldLotsCount,
        totalLots: totalLotsCount,
        marqueeDraftsToResetToConfigured: tournament.marqueeDrafts.filter(
          (d) => d.status !== 'NOT_CONFIGURED' && d.status !== 'CONFIGURATION_IN_PROGRESS'
        ).length
      },
      preserves: [
        'Tournament settings, squad limits, and base price rules',
        'All player profiles and player numbers',
        'All permanently retained player assignments and retention prices',
        'All franchise teams, owner names, and owner memberships',
        'Approved marquee roster definitions and direct allocation mappings',
        'Immutable PurseLedger and audit financial history (reconciled via REFUND_REVERSAL)'
      ],
      teams: tournament.teams.map((t) => {
        const teamRefund = activePurchases
          .filter((p) => p.teamId === t.id)
          .reduce((acc, p) => acc + Number(p.purchasePrice), 0);
        const teamRetained = retainedPlayers
          .filter((r: any) => r.teamId === t.id)
          .reduce((acc: number, r: any) => acc + Number(r.retentionPrice ?? 0), 0);
        return {
          id: t.id,
          name: t.name,
          abbreviation: t.abbreviation,
          currentRemainingPurse: Number(t.remainingPurse),
          projectedRemainingPurse: Number(t.initialPurse) - teamRetained,
          retainedPlayersCount: retainedPlayers.filter((r: any) => r.teamId === t.id).length,
          retainedSpent: teamRetained,
          initialPurse: Number(t.initialPurse),
          activePurchasesCount: activePurchases.filter((p) => p.teamId === t.id).length
        };
      })
    };
  }

  static async executeAuctionReset(params: {
    tournamentId: string;
    actorId: string;
    password: string;
    reason: string;
    confirmText?: string;
    dryRun?: boolean;
  }): Promise<any> {
    const trimmedReason = String(params.reason || '').trim();
    if (trimmedReason.length < 5) {
      throw TournamentService.httpResetError(400, 'Please enter a clear audit reason (minimum 5 characters).');
    }

    const preview = await TournamentService.previewAuctionReset(params.tournamentId);

    if (params.dryRun) {
      return {
        dryRun: true,
        executed: false,
        preview
      };
    }

    const expectedPhrase = `RESET ${(preview as any).tournamentName || (preview as any).parentTournamentName}`.toUpperCase();
    const suppliedConfirm = String(params.confirmText || '').trim().toUpperCase();
    if (suppliedConfirm !== 'RESET AUCTION' && suppliedConfirm !== expectedPhrase) {
      throw TournamentService.httpResetError(
        400,
        `Confirmation text must match "RESET AUCTION" or "${expectedPhrase}".`
      );
    }

    await TournamentService.verifyResetSecret(params.actorId, params.tournamentId, params.password);

    if ((preview as any).resetScope === 'GOKUL_CUP_SEASON_2_PARENT_AND_ALL_CATEGORIES') {
      return GokulCupSeason2ResetService.execute({
        parentTournamentId: params.tournamentId,
        actorId: params.actorId,
        reason: trimmedReason
      });
    }

    const now = new Date();
    const txResult = await prisma.$transaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({
        where: { id: params.tournamentId },
        include: {
          auctions: { select: { id: true, name: true, status: true, isPaused: true, currentLotId: true } },
          teams: { orderBy: { name: 'asc' } },
          marqueeDrafts: {
            include: {
              cards: { select: { id: true, cardNumber: true, playerId: true, status: true, selectedByTeamId: true } }
            }
          }
        }
      });

      if (!tournament) {
        throw TournamentService.httpResetError(404, 'Tournament not found.');
      }

      const auctionIds = tournament.auctions.map((a) => a.id);
      const [activePurchases, retainedRows] = await Promise.all([
        tx.purchase.findMany({
          where: { team: { tournamentId: params.tournamentId }, isReversed: false },
          orderBy: { soldAt: 'asc' }
        }),
        (tx as any).retainedPlayer?.findMany
          ? (tx as any).retainedPlayer.findMany({
              where: { tournamentId: params.tournamentId },
              select: { id: true, teamId: true, playerId: true, retentionPrice: true }
            })
          : Promise.resolve([])
      ]);
      const retainedPlayerIds = retainedRows.map((r: any) => r.playerId);
      const retainedPlayerIdSet = new Set<string>(retainedPlayerIds);
      const lotsBeforeReset = auctionIds.length
        ? await tx.auctionLot.findMany({
            where: { auctionId: { in: auctionIds } },
            select: { id: true, playerId: true, status: true, currentBid: true, winningTeamId: true, sequenceOrder: true }
          })
        : [];
      const playersBeforeReset = await tx.player.findMany({
        where: { tournamentId: params.tournamentId },
        select: { id: true, allocationStatus: true, isMarquee: true }
      });

      const backupAudit = await tx.tournamentAuditLog.create({
        data: {
          tournamentId: params.tournamentId,
          actorId: params.actorId,
          action: 'AUCTION_RESET_BACKUP_SNAPSHOT',
          reason: trimmedReason,
          details: {
            capturedAt: now.toISOString(),
            tournamentStatus: tournament.status,
            auctions: tournament.auctions,
            teams: tournament.teams.map((t) => ({
              id: t.id,
              name: t.name,
              initialPurse: Number(t.initialPurse),
              remainingPurse: Number(t.remainingPurse)
            })),
            activePurchases: activePurchases.map((p) => ({
              id: p.id,
              teamId: p.teamId,
              playerId: p.playerId,
              lotId: p.lotId,
              purchasePrice: Number(p.purchasePrice),
              acquisitionType: p.acquisitionType,
              soldAt: p.soldAt.toISOString()
            })),
            lotsCount: lotsBeforeReset.length,
            playersAllocatedCount: playersBeforeReset.filter((p) => p.allocationStatus !== 'AVAILABLE').length
          }
        }
      });

      // Reconcile purchases via append-only REFUND_REVERSAL ledger entries and soft-reversal
      const runningBalanceByTeam = new Map<string, bigint>();
      for (const team of tournament.teams) {
        runningBalanceByTeam.set(team.id, BigInt(team.remainingPurse));
      }

      for (const purchase of activePurchases) {
        await tx.purchase.update({
          where: { id: purchase.id },
          data: {
            isReversed: true,
            reversedAt: now,
            reversalReason: `AUCTION_RESET: ${trimmedReason}`,
            posterStatus: 'REVERSED'
          }
        });

        const prevBal = runningBalanceByTeam.get(purchase.teamId) ?? BigInt(0);
        const nextBal = prevBal + BigInt(purchase.purchasePrice);
        runningBalanceByTeam.set(purchase.teamId, nextBal);

        await tx.purseLedger.create({
          data: {
            teamId: purchase.teamId,
            actorId: params.actorId,
            entryType: 'REFUND_REVERSAL',
            amount: purchase.purchasePrice,
            balanceAfter: nextBal,
            description: `Full auction reset refund for purchase ${purchase.id}`,
            reason: trimmedReason
          }
        });
      }

      const reconciledTeams: Array<{ id: string; name: string; remainingPurse: number }> = [];
      for (const team of tournament.teams) {
        const reconciled = await TournamentService.reconcileTeamFinancials(tx, team.id);
        await tx.team.update({
          where: { id: team.id },
          data: { remainingPurse: reconciled.computedRemaining }
        });
        reconciledTeams.push({
          id: team.id,
          name: team.name,
          remainingPurse: Number(reconciled.computedRemaining)
        });
      }

      let reversedBidsCount = 0;
      if (auctionIds.length > 0) {
        const bidRes = await tx.bid.updateMany({
          where: { lot: { auctionId: { in: auctionIds } }, isReversed: false },
          data: { isReversed: true, reversedAt: now }
        });
        reversedBidsCount = bidRes.count;

        await tx.auctionLot.updateMany({
          where: {
            auctionId: { in: auctionIds },
            ...(retainedPlayerIds.length ? { playerId: { notIn: retainedPlayerIds } } : {})
          },
          data: {
            status: LotStatus.QUEUED,
            currentBid: BigInt(0),
            winningTeamId: null,
            startedAt: null,
            soldAt: null
          }
        });

        if (retainedPlayerIds.length) {
          await tx.auctionLot.updateMany({
            where: { auctionId: { in: auctionIds }, playerId: { in: retainedPlayerIds } },
            data: {
              status: LotStatus.WITHDRAWN,
              currentBid: BigInt(0),
              winningTeamId: null,
              startedAt: null,
              soldAt: null
            }
          });
        }

        await tx.auction.updateMany({
          where: { id: { in: auctionIds } },
          data: {
            status: AuctionStatus.READY,
            currentLotId: null,
            isPaused: false,
            startedAt: null,
            endedAt: null,
            version: { increment: 1 }
          }
        });
      }

      await tx.player.updateMany({
        where: {
          tournamentId: params.tournamentId,
          allocationStatus: { not: 'INACTIVE' },
          ...(retainedPlayerIds.length ? { id: { notIn: retainedPlayerIds } } : {})
        },
        data: { allocationStatus: 'AVAILABLE' }
      });

      if (retainedPlayerIds.length) {
        await tx.player.updateMany({
          where: { tournamentId: params.tournamentId, id: { in: retainedPlayerIds } },
          data: { allocationStatus: 'RETAINED' }
        });
      }

      // Reset marquee draft transactional status while preserving approved marquee roster & cards
      for (const draft of tournament.marqueeDrafts) {
        const hasConfiguredCards = draft.cards.some((c) => Boolean(c.playerId));
        await tx.marqueeDraftCard.updateMany({
          where: { draftId: draft.id },
          data: {
            status: 'AVAILABLE',
            selectedByTeamId: null,
            selectedAt: null,
            revealedAt: null
          }
        });
        await tx.marqueeSelectionOrder.updateMany({
          where: { draftId: draft.id },
          data: {
            hasSelected: false,
            isSkipped: false,
            selectedAt: null
          }
        });
        await tx.marqueeAllocation.updateMany({
          where: { draftId: draft.id, status: 'MARQUEE_ALLOCATED' },
          data: {
            status: 'CORRECTED_REVERSED',
            correctedAt: now,
            correctedById: params.actorId,
            correctionReason: `AUCTION_RESET: ${trimmedReason}`
          }
        });
        await tx.marqueeDraft.update({
          where: { id: draft.id },
          data: {
            status: hasConfiguredCards ? 'CONFIGURATION_IN_PROGRESS' : 'NOT_CONFIGURED',
            revealedAt: null,
            revealedById: null,
            finalizedAt: null,
            finalizedById: null,
            completedAt: null,
            currentTurnPosition: null,
            currentTurnTeamId: null
          }
        });
      }

      await tx.tournament.update({
        where: { id: params.tournamentId },
        data: { status: TournamentStatus.UPCOMING }
      });

      await tx.tournamentAuditLog.create({
        data: {
          tournamentId: params.tournamentId,
          actorId: params.actorId,
          action: 'AUCTION_RESET_EXECUTED',
          reason: trimmedReason,
          details: {
            backupSnapshotAuditId: backupAudit.id,
            purchasesReversed: activePurchases.length,
            bidsReversed: reversedBidsCount,
            lotsReset: lotsBeforeReset.length,
            reconciledTeams
          }
        }
      });

      return {
        backupSnapshotAuditId: backupAudit.id,
        purchasesReversed: activePurchases.length,
        bidsReversed: reversedBidsCount,
        lotsReset: lotsBeforeReset.length,
        reconciledTeams,
        auctionIds,
        marqueeCategoryKeys: tournament.marqueeDrafts.map((d) => d.categoryKey)
      };
    });

    const nextLifecyclePhase = resolveUnifiedLifecyclePhase({
      tournamentStatus: TournamentStatus.UPCOMING,
      auctionStatus: AuctionStatus.READY,
      isAuctionPaused: false,
      marqueeStatus: txResult.marqueeCategoryKeys.length ? 'CONFIGURATION_IN_PROGRESS' : 'NOT_CONFIGURED'
    });

    try {
      const { getIO } = await import('../../sockets/socketServer');
      const io = getIO();
      if (io) {
        const eventPayload = {
          tournamentId: params.tournamentId,
          auctionIds: txResult.auctionIds,
          lifecyclePhase: nextLifecyclePhase,
          resetAt: now.toISOString()
        };
        io.to(SOCKET_ROOMS.tournament(params.tournamentId)).emit(SOCKET_EVENTS.AUCTION_RESET, eventPayload);
        io.to(SOCKET_ROOMS.tournament(params.tournamentId)).emit(
          SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED,
          eventPayload
        );
        for (const aId of txResult.auctionIds) {
          io.to(SOCKET_ROOMS.auction(aId)).emit(SOCKET_EVENTS.AUCTION_RESET, eventPayload);
          io.to(SOCKET_ROOMS.auction(aId)).emit(SOCKET_EVENTS.LIFECYCLE_PHASE_CHANGED, eventPayload);
        }
      }
    } catch {
      // Socket broadcasts are non-fatal
    }

    return {
      dryRun: false,
      executed: true,
      tournamentId: params.tournamentId,
      lifecyclePhase: nextLifecyclePhase,
      ...txResult
    };
  }
}
