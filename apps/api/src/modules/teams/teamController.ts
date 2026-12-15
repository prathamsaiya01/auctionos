import { Response, NextFunction } from 'express';
import { prisma } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  requireHostTournamentAccess,
  resolvePublicOrMemberTournament
} from '../../middleware/tournamentAccess';
import { createTeamSchema, inviteTeamOwnerSchema } from '@auctionos/shared';
import crypto from 'crypto';
import {
  computeTeamPurseSummary,
  resolveTournamentMinBasePrice
} from '../auctions/purseHelper';

export class TeamController {
  static async listByTournament(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const [tournamentMeta, teams] = await Promise.all([
        prisma.tournament.findUnique({
          where: { id: tournamentId },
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
          where: { tournamentId },
          include: {
            memberships: {
              include: { user: { select: { id: true, fullName: true, email: true, phone: true } } }
            },
            purchases: {
              where: { isReversed: false },
              include: { player: true }
            },
            _count: { select: { purchases: { where: { isReversed: false } }, bids: true } }
          },
          orderBy: { name: 'asc' }
        })
      ]);

      const primaryAuction = tournamentMeta?.auctions?.[0];
      const minBasePrice = await resolveTournamentMinBasePrice(prisma, {
        tournamentId,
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
          purchases: t.purchases.map((p) => ({
            ...p,
            purchasePrice: Number(p.purchasePrice),
            player: {
              ...p.player,
              basePrice: Number(p.player.basePrice)
            }
          }))
        };
      });

      res.json({ success: true, data: formatted });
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
                purchasePrice: true,
                soldAt: true,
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
          purchases: t.purchases.map((p) => ({
            ...p,
            purchasePrice: Number(p.purchasePrice),
            player: {
              ...p.player,
              basePrice: Number(p.player.basePrice)
            }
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
          purchases: team.purchases.map((p) => ({
            ...p,
            purchasePrice: Number(p.purchasePrice),
            player: {
              ...p.player,
              basePrice: Number(p.player.basePrice)
            }
          })),
          purseLedgers: team.purseLedgers.map((l) => ({
            ...l,
            amount: Number(l.amount),
            balanceAfter: Number(l.balanceAfter)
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
          logoUrl: data.logoUrl || null,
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
}
