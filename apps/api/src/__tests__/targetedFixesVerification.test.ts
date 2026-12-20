import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import http from 'http';
import jwt from 'jsonwebtoken';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { prisma } from '@auctionos/database';
import {
  AuctionStatus,
  LotStatus,
  OFFICIAL_CANVA_TEMPLATES,
  OFFICIAL_MARQUEE_CARD_CANVA_URL,
  OFFICIAL_SOLD_POSTER_CANVA_URL,
  UserRole
} from '@auctionos/shared';
import { calculateNextBid, validateBid } from '@auctionos/auction-engine';
import { PosterService } from '../modules/posters/posterService';
import { AuctionService } from '../modules/auctions/auctionService';

const zipExportMod = require('../../../web/src/lib/zipExport');
const createZipBytes: (entries: Array<{ name: string; data: Uint8Array }>) => Uint8Array =
  zipExportMod.createZipBytes;

function signAdminToken(userId = 'admin-verify-1') {
  return jwt.sign(
    { id: userId, email: 'admin@auctionos.test', role: UserRole.SUPER_ADMIN, fullName: 'Test Admin' },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
}

test('Retained, Marquee, and Regular Sold posters render into the SAME Sold Posters API, support single-render idempotency, PNG download, and ZIP packaging across MEN/WOMEN/LEGENDS', async () => {
  const categories = [
    {
      cat: 'MEN',
      tid: 't-men-v',
      aid: 'auc-men-v',
      teamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
      teamName: 'Chocovira Chargers',
      teamAbbr: 'CHV',
      retainedId: 'ret-men-1',
      retainedPlayerId: 'pl-ret-men-1',
      retainedPlayerName: 'Viveq Chheda',
      retainedPrice: 10000,
      marqueePurchaseId: 'pur-mq-men-1',
      marqueePlayerId: 'pl-mq-men-1',
      marqueePlayerName: 'Ankur Chheda',
      marqueePrice: 30000,
      regularPurchaseId: 'pur-reg-men-1',
      regularPlayerId: 'pl-reg-men-1',
      regularPlayerName: 'Aarav Patel',
      regularPrice: 14000
    },
    {
      cat: 'WOMEN',
      tid: 't-women-v',
      aid: 'auc-women-v',
      teamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
      teamName: 'Sapphire Superqueens',
      teamAbbr: 'SSQ',
      retainedId: 'ret-women-1',
      retainedPlayerId: 'pl-ret-women-1',
      retainedPlayerName: 'Vibha Dedhia',
      retainedPrice: 10000,
      marqueePurchaseId: 'pur-mq-women-1',
      marqueePlayerId: 'pl-mq-women-1',
      marqueePlayerName: 'Bhumi Shah',
      marqueePrice: 30000,
      regularPurchaseId: 'pur-reg-women-1',
      regularPlayerId: 'pl-reg-women-1',
      regularPlayerName: 'Diya Shah',
      regularPrice: 12000
    },
    {
      cat: 'LEGENDS',
      tid: 't-legends-v',
      aid: 'auc-legends-v',
      teamId: 'b14af758-2756-472e-bfcd-30469d6cd47e',
      teamName: 'Crown Warriors',
      teamAbbr: 'CRW',
      retainedId: 'ret-leg-1',
      retainedPlayerId: 'pl-ret-leg-1',
      retainedPlayerName: 'Vasant Furia',
      retainedPrice: 20000,
      marqueePurchaseId: 'pur-mq-leg-1',
      marqueePlayerId: 'pl-mq-leg-1',
      marqueePlayerName: 'Rajesh Gala',
      marqueePrice: 25000,
      regularPurchaseId: 'pur-reg-leg-1',
      regularPlayerId: 'pl-reg-leg-1',
      regularPlayerName: 'Suresh Shah',
      regularPrice: 16000
    }
  ];

  const purchases: any[] = [];
  const retainedRows: any[] = [];
  const auctionsMap = new Map<string, any>();

  for (const c of categories) {
    auctionsMap.set(c.aid, { id: c.aid, tournamentId: c.tid });
    purchases.push(
      {
        id: c.regularPurchaseId,
        lotId: `lot-${c.cat}`,
        teamId: c.teamId,
        playerId: c.regularPlayerId,
        purchasePrice: BigInt(c.regularPrice),
        acquisitionType: 'AUCTION',
        soldAt: new Date('2026-12-20T05:00:00Z'),
        isReversed: false,
        posterStatus: 'PENDING',
        posterUrl: null,
        posterTemplateRef: OFFICIAL_SOLD_POSTER_CANVA_URL,
        posterGeneratedAt: null,
        posterError: null,
        lot: { auctionId: c.aid, sequenceOrder: 1 },
        player: {
          id: c.regularPlayerId,
          fullName: c.regularPlayerName,
          role: 'BATSMAN',
          playerCategory: c.cat,
          photoUrl: null,
          tournament: { id: c.tid, name: `GOKUL CUP - ${c.cat}` }
        },
        team: {
          id: c.teamId,
          tournamentId: c.tid,
          name: c.teamName,
          abbreviation: c.teamAbbr,
          ownerName: 'Owner',
          color: '#8D1619',
          logoUrl: null
        }
      },
      {
        id: c.marqueePurchaseId,
        lotId: null, // Marquee Draft purchases have lotId = null!
        teamId: c.teamId,
        playerId: c.marqueePlayerId,
        purchasePrice: BigInt(c.marqueePrice),
        acquisitionType: 'MARQUEE_DRAFT',
        soldAt: new Date('2026-12-20T04:00:00Z'),
        isReversed: false,
        posterStatus: null,
        posterUrl: null,
        posterTemplateRef: null,
        posterGeneratedAt: null,
        posterError: null,
        lot: null,
        player: {
          id: c.marqueePlayerId,
          fullName: c.marqueePlayerName,
          role: 'ALL_ROUNDER',
          playerCategory: c.cat,
          photoUrl: null,
          tournament: { id: c.tid, name: `GOKUL CUP - ${c.cat}` }
        },
        team: {
          id: c.teamId,
          tournamentId: c.tid,
          name: c.teamName,
          abbreviation: c.teamAbbr,
          ownerName: 'Owner',
          color: '#8D1619',
          logoUrl: null
        }
      }
    );

    retainedRows.push({
      id: c.retainedId,
      tournamentId: c.tid,
      teamId: c.teamId,
      playerId: c.retainedPlayerId,
      retentionPrice: BigInt(c.retainedPrice),
      retainedAt: new Date('2026-12-20T03:00:00Z'),
      player: {
        id: c.retainedPlayerId,
        fullName: c.retainedPlayerName,
        role: 'ALL_ROUNDER',
        playerCategory: c.cat,
        photoUrl: null,
        tournament: { id: c.tid, name: `GOKUL CUP - ${c.cat}` }
      },
      team: {
        id: c.teamId,
        tournamentId: c.tid,
        name: c.teamName,
        abbreviation: c.teamAbbr,
        ownerName: 'Owner',
        color: '#8D1619',
        logoUrl: null
      }
    });
  }

  const orig = {
    auctionFindUnique: prisma.auction.findUnique,
    tournamentFindUnique: prisma.tournament.findUnique,
    tournamentFindFirst: prisma.tournament.findFirst,
    purchaseFindMany: prisma.purchase.findMany,
    purchaseFindUnique: prisma.purchase.findUnique,
    purchaseUpdate: prisma.purchase.update,
    purchaseUpdateMany: prisma.purchase.updateMany,
    outboxFindMany: prisma.outboxEvent.findMany,
    outboxUpdateMany: prisma.outboxEvent.updateMany,
    retainedFindMany: (prisma as any).retainedPlayer.findMany,
    retainedFindUnique: (prisma as any).retainedPlayer.findUnique,
    userFindUnique: prisma.user.findUnique
  };

  (prisma.auction as any).findUnique = async ({ where }: any) => auctionsMap.get(where.id) || null;
  (prisma.tournament as any).findUnique = async ({ where }: any) => ({
    id: where.id,
    organizationId: 'org-1',
    isPublic: true,
    visibility: 'PUBLIC',
    status: 'LIVE',
    parentTournamentId: null,
    parentTournament: null,
    settings: { showPriceInPublic: true }
  });
  (prisma.tournament as any).findFirst = async () => ({
    id: 't-men-v',
    organizationId: 'org-1',
    isPublic: true,
    visibility: 'PUBLIC',
    status: 'LIVE',
    parentTournamentId: null,
    parentTournament: null,
    settings: { showPriceInPublic: true }
  });
  (prisma.purchase as any).findMany = async ({ where }: any) => {
    return purchases.filter((p) => {
      if (where?.isReversed !== undefined && p.isReversed !== where.isReversed) return false;
      if (Array.isArray(where?.OR)) {
        return where.OR.some((branch: any) => {
          if (branch.lot?.auctionId) return p.lot?.auctionId === branch.lot.auctionId;
          if (branch.lotId === null && branch.team?.tournamentId) {
            return p.lotId === null && p.team?.tournamentId === branch.team.tournamentId;
          }
          return false;
        });
      }
      return true;
    });
  };
  (prisma.purchase as any).findUnique = async ({ where }: any) =>
    purchases.find((p) => p.id === where.id) || null;
  (prisma.purchase as any).update = async ({ where, data }: any) => {
    const row = purchases.find((p) => p.id === where.id);
    if (row) Object.assign(row, data);
    return row;
  };
  (prisma.purchase as any).updateMany = async ({ where, data }: any) => {
    let count = 0;
    for (const row of purchases) {
      if (row.id === where.id) {
        Object.assign(row, data);
        count++;
      }
    }
    return { count };
  };
  (prisma.outboxEvent as any).findMany = async () => [];
  (prisma.outboxEvent as any).updateMany = async () => ({ count: 0 });
  (prisma as any).retainedPlayer.findMany = async ({ where }: any) =>
    retainedRows.filter((r) => !where?.tournamentId || r.tournamentId === where.tournamentId);
  (prisma as any).retainedPlayer.findUnique = async ({ where }: any) =>
    retainedRows.find((r) => r.id === where.id) || null;
  (prisma.user as any).findUnique = async ({ where }: any) => ({
    id: where.id || 'admin-verify-1',
    role: UserRole.SUPER_ADMIN,
    fullName: 'Test Admin',
    email: 'admin@auctionos.test',
    isActive: true,
    authorizedTournamentId: null,
    orgMemberships: []
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const token = signAdminToken();

  const createdFiles: string[] = [];

  try {
    const zipEntries: Array<{ name: string; data: Uint8Array }> = [];

    for (const c of categories) {
      // Trigger & verify rendering for Regular, Marquee, and Retained
      const regPath = await PosterService.generatePosterForPurchase(c.regularPurchaseId);
      const mqPath = await PosterService.generatePosterForPurchase(c.marqueePurchaseId);
      const retPath = await PosterService.generatePosterForRetainedPlayer(c.retainedId);
      assert.ok(regPath && fs.existsSync(regPath), `Regular poster missing for ${c.cat}`);
      assert.ok(mqPath && fs.existsSync(mqPath), `Marquee poster missing for ${c.cat}`);
      assert.ok(retPath && fs.existsSync(retPath), `Retained poster missing for ${c.cat}`);
      createdFiles.push(regPath, mqPath, retPath);

      // Verify Retained single-render idempotency (second call returns cached file without modifying mtime)
      const statBefore = fs.statSync(retPath).mtimeMs;
      const retPathAgain = await PosterService.generatePosterForRetainedPlayer(c.retainedId);
      assert.equal(retPathAgain, retPath);
      assert.equal(fs.statSync(retPath).mtimeMs, statBefore, 'Retained poster must be generated only once');

      // Verify Marquee purchase recorded official Marquee Canva template ref
      const mqPurchase = purchases.find((p) => p.id === c.marqueePurchaseId);
      assert.equal(mqPurchase.posterStatus, 'READY');
      assert.equal(mqPurchase.posterTemplateRef, OFFICIAL_MARQUEE_CARD_CANVA_URL);
      assert.equal(OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.canvaDesignId, 'DAHdWFCWfXc');

      // Verify GET /api/v1/posters/auction/:auctionId includes Regular + Marquee + Retained (3 unique posters)
      const listRes = await fetch(`http://127.0.0.1:${port}/api/v1/posters/auction/${c.aid}`);
      assert.equal(listRes.status, 200);
      const listJson: any = await listRes.json();
      assert.equal(listJson.data.length, 3, `Expected 3 posters (Regular, Marquee, Retained) for ${c.cat}`);

      const regItem = listJson.data.find((x: any) => x.purchaseId === c.regularPurchaseId);
      const mqItem = listJson.data.find((x: any) => x.purchaseId === c.marqueePurchaseId);
      const retItem = listJson.data.find((x: any) => x.purchaseId === `retained-${c.retainedId}`);

      assert.ok(regItem, `Regular item missing in ${c.cat}`);
      assert.equal(regItem.playerCategory, c.cat);
      assert.equal(regItem.posterStatus, 'READY');
      assert.equal(regItem.posterTemplateUrl, OFFICIAL_SOLD_POSTER_CANVA_URL);

      assert.ok(mqItem, `Marquee item missing in ${c.cat}`);
      assert.equal(mqItem.acquisitionType, 'MARQUEE_DRAFT');
      assert.equal(mqItem.posterStatus, 'READY');
      assert.equal(mqItem.posterTemplateUrl, OFFICIAL_MARQUEE_CARD_CANVA_URL);

      assert.ok(retItem, `Retained item missing in ${c.cat}`);
      assert.equal(retItem.acquisitionType, 'RETAINED');
      assert.equal(retItem.playerCategory, 'RETAINED');
      assert.equal(retItem.playerName, c.retainedPlayerName);
      assert.equal(retItem.winningTeamName, c.teamName);
      assert.equal(retItem.finalPrice, c.retainedPrice);
      assert.equal(retItem.posterStatus, 'READY');
      assert.equal(retItem.posterTemplateUrl, OFFICIAL_SOLD_POSTER_CANVA_URL);

      // Verify PNG endpoints + retry endpoint for both Retained and Marquee
      for (const item of [regItem, mqItem, retItem]) {
        const pngRes = await fetch(`http://127.0.0.1:${port}/api/v1/posters/${item.purchaseId}.png`);
        assert.equal(pngRes.status, 200);
        assert.equal(pngRes.headers.get('content-type'), 'image/png');
        const pngBuf = Buffer.from(await pngRes.arrayBuffer());
        assert.equal(pngBuf.readUInt32BE(0), 0x89504e47);
        assert.equal(pngBuf.readUInt32BE(16), 1199);
        assert.equal(pngBuf.readUInt32BE(20), 1312);
        zipEntries.push({
          name: `${c.cat}_${item.acquisitionType}_${item.playerName.replace(/\s+/g, '_')}.png`,
          data: new Uint8Array(pngBuf)
        });
      }

      const retryRet = await fetch(`http://127.0.0.1:${port}/api/v1/posters/${retItem.purchaseId}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      assert.equal(retryRet.status, 200);
      const retryJson: any = await retryRet.json();
      assert.equal(retryJson.data.posterStatus, 'READY');
    }

    // Verify ZIP archive packs all 9 posters cleanly (PKZIP magic bytes PK\x03\x04)
    const zipBytes = createZipBytes(zipEntries);
    assert.equal(zipBytes[0], 0x50);
    assert.equal(zipBytes[1], 0x4b);
    assert.equal(zipBytes[2], 0x03);
    assert.equal(zipBytes[3], 0x04);
    assert.ok(zipBytes.length > 100000);
  } finally {
    for (const f of createdFiles) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedisClients().catch(() => {});
    (prisma.auction as any).findUnique = orig.auctionFindUnique;
    (prisma.tournament as any).findUnique = orig.tournamentFindUnique;
    (prisma.tournament as any).findFirst = orig.tournamentFindFirst;
    (prisma.purchase as any).findMany = orig.purchaseFindMany;
    (prisma.purchase as any).findUnique = orig.purchaseFindUnique;
    (prisma.purchase as any).update = orig.purchaseUpdate;
    (prisma.purchase as any).updateMany = orig.purchaseUpdateMany;
    (prisma.outboxEvent as any).findMany = orig.outboxFindMany;
    (prisma.outboxEvent as any).updateMany = orig.outboxUpdateMany;
    (prisma as any).retainedPlayer.findMany = orig.retainedFindMany;
    (prisma as any).retainedPlayer.findUnique = orig.retainedFindUnique;
    (prisma.user as any).findUnique = orig.userFindUnique;
  }
});

test('₹2,000 default bid increment applies across MEN, WOMEN, LEGENDS (snapshot + backend validation + legacy tier override)', async () => {
  const legacyTiers = [
    { minAmount: 500, maxAmount: 2000, increment: 100 },
    { minAmount: 2001, maxAmount: 5000, increment: 250 },
    { minAmount: 5001, maxAmount: 10000, increment: 500 },
    { minAmount: 10001, maxAmount: 50000, increment: 1000 },
    { minAmount: 50001, maxAmount: 10000000, increment: 2500 }
  ];

  // Required test matrix cases 1..5 across default and legacy rule shapes
  const cases: Array<[number, number]> = [
    [0, 2000],
    [2000, 4000],
    [4000, 6000],
    [10000, 12000],
    [20000, 22000],
    [30000, 32000]
  ];

  for (const tiers of [undefined, legacyTiers]) {
    for (const [currentBid, expectedNext] of cases) {
      const res = calculateNextBid(currentBid, 2000, tiers, {
        incrementType: 'PRICE_TIER',
        fixedIncrement: 500
      });
      assert.equal(res.nextBid, expectedNext, `Expected ${currentBid} -> ${expectedNext}, got ${res.nextBid}`);
    }
  }

  // Required test cases 6..8 for backend validation when currentBid = 2000
  const validationBase = {
    auctionStatus: AuctionStatus.LIVE,
    isPaused: false,
    lotStatus: LotStatus.ACTIVE,
    currentBid: 2000,
    basePrice: 2000,
    highestBidderTeamId: 'team-1',
    teamId: 'team-2',
    teamRemainingPurse: 180000,
    totalKitty: 200000,
    amountSpent: 20000,
    teamSquadCount: 2,
    maxSquadLimit: 10,
    minSquadLimit: 8,
    minBasePrice: 2000,
    incrementType: 'PRICE_TIER',
    fixedIncrement: 500
  };

  assert.equal(validateBid({ ...validationBase, bidAmount: 2100 }).isValid, false);
  assert.equal(validateBid({ ...validationBase, bidAmount: 3999 }).isValid, false);
  assert.equal(validateBid({ ...validationBase, bidAmount: 4000 }).isValid, true);

  // Verify AuctionService.getSnapshot for MEN, WOMEN, LEGENDS with currentBid=2000 yields nextBidAmount=4000, bidIncrement=2000
  const orig = {
    auctionFindUnique: prisma.auction.findUnique,
    teamFindMany: prisma.team.findMany,
    marqueeDraftFindFirst: prisma.marqueeDraft.findFirst,
    purchaseFindMany: prisma.purchase.findMany
  };

  try {
    for (const cat of ['MEN', 'WOMEN', 'LEGENDS']) {
      (prisma.auction as any).findUnique = async () => ({
        id: `auc-${cat}`,
        tournamentId: `t-${cat}`,
        name: `GOKUL CUP - ${cat} Auction`,
        mode: 'HYBRID',
        status: AuctionStatus.LIVE,
        currency: 'INR',
        version: 3,
        countdownSeconds: 30,
        isPaused: false,
        sequenceLocked: true,
        randomizedAt: null,
        rules: {
          incrementType: 'PRICE_TIER',
          fixedIncrement: BigInt(500),
          tiersJson: null,
          minSquadLimit: 9,
          maxSquadLimit: 10,
          minBasePrice: BigInt(2000)
        },
        tournament: {
          id: `t-${cat}`,
          name: `GOKUL CUP - ${cat}`,
          parentTournamentId: null,
          parentTournament: null,
          categoryLabel: cat,
          status: 'LIVE',
          logoUrl: null,
          bannerUrl: null,
          organizerName: 'GKUG',
          themeJson: null,
          settings: {
            minSquadLimit: 9,
            maxSquadLimit: 10,
            minBasePrice: BigInt(2000),
            basePriceRulesJson: null,
            showcaseConfigJson: null,
            isChatEnabled: true,
            isReactionsEnabled: true
          }
        },
        lots: [
          {
            id: `lot-${cat}-1`,
            auctionId: `auc-${cat}`,
            playerId: `p-${cat}-1`,
            sequenceOrder: 1,
            basePrice: BigInt(2000),
            currentBid: BigInt(2000),
            status: LotStatus.ACTIVE,
            player: {
              id: `p-${cat}-1`,
              playerNumber: 1,
              fullName: `${cat} Player`,
              displayName: null,
              role: 'BATSMAN',
              playerCategory: cat,
              photoUrl: null,
              basePrice: BigInt(2000),
              isActive: true,
              allocationStatus: 'AVAILABLE',
              stats: null
            },
            bids: [
              {
                id: 'b-1',
                lotId: `lot-${cat}-1`,
                teamId: 'team-1',
                bidAmount: BigInt(2000),
                sequenceNumber: 1,
                createdAt: new Date(),
                team: { id: 'team-1', name: 'Franchise One', abbreviation: 'FR1', color: '#8D1619', logoUrl: null }
              }
            ]
          }
        ]
      });
      (prisma.team as any).findMany = async () => [
        {
          id: 'team-1',
          tournamentId: `t-${cat}`,
          name: 'Franchise One',
          abbreviation: 'FR1',
          initialPurse: BigInt(200000),
          remainingPurse: BigInt(200000),
          purchases: [],
          retainedPlayers: []
        },
        {
          id: 'team-2',
          tournamentId: `t-${cat}`,
          name: 'Franchise Two',
          abbreviation: 'FR2',
          initialPurse: BigInt(200000),
          remainingPurse: BigInt(200000),
          purchases: [],
          retainedPlayers: []
        }
      ];
      (prisma.marqueeDraft as any).findFirst = async () => null;
      (prisma.purchase as any).findMany = async () => [];

      const snap = await AuctionService.getSnapshot(`auc-${cat}`);
      assert.ok(snap);
      assert.equal(snap.nextBidAmount, 4000, `${cat} nextBidAmount from ₹2,000 must be ₹4,000`);
      assert.equal(snap.bidIncrement, 2000, `${cat} bidIncrement must be ₹2,000`);
    }
  } finally {
    (prisma.auction as any).findUnique = orig.auctionFindUnique;
    (prisma.team as any).findMany = orig.teamFindMany;
    (prisma.marqueeDraft as any).findFirst = orig.marqueeDraftFindFirst;
    (prisma.purchase as any).findMany = orig.purchaseFindMany;
  }
});
