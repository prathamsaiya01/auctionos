import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  normalizeCategoryKey,
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament,
  resolveTournamentCategoryScope
} from '../../middleware/tournamentAccess';
import {
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  UserRole,
  createTeamSchema,
  inviteTeamOwnerSchema,
  retainPlayerSchema,
  updateRetainedPlayerSchema,
  updateTeamOwnerSchema,
  updateTeamSchema
} from '@auctionos/shared';
import crypto from 'crypto';
import { getIO } from '../../sockets/socketServer';
import {
  computeTeamPurseSummary,
  formatRetainedPlayerDto,
  resolveTournamentMinBasePrice
} from '../auctions/purseHelper';
import { serializePlayerMonetaryFields } from '../players/playerSerializer';
import { toSafeMonetaryNumber } from '../../utils/jsonSafe';
import { RetentionService } from './retentionService';

const ADMIN_OWNER_EDIT_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN
]);

export class TeamController {
  static async listByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const includeSeries = req.query.includeSeries === 'true';
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const scope = await resolveTournamentCategoryScope(tournamentId, includeSeries);
      if (!scope) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }

      const [teams, minBaseByTournamentPairs] = await Promise.all([
        prisma.team.findMany({
          where: { tournamentId: { in: scope.scopeTournamentIds } },
          include: {
            tournament: { select: { id: true, name: true, categoryLabel: true, season: true } },
            memberships: {
              include: { user: { select: { id: true, fullName: true, email: true, phone: true } } }
            },
            purchases: {
              where: { isReversed: false },
              include: { player: true }
            },
            retainedPlayers: {
              include: { player: true },
              orderBy: { retainedAt: 'asc' }
            },
            _count: { select: { purchases: { where: { isReversed: false } }, retainedPlayers: true, bids: true } }
          },
          orderBy: { name: 'asc' }
        }),
        Promise.all(
          scope.scopeTournaments.map(async (scopedT) => {
            const primaryAuction = scopedT.auctions?.[0];
            const minBase = await resolveTournamentMinBasePrice(prisma, {
              tournamentId: scopedT.id,
              auctionRuleMinBasePrice: primaryAuction?.rules?.minBasePrice,
              tournamentMinBasePrice: scopedT.settings?.minBasePrice,
              basePriceRulesJson: scopedT.settings?.basePriceRulesJson
            });
            return [scopedT.id, minBase] as const;
          })
        )
      ]);

      const scopedMetaById = new Map(scope.scopeTournaments.map((t) => [t.id, t]));
      const minBaseByTournament = new Map(minBaseByTournamentPairs);
      const categoryOrderByTournamentId = new Map(
        scope.scopeTournaments.map((t, idx) => [t.id, idx])
      );

      const formatted = teams
        .map((t) => {
          const scopedMeta = scopedMetaById.get(t.tournamentId);
          const primaryAuction = scopedMeta?.auctions?.[0];
          const minBasePrice = minBaseByTournament.get(t.tournamentId) ?? 2000;
          const purse = computeTeamPurseSummary({
            team: t,
            auctionStatus: primaryAuction?.status,
            isPaused: primaryAuction?.isPaused,
            auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
            auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
            tournamentMinSquadLimit: scopedMeta?.settings?.minSquadLimit,
            tournamentMaxSquadLimit: scopedMeta?.settings?.maxSquadLimit,
            minBasePrice
          });
          const categoryKey = normalizeCategoryKey(t.tournament?.categoryLabel, t.tournament?.name);
          return {
            ...t,
            categoryKey,
            categoryLabel: t.tournament?.categoryLabel || categoryKey,
            logoStatus: t.logoUrl ? (t.logoStatus || 'UPLOADED') : 'PENDING',
            initialPurse: purse.totalKitty,
            remainingPurse: purse.availableBalance,
            spentPurse: purse.amountSpent,
            totalKitty: purse.totalKitty,
            amountSpent: purse.amountSpent,
            onHold: purse.onHold,
            maximumBid: purse.maximumBid,
            availableBalance: purse.availableBalance,
            remainingSlots: purse.remainingSlots,
            maxSquadLimit: purse.maxSquadSize,
            minSquadLimit: purse.minSquadSize,
            minBasePrice: purse.minBasePrice,
            utilizationPercent: purse.utilizationPercent,
            isSquadFull: purse.isSquadFull,
            squadCount: purse.playersPurchased,
            retainedCount: purse.retainedCount ?? 0,
            retainedSpent: purse.retainedSpent ?? 0,
            auctionCount: purse.auctionCount ?? 0,
            auctionSpent: purse.auctionSpent ?? 0,
            retainedPlayers: (t.retainedPlayers || []).map((r) =>
              formatRetainedPlayerDto(r, t.id, t.tournamentId)
            ),
            purchases: t.purchases.map((p) => ({
              ...p,
              purchasePrice: toSafeMonetaryNumber(p.purchasePrice, 0),
              player: serializePlayerMonetaryFields(p.player)
            }))
          };
        })
        .sort((a, b) => {
          const orderA = categoryOrderByTournamentId.get(a.tournamentId) ?? 99;
          const orderB = categoryOrderByTournamentId.get(b.tournamentId) ?? 99;
          return orderA !== orderB ? orderA - orderB : a.name.localeCompare(b.name);
        });

      res.json({ success: true, data: formatted, categories: scope.categories });
    } catch (err) {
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

      const [tournamentMeta, teams] = await Promise.all([
        prisma.tournament.findUnique({
          where: { id: access.tournament.id },
          select: {
            settings: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true, basePriceRulesJson: true } },
            auctions: {
              orderBy: { createdAt: 'asc' },
              take: 1,
              select: {
                status: true,
                isPaused: true,
                rules: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } }
              }
            }
          }
        }),
        prisma.team.findMany({
          where: { tournamentId: access.tournament.id },
          select: {
            id: true,
            tournamentId: true,
            name: true,
            abbreviation: true,
            ownerName: true,
            logoUrl: true,
            logoStatus: true,
            bannerUrl: true,
            color: true,
            tournament: { select: { id: true, name: true, categoryLabel: true, season: true } },
            initialPurse: true,
            remainingPurse: true,
            minSquadSize: true,
            maxSquadSize: true,
            purchases: {
              where: { isReversed: false },
              orderBy: { soldAt: 'desc' },
              select: {
                id: true,
                lotId: true,
                teamId: true,
                playerId: true,
                acquisitionType: true,
                purchasePrice: true,
                soldAt: true,
                player: {
                  select: {
                    id: true,
                    playerNumber: true,
                    fullName: true,
                    displayName: true,
                    photoUrl: true,
                    role: true,
                    playerCategory: true,
                    isMarquee: true,
                    basePrice: true,
                    city: true
                  }
                }
              }
            },
            retainedPlayers: {
              orderBy: { retainedAt: 'asc' },
              select: {
                id: true,
                tournamentId: true,
                teamId: true,
                playerId: true,
                retentionPrice: true,
                notes: true,
                retainedAt: true,
                player: {
                  select: {
                    id: true,
                    playerNumber: true,
                    fullName: true,
                    displayName: true,
                    photoUrl: true,
                    role: true,
                    playerCategory: true,
                    basePrice: true,
                    city: true
                  }
                }
              }
            }
          },
          orderBy: { name: 'asc' }
        })
      ]);

      const primaryAuction = tournamentMeta?.auctions?.[0];
      const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
        tournamentId: access.tournament.id,
        auctionRuleMinBasePrice: primaryAuction?.rules?.minBasePrice,
        tournamentMinBasePrice: tournamentMeta?.settings?.minBasePrice,
        basePriceRulesJson: tournamentMeta?.settings?.basePriceRulesJson
      });

      const formatted = teams.map((t) => {
        const purse = computeTeamPurseSummary({
          team: t,
          auctionStatus: primaryAuction?.status,
          isPaused: primaryAuction?.isPaused,
          auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
          auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
          tournamentMinSquadLimit: tournamentMeta?.settings?.minSquadLimit,
          tournamentMaxSquadLimit: tournamentMeta?.settings?.maxSquadLimit,
          minBasePrice
        });
        return {
          ...t,
          logoStatus: t.logoUrl ? (t.logoStatus || 'UPLOADED') : 'PENDING',
          initialPurse: purse.totalKitty,
          remainingPurse: purse.availableBalance,
          spentPurse: purse.amountSpent,
          totalKitty: purse.totalKitty,
          amountSpent: purse.amountSpent,
          onHold: purse.onHold,
          maximumBid: purse.maximumBid,
          availableBalance: purse.availableBalance,
          remainingSlots: purse.remainingSlots,
          maxSquadLimit: purse.maxSquadSize,
          minSquadLimit: purse.minSquadSize,
          minBasePrice: purse.minBasePrice,
          utilizationPercent: purse.utilizationPercent,
          isSquadFull: purse.isSquadFull,
          squadCount: purse.playersPurchased,
          retainedCount: purse.retainedCount ?? 0,
          retainedSpent: purse.retainedSpent ?? 0,
          auctionCount: purse.auctionCount ?? 0,
          auctionSpent: purse.auctionSpent ?? 0,
          retainedPlayers: (t.retainedPlayers || []).map((r) =>
            formatRetainedPlayerDto(r, t.id, t.tournamentId)
          ),
          purchases: t.purchases.map((p) => ({
            ...p,
            purchasePrice: toSafeMonetaryNumber(p.purchasePrice, 0),
            player: serializePlayerMonetaryFields(p.player)
          }))
        };
      });

      res.json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const team = await prisma.team.findUnique({
        where: { id },
        include: {
          tournament: { select: { id: true, name: true, currency: true, status: true } },
          memberships: {
            include: { user: { select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true } } }
          },
          purchases: {
            where: { isReversed: false },
            include: {
              player: {
                include: { stats: true }
              }
            },
            orderBy: { soldAt: 'desc' }
          },
          retainedPlayers: {
            include: {
              player: {
                include: { stats: true }
              }
            },
            orderBy: { retainedAt: 'asc' }
          },
          purseLedgers: {
            orderBy: { createdAt: 'desc' }
          },
          invitations: {
            orderBy: { createdAt: 'desc' }
          }
        }
      });

      if (!team) {
        res.status(404).json({ success: false, message: 'Team not found' });
        return;
      }

      res.json({
        success: true,
        data: {
          ...team,
          initialPurse: Number(team.initialPurse),
          remainingPurse: Number(team.remainingPurse),
          spentPurse: Number(team.initialPurse) - Number(team.remainingPurse),
          retainedCount: team.retainedPlayers.length,
          retainedSpent: team.retainedPlayers.reduce((sum, r) => sum + Number(r.retentionPrice), 0),
          auctionCount: team.purchases.length,
          auctionSpent: team.purchases.reduce((sum, p) => sum + Number(p.purchasePrice), 0),
          retainedPlayers: team.retainedPlayers.map((r) =>
            formatRetainedPlayerDto(r, team.id, team.tournamentId)
          ),
          purchases: team.purchases.map((p) => ({
            ...p,
            purchasePrice: toSafeMonetaryNumber(p.purchasePrice, 0),
            player: serializePlayerMonetaryFields(p.player)
          })),
          purseLedgers: team.purseLedgers.map((l) => ({
            ...l,
            amount: toSafeMonetaryNumber(l.amount, 0),
            balanceAfter: toSafeMonetaryNumber(l.balanceAfter, 0)
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = createTeamSchema.parse(req.body);
      const access = await requireHostTournamentAccess(req, res, data.tournamentId, 'canManageTeams');
      if (!access) return;

      const tournament = await prisma.tournament.findUnique({
        where: { id: data.tournamentId },
        include: { settings: true }
      });

      if (!tournament) {
        res.status(404).json({ success: false, message: 'Tournament not found' });
        return;
      }

      const effectiveMaxSquad =
        data.maxSquadSize ?? tournament.settings?.maxSquadLimit ?? 15;
      const effectiveMinSquad =
        data.minSquadSize ??
        Math.min(effectiveMaxSquad, tournament.settings?.minSquadLimit ?? 5);
      if (effectiveMinSquad > effectiveMaxSquad) {
        res.status(400).json({
          success: false,
          message: `Minimum squad size (${effectiveMinSquad}) cannot exceed maximum squad size (${effectiveMaxSquad}).`
        });
        return;
      }

      const initialPurse = data.initialPurse ? BigInt(data.initialPurse) : (tournament.settings?.initialPurse || BigInt(50000));

      const team = await prisma.team.create({
        data: {
          tournamentId: data.tournamentId,
          name: data.name,
          abbreviation: data.abbreviation.toUpperCase(),
          ownerName: data.ownerName?.trim() || null,
          logoUrl: data.logoUrl || null,
          logoStatus: data.logoUrl ? 'UPLOADED' : 'PENDING',
          bannerUrl: data.bannerUrl || null,
          description: data.description || null,
          color: data.color,
          initialPurse,
          remainingPurse: initialPurse,
          minSquadSize: data.minSquadSize || null,
          maxSquadSize: data.maxSquadSize || null,
          purseLedgers: {
            create: {
              actorId: req.user!.id,
              entryType: 'INITIAL',
              amount: initialPurse,
              balanceAfter: initialPurse,
              description: 'Initial purse allocation'
            }
          }
        }
      });

      res.status(201).json({
        success: true,
        message: 'Team created successfully',
        data: {
          ...team,
          initialPurse: Number(team.initialPurse),
          remainingPurse: Number(team.remainingPurse),
          minSquadLimit: effectiveMinSquad,
          maxSquadLimit: effectiveMaxSquad
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const data = updateTeamSchema.parse(req.body);

      const existing = await prisma.team.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Franchise not found' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManageTeams');
      if (!access) return;

      if (data.name) {
        const siblings = await prisma.team.findMany({
          where: { tournamentId: existing.tournamentId, id: { not: existing.id } },
          select: { id: true, name: true }
        });
        const conflict = siblings.find(
          (s) => s.name.trim().toLowerCase() === data.name!.trim().toLowerCase()
        );
        if (conflict) {
          res.status(409).json({
            success: false,
            message: `Another franchise named "${conflict.name}" already exists in this tournament.`
          });
          return;
        }
      }

      const nextLogoUrl = data.logoUrl !== undefined ? data.logoUrl || null : existing.logoUrl;
      const nextLogoStatus = nextLogoUrl ? 'UPLOADED' : 'PENDING';

      const updated = await prisma.$transaction(async (tx) => {
        const tm = await tx.team.update({
          where: { id: existing.id },
          data: {
            ...(data.name !== undefined ? { name: data.name.trim() } : {}),
            ...(data.abbreviation !== undefined
              ? { abbreviation: data.abbreviation.trim().toUpperCase() }
              : {}),
            ...(data.ownerName !== undefined ? { ownerName: data.ownerName?.trim() || null } : {}),
            ...(data.color !== undefined ? { color: data.color } : {}),
            ...(data.logoUrl !== undefined ? { logoUrl: nextLogoUrl } : {}),
            logoStatus: nextLogoStatus,
            ...(data.bannerUrl !== undefined ? { bannerUrl: data.bannerUrl || null } : {}),
            ...(data.description !== undefined ? { description: data.description || null } : {})
          },
          include: {
            tournament: { select: { id: true, name: true, categoryLabel: true, season: true } }
          }
        });

        if (data.name !== undefined) {
          await tx.marqueeDirectAllocation.updateMany({
            where: { teamId: existing.id },
            data: { targetTeamName: tm.name }
          });
        }

        return tm;
      });

      res.json({
        success: true,
        message: 'Franchise updated successfully',
        data: {
          ...updated,
          initialPurse: Number(updated.initialPurse),
          remainingPurse: Number(updated.remainingPurse)
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/teams/:id/owner
   * Admin-only transactional update of franchise ownerName + linked PRIMARY_OWNER user fullName.
   */
  static async updateOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      if (!ADMIN_OWNER_EDIT_ROLES.has(req.user.role)) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: Only Tournament Admins or Super Admins can edit franchise owner names.'
        });
        return;
      }

      const { id } = req.params;
      const existing = await prisma.team.findUnique({
        where: { id },
        include: {
          tournament: { select: { id: true, name: true, categoryLabel: true, season: true } }
        }
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Franchise not found' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, existing.tournamentId, 'canManageTeams');
      if (!access) return;

      const parsed = updateTeamOwnerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid franchise owner name.'
        });
        return;
      }
      const nextOwnerName = parsed.data.ownerName;
      const updatedAtIso = new Date().toISOString();

      const result = await prisma.$transaction(async (tx) => {
        const linkedPrimaryMemberships = await tx.teamMembership.findMany({
          where: {
            teamId: existing.id,
            role: 'PRIMARY_OWNER',
            status: { not: 'REVOKED' }
          },
          include: {
            user: { select: { id: true, fullName: true } }
          },
          orderBy: { createdAt: 'asc' }
        });

        const preferredPrimary =
          linkedPrimaryMemberships.find((m) => m.status === 'APPROVED') ||
          linkedPrimaryMemberships[0] ||
          null;
        const previousOwnerName =
          preferredPrimary?.user?.fullName || existing.ownerName || null;

        const updatedTeam = await tx.team.update({
          where: { id: existing.id },
          data: { ownerName: nextOwnerName }
        });

        const linkedUserIds = Array.from(
          new Set(linkedPrimaryMemberships.map((m) => m.userId).filter(Boolean))
        );
        for (const uid of linkedUserIds) {
          await tx.user.update({
            where: { id: uid },
            data: { fullName: nextOwnerName }
          });
        }

        if (typeof (tx as any).tournamentAuditLog?.create === 'function') {
          await tx.tournamentAuditLog.create({
            data: {
              tournamentId: existing.tournamentId,
              actorId: req.user!.id,
              action: 'FRANCHISE_OWNER_UPDATED',
              details: {
                franchiseId: existing.id,
                franchiseName: existing.name,
                previousOwnerName,
                previousTeamOwnerName: existing.ownerName ?? null,
                newOwnerName: nextOwnerName,
                linkedPrimaryOwnerUserIds: linkedUserIds,
                adminId: req.user!.id,
                adminEmail: req.user!.email,
                timestamp: updatedAtIso
              },
              reason: `Updated franchise owner for ${existing.name}: "${previousOwnerName || 'Unassigned'}" -> "${nextOwnerName}"`
            }
          });
        }

        return {
          updatedTeam,
          previousOwnerName,
          linkedUserIds
        };
      });

      // Broadcast owner name update & refreshed auction/marquee snapshots so all connected screens sync immediately
      try {
        const auctions = await prisma.auction.findMany({
          where: { tournamentId: existing.tournamentId },
          select: { id: true }
        });
        try {
          const io = getIO();
          const payload = {
            tournamentId: existing.tournamentId,
            teamId: existing.id,
            teamName: result.updatedTeam.name,
            ownerName: result.updatedTeam.ownerName,
            previousOwnerName: result.previousOwnerName,
            updatedAt: updatedAtIso
          };
          io.to(SOCKET_ROOMS.tournament(existing.tournamentId)).emit(
            SOCKET_EVENTS.TEAM_OWNER_UPDATED,
            payload
          );
          for (const a of auctions) {
            io.to(SOCKET_ROOMS.auction(a.id)).emit(SOCKET_EVENTS.TEAM_OWNER_UPDATED, payload);
          }
        } catch {
          // Socket server may not be running in isolated tests
        }

        const [{ AuctionService }, { MarqueeDraftService }] = await Promise.all([
          import('../auctions/auctionService'),
          import('../marqueeDraft/marqueeDraftService')
        ]);
        await Promise.all(
          auctions.map((a) => AuctionService.broadcastSnapshot(a.id).catch(() => {}))
        );
        const catKey = String(existing.tournament?.categoryLabel || 'MEN').toUpperCase();
        await MarqueeDraftService.broadcastPublicState(existing.tournamentId, catKey).catch(() => {});
      } catch {
        // Non-blocking broadcast
      }

      res.json({
        success: true,
        message: 'Franchise owner name updated successfully.',
        data: {
          id: result.updatedTeam.id,
          tournamentId: result.updatedTeam.tournamentId,
          name: result.updatedTeam.name,
          abbreviation: result.updatedTeam.abbreviation,
          ownerName: result.updatedTeam.ownerName,
          previousOwnerName: result.previousOwnerName,
          linkedPrimaryOwnerUserIds: result.linkedUserIds,
          updatedAt: updatedAtIso
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async inviteOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const targetTeam = await prisma.team.findUnique({ where: { id }, select: { tournamentId: true } });
      if (!targetTeam) {
        res.status(404).json({ success: false, message: 'Franchise not found' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, targetTeam.tournamentId, 'canManageOwners');
      if (!access) return;

      const data = inviteTeamOwnerSchema.parse({ ...req.body, teamId: id });

      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      const invitation = await prisma.ownerInvitation.create({
        data: {
          teamId: id,
          invitedById: req.user!.id,
          fullName: data.fullName,
          email: data.email,
          phone: data.phone || null,
          role: data.role,
          token,
          expiresAt
        },
        include: {
          team: {
            select: { name: true, tournament: { select: { name: true } } }
          }
        }
      });

      const originHeader = typeof req.headers.origin === 'string' && /^https?:\/\//i.test(req.headers.origin)
        ? req.headers.origin
        : null;
      const baseAppUrl = originHeader || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
      const inviteUrl = `${baseAppUrl.replace(/\/+$/, '')}/invite/${token}`;

      res.status(201).json({
        success: true,
        message: 'Invitation generated successfully',
        data: {
          invitationId: invitation.id,
          token,
          inviteUrl,
          email: invitation.email,
          fullName: invitation.fullName,
          teamName: invitation.team.name,
          tournamentName: invitation.team.tournament.name
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async assignRetainedPlayer(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: teamId } = req.params;
      const targetTeam = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
      if (!targetTeam) {
        res.status(404).json({ success: false, message: 'Franchise not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, targetTeam.tournamentId, 'canManageTeams');
      if (!access) return;

      const parsed = retainPlayerSchema.safeParse({
        ...req.body,
        retentionPrice: Number(req.body?.retentionPrice)
      });
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid retained player payload.'
        });
        return;
      }

      const created = await RetentionService.assignRetainedPlayer({
        teamId,
        playerId: parsed.data.playerId,
        retentionPrice: parsed.data.retentionPrice,
        actorId: req.user?.id || null,
        notes: parsed.data.notes || null
      });

      res.status(201).json({
        success: true,
        message: 'Retained player assigned to franchise.',
        data: created
      });
    } catch (err: any) {
      if (err?.statusCode) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async updateRetainedPlayer(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: teamId, retentionId } = req.params;
      const targetTeam = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
      if (!targetTeam) {
        res.status(404).json({ success: false, message: 'Franchise not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, targetTeam.tournamentId, 'canManageTeams');
      if (!access) return;

      const parsed = updateRetainedPlayerSchema.safeParse({
        ...req.body,
        retentionPrice: Number(req.body?.retentionPrice)
      });
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid retention price.'
        });
        return;
      }

      const updated = await RetentionService.updateRetainedPlayer({
        teamId,
        retentionId,
        retentionPrice: parsed.data.retentionPrice,
        actorId: req.user?.id || null,
        notes: parsed.data.notes
      });

      res.json({
        success: true,
        message: 'Retained player updated.',
        data: updated
      });
    } catch (err: any) {
      if (err?.statusCode) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }

  static async removeRetainedPlayer(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: teamId, retentionId } = req.params;
      const targetTeam = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
      if (!targetTeam) {
        res.status(404).json({ success: false, message: 'Franchise not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, targetTeam.tournamentId, 'canManageTeams');
      if (!access) return;

      const result = await RetentionService.removeRetainedPlayer({
        teamId,
        retentionId,
        actorId: req.user?.id || null
      });

      res.json({
        success: true,
        message: 'Retained player removed and returned to available pool.',
        data: result
      });
    } catch (err: any) {
      if (err?.statusCode) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      next(err);
    }
  }
}
