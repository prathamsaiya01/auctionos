import { Request, Response, NextFunction } from 'express';
import os from 'os';
import { AuctionService } from '../auctions/auctionService';
import { prisma } from '@auctionos/database';
import { resolvePublicOrMemberTournament } from '../../middleware/tournamentAccess';
import { config } from '../../config/env';
import {
  computeTeamPurseSummary,
  formatRetainedPlayerDto,
  resolveTournamentMinBasePrice
} from '../auctions/purseHelper';
import { resolveUnifiedLifecyclePhase } from '@auctionos/shared';

export class PublicController {
  static async getNetworkInfo(_req: Request, res: Response): Promise<void> {
    const interfaces = os.networkInterfaces();
    const addresses: Array<{ name: string; address: string; url: string; priority: number }> = [];

    for (const [name, entries] of Object.entries(interfaces)) {
      if (!entries) continue;
      for (const entry of entries) {
        if (entry.family !== 'IPv4' || entry.internal) continue;
        if (entry.address.startsWith('169.254.')) continue; // skip APIPA link-local
        const isVirtual = /vethernet|wsl|docker|hyper-v|vmware|virtualbox/i.test(name);
        const isWifiOrEth = /wi-fi|wifi|wlan|ethernet|en0|eth0/i.test(name);
        const priority = isVirtual ? 3 : isWifiOrEth ? 1 : 2;
        addresses.push({
          name,
          address: entry.address,
          url: `http://${entry.address}:${config.webPort}`,
          priority
        });
      }
    }

    addresses.sort((a, b) => a.priority - b.priority);

    res.json({
      success: true,
      data: {
        webPort: config.webPort,
        apiPort: config.port,
        primaryUrl: addresses[0]?.url || `http://localhost:${config.webPort}`,
        addresses: addresses.map(({ name, address, url }) => ({ name, address, url }))
      }
    });
  }

  static async getAuctionSnapshot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const auctionMeta = await prisma.auction.findUnique({
        where: { id },
        select: { tournamentId: true }
      });
      if (!auctionMeta) {
        res.status(404).json({ success: false, message: 'Auction not found' });
        return;
      }

      const access = await resolvePublicOrMemberTournament(req as any, auctionMeta.tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const snapshot = await AuctionService.getSnapshot(id);

      if (!snapshot) {
        res.status(404).json({ success: false, message: 'Auction not found' });
        return;
      }

      res.json({ success: true, data: snapshot });
    } catch (err) {
      next(err);
    }
  }

  static async getTournamentTeams(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req as any, tournamentId);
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
              select: {
                id: true,
                playerId: true,
                acquisitionType: true,
                purchasePrice: true,
                soldAt: true,
                player: {
                  select: {
                    id: true,
                    playerNumber: true,
                    fullName: true,
                    role: true,
                    playerCategory: true,
                    isMarquee: true,
                    photoUrl: true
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
                    role: true,
                    playerCategory: true,
                    basePrice: true,
                    photoUrl: true,
                    city: true
                  }
                }
              }
            }
          }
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
          ownerName: t.ownerName ?? null,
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
          squadCount: purse.playersPurchased,
          maxSquadLimit: purse.maxSquadSize,
          minSquadLimit: purse.minSquadSize,
          minBasePrice: purse.minBasePrice,
          utilizationPercent: purse.utilizationPercent,
          isSquadFull: purse.isSquadFull,
          retainedCount: purse.retainedCount ?? 0,
          retainedSpent: purse.retainedSpent ?? 0,
          auctionCount: purse.auctionCount ?? 0,
          auctionSpent: purse.auctionSpent ?? 0,
          retainedPlayers: (t.retainedPlayers || []).map((r) =>
            formatRetainedPlayerDto(r, t.id, access.tournament.id)
          ),
          purchases: t.purchases.map((p) => ({
            ...p,
            purchasePrice: Number(p.purchasePrice)
          }))
        };
      });

      res.json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/public/tournaments/:tournamentId/lifecycle
   * Authoritative persisted lifecycle state across Marquee and Live Auction for Spectators & Owners.
   */
  static async getTournamentLifecycle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await resolvePublicOrMemberTournament(req as any, tournamentId);
      if (!access.ok) {
        res.status(access.status).json({ success: false, message: access.message });
        return;
      }

      const t = access.tournament;
      const childIds = (t.childAuctions || []).map((c: any) => c.id);
      const targetIds = [t.id, ...childIds];

      const drafts = await prisma.marqueeDraft.findMany({
        where: { tournamentId: { in: targetIds } },
        select: {
          tournamentId: true,
          categoryKey: true,
          status: true,
          isPublicVisible: true,
          revealedAt: true,
          finalizedAt: true,
          updatedAt: true
        }
      });

      const draftByTournament = new Map<string, typeof drafts[number]>();
      for (const d of drafts) {
        if (!draftByTournament.has(d.tournamentId)) {
          draftByTournament.set(d.tournamentId, d);
        }
      }

      const primaryAuction = t.auctions?.[0] || null;
      const ownDraft = draftByTournament.get(t.id) || null;
      const ownPhase = resolveUnifiedLifecyclePhase({
        tournamentStatus: t.status,
        auctionStatus: primaryAuction?.status,
        isAuctionPaused: (primaryAuction as any)?.isPaused,
        marqueeStatus: ownDraft?.status
      });

      const categories = (t.childAuctions || []).map((c: any) => {
        const cAuc = c.auctions?.[0] || null;
        const cDraft = draftByTournament.get(c.id) || null;
        const cPhase = resolveUnifiedLifecyclePhase({
          tournamentStatus: c.status,
          auctionStatus: cAuc?.status,
          isAuctionPaused: cAuc?.isPaused,
          marqueeStatus: cDraft?.status
        });
        return {
          tournamentId: c.id,
          name: c.name,
          categoryLabel: c.categoryLabel || c.name,
          scheduledAt: c.scheduledAt ? new Date(c.scheduledAt).toISOString() : null,
          tournamentStatus: c.status,
          auctionId: cAuc?.id || null,
          auctionStatus: cAuc?.status || null,
          isPaused: Boolean(cAuc?.isPaused),
          marqueeStatus: cDraft?.status || 'NOT_CONFIGURED',
          isMarqueePublicVisible: Boolean(cDraft?.isPublicVisible),
          lifecyclePhase: cPhase
        };
      });

      res.json({
        success: true,
        data: {
          tournamentId: t.id,
          parentTournamentId: t.parentTournamentId || null,
          isEventSeries: Boolean(t.isEventSeries),
          scheduledAt: t.scheduledAt ? new Date(t.scheduledAt).toISOString() : null,
          tournamentStatus: t.status,
          activeAuctionId: primaryAuction?.id || null,
          auctionStatus: primaryAuction?.status || null,
          isPaused: Boolean((primaryAuction as any)?.isPaused),
          marqueeStatus: ownDraft?.status || 'NOT_CONFIGURED',
          isMarqueePublicVisible: Boolean(ownDraft?.isPublicVisible),
          lifecyclePhase: ownPhase,
          categories
        }
      });
    } catch (err) {
      next(err);
    }
  }
}
