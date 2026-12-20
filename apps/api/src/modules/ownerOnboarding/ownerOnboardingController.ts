import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest, verifyTeamAccess } from '../../middleware/auth';
import {
  normalizeCategoryKey,
  requireHostTournamentAccess,
  resolveTournamentCategoryScope
} from '../../middleware/tournamentAccess';
import { UserRole } from '@auctionos/shared';
import { TournamentService } from '../tournaments/tournamentService';
import {
  computeTeamPurseSummary,
  formatRetainedPlayerDto,
  resolveTournamentMinBasePrice
} from '../auctions/purseHelper';

const createOwnerSchema = z.object({
  email: z.string().email('Valid franchise email address is required'),
  fullName: z.string().min(2, 'Owner full name is required'),
  temporaryPassword: z.string().min(8, 'Temporary password must be at least 8 characters'),
  tournamentId: z.string().uuid('Valid tournament ID is required'),
  phone: z.string().optional(),
  preAssignTeamId: z.string().uuid().optional().or(z.literal(''))
});

const updateOwnerStatusSchema = z.object({
  isActive: z.boolean().optional(),
  authorizedTournamentId: z.string().uuid().optional(),
  resetTemporaryPassword: z.string().min(8).optional().or(z.literal(''))
});

const reviewMembershipSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'REVOKE'])
});

const reassignMembershipSchema = z.object({
  userId: z.string().uuid(),
  teamId: z.string().uuid(),
  revokeExistingForUser: z.boolean().default(true),
  replaceExistingTeamOwner: z.boolean().default(false)
});

const selectFranchiseSchema = z.object({
  teamId: z.string().uuid('Valid franchise ID is required')
});

const shortlistSchema = z.object({
  playerId: z.string().uuid(),
  notes: z.string().max(300).optional()
});

export class OwnerOnboardingController {
  // =========================================================================
  // HOST CONSOLE ENDPOINTS (Provision Owners, Approve/Reject/Revoke Claims)
  // =========================================================================

  static async hostGetTournamentOverview(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const includeAllCategories = req.query.includeAllCategories === 'true';
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const scope = await resolveTournamentCategoryScope(tournamentId, includeAllCategories);
      if (!scope) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }

      const [teams, owners] = await Promise.all([
        prisma.team.findMany({
          where: { tournamentId: { in: scope.scopeTournamentIds } },
          select: {
            id: true,
            tournamentId: true,
            name: true,
            abbreviation: true,
            ownerName: true,
            logoUrl: true,
            logoStatus: true,
            color: true,
            initialPurse: true,
            remainingPurse: true,
            allowMultipleOwners: true,
            tournament: {
              select: { id: true, name: true, categoryLabel: true, season: true }
            },
            memberships: {
              select: {
                id: true,
                userId: true,
                role: true,
                status: true,
                canBid: true,
                reviewedAt: true,
                createdAt: true,
                user: {
                  select: {
                    id: true,
                    email: true,
                    fullName: true,
                    isActive: true,
                    mustChangePassword: true
                  }
                }
              },
              orderBy: { createdAt: 'desc' }
            }
          },
          orderBy: { name: 'asc' }
        }),
        prisma.user.findMany({
          where: {
            role: UserRole.TEAM_OWNER,
            OR: [
              { authorizedTournamentId: { in: scope.scopeTournamentIds } },
              { teamMemberships: { some: { team: { tournamentId: { in: scope.scopeTournamentIds } } } } }
            ]
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            isActive: true,
            mustChangePassword: true,
            authorizedTournamentId: true,
            createdAt: true,
            teamMemberships: {
              where: { team: { tournamentId: { in: scope.scopeTournamentIds } } },
              select: {
                id: true,
                teamId: true,
                role: true,
                status: true,
                canBid: true,
                reviewedAt: true,
                createdAt: true,
                team: {
                  select: {
                    id: true,
                    name: true,
                    abbreviation: true,
                    color: true,
                    tournamentId: true,
                    tournament: { select: { id: true, name: true, categoryLabel: true } }
                  }
                }
              },
              orderBy: { createdAt: 'desc' }
            }
          },
          orderBy: { createdAt: 'desc' }
        })
      ]);

      const categoryOrderByTournamentId = new Map(
        scope.scopeTournaments.map((t, idx) => [t.id, idx])
      );
      const categoryByTournamentId = new Map(
        scope.categories.map((c) => [c.tournamentId, c])
      );

      const formattedTeams = teams
        .map((t) => {
          const categoryKey = normalizeCategoryKey(t.tournament?.categoryLabel, t.tournament?.name);
          return {
            ...t,
            categoryKey,
            categoryLabel: t.tournament?.categoryLabel || categoryKey,
            tournamentName: t.tournament?.name || scope.primaryTournament.name,
            initialPurse: Number(t.initialPurse),
            remainingPurse: Number(t.remainingPurse)
          };
        })
        .sort((a, b) => {
          const orderA = categoryOrderByTournamentId.get(a.tournamentId) ?? 99;
          const orderB = categoryOrderByTournamentId.get(b.tournamentId) ?? 99;
          return orderA !== orderB ? orderA - orderB : a.name.localeCompare(b.name);
        });

      const formattedOwners = owners.map((owner) => {
        const primaryMembershipTournamentId = owner.teamMemberships[0]?.team?.tournamentId ?? null;
        const resolvedTournamentId = owner.authorizedTournamentId || primaryMembershipTournamentId;
        const matchedCat = resolvedTournamentId
          ? categoryByTournamentId.get(resolvedTournamentId)
          : undefined;
        return {
          ...owner,
          authorizedCategoryKey: matchedCat?.categoryKey || null,
          authorizedTournamentName: matchedCat?.tournamentName || null,
          teamMemberships: owner.teamMemberships.map((m) => ({
            ...m,
            categoryKey: m.team
              ? normalizeCategoryKey(m.team.tournament?.categoryLabel, m.team.tournament?.name)
              : null
          }))
        };
      });

      const pendingRequests = formattedOwners.flatMap((owner) =>
        owner.teamMemberships
          .filter((m) => m.status === 'PENDING_APPROVAL')
          .map((m) => ({
            membershipId: m.id,
            createdAt: m.createdAt,
            categoryKey: m.categoryKey,
            tournamentId: m.team?.tournamentId || owner.authorizedTournamentId || tournamentId,
            user: {
              id: owner.id,
              email: owner.email,
              fullName: owner.fullName,
              isActive: owner.isActive
            },
            team: m.team
          }))
      );

      res.json({
        success: true,
        data: {
          tournament: scope.primaryTournament,
          categories: scope.categories,
          teams: formattedTeams,
          owners: formattedOwners,
          pendingRequests
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async hostCreateOwner(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = z
        .object({
          email: z.string().email('Valid franchise email address is required'),
          fullName: z.string().min(2).optional(),
          temporaryPassword: z.string().min(8).optional(),
          tournamentId: z.string().uuid('Valid tournament ID is required'),
          phone: z.string().optional(),
          preAssignTeamId: z.string().uuid().optional().or(z.literal('')),
          assignExistingIfExists: z.boolean().default(true)
        })
        .parse(req.body);

      const access = await requireHostTournamentAccess(req, res, data.tournamentId, 'canManageOwners');
      if (!access) return;

      const email = data.email.trim().toLowerCase();

      const tournament = await prisma.tournament.findUnique({
        where: { id: data.tournamentId },
        select: { id: true, name: true }
      });

      if (!tournament) {
        res.status(404).json({ success: false, message: 'Authorized tournament not found.' });
        return;
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        if (!data.assignExistingIfExists || existing.role !== UserRole.TEAM_OWNER) {
          res.status(409).json({
            success: false,
            message: 'An account with this email address already exists.'
          });
          return;
        }
        if (!data.preAssignTeamId) {
          res.status(409).json({
            success: false,
            message: 'This owner email already has an existing AuctionOS account. Select a franchise to assign it without creating a duplicate account.'
          });
          return;
        }
      } else if (!data.fullName || !data.temporaryPassword) {
        res.status(400).json({
          success: false,
          message: 'Owner full name and temporary password (>= 8 characters) are required for a new owner account.'
        });
        return;
      }

      let preAssignTeam: { id: string; tournamentId: string; allowMultipleOwners: boolean } | null = null;
      if (data.preAssignTeamId) {
        const team = await prisma.team.findUnique({
          where: { id: data.preAssignTeamId },
          select: {
            id: true,
            tournamentId: true,
            allowMultipleOwners: true,
            memberships: {
              where: { status: { in: ['APPROVED', 'PENDING_APPROVAL'] } },
              select: { id: true }
            }
          }
        });

        if (!team || team.tournamentId !== data.tournamentId) {
          res.status(400).json({
            success: false,
            message: 'Selected franchise does not belong to the authorized tournament.'
          });
          return;
        }

        if (!team.allowMultipleOwners && team.memberships.length > 0) {
          res.status(409).json({
            success: false,
            message: 'This franchise already has an active or pending owner assignment.'
          });
          return;
        }
        preAssignTeam = team;
      }

      const resultOwner = await prisma.$transaction(async (tx) => {
        const owner = existing
          ? existing
          : await tx.user.create({
              data: {
                email,
                fullName: data.fullName!.trim(),
                phone: data.phone || null,
                passwordHash: await bcrypt.hash(data.temporaryPassword!, 10),
                role: UserRole.TEAM_OWNER,
                isVerified: true,
                isActive: true,
                mustChangePassword: true,
                authorizedTournamentId: data.tournamentId
              },
              select: {
                id: true,
                email: true,
                fullName: true,
                role: true,
                isActive: true,
                mustChangePassword: true,
                authorizedTournamentId: true,
                createdAt: true
              }
            });

        if (preAssignTeam) {
          await tx.teamMembership.upsert({
            where: { teamId_userId: { teamId: preAssignTeam.id, userId: owner.id } },
            update: {
              status: 'APPROVED',
              role: 'PRIMARY_OWNER',
              canBid: true,
              canManageSquad: true,
              reviewedAt: new Date(),
              reviewedById: req.user!.id
            },
            create: {
              teamId: preAssignTeam.id,
              userId: owner.id,
              role: 'PRIMARY_OWNER',
              status: 'APPROVED',
              canBid: true,
              canManageSquad: true,
              reviewedAt: new Date(),
              reviewedById: req.user!.id
            }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: data.tournamentId,
            actorId: req.user!.id,
            action: existing ? 'EXISTING_OWNER_ASSIGNED' : 'OWNER_ACCOUNT_CREATED',
            details: {
              ownerUserId: owner.id,
              ownerEmail: owner.email,
              teamId: preAssignTeam?.id || null
            }
          }
        });

        return {
          id: owner.id,
          email: owner.email,
          fullName: owner.fullName,
          role: owner.role,
          isActive: owner.isActive,
          mustChangePassword: owner.mustChangePassword,
          authorizedTournamentId: owner.authorizedTournamentId,
          createdAt: owner.createdAt,
          reusedExistingAccount: Boolean(existing)
        };
      });

      res.status(201).json({
        success: true,
        message: existing
          ? 'Existing owner account assigned to franchise cleanly (no duplicate account created).'
          : 'Franchise owner account created. Provide the email and temporary password directly to the owner.',
        data: resultOwner
      });
    } catch (err) {
      next(err);
    }
  }

  static async hostUpdateOwner(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { userId } = req.params;
      const data = updateOwnerStatusSchema.parse(req.body);

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          role: true,
          authorizedTournamentId: true,
          teamMemberships: { select: { team: { select: { tournamentId: true } } }, take: 1 }
        }
      });

      if (!targetUser || targetUser.role !== UserRole.TEAM_OWNER) {
        res.status(404).json({ success: false, message: 'Franchise owner account not found.' });
        return;
      }

      const ownerTournamentId =
        targetUser.authorizedTournamentId || targetUser.teamMemberships[0]?.team?.tournamentId;
      if (ownerTournamentId) {
        const access = await requireHostTournamentAccess(req, res, ownerTournamentId, 'canManageOwners');
        if (!access) return;
      }

      const updateData: any = {};
      if (data.isActive !== undefined) updateData.isActive = data.isActive;
      if (data.authorizedTournamentId) updateData.authorizedTournamentId = data.authorizedTournamentId;
      if (data.resetTemporaryPassword) {
        updateData.passwordHash = await bcrypt.hash(data.resetTemporaryPassword, 10);
        updateData.mustChangePassword = true;
      }

      const updated = await prisma.user.update({
        where: { id: userId },
        data: updateData,
        select: {
          id: true,
          email: true,
          fullName: true,
          isActive: true,
          mustChangePassword: true,
          authorizedTournamentId: true
        }
      });

      res.json({
        success: true,
        message: 'Owner account updated.',
        data: updated
      });
    } catch (err) {
      next(err);
    }
  }

  static async hostToggleMultiOwner(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { teamId } = req.params;
      const { allowMultipleOwners } = z
        .object({ allowMultipleOwners: z.boolean() })
        .parse(req.body);

      const existingTeam = await prisma.team.findUnique({
        where: { id: teamId },
        select: { tournamentId: true }
      });
      if (!existingTeam) {
        res.status(404).json({ success: false, message: 'Franchise not found.' });
        return;
      }
      const access = await requireHostTournamentAccess(req, res, existingTeam.tournamentId, 'canManageOwners');
      if (!access) return;

      const updated = await prisma.team.update({
        where: { id: teamId },
        data: { allowMultipleOwners },
        select: { id: true, name: true, abbreviation: true, allowMultipleOwners: true }
      });

      res.json({
        success: true,
        message: `Multi-owner setting ${allowMultipleOwners ? 'enabled' : 'disabled'} for ${updated.name}.`,
        data: updated
      });
    } catch (err) {
      next(err);
    }
  }

  static async hostReviewMembership(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { membershipId } = req.params;
      const { action } = reviewMembershipSchema.parse(req.body);

      const membership = await prisma.teamMembership.findUnique({
        where: { id: membershipId },
        include: {
          user: { select: { id: true, isActive: true, fullName: true } },
          team: {
            select: {
              id: true,
              name: true,
              tournamentId: true,
              allowMultipleOwners: true,
              memberships: {
                where: { status: 'APPROVED' },
                select: { id: true, userId: true }
              }
            }
          }
        }
      });

      if (!membership) {
        res.status(404).json({ success: false, message: 'Franchise selection request not found.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, membership.team.tournamentId, 'canManageOwners');
      if (!access) return;

      if (action === 'APPROVE') {
        if (!membership.user.isActive) {
          res.status(400).json({
            success: false,
            message: 'Cannot approve a disabled owner account. Enable the account first.'
          });
          return;
        }

        const otherApproved = membership.team.memberships.filter(
          (m) => m.userId !== membership.userId
        );
        if (!membership.team.allowMultipleOwners && otherApproved.length > 0) {
          res.status(409).json({
            success: false,
            message: `${membership.team.name} already has an approved owner. Enable Multi-Owner mode or revoke the existing owner first.`
          });
          return;
        }
      }

      const nextStatus =
        action === 'APPROVE'
          ? 'APPROVED'
          : action === 'REJECT'
          ? 'REJECTED'
          : 'REVOKED';

      const updated = await prisma.teamMembership.update({
        where: { id: membershipId },
        data: {
          status: nextStatus,
          reviewedAt: new Date(),
          reviewedById: req.user!.id
        }
      });

      res.json({
        success: true,
        message: `Franchise assignment marked as ${nextStatus}.`,
        data: updated
      });
    } catch (err) {
      next(err);
    }
  }

  static async hostReassignMembership(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = reassignMembershipSchema.parse(req.body);

      const [owner, team] = await Promise.all([
        prisma.user.findUnique({
          where: { id: data.userId },
          select: {
            id: true,
            role: true,
            isActive: true,
            authorizedTournamentId: true,
            teamMemberships: {
              where: { status: { in: ['APPROVED', 'PENDING_APPROVAL'] } },
              select: {
                id: true,
                team: { select: { tournamentId: true } }
              }
            }
          }
        }),
        prisma.team.findUnique({
          where: { id: data.teamId },
          select: {
            id: true,
            name: true,
            tournamentId: true,
            tournament: { select: { parentTournamentId: true } },
            allowMultipleOwners: true,
            memberships: {
              where: { status: 'APPROVED' },
              select: { id: true, userId: true }
            }
          }
        })
      ]);

      if (!owner || owner.role !== UserRole.TEAM_OWNER) {
        res.status(404).json({ success: false, message: 'Franchise owner account not found.' });
        return;
      }
      if (!team) {
        res.status(404).json({ success: false, message: 'Target franchise not found.' });
        return;
      }

      if (
        owner.authorizedTournamentId &&
        owner.authorizedTournamentId !== team.tournamentId &&
        owner.authorizedTournamentId !== team.tournament?.parentTournamentId
      ) {
        res.status(400).json({
          success: false,
          message: 'Owner account belongs to another tournament category. Assign a franchise from the owner\'s category or provision a separate category owner.'
        });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, team.tournamentId, 'canManageOwners');
      if (!access) return;

      const otherApproved = team.memberships.filter((m) => m.userId !== owner.id);
      if (!team.allowMultipleOwners && otherApproved.length > 0 && !data.replaceExistingTeamOwner) {
        res.status(409).json({
          success: false,
          message: `${team.name} already has an approved owner. Enable Multi-Owner or choose Replace Existing Owner.`
        });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        if (data.revokeExistingForUser) {
          await tx.teamMembership.updateMany({
            where: {
              userId: owner.id,
              team: { tournamentId: team.tournamentId },
              teamId: { not: team.id },
              status: { in: ['APPROVED', 'PENDING_APPROVAL'] }
            },
            data: {
              status: 'REVOKED',
              reviewedAt: new Date(),
              reviewedById: req.user!.id
            }
          });
        }

        if (data.replaceExistingTeamOwner && !team.allowMultipleOwners) {
          await tx.teamMembership.updateMany({
            where: {
              teamId: team.id,
              userId: { not: owner.id },
              status: { in: ['APPROVED', 'PENDING_APPROVAL'] }
            },
            data: {
              status: 'REVOKED',
              reviewedAt: new Date(),
              reviewedById: req.user!.id
            }
          });
        }

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId: team.tournamentId,
            actorId: req.user!.id,
            action: 'OWNER_ASSIGNED_TO_FRANCHISE',
            details: { ownerId: owner.id, teamId: team.id, teamName: team.name }
          }
        });

        return tx.teamMembership.upsert({
          where: {
            teamId_userId: {
              teamId: team.id,
              userId: owner.id
            }
          },
          update: {
            status: 'APPROVED',
            role: 'PRIMARY_OWNER',
            canBid: true,
            canManageSquad: true,
            reviewedAt: new Date(),
            reviewedById: req.user!.id
          },
          create: {
            teamId: team.id,
            userId: owner.id,
            role: 'PRIMARY_OWNER',
            status: 'APPROVED',
            canBid: true,
            canManageSquad: true,
            reviewedAt: new Date(),
            reviewedById: req.user!.id
          }
        });
      });

      res.json({
        success: true,
        message: `Owner assigned to ${team.name}.`,
        data: result
      });
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // OWNER ONBOARDING ENDPOINTS (Franchise Selection + Status)
  // =========================================================================

  static async ownerGetStatus(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          authorizedTournamentId: true,
          teamMemberships: {
            select: {
              id: true,
              teamId: true,
              role: true,
              status: true,
              canBid: true,
              reviewedAt: true,
              team: {
                select: {
                  id: true,
                  name: true,
                  abbreviation: true,
                  logoUrl: true,
                  color: true,
                  tournamentId: true,
                  tournament: {
                    select: {
                      id: true,
                      name: true,
                      auctions: { select: { id: true, name: true, status: true }, take: 1 }
                    }
                  }
                }
              }
            },
            orderBy: { createdAt: 'desc' }
          }
        }
      });

      if (!user || !user.isActive) {
        res.status(403).json({ success: false, message: 'Account is disabled or unavailable.' });
        return;
      }

      const tournamentId =
        user.authorizedTournamentId || user.teamMemberships[0]?.team?.tournamentId || null;

      let tournament: any = null;
      let franchises: any[] = [];

      if (tournamentId) {
        tournament = await prisma.tournament.findUnique({
          where: { id: tournamentId },
          select: {
            id: true,
            name: true,
            season: true,
            status: true,
            auctions: { select: { id: true, name: true, status: true }, take: 1 }
          }
        });

        const teams = await prisma.team.findMany({
          where: { tournamentId },
          select: {
            id: true,
            name: true,
            abbreviation: true,
            ownerName: true,
            logoUrl: true,
            logoStatus: true,
            color: true,
            initialPurse: true,
            allowMultipleOwners: true,
            memberships: {
              where: { status: { in: ['APPROVED', 'PENDING_APPROVAL'] } },
              select: { userId: true, status: true }
            }
          },
          orderBy: { name: 'asc' }
        });

        franchises = teams.map((t) => {
          const myMembership = t.memberships.find((m) => m.userId === user.id);
          const otherActiveClaims = t.memberships.filter((m) => m.userId !== user.id);

          let availability:
            | 'YOUR_APPROVED'
            | 'YOUR_PENDING'
            | 'AVAILABLE'
            | 'MULTI_OWNER_AVAILABLE'
            | 'CLAIMED' = 'AVAILABLE';

          if (myMembership?.status === 'APPROVED') {
            availability = 'YOUR_APPROVED';
          } else if (myMembership?.status === 'PENDING_APPROVAL') {
            availability = 'YOUR_PENDING';
          } else if (otherActiveClaims.length > 0) {
            availability = t.allowMultipleOwners ? 'MULTI_OWNER_AVAILABLE' : 'CLAIMED';
          }

          return {
            id: t.id,
            name: t.name,
            abbreviation: t.abbreviation,
            logoUrl: t.logoUrl,
            color: t.color,
            initialPurse: Number(t.initialPurse),
            allowMultipleOwners: t.allowMultipleOwners,
            availability
          };
        });
      }

      const memberships = user.teamMemberships.map((m) => ({
        membershipId: m.id,
        teamId: m.teamId,
        teamName: m.team.name,
        abbreviation: m.team.abbreviation,
        logoUrl: m.team.logoUrl,
        color: m.team.color,
        status: m.status,
        role: m.role,
        canBid: m.canBid,
        tournamentId: m.team.tournamentId,
        tournamentName: m.team.tournament?.name,
        auctionId: m.team.tournament?.auctions?.[0]?.id || null
      }));

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            isActive: user.isActive,
            mustChangePassword: user.mustChangePassword,
            authorizedTournamentId: tournamentId
          },
          tournament,
          memberships,
          approvedTeams: memberships.filter((m) => m.status === 'APPROVED'),
          franchises
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async ownerSelectFranchise(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { teamId } = selectFranchiseSchema.parse(req.body);

      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          authorizedTournamentId: true,
          teamMemberships: {
            where: { status: { in: ['APPROVED', 'PENDING_APPROVAL'] } },
            select: { id: true, teamId: true, status: true, team: { select: { tournamentId: true } } }
          }
        }
      });

      if (!user || !user.isActive || user.role !== UserRole.TEAM_OWNER) {
        res.status(403).json({
          success: false,
          message: 'Your franchise owner account is inactive or unauthorized.'
        });
        return;
      }

      if (user.mustChangePassword) {
        res.status(403).json({
          success: false,
          message: 'Please change your temporary password before selecting a franchise.'
        });
        return;
      }

      if (!user.authorizedTournamentId) {
        res.status(403).json({
          success: false,
          message: 'No tournament access assigned to your account. Contact the tournament host.'
        });
        return;
      }

      const tournament = await prisma.tournament.findUnique({
        where: { id: user.authorizedTournamentId },
        select: { id: true }
      });

      if (!tournament) {
        res.status(404).json({ success: false, message: 'Authorized tournament no longer exists.' });
        return;
      }

      const team = await prisma.team.findUnique({
        where: { id: teamId },
        select: {
          id: true,
          name: true,
          tournamentId: true,
          allowMultipleOwners: true,
          memberships: {
            where: { status: { in: ['APPROVED', 'PENDING_APPROVAL'] } },
            select: { userId: true, status: true }
          }
        }
      });

      if (!team || team.tournamentId !== user.authorizedTournamentId) {
        res.status(403).json({
          success: false,
          message: 'Selected franchise does not belong to your authorized tournament.'
        });
        return;
      }

      const existingSameTournament = user.teamMemberships.filter(
        (m) => m.team.tournamentId === user.authorizedTournamentId
      );
      if (existingSameTournament.length > 0) {
        res.status(409).json({
          success: false,
          message: 'You already have an approved or pending franchise selection for this tournament.'
        });
        return;
      }

      const otherActiveClaims = team.memberships.filter((m) => m.userId !== user.id);
      if (!team.allowMultipleOwners && otherActiveClaims.length > 0) {
        res.status(409).json({
          success: false,
          message: `${team.name} is already claimed or awaiting approval by another owner.`
        });
        return;
      }

      const membership = await prisma.teamMembership.upsert({
        where: {
          teamId_userId: {
            teamId: team.id,
            userId: user.id
          }
        },
        update: {
          status: 'PENDING_APPROVAL',
          role: 'PRIMARY_OWNER',
          reviewedAt: null,
          reviewedById: null
        },
        create: {
          teamId: team.id,
          userId: user.id,
          role: 'PRIMARY_OWNER',
          status: 'PENDING_APPROVAL',
          canBid: true,
          canManageSquad: true
        }
      });

      res.status(201).json({
        success: true,
        message: `Selection submitted for ${team.name}. Awaiting host approval.`,
        data: membership
      });
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // PRIVATE FRANCHISE COMMAND CENTER (Authoritative Team Isolation + Shortlist)
  // =========================================================================

  static async getCommandCenterData(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { teamId } = req.params;
      const hasAccess = await verifyTeamAccess(req.user!.id, teamId, req.user!.role);

      if (!hasAccess) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. You do not have approved ownership access to this franchise.'
        });
        return;
      }

      const [team, shortlists] = await Promise.all([
        prisma.team.findUnique({
          where: { id: teamId },
          select: {
            id: true,
            name: true,
            abbreviation: true,
            ownerName: true,
            logoUrl: true,
            logoStatus: true,
            color: true,
            initialPurse: true,
            remainingPurse: true,
            minSquadSize: true,
            maxSquadSize: true,
            tournamentId: true,
            tournament: {
              select: {
                id: true,
                currency: true,
                settings: {
                  select: {
                    minSquadLimit: true,
                    maxSquadLimit: true,
                    minBasePrice: true,
                    basePriceRulesJson: true
                  }
                },
                auctions: {
                  orderBy: { createdAt: 'asc' },
                  take: 1,
                  select: {
                    id: true,
                    status: true,
                    isPaused: true,
                    rules: {
                      select: {
                        minSquadLimit: true,
                        maxSquadLimit: true,
                        minBasePrice: true
                      }
                    }
                  }
                }
              }
            },
            purchases: {
              where: { isReversed: false },
              include: { player: { select: { id: true, fullName: true, role: true, playerCategory: true, photoUrl: true } } },
              orderBy: { soldAt: 'desc' }
            },
            retainedPlayers: {
              include: { player: { select: { id: true, playerNumber: true, fullName: true, displayName: true, role: true, playerCategory: true, basePrice: true, photoUrl: true, city: true } } },
              orderBy: { retainedAt: 'asc' }
            }
          }
        }),
        prisma.auctionShortlist.findMany({
          where: { teamId },
          include: {
            player: {
              select: { id: true, fullName: true, role: true, playerCategory: true, basePrice: true, photoUrl: true }
            }
          },
          orderBy: { createdAt: 'desc' }
        })
      ]);

      if (!team) {
        res.status(404).json({ success: false, message: 'Franchise not found.' });
        return;
      }

      const primaryAuction = team.tournament?.auctions?.[0];
      const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
        tournamentId: team.tournamentId,
        auctionRuleMinBasePrice: primaryAuction?.rules?.minBasePrice,
        tournamentMinBasePrice: team.tournament?.settings?.minBasePrice,
        basePriceRulesJson: team.tournament?.settings?.basePriceRulesJson
      });

      const purse = computeTeamPurseSummary({
        team,
        auctionStatus: primaryAuction?.status,
        isPaused: primaryAuction?.isPaused,
        auctionMinSquadLimit: primaryAuction?.rules?.minSquadLimit,
        auctionMaxSquadLimit: primaryAuction?.rules?.maxSquadLimit,
        tournamentMinSquadLimit: team.tournament?.settings?.minSquadLimit,
        tournamentMaxSquadLimit: team.tournament?.settings?.maxSquadLimit,
        minBasePrice
      });

      res.json({
        success: true,
        data: {
          team: {
            id: team.id,
            name: team.name,
            abbreviation: team.abbreviation,
            ownerName: team.ownerName ?? null,
            logoUrl: team.logoUrl,
            color: team.color,
            tournamentId: team.tournamentId,
            initialPurse: purse.totalKitty,
            remainingPurse: purse.availableBalance,
            spentPurse: purse.amountSpent,
            totalKitty: purse.totalKitty,
            amountSpent: purse.amountSpent,
            onHold: purse.onHold,
            maximumBid: purse.maximumBid,
            availableBalance: purse.availableBalance,
            playersPurchased: purse.playersPurchased,
            squadCount: purse.playersPurchased,
            maxSquadSize: purse.maxSquadSize,
            maxSquadLimit: purse.maxSquadSize,
            minSquadSize: purse.minSquadSize,
            minSquadLimit: purse.minSquadSize,
            remainingSlots: purse.remainingSlots,
            minBasePrice: purse.minBasePrice,
            utilizationPercent: purse.utilizationPercent,
            isSquadFull: purse.isSquadFull,
            canBid: purse.canBid,
            retainedCount: purse.retainedCount ?? 0,
            retainedSpent: purse.retainedSpent ?? 0,
            auctionCount: purse.auctionCount ?? 0,
            auctionSpent: purse.auctionSpent ?? 0,
            retainedPlayers: (team.retainedPlayers || []).map((r) =>
              formatRetainedPlayerDto(r, team.id, team.tournamentId)
            ),
            purchases: team.purchases.map((p) => ({
              ...p,
              purchasePrice: Number(p.purchasePrice)
            }))
          },
          shortlists: shortlists.map((s) => ({
            ...s,
            player: {
              ...s.player,
              basePrice: Number(s.player.basePrice)
            }
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async upsertShortlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { teamId } = req.params;
      const hasAccess = await verifyTeamAccess(req.user!.id, teamId, req.user!.role);

      if (!hasAccess) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. You cannot modify another franchise’s private strategy.'
        });
        return;
      }

      const data = shortlistSchema.parse(req.body);

      const entry = await prisma.auctionShortlist.upsert({
        where: {
          teamId_playerId: {
            teamId,
            playerId: data.playerId
          }
        },
        update: {
          notes: data.notes ?? '',
          userId: req.user!.id
        },
        create: {
          teamId,
          userId: req.user!.id,
          playerId: data.playerId,
          notes: data.notes ?? ''
        }
      });

      res.json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }

  static async removeShortlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { teamId, playerId } = req.params;
      const hasAccess = await verifyTeamAccess(req.user!.id, teamId, req.user!.role);

      if (!hasAccess) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. You cannot modify another franchise’s private strategy.'
        });
        return;
      }

      await prisma.auctionShortlist.deleteMany({
        where: { teamId, playerId }
      });

      res.json({ success: true, message: 'Removed from private franchise target list.' });
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // SHARED LEAGUE INTELLIGENCE (Authorized Tournament Owners + Host)
  // Strictly sanitized: NO private watchlists, AI notes, emails, or phones
  // =========================================================================

  static async getLeagueIntelligence(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { auctionId } = req.params;

      const auction = await prisma.auction.findUnique({
        where: { id: auctionId },
        select: {
          id: true,
          name: true,
          status: true,
          isPaused: true,
          mode: true,
          version: true,
          tournamentId: true,
          tournament: {
            select: {
              id: true,
              name: true,
              season: true,
              status: true,
              settings: {
                select: {
                  minSquadLimit: true,
                  maxSquadLimit: true,
                  minBasePrice: true,
                  basePriceRulesJson: true
                }
              }
            }
          },
          rules: { select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true } }
        }
      });

      if (!auction) {
        res.status(404).json({ success: false, message: 'Auction not found.' });
        return;
      }

      const isHostRole =
        req.user!.role === UserRole.SUPER_ADMIN ||
        req.user!.role === UserRole.ORG_ADMIN ||
        req.user!.role === UserRole.TOURNAMENT_ADMIN ||
        req.user!.role === UserRole.AUCTIONEER ||
        req.user!.role === UserRole.ASSISTANT_AUCTIONEER;

      if (!isHostRole) {
        const approvedMembership = await prisma.teamMembership.findFirst({
          where: {
            userId: req.user!.id,
            status: 'APPROVED',
            team: { tournamentId: auction.tournamentId }
          },
          select: { id: true }
        });

        if (!approvedMembership) {
          res.status(403).json({
            success: false,
            message: 'Forbidden. You must be an approved franchise owner in this tournament.'
          });
          return;
        }
      }

      const maxSquadLimit = auction.rules?.maxSquadLimit ?? auction.tournament.settings?.maxSquadLimit ?? 15;
      const minSquadLimit = auction.rules?.minSquadLimit ?? auction.tournament.settings?.minSquadLimit ?? 5;

      const [teamsRaw, lotsRaw, playersRaw, purchasesRaw, reversalLogs] = await Promise.all([
        prisma.team.findMany({
          where: { tournamentId: auction.tournamentId },
          select: {
            id: true,
            name: true,
            abbreviation: true,
            ownerName: true,
            logoUrl: true,
            logoStatus: true,
            color: true,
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
                playerId: true,
                acquisitionType: true,
                purchasePrice: true,
                soldAt: true,
                lot: { select: { sequenceOrder: true } },
                player: {
                  select: {
                    id: true,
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
        }),
        prisma.auctionLot.findMany({
          where: { auctionId },
          orderBy: { sequenceOrder: 'asc' },
          select: {
            id: true,
            sequenceOrder: true,
            basePrice: true,
            currentBid: true,
            status: true,
            soldAt: true,
            updatedAt: true,
            playerId: true,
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
            },
            purchases: {
              where: { isReversed: false },
              take: 1,
              select: {
                id: true,
                purchasePrice: true,
                soldAt: true,
                isReversed: true,
                team: {
                  select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true }
                }
              }
            }
          }
        }),
        prisma.player.findMany({
          where: { tournamentId: auction.tournamentId, isActive: true },
            select: {
              id: true,
              playerNumber: true,
              fullName: true,
              displayName: true,
              photoUrl: true,
              role: true,
              playerCategory: true,
              basePrice: true,
              city: true,
              allocationStatus: true,
              retainedPlayer: {
                select: {
                  id: true,
                  teamId: true,
                  retentionPrice: true,
                  team: { select: { id: true, name: true, abbreviation: true, color: true } }
                }
              },
              purchases: {
                where: { isReversed: false },
                select: {
                  id: true,
                  acquisitionType: true,
                  purchasePrice: true,
                  team: { select: { id: true, name: true, abbreviation: true, color: true } }
                }
              }
            },
            orderBy: { fullName: 'asc' }
          }),
          prisma.purchase.findMany({
            where: {
              isReversed: false,
              OR: [
                { lot: { auctionId } },
                { acquisitionType: 'MARQUEE_DRAFT', team: { tournamentId: auction.tournamentId } }
              ]
            },
            orderBy: { soldAt: 'desc' },
            select: {
              id: true,
              lotId: true,
              acquisitionType: true,
              purchasePrice: true,
              soldAt: true,
            lot: { select: { sequenceOrder: true } },
            player: {
              select: {
                id: true,
                fullName: true,
                photoUrl: true,
                role: true,
                playerCategory: true
              }
            },
            team: {
              select: { id: true, name: true, abbreviation: true, color: true, logoUrl: true }
            }
          }
        }),
        prisma.auctionAuditLog.findMany({
          where: { auctionId, action: 'REVERSE_ACTION' },
          orderBy: { createdAt: 'desc' },
          take: 15,
          select: { id: true, details: true, createdAt: true }
        })
      ]);

      const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
        tournamentId: auction.tournamentId,
        auctionRuleMinBasePrice: auction.rules?.minBasePrice,
        tournamentMinBasePrice: auction.tournament.settings?.minBasePrice,
        basePriceRulesJson: auction.tournament.settings?.basePriceRulesJson,
        candidateLotBasePrices: lotsRaw.map((l) => l.basePrice)
      });

      // Authoritative franchise financials & public squad compositions
      const teams = teamsRaw.map((t) => {
        const purse = computeTeamPurseSummary({
          team: t,
          auctionStatus: auction.status,
          isPaused: auction.isPaused,
          auctionMinSquadLimit: auction.rules?.minSquadLimit,
          auctionMaxSquadLimit: auction.rules?.maxSquadLimit,
          tournamentMinSquadLimit: auction.tournament.settings?.minSquadLimit,
          tournamentMaxSquadLimit: auction.tournament.settings?.maxSquadLimit,
          minBasePrice
        });

        const purchases = t.purchases.map((p) => ({
          id: p.id,
          lotId: p.lotId,
          lotNumber: p.lot?.sequenceOrder || null,
          acquisitionType: p.acquisitionType || 'AUCTION',
          purchasePrice: Number(p.purchasePrice),
          soldAt: p.soldAt.toISOString(),
          player: {
            ...p.player,
            basePrice: Number(p.player.basePrice)
          }
        }));

        const retainedPlayers = (t.retainedPlayers || []).map((r) =>
          formatRetainedPlayerDto(r, t.id, auction.tournamentId)
        );

        const squadComposition = {
          batsmen:
            purchases.filter((p) => p.player.role === 'BATSMAN').length +
            retainedPlayers.filter((r) => r.player.role === 'BATSMAN').length,
          bowlers:
            purchases.filter((p) => p.player.role === 'BOWLER').length +
            retainedPlayers.filter((r) => r.player.role === 'BOWLER').length,
          allRounders:
            purchases.filter((p) => p.player.role === 'ALL_ROUNDER').length +
            retainedPlayers.filter((r) => r.player.role === 'ALL_ROUNDER').length,
          wicketKeepers:
            purchases.filter((p) => p.player.role === 'WICKET_KEEPER').length +
            retainedPlayers.filter((r) => r.player.role === 'WICKET_KEEPER').length
        };

        return {
          id: t.id,
          name: t.name,
          abbreviation: t.abbreviation,
          ownerName: t.ownerName ?? null,
          logoUrl: t.logoUrl,
          color: t.color,
          initialPurse: purse.totalKitty,
          remainingPurse: purse.availableBalance,
          spentPurse: purse.amountSpent,
          spendingPercent: purse.utilizationPercent,
          totalKitty: purse.totalKitty,
          amountSpent: purse.amountSpent,
          onHold: purse.onHold,
          maximumBid: purse.maximumBid,
          availableBalance: purse.availableBalance,
          minBasePrice: purse.minBasePrice,
          utilizationPercent: purse.utilizationPercent,
          isSquadFull: purse.isSquadFull,
          canBid: purse.canBid,
          squadCount: purse.playersPurchased,
          maxSquadLimit: purse.maxSquadSize,
          minSquadLimit: purse.minSquadSize,
          remainingSlots: purse.remainingSlots,
          retainedCount: purse.retainedCount ?? 0,
          retainedSpent: purse.retainedSpent ?? 0,
          auctionCount: purse.auctionCount ?? 0,
          auctionSpent: purse.auctionSpent ?? 0,
          squadComposition,
          retainedPlayers,
          purchases
        };
      });

      // Build complete auction + tournament player pool in configured lot order
      const lotByPlayerId = new Map<string, (typeof lotsRaw)[number]>();
      for (const lot of lotsRaw) {
        if (!lotByPlayerId.has(lot.playerId)) {
          lotByPlayerId.set(lot.playerId, lot);
        }
      }

      const activePurchaseByPlayerId = new Map<string, (typeof purchasesRaw)[number]>();
      for (const pur of purchasesRaw) {
        if (!activePurchaseByPlayerId.has(pur.player.id)) {
          activePurchaseByPlayerId.set(pur.player.id, pur);
        }
      }

      const retainedByPlayerId = new Map<string, any>();
      for (const p of playersRaw) {
        if (p.retainedPlayer) retainedByPlayerId.set(p.id, p.retainedPlayer);
      }

      const poolFromLots = lotsRaw.map((lot) => {
        const lotPurchase = lot.purchases?.[0] || null;
        const playerPurchase = activePurchaseByPlayerId.get(lot.player.id) || null;
        const retained = retainedByPlayerId.get(lot.player.id) || null;
        const activePurchase = lotPurchase || playerPurchase;
        const isMarquee = playerPurchase?.acquisitionType === 'MARQUEE_DRAFT';
        let auctionStatus: 'ACTIVE' | 'SOLD' | 'UNSOLD' | 'AVAILABLE' | 'REMOVED' | 'RETAINED' = 'AVAILABLE';
        if (retained) {
          auctionStatus = 'RETAINED';
        } else if (activePurchase || lot.status === 'SOLD') {
          auctionStatus = isMarquee ? 'REMOVED' : 'SOLD';
        } else if (lot.status === 'ACTIVE') {
          auctionStatus = 'ACTIVE';
        } else if (lot.status === 'UNSOLD') {
          auctionStatus = 'UNSOLD';
        } else if (lot.status === 'WITHDRAWN' || lot.status === 'SKIPPED') {
          auctionStatus = 'REMOVED';
        }

        return {
          playerId: lot.player.id,
          playerNumber: lot.player.playerNumber,
          lotId: lot.id,
          lotNumber: lot.sequenceOrder,
          fullName: lot.player.fullName,
          displayName: lot.player.displayName,
          photoUrl: lot.player.photoUrl,
          role: lot.player.role,
          playerCategory: lot.player.playerCategory,
          basePrice: Number(lot.basePrice),
          currentBid: Number(lot.currentBid),
          city: lot.player.city,
          auctionStatus,
          acquisitionType: retained ? 'RETENTION' : isMarquee ? 'MARQUEE_DRAFT' : 'AUCTION',
          soldPrice: retained
            ? Number(retained.retentionPrice)
            : activePurchase
              ? Number(activePurchase.purchasePrice)
              : null,
          winningTeam: retained ? retained.team : lotPurchase ? lotPurchase.team : playerPurchase ? playerPurchase.team : null
        };
      });

      // Include any tournament players not yet added as auction lots
      let nextExtraOrder = lotsRaw.length + 1;
      const unlottedPlayers = playersRaw
        .filter((p) => !lotByPlayerId.has(p.id))
        .map((p) => {
          const activePurchase = p.purchases[0] || null;
          const retained = p.retainedPlayer || null;
          const isMarquee =
            p.allocationStatus === 'MARQUEE_ALLOCATED' ||
            activePurchase?.acquisitionType === 'MARQUEE_DRAFT';
          return {
            playerId: p.id,
            playerNumber: p.playerNumber,
            lotId: null,
            lotNumber: nextExtraOrder++,
            fullName: p.fullName,
            displayName: p.displayName,
            photoUrl: p.photoUrl,
            role: p.role,
            playerCategory: p.playerCategory,
            basePrice: Number(p.basePrice),
            currentBid: 0,
            city: p.city,
            auctionStatus: retained
              ? ('RETAINED' as const)
              : isMarquee
                ? ('REMOVED' as const)
                : activePurchase
                  ? ('SOLD' as const)
                  : ('AVAILABLE' as const),
            acquisitionType: retained ? 'RETENTION' : isMarquee ? 'MARQUEE_DRAFT' : 'AUCTION',
            soldPrice: retained
              ? Number(retained.retentionPrice)
              : activePurchase
                ? Number(activePurchase.purchasePrice)
                : null,
            winningTeam: retained ? retained.team : activePurchase ? activePurchase.team : null
          };
        });

      const completePlayerPool = [...poolFromLots, ...unlottedPlayers];

      // Shared authoritative auction activity (deduplicated by deterministic event ID)
      const soldActivity = purchasesRaw.map((p) => ({
        id: `sold_${p.id}`,
        type: p.acquisitionType === 'MARQUEE_DRAFT' ? ('MARQUEE_ALLOCATED' as const) : ('SOLD' as const),
        acquisitionType: p.acquisitionType || 'AUCTION',
        lotId: p.lotId,
        lotNumber: p.lot?.sequenceOrder || null,
        playerId: p.player.id,
        playerName: p.player.fullName,
        playerPhoto: p.player.photoUrl,
        playerRole: p.player.role,
        playerCategory: p.player.playerCategory,
        teamId: p.team.id,
        teamName: p.team.name,
        teamAbbr: p.team.abbreviation,
        teamColor: p.team.color,
        teamLogo: p.team.logoUrl,
        amount: Number(p.purchasePrice),
        timestamp: p.soldAt.toISOString()
      }));

      const unsoldActivity = lotsRaw
        .filter((l) => l.status === 'UNSOLD')
        .map((l) => ({
          id: `unsold_${l.id}`,
          type: 'UNSOLD' as const,
          lotId: l.id,
          lotNumber: l.sequenceOrder,
          playerId: l.player.id,
          playerName: l.player.fullName,
          playerPhoto: l.player.photoUrl,
          playerRole: l.player.role,
          playerCategory: l.player.playerCategory,
          teamId: null,
          teamName: null,
          teamAbbr: null,
          teamColor: null,
          teamLogo: null,
          amount: Number(l.basePrice),
          timestamp: (l.soldAt || l.updatedAt).toISOString()
        }));

      const reversalActivity = reversalLogs.map((log) => {
        const details: any = log.details || {};
        const lotMatch = details.lotId
          ? lotsRaw.find((l) => l.id === details.lotId)
          : undefined;
        return {
          id: `rev_${log.id}`,
          type: 'REVERSED' as const,
          lotId: details.lotId || null,
          lotNumber: lotMatch?.sequenceOrder || null,
          playerId: lotMatch?.player.id || null,
          playerName: lotMatch?.player.fullName || 'Auction Lot Action',
          playerPhoto: lotMatch?.player.photoUrl || null,
          playerRole: lotMatch?.player.role || null,
          playerCategory: lotMatch?.player.playerCategory || null,
          teamId: null,
          teamName: details.reason || 'Host correction',
          teamAbbr: 'UNDO',
          teamColor: '#F59E0B',
          teamLogo: null,
          amount: null,
          timestamp: log.createdAt.toISOString()
        };
      });

      const leagueActivity = [...soldActivity, ...unsoldActivity, ...reversalActivity].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

      const progress = {
        totalPool: completePlayerPool.filter((p) => p.auctionStatus !== 'REMOVED').length,
        soldCount: completePlayerPool.filter((p) => p.auctionStatus === 'SOLD').length,
        unsoldCount: completePlayerPool.filter((p) => p.auctionStatus === 'UNSOLD').length,
        availableCount: completePlayerPool.filter((p) => p.auctionStatus === 'AVAILABLE').length,
        activeCount: completePlayerPool.filter((p) => p.auctionStatus === 'ACTIVE').length
      };

      res.json({
        success: true,
        data: {
          auction: {
            id: auction.id,
            name: auction.name,
            status: auction.status,
            isPaused: auction.isPaused,
            mode: auction.mode,
            version: auction.version,
            tournamentId: auction.tournamentId,
            tournamentName: auction.tournament.name,
            minSquadLimit,
            maxSquadLimit,
            minBasePrice
          },
          teams,
          completePlayerPool,
          leagueActivity,
          progress
        }
      });
    } catch (err) {
      next(err);
    }
  }
}
