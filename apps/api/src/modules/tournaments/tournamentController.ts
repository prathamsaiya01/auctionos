import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import {
  createTournamentSchema,
  DEFAULT_FIXED_BID_INCREMENT,
  TournamentStatus,
  AuctionMode,
  AuctionStatus,
  UserRole,
  resolveUnifiedLifecyclePhase
} from '@auctionos/shared';
import {
  TournamentService,
  DEFAULT_CRICKET_CATEGORIES,
  DEFAULT_SHOWCASE_CONFIG,
  normalizeLifecycleStage,
  resolveEffectiveLifecycleStage,
  resolveScheduleStatus,
  ScheduleBadgeStatus
} from './tournamentService';
import { toSafeMonetaryNumber } from '../../utils/jsonSafe';

const updateTournamentSchema = z.object({
  name: z.string().min(3).optional(),
  description: z.string().optional().nullable(),
  organizerName: z.string().optional().nullable(),
  logoUrl: z.string().url().optional().or(z.literal('')).nullable(),
  bannerUrl: z.string().url().optional().or(z.literal('')).nullable(),
  sport: z.string().optional(),
  season: z.string().optional(),
  scheduledAt: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  currency: z.string().optional(),
  isPublic: z.boolean().optional(),
  isTemplate: z.boolean().optional(),
  templateName: z.string().optional().nullable(),
  themeJson: z.any().optional(),
  initialPurse: z.number().positive().optional(),
  purseMode: z.enum(['UNIVERSAL', 'INDIVIDUAL', 'IMPORTED']).optional(),
  minSquadSize: z.number().int().min(1).optional(),
  maxSquadSize: z.number().int().min(1).optional(),
  minBasePrice: z.number().int().nonnegative().optional(),
  categoriesConfig: z.array(z.any()).optional(),
  bidIncrementRules: z.any().optional(),
  basePriceRules: z.any().optional(),
  playerOrderMode: z.string().optional(),
  allowUnsoldRound: z.boolean().optional(),
  showcaseConfig: z.any().optional(),
  auctionFormat: z.nativeEnum(AuctionMode).optional(),
  countdownSeconds: z.number().int().min(5).max(120).optional(),
  bidExtensionSeconds: z.number().int().min(0).max(30).optional(),
  extensionThresholdSeconds: z.number().int().min(1).max(20).optional(),
  reason: z.string().optional()
});

const lifecycleSchema = z.object({
  targetStatus: z.nativeEnum(TournamentStatus),
  reason: z.string().optional()
});

const universalPurseSchema = z.object({
  initialPurse: z.number().positive('Initial purse must be positive'),
  reason: z.string().optional()
});

const bulkPurseSchema = z.object({
  adjustmentAmount: z.number().refine((v) => v !== 0, 'Adjustment amount must be non-zero'),
  reason: z.string().optional()
});

const duplicateSchema = z.object({
  name: z.string().min(3).optional(),
  season: z.string().optional(),
  isTemplate: z.boolean().optional(),
  templateName: z.string().optional(),
  copyTeams: z.boolean().optional(),
  copyPlayers: z.boolean().optional(),
  copyCustomFields: z.boolean().optional()
});

const customFieldSchema = z.object({
  fieldKey: z.string().min(2).regex(/^[a-z0-9_]+$/i, 'Field key must be alphanumeric/underscores').optional(),
  label: z.string().min(1),
  fieldType: z.enum(['SHORT_TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SINGLE_SELECT', 'MULTI_SELECT']).default('SHORT_TEXT'),
  isRequired: z.boolean().default(false),
  displayOrder: z.number().int().default(0),
  isVisible: z.boolean().default(true),
  applicableCategory: z.string().optional().nullable(),
  applicableRole: z.string().optional().nullable(),
  showInShowcase: z.boolean().default(true),
  showInLiveAuction: z.boolean().default(false),
  importFromExcel: z.boolean().default(true),
  options: z.array(z.string()).optional().nullable()
});

const addMemberSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).optional(),
  temporaryPassword: z.string().min(8).optional(),
  role: z.enum(['CO_HOST', 'AUCTIONEER', 'ASSISTANT_AUCTIONEER', 'OPERATOR']).default('OPERATOR'),
  permissions: z.record(z.boolean()).optional()
});

const categoryAuctionSchema = z.object({
  categoryLabel: z.string().min(2, 'Category / Auction label is required'),
  name: z.string().min(3).optional(),
  description: z.string().optional(),
  scheduledAt: z.string().optional().nullable(),
  initialPurse: z.number().positive().optional(),
  minSquadSize: z.number().int().min(1).optional(),
  maxSquadSize: z.number().int().min(1).optional(),
  minBasePrice: z.number().int().nonnegative().optional(),
  isPublic: z.boolean().optional(),
  status: z.enum(['DRAFT', 'UPCOMING', 'REGISTRATION_OPEN', 'AUCTION_READY']).optional()
});

function formatSettings(settings: any) {
  if (!settings) return null;
  return {
    ...settings,
    initialPurse: toSafeMonetaryNumber(settings.initialPurse, 0),
    minBasePrice: toSafeMonetaryNumber(settings.minBasePrice, null)
  };
}

async function broadcastTournamentAuctions(tournamentId: string) {
  try {
    const auctions = await prisma.auction.findMany({
      where: { tournamentId },
      select: { id: true }
    });
    if (auctions.length === 0) return;
    const { AuctionService } = await import('../auctions/auctionService');
    for (const a of auctions) {
      await AuctionService.broadcastSnapshot(a.id);
    }
  } catch {
    // Socket server may be inactive
  }
}

async function formatTournamentListItem(t: any) {
  const auction = t.auctions?.[0] || null;
  const totalLots = auction?._count?.lots || 0;
  const soldLots = auction
    ? await prisma.auctionLot.count({ where: { auctionId: auction.id, status: 'SOLD' } })
    : 0;
  const categories = TournamentService.getCategoriesFromSettings(t.settings).filter(
    (c) => c.enabled !== false
  );

  return {
    ...t,
    lifecycleStage: resolveEffectiveLifecycleStage(t.status, auction?.status, auction?.isPaused),
    settings: formatSettings(t.settings),
    categoriesCount: categories.length,
    auctionProgress: {
      totalLots,
      soldLots,
      percent: totalLots > 0 ? Math.round((soldLots / totalLots) * 100) : 0
    }
  };
}

/**
 * Derive aggregate Event Series lifecycleStage and scheduleStatus from child category auctions.
 */
function resolveEventSeriesRollup(
  baseStage: string,
  baseScheduleStatus: ScheduleBadgeStatus,
  childAuctions: Array<{ lifecycleStage?: string; scheduleStatus?: ScheduleBadgeStatus }>
): { lifecycleStage: string; scheduleStatus: ScheduleBadgeStatus } {
  if (!childAuctions || childAuctions.length === 0) {
    return { lifecycleStage: baseStage, scheduleStatus: baseScheduleStatus };
  }
  if (childAuctions.some((c) => c.lifecycleStage === 'LIVE')) {
    return { lifecycleStage: 'LIVE', scheduleStatus: 'LIVE NOW' };
  }
  if (childAuctions.some((c) => c.lifecycleStage === 'PAUSED')) {
    return { lifecycleStage: 'PAUSED', scheduleStatus: 'PAUSED' };
  }
  if (childAuctions.every((c) => c.lifecycleStage === 'COMPLETED')) {
    return { lifecycleStage: 'COMPLETED', scheduleStatus: 'COMPLETED' };
  }
  return {
    lifecycleStage: 'UPCOMING',
    scheduleStatus: childAuctions.some((c) => c.scheduleStatus === 'STARTING SOON')
      ? 'STARTING SOON'
      : 'UPCOMING'
  };
}

export class TournamentController {
  static async publicList(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { statusGroup, search } = req.query;

      const where: any = {
        isPublic: true,
        isTemplate: false,
        status: { notIn: [TournamentStatus.DRAFT, TournamentStatus.ARCHIVED] }
      };

      if (search) {
        where.OR = [
          { name: { contains: String(search), mode: 'insensitive' } },
          { sport: { contains: String(search), mode: 'insensitive' } },
          { season: { contains: String(search), mode: 'insensitive' } }
        ];
      }

      const raw = await prisma.tournament.findMany({
        where,
        include: {
          organization: { select: { id: true, name: true, slug: true, logoUrl: true } },
          settings: true,
          parentTournament: { select: { id: true, name: true, slug: true } },
          childAuctions: {
            where: {
              isPublic: true,
              status: { notIn: [TournamentStatus.DRAFT, TournamentStatus.ARCHIVED] }
            },
            select: {
              id: true,
              name: true,
              slug: true,
              categoryLabel: true,
              status: true,
              scheduledAt: true,
              _count: { select: { teams: true, players: true } },
              auctions: { select: { id: true, name: true, status: true, isPaused: true, mode: true }, take: 1 }
            },
            orderBy: { createdAt: 'asc' }
          },
          auctions: {
            select: {
              id: true,
              name: true,
              status: true,
              isPaused: true,
              _count: { select: { lots: true } }
            },
            take: 1
          },
          _count: { select: { teams: true, players: true, auctions: true, childAuctions: true } }
        },
        orderBy: { createdAt: 'desc' }
      });

      const formatted = await Promise.all(
        raw.map(async (t) => {
          const base = await formatTournamentListItem(t);
          const formattedChildren = (t.childAuctions || []).map((c: any) => {
            const childAuc = c.auctions?.[0];
            const childStage = resolveEffectiveLifecycleStage(c.status, childAuc?.status, childAuc?.isPaused);
            return {
              ...c,
              lifecycleStage: childStage,
              scheduleStatus: resolveScheduleStatus(c.status, childAuc?.status, childAuc?.isPaused, c.scheduledAt)
            };
          });

          const baseSchedule = resolveScheduleStatus(
            t.status,
            t.auctions?.[0]?.status,
            t.auctions?.[0]?.isPaused,
            t.scheduledAt || t.startDate
          );
          const rolledUp = t.isEventSeries
            ? resolveEventSeriesRollup(base.lifecycleStage, baseSchedule, formattedChildren)
            : { lifecycleStage: base.lifecycleStage, scheduleStatus: baseSchedule };
          const effectiveStage = rolledUp.lifecycleStage;
          const scheduleStatus = rolledUp.scheduleStatus;

          const aggTeams = t.isEventSeries
            ? formattedChildren.reduce((acc: number, c: any) => acc + (c._count?.teams || 0), 0) || t._count.teams
            : t._count.teams;
          const aggPlayers = t.isEventSeries
            ? formattedChildren.reduce((acc: number, c: any) => acc + (c._count?.players || 0), 0) || t._count.players
            : t._count.players;

          return {
            ...base,
            lifecycleStage: effectiveStage,
            scheduleStatus,
            _count: {
              ...t._count,
              teams: aggTeams,
              players: aggPlayers
            },
            childAuctions: formattedChildren
          };
        })
      );
      const topLevelOnly =
        req.query.includeChildren === 'true'
          ? formatted
          : formatted.filter((t) => !t.parentTournamentId);
      const filtered = statusGroup
        ? topLevelOnly.filter((t) => {
            const sg = String(statusGroup).toUpperCase();
            if (t.lifecycleStage === sg) return true;
            return (t.childAuctions || []).some((c: any) => c.lifecycleStage === sg);
          })
        : topLevelOnly;

      res.json({ success: true, data: filtered });
    } catch (err) {
      next(err);
    }
  }

  static async publicGetById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await resolvePublicOrMemberTournament(req, id);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const t = access.tournament;
      const primaryAuc = t.auctions?.[0];
      const allDraftTargetIds = Array.from(
        new Set([
          t.id,
          ...(t.childAuctions || []).map((c: any) => c.id),
          ...((t.parentTournament?.childAuctions || []).map((c: any) => c.id))
        ])
      );
      const marqueeDraftRows = allDraftTargetIds.length
        ? await prisma.marqueeDraft.findMany({
            where: { tournamentId: { in: allDraftTargetIds } },
            select: { tournamentId: true, status: true, isPublicVisible: true }
          })
        : [];
      const draftByTournament = new Map<string, typeof marqueeDraftRows[number]>();
      for (const d of marqueeDraftRows) {
        if (!draftByTournament.has(d.tournamentId)) draftByTournament.set(d.tournamentId, d);
      }

      const formattedChildren = (t.childAuctions || []).map((c: any) => {
        const cAuc = c.auctions?.[0];
        const cDraft = draftByTournament.get(c.id);
        return {
          ...c,
          lifecycleStage: resolveEffectiveLifecycleStage(c.status, cAuc?.status, cAuc?.isPaused),
          scheduleStatus: resolveScheduleStatus(c.status, cAuc?.status, cAuc?.isPaused, c.scheduledAt),
          marqueeStatus: cDraft?.status || 'NOT_CONFIGURED',
          lifecyclePhase: resolveUnifiedLifecyclePhase({
            tournamentStatus: c.status,
            auctionStatus: cAuc?.status,
            isAuctionPaused: cAuc?.isPaused,
            marqueeStatus: cDraft?.status
          })
        };
      });
      const baseStage = resolveEffectiveLifecycleStage(t.status, primaryAuc?.status, (primaryAuc as any)?.isPaused);
      const baseSchedule = resolveScheduleStatus(
        t.status,
        primaryAuc?.status,
        (primaryAuc as any)?.isPaused,
        (t as any).scheduledAt || (t as any).startDate
      );
      const rolledUp = t.isEventSeries
        ? resolveEventSeriesRollup(baseStage, baseSchedule, formattedChildren)
        : { lifecycleStage: baseStage, scheduleStatus: baseSchedule };
      const ownDraft = draftByTournament.get(t.id);
      const ownLifecyclePhase = resolveUnifiedLifecyclePhase({
        tournamentStatus: t.status,
        auctionStatus: primaryAuc?.status,
        isAuctionPaused: (primaryAuc as any)?.isPaused,
        marqueeStatus: ownDraft?.status
      });

      res.json({
        success: true,
        data: {
          ...t,
          lifecycleStage: rolledUp.lifecycleStage,
          scheduleStatus: rolledUp.scheduleStatus,
          marqueeStatus: ownDraft?.status || 'NOT_CONFIGURED',
          lifecyclePhase: ownLifecyclePhase,
          settings: formatSettings(t.settings),
          childAuctions: formattedChildren,
          parentTournament: t.parentTournament
            ? {
                ...t.parentTournament,
                childAuctions: (t.parentTournament.childAuctions || []).map((c: any) => {
                  const cAuc = c.auctions?.[0];
                  const cDraft = draftByTournament.get(c.id);
                  return {
                    ...c,
                    lifecycleStage: resolveEffectiveLifecycleStage(c.status, cAuc?.status, cAuc?.isPaused),
                    scheduleStatus: resolveScheduleStatus(c.status, cAuc?.status, cAuc?.isPaused, c.scheduledAt),
                    marqueeStatus: cDraft?.status || 'NOT_CONFIGURED',
                    lifecyclePhase: resolveUnifiedLifecyclePhase({
                      tournamentStatus: c.status,
                      auctionStatus: cAuc?.status,
                      isAuctionPaused: cAuc?.isPaused,
                      marqueeStatus: cDraft?.status
                    })
                  };
                })
              }
            : null
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { organizationId, stage, templatesOnly } = req.query;
      const user = req.user!;

      const where: any = {};
      if (organizationId) where.organizationId = String(organizationId);
      if (templatesOnly === 'true') where.isTemplate = true;

      if (user.role !== UserRole.SUPER_ADMIN) {
        if (user.authorizedTournamentId) {
          where.OR = [
            { id: user.authorizedTournamentId },
            { createdById: user.id },
            { members: { some: { userId: user.id, isActive: true } } }
          ];
        } else if (user.role === UserRole.TEAM_OWNER || user.role === UserRole.TEAM_MANAGER) {
          where.teams = {
            some: {
              memberships: {
                some: { userId: user.id, status: 'APPROVED' }
              }
            }
          };
        } else if (user.organizationId) {
          where.OR = [
            { organizationId: user.organizationId },
            { createdById: user.id },
            { members: { some: { userId: user.id, isActive: true } } }
          ];
        }
      }

      const raw = await prisma.tournament.findMany({
        where,
        include: {
          organization: { select: { id: true, name: true, slug: true, logoUrl: true } },
          settings: true,
          parentTournament: { select: { id: true, name: true, slug: true } },
          childAuctions: {
            select: {
              id: true,
              name: true,
              categoryLabel: true,
              status: true,
              scheduledAt: true,
              _count: { select: { teams: true, players: true } },
              auctions: { select: { id: true, name: true, status: true, mode: true }, take: 1 }
            },
            orderBy: { createdAt: 'asc' }
          },
          members: {
            where: { userId: user.id, isActive: true },
            select: { role: true, permissionsJson: true }
          },
          auctions: {
            select: {
              id: true,
              name: true,
              status: true,
              mode: true,
              _count: { select: { lots: true } }
            },
            take: 1
          },
          _count: { select: { teams: true, players: true, auctions: true, childAuctions: true } }
        },
        orderBy: { updatedAt: 'desc' }
      });

      const formatted = await Promise.all(
        raw.map(async (t) => {
          const base = await formatTournamentListItem(t);
          return {
            ...base,
            childAuctions: (t.childAuctions || []).map((c: any) => ({
              ...c,
              lifecycleStage: normalizeLifecycleStage(c.status)
            }))
          };
        })
      );
      const filtered =
        stage && String(stage).toUpperCase() !== 'ALL'
          ? formatted.filter((t) => {
              const s = String(stage).toUpperCase();
              if (s === 'ACTIVE') return t.lifecycleStage === 'LIVE' || t.lifecycleStage === 'PAUSED' || t.lifecycleStage === 'UPCOMING';
              return t.lifecycleStage === s;
            })
          : formatted.filter((t) => (templatesOnly === 'true' ? true : !t.isTemplate));

      res.json({ success: true, data: filtered });
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id);
      if (!access) return;

      const tournament = await prisma.tournament.findUnique({
        where: { id },
        include: {
          organization: true,
          settings: true,
          parentTournament: { select: { id: true, name: true, slug: true } },
          childAuctions: {
            include: {
              settings: true,
              auctions: { select: { id: true, name: true, status: true, mode: true, isPaused: true }, take: 1 },
              _count: { select: { teams: true, players: true } }
            },
            orderBy: { createdAt: 'asc' }
          },
          customFields: { orderBy: { displayOrder: 'asc' } },
          members: {
            where: { isActive: true },
            include: {
              user: { select: { id: true, email: true, fullName: true, role: true, isActive: true } }
            },
            orderBy: { createdAt: 'asc' }
          },
          teams: {
            include: {
              memberships: {
                include: { user: { select: { id: true, fullName: true, email: true, phone: true } } }
              },
              _count: { select: { purchases: { where: { isReversed: false } } } }
            },
            orderBy: { name: 'asc' }
          },
          auctions: { include: { rules: true }, orderBy: { createdAt: 'asc' } },
          _count: { select: { players: true, teams: true } }
        }
      });

      if (!tournament) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }

      const validation = await TournamentService.computeValidationSummary(id);
      const hostDraftTargets = Array.from(
        new Set([tournament.id, ...(tournament.childAuctions || []).map((c: any) => c.id)])
      );
      const hostDrafts = hostDraftTargets.length
        ? await prisma.marqueeDraft.findMany({
            where: { tournamentId: { in: hostDraftTargets } },
            select: { tournamentId: true, status: true }
          })
        : [];
      const hostDraftByTournament = new Map<string, string>();
      for (const d of hostDrafts) {
        if (!hostDraftByTournament.has(d.tournamentId)) hostDraftByTournament.set(d.tournamentId, d.status);
      }

      const formattedTeams = tournament.teams.map((t) => ({
        ...t,
        initialPurse: Number(t.initialPurse),
        remainingPurse: Number(t.remainingPurse),
        spentPurse: Number(t.initialPurse) - Number(t.remainingPurse)
      }));

      res.json({
        success: true,
        data: {
          ...tournament,
          lifecycleStage: resolveEffectiveLifecycleStage(
            tournament.status,
            tournament.auctions?.[0]?.status,
            tournament.auctions?.[0]?.isPaused
          ),
          lifecyclePhase: resolveUnifiedLifecyclePhase({
            tournamentStatus: tournament.status,
            auctionStatus: tournament.auctions?.[0]?.status,
            isAuctionPaused: tournament.auctions?.[0]?.isPaused,
            marqueeStatus: hostDraftByTournament.get(tournament.id)
          }),
          isCreator: access.isCreator,
          memberRole: access.memberRole,
          teams: formattedTeams,
          settings: formatSettings(tournament.settings),
          auctions: tournament.auctions.map((a) => ({
            ...a,
            rules: a.rules
              ? {
                  ...a.rules,
                  fixedIncrement: toSafeMonetaryNumber(
                    a.rules.fixedIncrement,
                    DEFAULT_FIXED_BID_INCREMENT
                  ),
                  minBasePrice: toSafeMonetaryNumber(a.rules.minBasePrice, null)
                }
              : null
          })),
          childAuctions: (tournament.childAuctions || []).map((c: any) => {
            const cAuc = c.auctions?.[0];
            return {
              ...c,
              lifecycleStage: resolveEffectiveLifecycleStage(c.status, cAuc?.status, cAuc?.isPaused),
              lifecyclePhase: resolveUnifiedLifecyclePhase({
                tournamentStatus: c.status,
                auctionStatus: cAuc?.status,
                isAuctionPaused: cAuc?.isPaused,
                marqueeStatus: hostDraftByTournament.get(c.id)
              }),
              settings: formatSettings(c.settings)
            };
          }),
          validation
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = createTournamentSchema.parse(req.body);
      const user = req.user!;

      if (data.minSquadSize > data.maxSquadSize) {
        res.status(400).json({
          success: false,
          message: `Minimum squad size (${data.minSquadSize}) cannot exceed maximum squad size (${data.maxSquadSize}).`
        });
        return;
      }
      if (Array.isArray(data.categoryAuctions)) {
        for (const catSpec of data.categoryAuctions) {
          const cMin = catSpec.minSquadSize ?? Math.min(data.minSquadSize, catSpec.maxSquadSize ?? data.maxSquadSize);
          const cMax = catSpec.maxSquadSize ?? data.maxSquadSize;
          if (cMin > cMax) {
            res.status(400).json({
              success: false,
              message: `Category "${catSpec.label}": minimum squad size (${cMin}) cannot exceed maximum squad size (${cMax}).`
            });
            return;
          }
        }
      }

      if (
        user.role === UserRole.TEAM_OWNER ||
        user.role === UserRole.TEAM_MANAGER ||
        user.role === UserRole.PLAYER ||
        user.role === UserRole.SPECTATOR
      ) {
        res.status(403).json({ success: false, message: 'Only hosts/admins may create tournaments.' });
        return;
      }

      const baseSlug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      const slug = `${baseSlug || 'tournament'}-${Date.now().toString().slice(-5)}`;
      const categories =
        Array.isArray(data.categoriesConfig) && data.categoriesConfig.length > 0
          ? data.categoriesConfig
          : data.sport === 'Cricket'
            ? DEFAULT_CRICKET_CATEGORIES
            : [{ key: 'OPEN', label: 'Open Pool', enabled: true, order: 1 }];

      const tournament = await prisma.$transaction(async (tx) => {
        const hasChildSpecs = Array.isArray(data.categoryAuctions) && data.categoryAuctions.length > 0;
        const t = await tx.tournament.create({
          data: {
            organizationId: data.organizationId,
            createdById: user.id,
            parentTournamentId: data.parentTournamentId || null,
            categoryLabel: data.categoryLabel || null,
            isEventSeries: Boolean(data.isEventSeries || hasChildSpecs),
            scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
            name: data.name,
            slug,
            logoUrl: data.logoUrl || null,
            bannerUrl: data.bannerUrl || null,
            description: data.description,
            organizerName: data.organizerName || null,
            sport: data.sport,
            season: data.season,
            startDate: data.startDate ? new Date(data.startDate) : null,
            endDate: data.endDate ? new Date(data.endDate) : null,
            location: data.location,
            currency: data.currency,
            isPublic: data.isPublic,
            isTemplate: Boolean(data.isTemplate),
            templateName: data.templateName || null,
            themeJson: data.themeJson ?? undefined,
            status: hasChildSpecs ? TournamentStatus.UPCOMING : TournamentStatus.DRAFT,
            settings: {
              create: {
                initialPurse: BigInt(Math.round(data.initialPurse)),
                purseMode: data.purseMode,
                minSquadLimit: data.minSquadSize,
                maxSquadLimit: data.maxSquadSize,
                minBasePrice:
                  data.minBasePrice !== undefined ? BigInt(Math.round(data.minBasePrice)) : null,
                categoriesConfigJson: categories as any,
                bidIncrementRulesJson: data.bidIncrementRules ?? undefined,
                basePriceRulesJson: data.basePriceRules ?? undefined,
                playerOrderMode: data.playerOrderMode || 'CATEGORY_SEQUENCE',
                allowUnsoldRound: data.allowUnsoldRound ?? true,
                showcaseConfigJson: data.showcaseConfig ?? (DEFAULT_SHOWCASE_CONFIG as any)
              }
            },
            members: {
              create: {
                userId: user.id,
                role: 'CREATOR',
                invitedById: user.id,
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

        // Auto-create ready primary Auction room when not strictly an Event Series container
        if (!hasChildSpecs) {
          await tx.auction.create({
            data: {
              tournamentId: t.id,
              name: `${data.name} Auction`,
              mode: (data.auctionFormat as any) || AuctionMode.HYBRID,
              status: AuctionStatus.DRAFT,
              currency: data.currency,
              countdownSeconds: data.countdownSeconds || 30,
              bidExtensionSeconds: data.bidExtensionSeconds || 10,
              extensionThresholdSeconds: data.extensionThresholdSeconds || 5,
              rules: {
                create: {
                  incrementType: data.bidIncrementRules?.incrementType || 'PRICE_TIER',
                  fixedIncrement: BigInt(
                    data.bidIncrementRules?.fixedIncrement || DEFAULT_FIXED_BID_INCREMENT
                  ),
                  tiersJson: data.bidIncrementRules?.tiers ?? undefined,
                  minSquadLimit: data.minSquadSize,
                  maxSquadLimit: data.maxSquadSize,
                  minBasePrice:
                    data.minBasePrice !== undefined ? BigInt(Math.round(data.minBasePrice)) : null
                }
              }
            }
          });
        } else {
          // Create independent Category Auctions under this Parent Series Event
          for (let idx = 0; idx < data.categoryAuctions!.length; idx++) {
            const catSpec = data.categoryAuctions![idx];
            const cleanCat = catSpec.label.trim();
            const catSlug = `${slug}-${cleanCat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx + 1}`;
            const childPurse = BigInt(Math.round(catSpec.initialPurse || data.initialPurse));
            const childMin = catSpec.minSquadSize || data.minSquadSize;
            const childMax = catSpec.maxSquadSize || data.maxSquadSize;
            const childMinBase =
              catSpec.minBasePrice !== undefined
                ? BigInt(Math.round(catSpec.minBasePrice))
                : data.minBasePrice !== undefined
                  ? BigInt(Math.round(data.minBasePrice))
                  : null;

            const child = await tx.tournament.create({
              data: {
                organizationId: data.organizationId,
                createdById: user.id,
                parentTournamentId: t.id,
                categoryLabel: cleanCat,
                isEventSeries: false,
                scheduledAt: catSpec.scheduledAt ? new Date(catSpec.scheduledAt) : null,
                name: `${data.name} — ${cleanCat}`,
                slug: catSlug,
                logoUrl: data.logoUrl || null,
                bannerUrl: data.bannerUrl || null,
                description: data.description,
                organizerName: data.organizerName || null,
                sport: data.sport,
                season: data.season,
                startDate: data.startDate ? new Date(data.startDate) : null,
                endDate: data.endDate ? new Date(data.endDate) : null,
                location: data.location,
                currency: data.currency,
                isPublic: data.isPublic,
                status: catSpec.scheduledAt ? TournamentStatus.UPCOMING : TournamentStatus.DRAFT,
                settings: {
                  create: {
                    initialPurse: childPurse,
                    purseMode: data.purseMode,
                    minSquadLimit: childMin,
                    maxSquadLimit: childMax,
                    minBasePrice: childMinBase,
                    categoriesConfigJson: [
                      {
                        key: cleanCat.toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
                        label: cleanCat,
                        enabled: true,
                        order: 1
                      }
                    ] as any,
                    bidIncrementRulesJson: data.bidIncrementRules ?? undefined,
                    playerOrderMode: data.playerOrderMode || 'CATEGORY_SEQUENCE',
                    allowUnsoldRound: data.allowUnsoldRound ?? true,
                    showcaseConfigJson: data.showcaseConfig ?? (DEFAULT_SHOWCASE_CONFIG as any)
                  }
                },
                members: {
                  create: {
                    userId: user.id,
                    role: 'CREATOR',
                    invitedById: user.id,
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
              }
            });

            await tx.auction.create({
              data: {
                tournamentId: child.id,
                name: cleanCat.toLowerCase().includes('auction') ? cleanCat : `${cleanCat} Auction`,
                mode: (data.auctionFormat as any) || AuctionMode.HYBRID,
                status: catSpec.scheduledAt ? AuctionStatus.SCHEDULED : AuctionStatus.DRAFT,
                currency: data.currency,
                countdownSeconds: data.countdownSeconds || 30,
                bidExtensionSeconds: data.bidExtensionSeconds || 10,
                extensionThresholdSeconds: data.extensionThresholdSeconds || 5,
                rules: {
                  create: {
                    incrementType: data.bidIncrementRules?.incrementType || 'PRICE_TIER',
                    fixedIncrement: BigInt(
                    data.bidIncrementRules?.fixedIncrement || DEFAULT_FIXED_BID_INCREMENT
                  ),
                    tiersJson: data.bidIncrementRules?.tiers ?? undefined,
                    minSquadLimit: childMin,
                    maxSquadLimit: childMax,
                    minBasePrice: childMinBase
                  }
                }
              }
            });
          }
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: t.id,
            actorId: user.id,
            action: 'TOURNAMENT_CREATED',
            details: {
              name: t.name,
              sport: t.sport,
              season: t.season,
              initialPurse: data.initialPurse,
              purseMode: data.purseMode,
              isPublic: data.isPublic
            }
          }
        });

        return tx.tournament.findUniqueOrThrow({
          where: { id: t.id },
          include: {
            settings: true,
            auctions: { select: { id: true, name: true, status: true } },
            childAuctions: {
              orderBy: { createdAt: 'asc' },
              include: {
                settings: true,
                auctions: { select: { id: true, name: true, status: true } }
              }
            }
          }
        });
      });

      res.status(201).json({
        success: true,
        message: 'Tournament created successfully',
        data: {
          ...tournament,
          lifecycleStage: 'DRAFT',
          settings: formatSettings(tournament.settings),
          childAuctions: (tournament.childAuctions || []).map((c: any) => ({
            ...c,
            settings: formatSettings(c.settings)
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const data = updateTournamentSchema.parse(req.body);

      if (
        data.minSquadSize !== undefined &&
        data.maxSquadSize !== undefined &&
        data.minSquadSize > data.maxSquadSize
      ) {
        res.status(400).json({
          success: false,
          message: `Minimum squad size (${data.minSquadSize}) cannot exceed maximum squad size (${data.maxSquadSize}).`
        });
        return;
      }

      const existingSettings =
        data.minSquadSize !== undefined || data.maxSquadSize !== undefined
          ? await prisma.tournamentSettings.findUnique({
              where: { tournamentId: id },
              select: { minSquadLimit: true, maxSquadLimit: true }
            })
          : null;

      const resolvedMaxSquad = data.maxSquadSize ?? existingSettings?.maxSquadLimit ?? 15;
      const resolvedMinSquad =
        data.minSquadSize !== undefined
          ? data.minSquadSize
          : data.maxSquadSize !== undefined && existingSettings
            ? Math.min(existingSettings.minSquadLimit, data.maxSquadSize)
            : existingSettings?.minSquadLimit ?? 5;

      if (resolvedMinSquad > resolvedMaxSquad) {
        res.status(400).json({
          success: false,
          message: `Minimum squad size (${resolvedMinSquad}) cannot exceed maximum squad size (${resolvedMaxSquad}).`
        });
        return;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const t = await tx.tournament.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.organizerName !== undefined ? { organizerName: data.organizerName } : {}),
            ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl || null } : {}),
            ...(data.bannerUrl !== undefined ? { bannerUrl: data.bannerUrl || null } : {}),
            ...(data.sport !== undefined ? { sport: data.sport } : {}),
            ...(data.season !== undefined ? { season: data.season } : {}),
            ...(data.scheduledAt !== undefined ? { scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null } : {}),
            ...(data.startDate !== undefined ? { startDate: data.startDate ? new Date(data.startDate) : null } : {}),
            ...(data.endDate !== undefined ? { endDate: data.endDate ? new Date(data.endDate) : null } : {}),
            ...(data.location !== undefined ? { location: data.location } : {}),
            ...(data.currency !== undefined ? { currency: data.currency } : {}),
            ...(data.isPublic !== undefined ? { isPublic: data.isPublic } : {}),
            ...(data.isTemplate !== undefined ? { isTemplate: data.isTemplate } : {}),
            ...(data.templateName !== undefined ? { templateName: data.templateName } : {}),
            ...(data.themeJson !== undefined ? { themeJson: data.themeJson } : {})
          }
        });

        const settingsUpdate: any = {};
        if (data.initialPurse !== undefined) settingsUpdate.initialPurse = BigInt(Math.round(data.initialPurse));
        if (data.purseMode !== undefined) settingsUpdate.purseMode = data.purseMode;
        if (data.minSquadSize !== undefined) settingsUpdate.minSquadLimit = data.minSquadSize;
        else if (data.maxSquadSize !== undefined && existingSettings && existingSettings.minSquadLimit > data.maxSquadSize) {
          settingsUpdate.minSquadLimit = data.maxSquadSize;
        }
        if (data.maxSquadSize !== undefined) settingsUpdate.maxSquadLimit = data.maxSquadSize;
        if (data.minBasePrice !== undefined) settingsUpdate.minBasePrice = BigInt(Math.round(data.minBasePrice));
        if (data.categoriesConfig !== undefined) settingsUpdate.categoriesConfigJson = data.categoriesConfig;
        if (data.bidIncrementRules !== undefined) settingsUpdate.bidIncrementRulesJson = data.bidIncrementRules;
        if (data.basePriceRules !== undefined) settingsUpdate.basePriceRulesJson = data.basePriceRules;
        if (data.playerOrderMode !== undefined) settingsUpdate.playerOrderMode = data.playerOrderMode;
        if (data.allowUnsoldRound !== undefined) settingsUpdate.allowUnsoldRound = data.allowUnsoldRound;
        if (data.showcaseConfig !== undefined) settingsUpdate.showcaseConfigJson = data.showcaseConfig;

        if (Object.keys(settingsUpdate).length > 0) {
          await tx.tournamentSettings.upsert({
            where: { tournamentId: id },
            update: settingsUpdate,
            create: { tournamentId: id, ...settingsUpdate }
          });
        }

        if (
          data.auctionFormat !== undefined ||
          data.countdownSeconds !== undefined ||
          data.bidExtensionSeconds !== undefined ||
          data.extensionThresholdSeconds !== undefined ||
          data.bidIncrementRules !== undefined ||
          data.minSquadSize !== undefined ||
          data.maxSquadSize !== undefined ||
          data.minBasePrice !== undefined
        ) {
          const primaryAuction = await tx.auction.findFirst({ where: { tournamentId: id } });
          if (primaryAuction) {
            await tx.auction.update({
              where: { id: primaryAuction.id },
              data: {
                ...(data.auctionFormat ? { mode: data.auctionFormat as any } : {}),
                ...(data.countdownSeconds ? { countdownSeconds: data.countdownSeconds } : {}),
                ...(data.bidExtensionSeconds !== undefined ? { bidExtensionSeconds: data.bidExtensionSeconds } : {}),
                ...(data.extensionThresholdSeconds ? { extensionThresholdSeconds: data.extensionThresholdSeconds } : {})
              }
            });
            await tx.auctionRule.upsert({
              where: { auctionId: primaryAuction.id },
              update: {
                ...(data.bidIncrementRules?.incrementType ? { incrementType: data.bidIncrementRules.incrementType } : {}),
                ...(data.bidIncrementRules?.fixedIncrement ? { fixedIncrement: BigInt(data.bidIncrementRules.fixedIncrement) } : {}),
                ...(data.bidIncrementRules?.tiers ? { tiersJson: data.bidIncrementRules.tiers } : {}),
                ...(data.minSquadSize !== undefined || (data.maxSquadSize !== undefined && existingSettings && existingSettings.minSquadLimit > data.maxSquadSize)
                  ? { minSquadLimit: resolvedMinSquad }
                  : {}),
                ...(data.maxSquadSize !== undefined ? { maxSquadLimit: data.maxSquadSize } : {}),
                ...(data.minBasePrice !== undefined ? { minBasePrice: BigInt(Math.round(data.minBasePrice)) } : {})
              },
              create: {
                auctionId: primaryAuction.id,
                incrementType: data.bidIncrementRules?.incrementType || 'PRICE_TIER',
                fixedIncrement: BigInt(
                  data.bidIncrementRules?.fixedIncrement || DEFAULT_FIXED_BID_INCREMENT
                ),
                tiersJson: data.bidIncrementRules?.tiers ?? undefined,
                minSquadLimit: resolvedMinSquad,
                maxSquadLimit: resolvedMaxSquad,
                minBasePrice: data.minBasePrice !== undefined ? BigInt(Math.round(data.minBasePrice)) : null
              }
            });
          }
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: id,
            actorId: req.user!.id,
            action: 'TOURNAMENT_UPDATED',
            details: { updatedFields: Object.keys(data) },
            reason: data.reason || null
          }
        });

        return t;
      });

      await broadcastTournamentAuctions(id);
      res.json({ success: true, message: 'Tournament configuration updated.', data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async transitionLifecycle(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const data = lifecycleSchema.parse(req.body);
      const updated = await TournamentService.transitionLifecycle(
        id,
        req.user!.id,
        data.targetStatus,
        data.reason
      );

      res.json({
        success: true,
        message: `Tournament status updated to ${updated.status}`,
        data: { ...updated, lifecycleStage: normalizeLifecycleStage(updated.status) }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async validateReadiness(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id);
      if (!access) return;

      const summary = await TournamentService.computeValidationSummary(id);
      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }

  static async applyUniversalPurse(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canAdjustPurse');
      if (!access) return;

      const data = universalPurseSchema.parse(req.body);
      const result = await TournamentService.applyUniversalPurse(
        id,
        req.user!.id,
        data.initialPurse,
        data.reason
      );

      await broadcastTournamentAuctions(id);
      res.json({
        success: true,
        message: `Universal initial purse ₹${data.initialPurse.toLocaleString()} applied to ${result.affectedFranchises} franchises.`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async previewBulkPurse(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canAdjustPurse');
      if (!access) return;

      const data = bulkPurseSchema.parse(req.body);
      const preview = await TournamentService.previewBulkPurseAdjustment(id, data.adjustmentAmount);
      res.json({ success: true, data: preview });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async applyBulkPurse(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canAdjustPurse');
      if (!access) return;

      const data = bulkPurseSchema.parse(req.body);
      const result = await TournamentService.applyBulkPurseAdjustment(
        id,
        req.user!.id,
        data.adjustmentAmount,
        data.reason
      );

      await broadcastTournamentAuctions(id);
      res.json({
        success: true,
        message: `Purse adjustment (${data.adjustmentAmount > 0 ? '+' : ''}₹${data.adjustmentAmount.toLocaleString()}) applied across ${result.affectedFranchises} franchises.`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async adjustTeamPurse(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, teamId } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canAdjustPurse');
      if (!access) return;

      const team = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
      if (!team || team.tournamentId !== id) {
        res.status(404).json({ success: false, message: 'Franchise does not belong to this tournament.' });
        return;
      }

      const data = bulkPurseSchema.parse(req.body);
      const updated = await TournamentService.adjustIndividualTeamPurse(
        teamId,
        req.user!.id,
        data.adjustmentAmount,
        data.reason
      );

      await broadcastTournamentAuctions(id);
      res.json({
        success: true,
        message: `Purse updated for ${updated.name}.`,
        data: updated
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async duplicate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id);
      if (!access) return;

      const data = duplicateSchema.parse(req.body || {});
      const created = await TournamentService.duplicateTournament(id, req.user!.id, data);
      res.status(201).json({
        success: true,
        message: data.isTemplate ? 'Tournament template saved.' : 'Tournament duplicated successfully.',
        data: {
          ...created,
          settings: formatSettings(created.settings)
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async listCustomFields(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await resolvePublicOrMemberTournament(req, id);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const fields = await prisma.tournamentCustomField.findMany({
        where: { tournamentId: access.tournament.id },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }]
      });
      res.json({ success: true, data: fields });
    } catch (err) {
      next(err);
    }
  }

  static async createCustomField(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const data = customFieldSchema.parse(req.body);
      const fieldKey = (
        data.fieldKey ||
        data.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/(^_|_$)/g, '')
      ).slice(0, 48);

      const field = await prisma.tournamentCustomField.create({
        data: {
          tournamentId: id,
          fieldKey,
          label: data.label,
          fieldType: data.fieldType,
          isRequired: data.isRequired,
          displayOrder: data.displayOrder,
          isVisible: data.isVisible,
          applicableCategory: data.applicableCategory || null,
          applicableRole: data.applicableRole || null,
          showInShowcase: data.showInShowcase,
          showInLiveAuction: data.showInLiveAuction,
          importFromExcel: data.importFromExcel,
          optionsJson: data.options ?? undefined
        }
      });

      await TournamentService.recordAudit(id, req.user!.id, 'CUSTOM_FIELD_CREATED', {
        fieldKey: field.fieldKey,
        label: field.label,
        fieldType: field.fieldType
      });

      res.status(201).json({ success: true, data: field });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        res.status(409).json({ success: false, message: 'A custom field with this key already exists in this tournament.' });
        return;
      }
      next(err);
    }
  }

  static async updateCustomField(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, fieldId } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const existing = await prisma.tournamentCustomField.findUnique({ where: { id: fieldId } });
      if (!existing || existing.tournamentId !== id) {
        res.status(404).json({ success: false, message: 'Custom field not found in this tournament.' });
        return;
      }

      const data = customFieldSchema.partial().parse(req.body);
      const updated = await prisma.tournamentCustomField.update({
        where: { id: fieldId },
        data: {
          ...(data.label !== undefined ? { label: data.label } : {}),
          ...(data.fieldType !== undefined ? { fieldType: data.fieldType } : {}),
          ...(data.isRequired !== undefined ? { isRequired: data.isRequired } : {}),
          ...(data.displayOrder !== undefined ? { displayOrder: data.displayOrder } : {}),
          ...(data.isVisible !== undefined ? { isVisible: data.isVisible } : {}),
          ...(data.applicableCategory !== undefined ? { applicableCategory: data.applicableCategory } : {}),
          ...(data.applicableRole !== undefined ? { applicableRole: data.applicableRole } : {}),
          ...(data.showInShowcase !== undefined ? { showInShowcase: data.showInShowcase } : {}),
          ...(data.showInLiveAuction !== undefined ? { showInLiveAuction: data.showInLiveAuction } : {}),
          ...(data.importFromExcel !== undefined ? { importFromExcel: data.importFromExcel } : {}),
          ...(data.options !== undefined ? { optionsJson: data.options ?? undefined } : {})
        }
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async deleteCustomField(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, fieldId } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const existing = await prisma.tournamentCustomField.findUnique({ where: { id: fieldId } });
      if (!existing || existing.tournamentId !== id) {
        res.status(404).json({ success: false, message: 'Custom field not found in this tournament.' });
        return;
      }

      await prisma.tournamentCustomField.delete({ where: { id: fieldId } });
      await TournamentService.recordAudit(id, req.user!.id, 'CUSTOM_FIELD_DELETED', {
        fieldKey: existing.fieldKey,
        label: existing.label
      });

      res.json({ success: true, message: 'Custom field removed.' });
    } catch (err) {
      next(err);
    }
  }

  static async listMembers(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id);
      if (!access) return;

      const members = await prisma.tournamentMember.findMany({
        where: { tournamentId: id },
        include: {
          user: { select: { id: true, email: true, fullName: true, role: true, isActive: true } }
        },
        orderBy: { createdAt: 'asc' }
      });

      res.json({ success: true, data: members });
    } catch (err) {
      next(err);
    }
  }

  static async addMember(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      if (!access.isCreator && access.memberRole !== 'SUPER_ADMIN' && access.memberRole !== 'CO_HOST') {
        res.status(403).json({
          success: false,
          message: 'Only the tournament creator or co-host may invite additional operators or auctioneers.'
        });
        return;
      }

      const data = addMemberSchema.parse(req.body);
      const member = await TournamentService.addOrInviteMember(id, req.user!.id, data);
      res.status(201).json({ success: true, data: member });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static async updateMember(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, memberId } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      if (!access.isCreator && access.memberRole !== 'SUPER_ADMIN') {
        res.status(403).json({
          success: false,
          message: 'Tournament creator retains final authority over member roles and permissions.'
        });
        return;
      }

      const target = await prisma.tournamentMember.findUnique({ where: { id: memberId } });
      if (!target || target.tournamentId !== id) {
        res.status(404).json({ success: false, message: 'Tournament member not found.' });
        return;
      }

      if (target.role === 'CREATOR') {
        res.status(400).json({ success: false, message: 'Creator permissions cannot be revoked.' });
        return;
      }

      const { role, permissionsJson, isActive } = req.body;
      const updated = await prisma.tournamentMember.update({
        where: { id: memberId },
        data: {
          ...(role !== undefined ? { role } : {}),
          ...(permissionsJson !== undefined ? { permissionsJson } : {}),
          ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {})
        },
        include: {
          user: { select: { id: true, email: true, fullName: true, role: true, isActive: true } }
        }
      });

      await TournamentService.recordAudit(id, req.user!.id, 'OPERATOR_PERMISSIONS_UPDATED', {
        memberId,
        targetUserId: updated.userId,
        role: updated.role,
        isActive: updated.isActive,
        permissions: updated.permissionsJson
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async listAuditLogs(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id);
      if (!access) return;

      const logs = await prisma.tournamentAuditLog.findMany({
        where: { tournamentId: id },
        include: {
          actor: { select: { id: true, email: true, fullName: true, role: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: 150
      });

      res.json({ success: true, data: logs });
    } catch (err) {
      next(err);
    }
  }

  static async startLiveAuction(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canRunAuction');
      if (!access) return;

      const result = await TournamentService.startLiveAuction(id, req.user!.id);
      res.json({
        success: true,
        message: result.alreadyLive ? 'Auction is already live.' : 'Live auction started successfully!',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Unable to start live auction.' });
    }
  }

  /**
   * POST /api/v1/tournaments/:id/reset-auction/preview
   * Dry-run summary before executing a full auction reset (Admin-only).
   */
  static async previewAuctionReset(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const target = await prisma.tournament.findUnique({ where: { id }, select: { id: true, parentTournamentId: true } });
      if (!target) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }
      const accessScopeId = target.parentTournamentId || id;
      const access = await requireHostTournamentAccess(req, res, accessScopeId, 'canConfigure');
      if (!access) return;

      const adminRoles: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ORG_ADMIN, UserRole.TOURNAMENT_ADMIN];
      if (!adminRoles.includes(req.user!.role)) {
        res.status(403).json({
          success: false,
          message: 'Only Admins (SUPER_ADMIN, ORG_ADMIN, TOURNAMENT_ADMIN) can preview an auction reset.'
        });
        return;
      }

      const preview = await TournamentService.previewAuctionReset(id);
      res.json({ success: true, data: preview });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({
        success: false,
        message: err?.message || 'Failed to generate auction reset preview.'
      });
    }
  }

  /**
   * POST /api/v1/tournaments/:id/reset-auction
   * Secure, password-verified, rate-limited full auction reset for a specific category tournament.
   */
  static async executeAuctionReset(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const target = await prisma.tournament.findUnique({ where: { id }, select: { id: true, parentTournamentId: true } });
      if (!target) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }
      const accessScopeId = target.parentTournamentId || id;
      const access = await requireHostTournamentAccess(req, res, accessScopeId, 'canConfigure');
      if (!access) return;

      const adminRoles: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ORG_ADMIN, UserRole.TOURNAMENT_ADMIN];
      if (!adminRoles.includes(req.user!.role)) {
        res.status(403).json({
          success: false,
          message: 'Only Admins (SUPER_ADMIN, ORG_ADMIN, TOURNAMENT_ADMIN) can reset an entire auction.'
        });
        return;
      }

      const bodySchema = z.object({
        password: z.string().optional().default(''),
        reason: z.string().min(5, 'Audit reason must be at least 5 characters.'),
        confirmText: z.string().optional(),
        dryRun: z.boolean().optional().default(false)
      });
      const parsed = bodySchema.parse(req.body);

      const result = await TournamentService.executeAuctionReset({
        tournamentId: id,
        actorId: req.user!.id,
        password: parsed.password,
        reason: parsed.reason,
        confirmText: parsed.confirmText,
        dryRun: parsed.dryRun
      });

      res.json({
        success: true,
        message: result.dryRun
          ? 'Auction reset dry-run preview generated.'
          : 'Entire auction reset completed safely with ledger reconciliation.',
        data: result
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ success: false, message: err.errors[0]?.message || 'Invalid reset request.' });
        return;
      }
      res.status(err?.statusCode || 400).json({
        success: false,
        message: err?.message || 'Failed to reset auction.'
      });
    }
  }

  /**
   * POST /api/v1/tournaments/:id/category-auctions
   * Adds an independent Category Auction instance (e.g. Legends, Men's, Women's) under a Main Event.
   */
  static async addCategoryAuction(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const access = await requireHostTournamentAccess(req, res, id, 'canConfigure');
      if (!access) return;

      const parsed = categoryAuctionSchema.parse(req.body);
      const parent = await prisma.tournament.findUnique({
        where: { id },
        include: { settings: true }
      });
      if (!parent) {
        res.status(404).json({ success: false, message: 'Parent event tournament not found.' });
        return;
      }

      const cleanCat = parsed.categoryLabel.trim();
      const childName = parsed.name?.trim() || `${parent.name} — ${cleanCat}`;
      const baseSlug = childName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      const slug = `${baseSlug || 'category-auction'}-${Date.now().toString().slice(-5)}`;
      const purseBig = BigInt(Math.round(parsed.initialPurse || Number(parent.settings?.initialPurse || 50000)));
      const minSquad = parsed.minSquadSize || parent.settings?.minSquadLimit || 11;
      const maxSquad = parsed.maxSquadSize || parent.settings?.maxSquadLimit || 15;
      const minBase =
        parsed.minBasePrice !== undefined
          ? BigInt(Math.round(parsed.minBasePrice))
          : (parent.settings?.minBasePrice ?? null);

      const created = await prisma.$transaction(async (tx) => {
        if (!parent.isEventSeries) {
          await tx.tournament.update({
            where: { id: parent.id },
            data: { isEventSeries: true }
          });
        }

        const child = await tx.tournament.create({
          data: {
            organizationId: parent.organizationId,
            createdById: req.user!.id,
            parentTournamentId: parent.id,
            categoryLabel: cleanCat,
            isEventSeries: false,
            scheduledAt: parsed.scheduledAt ? new Date(parsed.scheduledAt) : null,
            name: childName,
            slug,
            logoUrl: parent.logoUrl,
            bannerUrl: parent.bannerUrl,
            description: parsed.description ?? parent.description,
            organizerName: parent.organizerName,
            sport: parent.sport,
            season: parent.season,
            startDate: parent.startDate,
            endDate: parent.endDate,
            location: parent.location,
            currency: parent.currency,
            isPublic: parsed.isPublic ?? parent.isPublic,
            status: (parsed.status as any) || (parsed.scheduledAt ? TournamentStatus.UPCOMING : TournamentStatus.DRAFT),
            settings: {
              create: {
                initialPurse: purseBig,
                purseMode: parent.settings?.purseMode || 'UNIVERSAL',
                minSquadLimit: minSquad,
                maxSquadLimit: maxSquad,
                minBasePrice: minBase,
                categoriesConfigJson: [
                  {
                    key: cleanCat.toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
                    label: cleanCat,
                    enabled: true,
                    order: 1
                  }
                ] as any,
                bidIncrementRulesJson: parent.settings?.bidIncrementRulesJson ?? undefined,
                playerOrderMode: parent.settings?.playerOrderMode || 'CATEGORY_SEQUENCE',
                allowUnsoldRound: parent.settings?.allowUnsoldRound ?? true,
                showcaseConfigJson: parent.settings?.showcaseConfigJson ?? (DEFAULT_SHOWCASE_CONFIG as any)
              }
            },
            members: {
              create: {
                userId: req.user!.id,
                role: 'CREATOR',
                invitedById: req.user!.id,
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

        const auc = await tx.auction.create({
          data: {
            tournamentId: child.id,
            name: cleanCat.toLowerCase().includes('auction') ? cleanCat : `${cleanCat} Auction`,
            mode: AuctionMode.HYBRID,
            status: parsed.scheduledAt ? AuctionStatus.SCHEDULED : AuctionStatus.DRAFT,
            currency: parent.currency,
            rules: {
              create: {
                incrementType: 'PRICE_TIER',
                fixedIncrement: BigInt(DEFAULT_FIXED_BID_INCREMENT),
                minSquadLimit: minSquad,
                maxSquadLimit: maxSquad,
                minBasePrice: minBase
              }
            }
          }
        });

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: parent.id,
            actorId: req.user!.id,
            action: 'CATEGORY_AUCTION_ADDED',
            details: { childTournamentId: child.id, categoryLabel: cleanCat, auctionId: auc.id }
          }
        });

        return { ...child, auction: auc };
      });

      res.status(201).json({
        success: true,
        message: `${cleanCat} auction created under ${parent.name}.`,
        data: {
          ...created,
          lifecycleStage: normalizeLifecycleStage(created.status),
          settings: formatSettings(created.settings)
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message || 'Failed to add category auction.' });
    }
  }

  /**
   * GET /api/v1/tournaments/auctioneer-hub
   * Dedicated post-login Auctioneer Selection Hub returning accessible events & category auctions.
   */
  static async auctioneerHub(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      if (user.role === UserRole.TEAM_OWNER || user.role === UserRole.TEAM_MANAGER || user.role === UserRole.PLAYER) {
        res.status(403).json({ success: false, message: 'Host/Auctioneer privileges required.' });
        return;
      }

      const where: any = { isTemplate: false };
      if (user.role !== UserRole.SUPER_ADMIN) {
        if (user.authorizedTournamentId) {
          where.OR = [
            { id: user.authorizedTournamentId },
            { parentTournamentId: user.authorizedTournamentId },
            { createdById: user.id },
            { members: { some: { userId: user.id, isActive: true } } }
          ];
        } else if (user.organizationId) {
          where.OR = [
            { organizationId: user.organizationId },
            { createdById: user.id },
            { members: { some: { userId: user.id, isActive: true } } }
          ];
        }
      }

      const list = await prisma.tournament.findMany({
        where,
        include: {
          parentTournament: { select: { id: true, name: true, season: true, sport: true, logoUrl: true } },
          settings: true,
          auctions: {
            select: {
              id: true,
              name: true,
              status: true,
              isPaused: true,
              mode: true,
              startedAt: true,
              endedAt: true,
              _count: { select: { lots: true } }
            },
            orderBy: { createdAt: 'asc' }
          },
          _count: { select: { teams: true, players: true, childAuctions: true } }
        },
        orderBy: { updatedAt: 'desc' }
      });

      const operable = list
        .filter((t) => !t.isEventSeries || t.auctions.length > 0)
        .filter((t) => t.status !== TournamentStatus.ARCHIVED);

      const items = operable.map((t) => {
        const auc = t.auctions[0] || null;
        const stage = resolveEffectiveLifecycleStage(t.status, auc?.status, auc?.isPaused);
        const teamsCount = t._count.teams;
        const playersCount = t._count.players;
        const canStart =
          stage !== 'COMPLETED' &&
          stage !== 'ARCHIVED' &&
          teamsCount >= 2 &&
          playersCount >= 1 &&
          Boolean(auc?.id);

        return {
          tournamentId: t.id,
          name: t.name,
          categoryLabel: t.categoryLabel || null,
          parentTournamentId: t.parentTournamentId || null,
          parentTournamentName: t.parentTournament?.name || null,
          sport: t.sport,
          season: t.season,
          logoUrl: t.logoUrl || t.parentTournament?.logoUrl || null,
          scheduledAt: t.scheduledAt || t.startDate || null,
          tournamentStatus: t.status,
          lifecycleStage: stage,
          auctionId: auc?.id || null,
          auctionName: auc?.name || `${t.name} Auction`,
          auctionStatus: auc?.status || AuctionStatus.DRAFT,
          isPaused: Boolean(auc?.isPaused),
          playersCount,
          teamsCount,
          canStart
        };
      });

      res.json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }
}
