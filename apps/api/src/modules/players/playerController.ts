import { Response, NextFunction } from 'express';
import { prisma, TournamentStatus } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament,
  verifyHostTournamentAccess
} from '../../middleware/tournamentAccess';
import {
  createPlayerSchema,
  updatePlayerSchema,
  validatePlayerBasePrice,
  LotStatus,
  AuctionStatus,
  UserRole
} from '@auctionos/shared';
import { resolveMinBasePrice } from '@auctionos/auction-engine';
import {
  computePlayerProfileCompletion,
  formatPlayerStatistics,
  isMarqueeCategoryLabel,
  resolveAdminPlayerPoolStatus,
  resolveCategoryAndMarqueeUpdate,
  serializePlayerMonetaryFields,
  toNullableInt,
  toNullableNumber,
  toNullableString
} from './playerSerializer';
import { resolveUniquePlayerNumber } from './playerNumberHelper';

const ADMIN_PRIVILEGED_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
]);

async function resolveTournamentExplicitMinBasePrice(tournamentId: string): Promise<number> {
  try {
    const settings =
      typeof (prisma as any).tournamentSettings?.findUnique === 'function'
        ? await prisma.tournamentSettings.findUnique({
            where: { tournamentId },
            select: { minBasePrice: true, basePriceRulesJson: true }
          })
        : null;
    const rule =
      typeof (prisma as any).auctionRule?.findFirst === 'function'
        ? await prisma.auctionRule.findFirst({
            where: { auction: { tournamentId } },
            select: { minBasePrice: true }
          })
        : null;
    return resolveMinBasePrice({
      auctionRuleMinBasePrice: rule?.minBasePrice ?? null,
      tournamentMinBasePrice: settings?.minBasePrice ?? null,
      basePriceRulesJson: settings?.basePriceRulesJson ?? null
    });
  } catch {
    return 0;
  }
}

function buildStatsPayload(s: Record<string, any> | null | undefined, mode: 'create' | 'update') {
  const src = s || {};
  const assign = <T>(key: string, fn: (v: any) => T) => {
    if (mode === 'create') return fn(src[key]);
    return src[key] !== undefined ? fn(src[key]) : undefined;
  };
  return {
    matches: assign('matches', toNullableInt),
    innings: assign('innings', toNullableInt),
    runs: assign('runs', toNullableInt),
    highestScore: assign('highestScore', toNullableInt),
    battingAverage: assign('battingAverage', toNullableNumber),
    strikeRate: assign('strikeRate', toNullableNumber),
    centuries: assign('centuries', toNullableInt),
    fifties: assign('fifties', toNullableInt),
    fours: assign('fours', toNullableInt),
    sixes: assign('sixes', toNullableInt),
    wickets: assign('wickets', toNullableInt),
    overs: assign('overs', toNullableNumber),
    runsConceded: assign('runsConceded', toNullableInt),
    bowlingAverage: assign('bowlingAverage', toNullableNumber),
    economy: assign('economy', toNullableNumber),
    bestBowling: assign('bestBowling', toNullableString),
    fiveWicketHauls: assign('fiveWicketHauls', toNullableInt),
    catches: assign('catches', toNullableInt),
    stumpings: assign('stumpings', toNullableInt),
    dismissals: assign('dismissals', toNullableInt),
    wicketkeepingExperience: assign('wicketkeepingExperience', toNullableString),
    fieldingAchievements: assign('fieldingAchievements', toNullableString),
    achievements: assign('achievements', toNullableString),
    playerIntro: assign('playerIntro', toNullableString),
    strengths: assign('strengths', toNullableString),
    experience: assign('experience', toNullableString),
    tournamentExperience: assign('tournamentExperience', toNullableString),
    awards: assign('awards', toNullableString),
    captaincyExperience: assign('captaincyExperience', toNullableString),
    specialSkills: assign('specialSkills', toNullableString),
    preferredBattingPosition: assign('preferredBattingPosition', toNullableString),
    preferredBowlingType: assign('preferredBowlingType', toNullableString),
    additionalNotes: assign('additionalNotes', toNullableString),
    statsSource: assign('statsSource', toNullableString),
    auctioneerNotes: assign('auctioneerNotes', toNullableString)
  };
}

async function resolveAdminAccessibleTournaments(user: AuthenticatedRequest['user']) {
  if (!user) return [];
  const allTournaments = await prisma.tournament.findMany({
    where: {
      isEventSeries: false,
      status: { not: TournamentStatus.ARCHIVED }
    },
    select: {
      id: true,
      name: true,
      categoryLabel: true,
      parentTournament: { select: { id: true, name: true } },
      _count: { select: { teams: true, players: true } }
    },
    orderBy: [{ createdAt: 'asc' }]
  });

  const authorized: typeof allTournaments = [];
  for (const t of allTournaments) {
    const check = await verifyHostTournamentAccess(user, t.id);
    if (check.ok) authorized.push(t);
  }
  return authorized;
}

export class PlayerController {
  /**
   * GET /api/v1/players/admin/summary
   * Pre-Auction Player Management metrics for Host/Admin landing dashboard.
   */
  static async adminSummary(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      const tournaments = await resolveAdminAccessibleTournaments(req.user);
      if (tournaments.length === 0 && !ADMIN_PRIVILEGED_ROLES.has(req.user.role)) {
        res.status(403).json({ success: false, message: 'Forbidden: Only authorized hosts/admins can access player management.' });
        return;
      }

      const requestedTournamentId = typeof req.query.tournamentId === 'string' && req.query.tournamentId !== 'ALL'
        ? req.query.tournamentId
        : undefined;
      let tournamentIds = tournaments.map((t) => t.id);
      if (requestedTournamentId) {
        if (!tournamentIds.includes(requestedTournamentId)) {
          res.status(403).json({ success: false, message: 'Forbidden: No host access to the requested tournament.' });
          return;
        }
        tournamentIds = [requestedTournamentId];
      }
      const players = tournamentIds.length
        ? await prisma.player.findMany({
            where: {
              tournamentId: { in: tournamentIds },
              NOT: { playerCategory: { contains: 'kid', mode: 'insensitive' } }
            },
            include: { stats: true }
          })
        : [];

      let completedProfiles = 0;
      let incompleteProfiles = 0;
      let missingStatistics = 0;
      let notesPending = 0;
      const byCategory: Record<string, number> = { LEGENDS: 0, MEN: 0, WOMEN: 0, MARQUEE: 0 };

      for (const p of players) {
        const comp = computePlayerProfileCompletion({
          ...p,
          basePrice: Number(p.basePrice),
          stats: formatPlayerStatistics(p.stats, true)
        });
        if (comp.status === 'READY_FOR_AUCTION') completedProfiles += 1;
        else incompleteProfiles += 1;
        if (comp.missingStatsWarning) missingStatistics += 1;
        if (comp.notesPending) notesPending += 1;

        const catUpper = `${p.playerCategory || ''}`.toUpperCase();
        if (p.isMarquee || catUpper.includes('MARQUEE')) byCategory.MARQUEE += 1;
        if (catUpper.includes('LEGEND')) byCategory.LEGENDS += 1;
        else if (catUpper.includes('WOMEN') || catUpper.includes('WOMAN')) byCategory.WOMEN += 1;
        else if (!catUpper.includes('MARQUEE')) byCategory.MEN += 1;
      }

      res.json({
        success: true,
        data: {
          totalPlayers: players.length,
          completedProfiles,
          incompleteProfiles,
          missingStatistics,
          notesPending,
          byCategory,
          tournaments: tournaments.map((t) => ({
            id: t.id,
            name: t.name,
            categoryLabel: t.categoryLabel,
            parentName: t.parentTournament?.name || null,
            playersCount: t._count.players,
            teamsCount: t._count.teams
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/players/admin/manage
   * Paginated, searchable, filterable Pre-Auction Player Management listing.
   */
  static async adminManageList(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      const tournaments = await resolveAdminAccessibleTournaments(req.user);
      if (tournaments.length === 0 && !ADMIN_PRIVILEGED_ROLES.has(req.user.role)) {
        res.status(403).json({ success: false, message: 'Forbidden: Host/Admin access required.' });
        return;
      }

      const selectedTournamentId = req.query.tournamentId ? String(req.query.tournamentId) : '';
      const categoryFilter = String(req.query.category || 'ALL').trim().toUpperCase();
      const statusFilter = String(req.query.profileStatus || 'ALL').trim().toUpperCase();
      const poolStatusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const search = String(req.query.search || '').trim().toLowerCase();
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(250, Math.max(5, parseInt(String(req.query.limit || '25'), 10) || 25));

      const allowedIds = new Set(tournaments.map((t) => t.id));
      let targetIds = Array.from(allowedIds);
      if (selectedTournamentId) {
        if (allowedIds.has(selectedTournamentId)) {
          targetIds = [selectedTournamentId];
        } else {
          // Handle parent Event Series ID cleanly by resolving its child tournaments
          const childRows = await prisma.tournament.findMany({
            where: { parentTournamentId: selectedTournamentId, isEventSeries: false },
            select: { id: true }
          });
          const childIds = childRows.map((c) => c.id).filter((cid) => allowedIds.has(cid));
          if (childIds.length > 0) targetIds = childIds;
        }
      }

      const rawPlayers = targetIds.length
        ? await prisma.player.findMany({
            where: {
              tournamentId: { in: targetIds },
              NOT: { playerCategory: { contains: 'kid', mode: 'insensitive' } }
            },
            include: {
              tournament: { select: { id: true, name: true, categoryLabel: true } },
              stats: true,
              lots: {
                select: { id: true, status: true, sequenceOrder: true, auctionId: true, basePrice: true, currentBid: true },
                orderBy: { sequenceOrder: 'desc' },
                take: 1
              },
              purchases: { where: { isReversed: false }, select: { id: true, purchasePrice: true, acquisitionType: true } },
              retainedPlayer: {
                select: {
                  id: true,
                  teamId: true,
                  retentionPrice: true,
                  retainedAt: true,
                  team: { select: { id: true, name: true, abbreviation: true, color: true } }
                }
              }
            },
            orderBy: [{ playerCategory: 'asc' }, { playerNumber: 'asc' }, { fullName: 'asc' }]
          })
        : [];

      const updaterIds = Array.from(
        new Set(rawPlayers.map((p) => p.updatedById).filter((v): v is string => Boolean(v)))
      );
      const updaters = updaterIds.length
        ? await prisma.user.findMany({
            where: { id: { in: updaterIds } },
            select: { id: true, fullName: true, email: true }
          })
        : [];
      const updaterMap = new Map(updaters.map((u) => [u.id, u]));

      const enriched = rawPlayers.map((p) => {
        const formattedStats = formatPlayerStatistics(p.stats, true);
        const safePlayer = serializePlayerMonetaryFields(p);
        const completion = computePlayerProfileCompletion({
          ...safePlayer,
          stats: formattedStats
        });
        const catCombined = `${p.tournament?.categoryLabel || ''} ${p.playerCategory || ''}`.toUpperCase();
        const canonicalCategory = catCombined.includes('LEGEND')
          ? 'LEGENDS'
          : catCombined.includes('WOMEN') || catCombined.includes('WOMAN')
            ? 'WOMEN'
            : 'MEN';
        const poolStatus = resolveAdminPlayerPoolStatus(safePlayer);

        return {
          ...safePlayer,
          stats: formattedStats,
          canonicalCategory,
          poolStatus,
          profileCompletion: completion,
          updatedByUser: p.updatedById ? updaterMap.get(p.updatedById) || null : null,
          isLockedSold: p.purchases.length > 0 || p.allocationStatus === 'SOLD'
        };
      });

      const filtered = enriched.filter((p) => {
        if (categoryFilter !== 'ALL') {
          if (categoryFilter === 'MARQUEE') {
            if (!p.isMarquee && !isMarqueeCategoryLabel(p.playerCategory)) return false;
          } else if (p.canonicalCategory !== categoryFilter) {
            return false;
          }
        }
        if (poolStatusFilter !== 'ALL') {
          if (poolStatusFilter === 'AVAILABLE' && p.poolStatus !== 'AVAILABLE') return false;
          if (poolStatusFilter === 'SOLD' && !(p.purchases.length > 0 || p.poolStatus === 'SOLD')) return false;
          if (poolStatusFilter === 'UNSOLD' && p.poolStatus !== 'UNSOLD') return false;
          if (
            poolStatusFilter === 'MARQUEE' &&
            !(p.isMarquee || isMarqueeCategoryLabel(p.playerCategory) || p.poolStatus === 'MARQUEE')
          ) {
            return false;
          }
          if (poolStatusFilter === 'RETAINED' && p.poolStatus !== 'RETAINED') return false;
          if (poolStatusFilter === 'INACTIVE' && p.poolStatus !== 'INACTIVE') return false;
        }
        if (statusFilter === 'COMPLETE' || statusFilter === 'READY_FOR_AUCTION') {
          if (p.profileCompletion.status !== 'READY_FOR_AUCTION') return false;
        } else if (statusFilter === 'INCOMPLETE') {
          if (p.profileCompletion.status === 'READY_FOR_AUCTION') return false;
        } else if (statusFilter === 'MISSING_STATS') {
          if (!p.profileCompletion.missingStatsWarning) return false;
        } else if (statusFilter === 'NOTES_PENDING') {
          if (!p.profileCompletion.notesPending) return false;
        }
        if (search) {
          const hay = `${p.fullName} ${p.city || ''} ${p.playerCategory} ${p.role} #${p.playerNumber}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const paged = filtered.slice((safePage - 1) * limit, safePage * limit);

      res.json({
        success: true,
        data: {
          players: paged,
          pagination: {
            total,
            page: safePage,
            limit,
            totalPages
          },
          tournaments: tournaments.map((t) => ({
            id: t.id,
            name: t.name,
            categoryLabel: t.categoryLabel
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async listByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const { role, category, search, isVerified, status } = req.query;

      // Support parent Event Series cleanly (expand child tournaments so Player Database is never empty)
      const tournamentMeta = await prisma.tournament.findUnique({
        where: { id: tournamentId },
        select: {
          id: true,
          isEventSeries: true,
          childAuctions: {
            where: { status: { not: TournamentStatus.ARCHIVED } },
            select: { id: true }
          }
        }
      });

      const targetTournamentIds =
        tournamentMeta?.isEventSeries && tournamentMeta.childAuctions.length > 0
          ? tournamentMeta.childAuctions.map((c) => c.id)
          : [tournamentId];

      const where: any = { tournamentId: { in: targetTournamentIds } };
      if (req.query.isActive === 'true') where.isActive = true;
      else if (req.query.isActive === 'false') where.isActive = false;

      if (role) where.role = String(role);
      if (category) {
        const catStr = String(category).trim();
        if (catStr.toUpperCase() === 'MARQUEE') {
          where.AND = [
            ...(where.AND || []),
            { OR: [{ playerCategory: { equals: 'MARQUEE', mode: 'insensitive' } }, { isMarquee: true }] }
          ];
        } else {
          where.playerCategory = { equals: catStr, mode: 'insensitive' };
        }
      }
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        const s = String(search).trim();
        const numericCandidate = Number(s.replace(/^#/, ''));
        where.OR = [
          { fullName: { contains: s, mode: 'insensitive' } },
          { city: { contains: s, mode: 'insensitive' } },
          ...(Number.isInteger(numericCandidate) && numericCandidate > 0
            ? [{ playerNumber: numericCandidate }]
            : [])
        ];
      }

      const players = await prisma.player.findMany({
        where,
        include: {
          tournament: { select: { id: true, name: true, categoryLabel: true } },
          stats: true,
          lots: {
            select: { id: true, status: true, sequenceOrder: true, auctionId: true, basePrice: true, currentBid: true },
            orderBy: { sequenceOrder: 'desc' },
            take: 1
          },
          purchases: {
            where: { isReversed: false },
            include: { team: { select: { id: true, name: true, abbreviation: true, color: true } } }
          },
          retainedPlayer: {
            select: {
              id: true,
              teamId: true,
              retentionPrice: true,
              retainedAt: true,
              team: { select: { id: true, name: true, abbreviation: true, color: true } }
            }
          }
        },
        orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
      });

      const requestedPoolStatus = status ? String(status).trim().toUpperCase() : 'ALL';

      const formatted = players
        .map((p) => {
          const stats = formatPlayerStatistics(p.stats, true);
          const safePlayer = serializePlayerMonetaryFields(p);
          const poolStatus = resolveAdminPlayerPoolStatus(safePlayer);
          return {
            ...safePlayer,
            stats,
            poolStatus,
            profileCompletion: computePlayerProfileCompletion({
              ...safePlayer,
              stats
            })
          };
        })
        .filter((p) => {
          if (requestedPoolStatus === 'ALL') return true;
          if (requestedPoolStatus === 'INACTIVE') return p.poolStatus === 'INACTIVE';
          if (p.poolStatus === 'INACTIVE') return false;
          if (requestedPoolStatus === 'SOLD') return p.purchases.length > 0 || p.poolStatus === 'SOLD';
          if (requestedPoolStatus === 'UNSOLD') return p.poolStatus === 'UNSOLD';
          if (requestedPoolStatus === 'MARQUEE') return p.isMarquee || p.poolStatus === 'MARQUEE';
          if (requestedPoolStatus === 'RETAINED') return p.poolStatus === 'RETAINED';
          if (requestedPoolStatus === 'AVAILABLE' || requestedPoolStatus === 'IN_POOL') {
            return p.poolStatus === 'AVAILABLE';
          }
          return true;
        });

      res.json({ success: true, data: formatted });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async publicListByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const { role, category, search, isVerified } = req.query;

      const where: any = { tournamentId: access.tournament.id, isActive: true };

      if (role) where.role = String(role);
      if (category) {
        const catStr = String(category).trim();
        if (catStr.toUpperCase() === 'MARQUEE') {
          where.AND = [
            ...(where.AND || []),
            { OR: [{ playerCategory: { equals: 'MARQUEE', mode: 'insensitive' } }, { isMarquee: true }] }
          ];
        } else {
          where.playerCategory = { equals: catStr, mode: 'insensitive' };
        }
      }
      if (isVerified !== undefined) where.isVerified = isVerified === 'true';
      if (search) {
        const s = String(search).trim();
        const numericCandidate = Number(s.replace(/^#/, ''));
        where.OR = [
          { fullName: { contains: s, mode: 'insensitive' } },
          { city: { contains: s, mode: 'insensitive' } },
          ...(Number.isInteger(numericCandidate) && numericCandidate > 0
            ? [{ playerNumber: numericCandidate }]
            : [])
        ];
      }

      const players = await prisma.player.findMany({
        where,
        select: {
          id: true,
          tournamentId: true,
          playerNumber: true,
          isActive: true,
          fullName: true,
          displayName: true,
          age: true,
          photoUrl: true,
          city: true,
          state: true,
          role: true,
          battingStyle: true,
          bowlingStyle: true,
          previousTeam: true,
          customFieldsJson: true,
          playerCategory: true,
          isMarquee: true,
          marqueePrice: true,
          basePrice: true,
          isVerified: true,
          allocationStatus: true,
          stats: true,
          purchases: {
            where: { isReversed: false },
            select: {
              id: true,
              lotId: true,
              teamId: true,
              acquisitionType: true,
              purchasePrice: true,
              soldAt: true,
              team: {
                select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true }
              }
            }
          },
          retainedPlayer: {
            select: {
              id: true,
              teamId: true,
              retentionPrice: true,
              retainedAt: true,
              team: {
                select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true }
              }
            }
          },
          lots: {
            select: {
              id: true,
              status: true,
              sequenceOrder: true,
              currentBid: true
            },
            orderBy: { sequenceOrder: 'desc' }
          }
        },
        orderBy: [{ playerNumber: 'asc' }, { fullName: 'asc' }]
      });

      const formatted = players.map((p) => {
        const activePurchase = p.purchases[0] || null;
        const retained = p.retainedPlayer || null;
        const latestLot = p.lots[0] || null;
        let auctionStatus: 'SOLD' | 'UNSOLD' | 'ACTIVE' | 'AVAILABLE' | 'MARQUEE_ALLOCATED' | 'RETAINED' = 'AVAILABLE';
        if (retained || p.allocationStatus === 'RETAINED') {
          auctionStatus = 'RETAINED';
        } else if (p.allocationStatus === 'MARQUEE_ALLOCATED' || activePurchase?.acquisitionType === 'MARQUEE_DRAFT') {
          auctionStatus = 'MARQUEE_ALLOCATED';
        } else if (activePurchase) {
          auctionStatus = 'SOLD';
        } else if (latestLot?.status === 'ACTIVE') {
          auctionStatus = 'ACTIVE';
        } else if (latestLot?.status === 'UNSOLD') {
          auctionStatus = 'UNSOLD';
        }

        return {
          ...p,
          stats: formatPlayerStatistics(p.stats, false),
          basePrice: Number(p.basePrice),
          marqueePrice:
            p.marqueePrice !== null && p.marqueePrice !== undefined ? Number(p.marqueePrice) : null,
          auctionStatus,
          isRetained: Boolean(retained || p.allocationStatus === 'RETAINED'),
          retentionPrice: retained ? Number(retained.retentionPrice) : null,
          retainedToTeam: retained?.team || null,
          retainedPlayer: retained
            ? { ...retained, retentionPrice: Number(retained.retentionPrice) }
            : null,
          soldPrice: activePurchase ? Number(activePurchase.purchasePrice) : null,
          soldToTeam: activePurchase?.team || null,
          purchases: p.purchases.map((pur) => ({
            ...pur,
            purchasePrice: Number(pur.purchasePrice)
          })),
          lots: p.lots.map((l) => ({
            ...l,
            currentBid: l.currentBid ? Number(l.currentBid) : null
          }))
        };
      });

      res.json({ success: true, data: formatted });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const player = await prisma.player.findUnique({
        where: { id },
        include: {
          tournament: {
            select: { id: true, name: true, categoryLabel: true, season: true }
          },
          stats: true,
          consents: true,
          purchases: {
            where: { isReversed: false },
            include: { team: true }
          },
          retainedPlayer: {
            include: { team: true }
          },
          lots: {
            include: {
              auction: { select: { id: true, name: true, status: true } },
              bids: {
                include: { team: { select: { id: true, name: true, abbreviation: true } } },
                orderBy: { sequenceNumber: 'desc' }
              }
            }
          }
        }
      });

      if (!player) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, player.tournamentId);
      if (!access) return;

      const updatedByUser = player.updatedById
        ? await prisma.user.findUnique({
            where: { id: player.updatedById },
            select: { id: true, fullName: true, email: true }
          })
        : null;

      const formattedStats = formatPlayerStatistics(player.stats, true);
      const safePlayer = serializePlayerMonetaryFields(player);

      res.json({
        success: true,
        data: {
          ...safePlayer,
          stats: formattedStats,
          profileCompletion: computePlayerProfileCompletion({
            ...safePlayer,
            stats: formattedStats
          }),
          updatedByUser
        }
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = createPlayerSchema.parse(req.body);
      const access = await requireHostTournamentAccess(req, res, data.tournamentId, 'canManagePlayers');
      if (!access) return;

      const minBasePrice = await resolveTournamentExplicitMinBasePrice(data.tournamentId);
      const rawBasePrice = req.body?.basePrice !== undefined ? req.body.basePrice : data.basePrice;
      const basePriceCheck = validatePlayerBasePrice(rawBasePrice, { minBasePrice });
      if (!basePriceCheck.valid || basePriceCheck.value === null) {
        res.status(400).json({
          success: false,
          message: basePriceCheck.error || 'Invalid base price.'
        });
        return;
      }
      const validatedCreateBasePrice = basePriceCheck.value;

      const statsCreateData = buildStatsPayload(data.stats, 'create');

      const createIsMarquee = Boolean(data.isMarquee) || isMarqueeCategoryLabel(data.playerCategory);

      const player = await prisma.$transaction(async (tx) => {
        const assignedNumber = await resolveUniquePlayerNumber(tx, data.tournamentId, data.playerNumber);

        const created = await tx.player.create({
          data: {
            tournamentId: data.tournamentId,
            playerNumber: assignedNumber,
            fullName: data.fullName,
            displayName: data.displayName || data.fullName.split(' ')[0],
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
            age: data.age || null,
            mobileNumber: data.mobileNumber || null,
            whatsappNumber: data.whatsappNumber || data.mobileNumber || null,
            email: data.email || null,
            city: data.city || null,
            state: data.state || null,
            photoUrl: data.photoUrl || null,
            role: data.role as any,
            battingStyle: data.battingStyle as any,
            bowlingStyle: data.bowlingStyle as any,
            playerCategory: data.playerCategory,
            previousTeam: data.previousTeam || null,
            notes: data.notes || null,
            auctionTags: toNullableString(data.auctionTags),
            internalAdminNotes: toNullableString(data.internalAdminNotes),
            profileStatus: data.profileStatus || 'INCOMPLETE',
            updatedById: req.user?.id || null,
            customFieldsJson: data.customFieldsJson ?? undefined,
            basePrice: BigInt(validatedCreateBasePrice),
            isMarquee: createIsMarquee,
            marqueeCardNo: createIsMarquee ? (data.marqueeCardNo ?? null) : null,
            isVerified: true,
            isActive: true,
            stats: {
              create: statsCreateData
            },
            consents: {
              create: {
                consentWhatsapp: true,
                consentSMS: true,
                consentEmail: true
              }
            }
          },
          include: { stats: true }
        });

        // Automatically queue regular players in primary tournament auction if present
        // Marquee players are strictly excluded from the regular auction pool.
        const primaryAuction = !created.isMarquee
          ? await tx.auction.findFirst({
              where: { tournamentId: data.tournamentId },
              orderBy: { createdAt: 'asc' }
            })
          : null;
        if (primaryAuction) {
          const lastLot = await tx.auctionLot.findFirst({
            where: { auctionId: primaryAuction.id },
            orderBy: { sequenceOrder: 'desc' },
            select: { sequenceOrder: true }
          });
          await tx.auctionLot.create({
            data: {
              auctionId: primaryAuction.id,
              playerId: created.id,
              sequenceOrder: (lastLot?.sequenceOrder || 0) + 1,
              basePrice: created.basePrice,
              currentBid: BigInt(0),
              status: 'QUEUED'
            }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: data.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_CREATED',
            details: {
              playerId: created.id,
              playerNumber: assignedNumber,
              fullName: created.fullName,
              playerCategory: created.playerCategory,
              basePrice: Number(created.basePrice)
            }
          }
        });

        return created;
      });

      res.status(201).json({
        success: true,
        message: 'Player created successfully',
        data: {
          ...serializePlayerMonetaryFields(player),
          stats: formatPlayerStatistics(player.stats, true)
        }
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async verify(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const existing = await prisma.player.findUnique({ where: { id }, select: { tournamentId: true } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      const player = await prisma.player.update({
        where: { id },
        data: {
          isVerified: true,
          verifiedAt: new Date()
        }
      });

      res.json({
        success: true,
        message: 'Player verified successfully',
        data: serializePlayerMonetaryFields(player)
      });
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.code === 'P2002') {
        res.status(409).json({
          success: false,
          message: err?.statusCode === 409 ? err.message : 'Player number already exists in this auction.'
        });
        return;
      }
      if (err?.statusCode === 400) {
        res.status(400).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  /**
   * PATCH /api/v1/players/:id
   * Edit player details with strict protection for post-start numbering & completed auction records.
   */
  static async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const data = updatePlayerSchema.parse(req.body);

      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          tournament: { select: { id: true, categoryLabel: true } },
          stats: true,
          retainedPlayer: { select: { id: true } },
          purchases: { where: { isReversed: false }, select: { id: true, purchasePrice: true } },
          lots: {
            include: { auction: { select: { id: true, status: true, startedAt: true } } },
            orderBy: { sequenceOrder: 'desc' }
          }
        }
      });

      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      let validatedBasePrice: number | undefined = data.basePrice;
      if (req.body?.basePrice !== undefined || data.basePrice !== undefined) {
        const minBasePrice = await resolveTournamentExplicitMinBasePrice(existing.tournamentId);
        const rawBasePrice = req.body?.basePrice !== undefined ? req.body.basePrice : data.basePrice;
        const basePriceCheck = validatePlayerBasePrice(rawBasePrice, { minBasePrice });
        if (!basePriceCheck.valid || basePriceCheck.value === null) {
          res.status(400).json({
            success: false,
            message: basePriceCheck.error || 'Invalid base price.'
          });
          return;
        }
        validatedBasePrice = basePriceCheck.value;
      }

      const isSold =
        existing.purchases.length > 0 ||
        existing.allocationStatus === 'MARQUEE_ALLOCATED' ||
        existing.lots.some((l) => l.status === LotStatus.SOLD);
      const isOnStageActive = existing.lots.some((l) => l.status === LotStatus.ACTIVE);
      const hasAuctionStarted = existing.lots.some(
        (l) =>
          l.auction &&
          (l.auction.startedAt !== null ||
            l.auction.status === AuctionStatus.LIVE ||
            l.auction.status === AuctionStatus.PAUSED ||
            l.auction.status === AuctionStatus.COMPLETED)
      );

      if (data.playerNumber !== undefined && data.playerNumber !== existing.playerNumber) {
        if (hasAuctionStarted || isSold || isOnStageActive) {
          res.status(400).json({
            success: false,
            message: 'Player numbers cannot be modified after the auction has started or player has been sold.'
          });
          return;
        }
      }

      const transition = resolveCategoryAndMarqueeUpdate({
        existingCategory: existing.playerCategory,
        existingIsMarquee: Boolean(existing.isMarquee),
        existingMarqueeCardNo: existing.marqueeCardNo,
        existingMarqueePrice: existing.marqueePrice,
        nextCategory: data.playerCategory,
        nextIsMarquee: data.isMarquee,
        nextMarqueeCardNo: data.marqueeCardNo,
        tournamentCategoryLabel: existing.tournament?.categoryLabel ?? null
      });

      if (isSold) {
        if (
          (data.basePrice !== undefined && BigInt(data.basePrice) !== existing.basePrice) ||
          transition.playerCategory !== existing.playerCategory ||
          transition.isMarquee !== Boolean(existing.isMarquee)
        ) {
          res.status(400).json({
            success: false,
            message: 'Cannot modify category, marquee status, or base price for an already SOLD or MARQUEE_ALLOCATED player.'
          });
          return;
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const nextNumber =
          data.playerNumber !== undefined && data.playerNumber !== existing.playerNumber
            ? await resolveUniquePlayerNumber(tx, existing.tournamentId, data.playerNumber, existing.id)
            : existing.playerNumber;

        const updatePayload: any = {
          updatedById: req.user?.id || null,
          ...(nextNumber !== existing.playerNumber ? { playerNumber: nextNumber } : {}),
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
          ...(data.dateOfBirth !== undefined
            ? { dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null }
            : {}),
          ...(data.age !== undefined ? { age: data.age } : {}),
          ...(data.mobileNumber !== undefined ? { mobileNumber: data.mobileNumber } : {}),
          ...(data.whatsappNumber !== undefined ? { whatsappNumber: data.whatsappNumber } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.city !== undefined ? { city: data.city } : {}),
          ...(data.state !== undefined ? { state: data.state } : {}),
          ...(data.photoUrl !== undefined ? { photoUrl: data.photoUrl || null } : {}),
          ...(data.role !== undefined ? { role: data.role as any } : {}),
          ...(data.battingStyle !== undefined ? { battingStyle: data.battingStyle as any } : {}),
          ...(data.bowlingStyle !== undefined ? { bowlingStyle: data.bowlingStyle as any } : {}),
          playerCategory: transition.playerCategory,
          isMarquee: transition.isMarquee,
          marqueeCardNo: transition.marqueeCardNo,
          ...(transition.clearMarqueePrice ? { marqueePrice: null } : {}),
          ...(data.previousTeam !== undefined ? { previousTeam: data.previousTeam } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          ...(data.auctionTags !== undefined ? { auctionTags: toNullableString(data.auctionTags) } : {}),
          ...(data.internalAdminNotes !== undefined
            ? { internalAdminNotes: toNullableString(data.internalAdminNotes) }
            : {}),
          ...(data.profileStatus !== undefined ? { profileStatus: data.profileStatus } : {}),
          ...(data.customFieldsJson !== undefined ? { customFieldsJson: data.customFieldsJson ?? undefined } : {}),
          ...(validatedBasePrice !== undefined ? { basePrice: BigInt(validatedBasePrice) } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {})
        };

        const saved = await tx.player.update({
          where: { id: existing.id },
          data: updatePayload,
          include: { stats: true }
        });

        // If player is classified as Marquee, exclude from regular queued auction lots
        if (saved.isMarquee && !isSold && !isOnStageActive) {
          await tx.auctionLot.updateMany({
            where: { playerId: existing.id, status: LotStatus.QUEUED },
            data: { status: LotStatus.WITHDRAWN }
          });
        }

        // If player transitioned OUT of Marquee (e.g. MARQUEE -> MEN), remove from unfinalized
        // marquee cards/directs and restore into the regular auction pool.
        if (!saved.isMarquee && transition.marqueeChanged && !isSold && !isOnStageActive) {
          if (typeof (tx as any).marqueeDraftCard?.updateMany === 'function') {
            await tx.marqueeDraftCard.updateMany({
              where: {
                playerId: existing.id,
                draft: { finalizedAt: null, status: { not: 'COMPLETED' } }
              },
              data: { playerId: null, marqueeFee: null }
            });
          }
          if (typeof (tx as any).marqueeDirectAllocation?.deleteMany === 'function') {
            await tx.marqueeDirectAllocation.deleteMany({
              where: {
                playerId: existing.id,
                draft: { finalizedAt: null, status: { not: 'COMPLETED' } }
              }
            });
          }

          if (saved.isActive && !existing.retainedPlayer && saved.allocationStatus !== 'RETAINED') {
            const withdrawnLot = existing.lots.find((l) => l.status === LotStatus.WITHDRAWN);
            const hasQueuedLot = existing.lots.some((l) => l.status === LotStatus.QUEUED);
            if (withdrawnLot) {
              await tx.auctionLot.update({
                where: { id: withdrawnLot.id },
                data: { status: LotStatus.QUEUED, basePrice: saved.basePrice }
              });
            } else if (!hasQueuedLot) {
              const primaryAuction = await tx.auction.findFirst({
                where: { tournamentId: existing.tournamentId },
                orderBy: { createdAt: 'asc' },
                select: { id: true }
              });
              if (primaryAuction) {
                const lastLot = await tx.auctionLot.findFirst({
                  where: { auctionId: primaryAuction.id },
                  orderBy: { sequenceOrder: 'desc' },
                  select: { sequenceOrder: true }
                });
                await tx.auctionLot.create({
                  data: {
                    auctionId: primaryAuction.id,
                    playerId: existing.id,
                    sequenceOrder: (lastLot?.sequenceOrder || 0) + 1,
                    basePrice: saved.basePrice,
                    currentBid: BigInt(0),
                    status: LotStatus.QUEUED
                  }
                });
              }
            }
          }
        }

        // Keep queued lot basePrice synced before bidding starts
        if (data.basePrice !== undefined && !isSold && !isOnStageActive) {
          await tx.auctionLot.updateMany({
            where: { playerId: existing.id, status: LotStatus.QUEUED },
            data: { basePrice: BigInt(data.basePrice) }
          });
        }

        if (data.stats) {
          const statsUpdate = buildStatsPayload(data.stats, 'update');
          const statsCreate = buildStatsPayload(data.stats, 'create');
          await tx.playerStatistics.upsert({
            where: { playerId: existing.id },
            update: statsUpdate,
            create: { playerId: existing.id, ...statsCreate }
          });
        }

        // Automatically promote NOT_STARTED -> INCOMPLETE on manual edit unless explicitly marked READY_FOR_AUCTION
        if (data.profileStatus === undefined && saved.profileStatus === 'NOT_STARTED') {
          await tx.player.update({
            where: { id: existing.id },
            data: { profileStatus: 'INCOMPLETE' }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_UPDATED',
            details: {
              playerId: existing.id,
              playerNumber: saved.playerNumber,
              previousName: existing.fullName,
              newName: saved.fullName,
              previousCategory: existing.playerCategory,
              newCategory: saved.playerCategory,
              previousIsMarquee: Boolean(existing.isMarquee),
              newIsMarquee: Boolean(saved.isMarquee),
              previousBasePrice: Number(existing.basePrice),
              newBasePrice: Number(saved.basePrice)
            }
          }
        });

        return saved;
      });

      // Broadcast updated auction & marquee snapshots so connected clients reflect category changes immediately
      try {
        const [{ AuctionService }, { MarqueeDraftService }] = await Promise.all([
          import('../auctions/auctionService'),
          import('../marqueeDraft/marqueeDraftService')
        ]);
        const auctions = await prisma.auction.findMany({
          where: { tournamentId: existing.tournamentId },
          select: { id: true }
        });
        await Promise.all(
          auctions.map((a) => AuctionService.broadcastSnapshot(a.id).catch(() => {}))
        );
        if (transition.marqueeChanged) {
          const catKey = String(existing.tournament?.categoryLabel || 'MEN').toUpperCase();
          await MarqueeDraftService.broadcastPublicState(existing.tournamentId, catKey).catch(() => {});
        }
      } catch {
        // Non-blocking outside live Socket.IO runtime
      }

      const refreshed = await prisma.player.findUnique({
        where: { id: updated.id },
        include: { stats: true }
      });

      const updatedByUser = refreshed?.updatedById
        ? await prisma.user.findUnique({
            where: { id: refreshed.updatedById },
            select: { id: true, fullName: true, email: true }
          })
        : null;

      const formattedStats = formatPlayerStatistics(refreshed?.stats, true);
      const safeRefreshed = refreshed ? serializePlayerMonetaryFields(refreshed) : null;

      res.json({
        success: true,
        message: 'Player updated successfully.',
        data: {
          ...safeRefreshed,
          stats: formattedStats,
          profileCompletion: safeRefreshed
            ? computePlayerProfileCompletion({
                ...safeRefreshed,
                stats: formattedStats
              })
            : null,
          updatedByUser
        }
      });
    } catch (err: any) {
      const status = err?.statusCode === 409 || err?.code === 'P2002' ? 409 : 400;
      res.status(status).json({ success: false, message: err.message || 'Failed to update player.' });
    }
  }

  /**
   * PATCH /api/v1/players/:id/deactivate
   * Soft deactivate or reactivate a player without losing historical auction/lot records.
   */
  static async toggleActive(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const desiredActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : false;

      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          purchases: { where: { isReversed: false }, select: { id: true } },
          retainedPlayer: { select: { id: true } },
          lots: { select: { id: true, status: true } }
        }
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      if (existing.retainedPlayer) {
        res.status(400).json({
          success: false,
          message: 'Retained players cannot be deactivated or returned to the auction pool. Remove their retention in Franchise Teams first.'
        });
        return;
      }

      if (!desiredActive) {
        if (existing.lots.some((l) => l.status === LotStatus.ACTIVE)) {
          res.status(400).json({
            success: false,
            message: 'Cannot deactivate a player while actively on the live bidding stage.'
          });
          return;
        }
        if (existing.purchases.length > 0) {
          res.status(400).json({
            success: false,
            message: 'Cannot deactivate an already SOLD player.'
          });
          return;
        }
      }

      const saved = await prisma.$transaction(async (tx) => {
        const updated = await tx.player.update({
          where: { id: existing.id },
          data: { isActive: desiredActive, updatedById: req.user?.id || null }
        });

        await tx.auctionLot.updateMany({
          where: {
            playerId: existing.id,
            status: desiredActive ? LotStatus.WITHDRAWN : LotStatus.QUEUED
          },
          data: { status: desiredActive ? LotStatus.QUEUED : LotStatus.WITHDRAWN }
        });

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: desiredActive ? 'PLAYER_REACTIVATED' : 'PLAYER_DEACTIVATED',
            details: {
              playerId: existing.id,
              playerNumber: existing.playerNumber,
              fullName: existing.fullName
            }
          }
        });

        return updated;
      });

      res.json({
        success: true,
        message: desiredActive ? 'Player reactivated in auction pool.' : 'Player deactivated from auction pool.',
        data: serializePlayerMonetaryFields(saved)
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to change player status.' });
    }
  }

  /**
   * DELETE /api/v1/players/:id
   * Permanently remove ONLY unauctioned players with zero bid/purchase history.
   */
  static async remove(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const existing = await prisma.player.findUnique({
        where: { id },
        include: {
          purchases: { select: { id: true } },
          retainedPlayer: { select: { id: true } },
          lots: {
            include: { _count: { select: { bids: true } } }
          }
        }
      });

      if (!existing) {
        res.status(404).json({ success: false, message: 'Player not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManagePlayers');
      if (!access) return;

      if (existing.retainedPlayer) {
        res.status(400).json({
          success: false,
          message: 'Cannot delete a retained player. Remove the retention assignment in Franchise Teams first.'
        });
        return;
      }

      const hasPurchases = existing.purchases.length > 0;
      const hasBidsOrLiveLot = existing.lots.some(
        (l) => l._count.bids > 0 || l.status !== LotStatus.QUEUED
      );

      if (hasPurchases || hasBidsOrLiveLot) {
        res.status(400).json({
          success: false,
          message:
            'This player has auction/bidding history and cannot be permanently deleted. Use Deactivate instead to preserve audit records.'
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.player.delete({ where: { id: existing.id } });
        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: existing.tournamentId,
            actorId: req.user?.id || null,
            action: 'PLAYER_DELETED',
            details: {
              playerId: existing.id,
              playerNumber: existing.playerNumber,
              fullName: existing.fullName
            }
          }
        });
      });

      res.json({ success: true, message: 'Unauctioned player permanently removed.' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to delete player.' });
    }
  }
}
