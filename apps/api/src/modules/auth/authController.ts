import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '@auctionos/database';
import { config } from '../../config/env';
import { loginSchema } from '@auctionos/shared';
import { AuthenticatedRequest } from '../../middleware/auth';

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New personal password must be at least 8 characters')
    .max(128, 'Password too long')
});

function formatMembership(m: any) {
  return {
    membershipId: m.id,
    teamId: m.teamId,
    teamName: m.team.name,
    abbreviation: m.team.abbreviation,
    color: m.team.color,
    logoUrl: m.team.logoUrl,
    role: m.role,
    status: m.status,
    canBid: m.canBid,
    tournamentId: m.team.tournamentId,
    tournamentName: m.team.tournament?.name,
    tournamentLogoUrl: m.team.tournament?.logoUrl || null,
    tournamentSeason: m.team.tournament?.season || null,
    tournamentSport: m.team.tournament?.sport || 'Cricket',
    tournamentStatus: m.team.tournament?.status || null,
    auctionId: m.team.tournament?.auctions?.[0]?.id || null
  };
}

export class AuthController {
  static async register(_req: Request, res: Response): Promise<void> {
    res.status(403).json({
      success: false,
      message: 'Public registration is disabled. Accounts are created exclusively by the tournament host.'
    });
  }

  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = loginSchema.parse(req.body);
      const identifier = data.email.trim();

      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: identifier, mode: 'insensitive' } },
            { email: { startsWith: `${identifier}@`, mode: 'insensitive' } }
          ]
        },
        include: {
          orgMemberships: {
            include: { organization: true }
          },
          tournamentMemberships: {
            where: { isActive: true },
            select: {
              id: true,
              role: true,
              permissionsJson: true,
              tournament: {
                select: {
                  id: true,
                  name: true,
                  parentTournamentId: true,
                  categoryLabel: true,
                  parentTournament: { select: { id: true, name: true } },
                  logoUrl: true,
                  season: true,
                  sport: true,
                  status: true,
                  auctions: { select: { id: true, name: true, status: true }, take: 1 }
                }
              }
            }
          },
          teamMemberships: {
            include: {
              team: {
                include: {
                  tournament: {
                    select: {
                      id: true,
                      name: true,
                      logoUrl: true,
                      season: true,
                      sport: true,
                      status: true,
                      auctions: {
                        select: { id: true, name: true, status: true },
                        take: 1
                      }
                    }
                  }
                }
              }
            }
          }
        }
      });

      if (!user) {
        res.status(401).json({ success: false, message: 'Invalid username/email or password.' });
        return;
      }

      if (!user.isActive) {
        res.status(403).json({ success: false, message: 'This account has been deactivated. Please contact the tournament host.' });
        return;
      }

      const isMatch = await bcrypt.compare(data.password, user.passwordHash);
      if (!isMatch) {
        res.status(401).json({ success: false, message: 'Invalid username/email or password.' });
        return;
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        config.jwtSecret,
        { expiresIn: '7d' }
      );

      const allMemberships = user.teamMemberships.map(formatMembership);
      const approvedTeams = allMemberships.filter((m) => m.status === 'APPROVED');

      res.json({
        success: true,
        message: 'Login successful',
        data: {
          token,
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            isActive: user.isActive,
            mustChangePassword: user.mustChangePassword,
            authorizedTournamentId: user.authorizedTournamentId,
            organization: user.orgMemberships[0]?.organization || null,
            tournamentMemberships: user.tournamentMemberships,
            teams: approvedTeams,
            allMemberships
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = changePasswordSchema.parse(req.body);
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id }
      });

      if (!user || !user.isActive) {
        res.status(403).json({ success: false, message: 'Account is deactivated or unavailable.' });
        return;
      }

      const matchesCurrent = await bcrypt.compare(data.currentPassword, user.passwordHash);
      if (!matchesCurrent) {
        res.status(401).json({ success: false, message: 'Current temporary password is incorrect.' });
        return;
      }

      if (data.currentPassword === data.newPassword) {
        res.status(400).json({
          success: false,
          message: 'Your new personal password must differ from your temporary password.'
        });
        return;
      }

      const newHash = await bcrypt.hash(data.newPassword, 10);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false
        }
      });

      res.json({
        success: true,
        message: 'Personal password updated successfully.'
      });
    } catch (err) {
      next(err);
    }
  }

  static async me(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          avatarUrl: true,
          role: true,
          isVerified: true,
          isActive: true,
          mustChangePassword: true,
          authorizedTournamentId: true,
          orgMemberships: {
            include: { organization: true }
          },
          tournamentMemberships: {
            where: { isActive: true },
            select: {
              id: true,
              role: true,
              permissionsJson: true,
              tournament: {
                select: {
                  id: true,
                  name: true,
                  parentTournamentId: true,
                  categoryLabel: true,
                  parentTournament: { select: { id: true, name: true } },
                  logoUrl: true,
                  season: true,
                  sport: true,
                  status: true,
                  auctions: { select: { id: true, name: true, status: true }, take: 1 }
                }
              }
            }
          },
          teamMemberships: {
            include: {
              team: {
                include: {
                  tournament: {
                    select: {
                      id: true,
                      name: true,
                      logoUrl: true,
                      season: true,
                      sport: true,
                      status: true,
                      auctions: {
                        select: { id: true, name: true, status: true },
                        take: 1
                      }
                    }
                  }
                }
              }
            }
          }
        }
      });

      if (!user) {
        res.status(404).json({ success: false, message: 'User not found.' });
        return;
      }

      const allMemberships = user.teamMemberships.map(formatMembership);
      const approvedTeams = allMemberships.filter((m) => m.status === 'APPROVED');

      res.json({
        success: true,
        data: {
          ...user,
          organization: user.orgMemberships[0]?.organization || null,
          teams: approvedTeams,
          allMemberships
        }
      });
    } catch (err) {
      next(err);
    }
  }
}
