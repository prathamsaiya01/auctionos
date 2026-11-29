import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest, verifyTeamAccess } from '../../middleware/auth';
import { UserRole } from '@auctionos/shared';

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

      const [tournament, teams, owners] = await Promise.all([
        prisma.tournament.findUnique({
          where: { id: tournamentId },
          select: { id: true, name: true, season: true, status: true }
        }),
        prisma.team.findMany({
          where: { tournamentId },
          select: {
            id: true,
            name: true,
            abbreviation: true,
            logoUrl: true,
            color: true,
            initialPurse: true,
            remainingPurse: true,
            allowMultipleOwners: true,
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
              { authorizedTournamentId: tournamentId },
              { teamMemberships: { some: { team: { tournamentId } } } }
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
              where: { team: { tournamentId } },
              select: {
                id: true,
                teamId: true,
                role: true,
                status: true,
                canBid: true,
                reviewedAt: true,
                createdAt: true,
                team: {
                  select: { id: true, name: true, abbreviation: true, color: true }
                }
              },
              orderBy: { createdAt: 'desc' }
            }
          },
          orderBy: { createdAt: 'desc' }
        })
      ]);

      if (!tournament) {
        res.status(404).json({ success: false, message: 'Tournament not found.' });
        return;
      }

      const pendingRequests = owners.flatMap((owner) =>
        owner.teamMemberships
          .filter((m) => m.status === 'PENDING_APPROVAL')
          .map((m) => ({
            membershipId: m.id,
            createdAt: m.createdAt,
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
          tournament,
          teams: teams.map((t) => ({
            ...t,
            initialPurse: Number(t.initialPurse),
            remainingPurse: Number(t.remainingPurse)
          })),
          owners,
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
      const data = createOwnerSchema.parse(req.body);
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
        res.status(409).json({
          success: false,
          message: 'An account with this email address already exists.'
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

      const passwordHash = await bcrypt.hash(data.temporaryPassword, 10);

      const created = await prisma.$transaction(async (tx) => {
        const owner = await tx.user.create({
          data: {
            email,
            fullName: data.fullName.trim(),
            phone: data.phone || null,
            passwordHash,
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
          await tx.teamMembership.create({
            data: {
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

        return owner;
      });

      res.status(201).json({
        success: true,
        message: 'Franchise owner account created. Provide the email and temporary password directly to the owner.',
        data: created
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
        select: { id: true, role: true }
      });

      if (!targetUser || targetUser.role !== UserRole.TEAM_OWNER) {
        res.status(404).json({ success: false, message: 'Franchise owner account not found.' });
        return;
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
          select: { id: true, role: true, isActive: true }
        }),
        prisma.team.findUnique({
          where: { id: data.teamId },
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

        await tx.user.update({
          where: { id: owner.id },
          data: { authorizedTournamentId: team.tournamentId }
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
            logoUrl: true,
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
            logoUrl: true,
            color: true,
            initialPurse: true,
            remainingPurse: true,
            tournamentId: true,
            purchases: {
              where: { isReversed: false },
              include: { player: { select: { id: true, fullName: true, role: true, playerCategory: true, photoUrl: true } } },
              orderBy: { soldAt: 'desc' }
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

      res.json({
        success: true,
        data: {
          team: {
            ...team,
            initialPurse: Number(team.initialPurse),
            remainingPurse: Number(team.remainingPurse),
            spentPurse: Number(team.initialPurse) - Number(team.remainingPurse),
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
}
