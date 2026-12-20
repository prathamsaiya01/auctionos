import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import http from 'http';
import jwt from 'jsonwebtoken';
import { io as clientIo } from 'socket.io-client';
import { createApp } from '../app';
import { setupSocketServer } from '../sockets/socketServer';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { prisma } from '@auctionos/database';
import { UserRole, SOCKET_EVENTS } from '@auctionos/shared';
import { MarqueeDraftService } from '../modules/marqueeDraft/marqueeDraftService';
import { PosterService } from '../modules/posters/posterService';
import { processOutboxEvents } from '../jobs/outboxWorker';

function signAdminToken(userId = 'admin-1') {
  return jwt.sign(
    { id: userId, email: 'admin@auctionos.test', role: UserRole.SUPER_ADMIN, fullName: 'Test Admin' },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
}

test('Marquee card assignment persists, prevents duplicates, emits Socket.IO snapshot to Spectators in DIRECT_ONLY mode across MEN/WOMEN/LEGENDS', async () => {
  const categories = [
    { key: 'MEN', tid: 't-men', p1: 'p-men-1', p2: 'p-men-2', teamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31' },
    { key: 'WOMEN', tid: 't-women', p1: 'p-women-1', p2: 'p-women-2', teamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f' },
    { key: 'LEGENDS', tid: 't-legends', p1: 'p-leg-1', p2: 'p-leg-2', teamId: 'b14af758-2756-472e-bfcd-30469d6cd47e' }
  ];

  const drafts = new Map<string, any>();
  const playersMap = new Map<string, any>();
  const tournamentsMap = new Map<string, any>();

  for (const cat of categories) {
    const draftId = `draft-${cat.key}`;
    tournamentsMap.set(cat.tid, {
      id: cat.tid,
      name: `GOKUL CUP - ${cat.key}`,
      categoryLabel: cat.key,
      status: 'DRAFT',
      scheduledAt: null,
      parentTournamentId: null,
      parentTournament: null,
      childAuctions: [],
      auctions: [],
      _count: { teams: 2, players: 2 }
    });
    playersMap.set(cat.p1, {
      id: cat.p1,
      tournamentId: cat.tid,
      playerNumber: 7,
      fullName: `First ${cat.key} Player`,
      displayName: 'First',
      photoUrl: '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg',
      role: 'BATSMAN',
      playerCategory: cat.key,
      city: 'Mumbai',
      basePrice: BigInt(2000),
      marqueePrice: BigInt(30000),
      allocationStatus: 'AVAILABLE',
      isMarquee: true,
      isActive: true,
      purchases: []
    });
    playersMap.set(cat.p2, {
      id: cat.p2,
      tournamentId: cat.tid,
      playerNumber: 18,
      fullName: `Second ${cat.key} Player`,
      displayName: 'Second',
      photoUrl: '/images/franchises/60bd5f67-90cf-48df-bf01-c26d45dcf16f.jpeg',
      role: 'ALL_ROUNDER',
      playerCategory: cat.key,
      city: 'Mumbai',
      basePrice: BigInt(2000),
      marqueePrice: BigInt(25000),
      allocationStatus: 'AVAILABLE',
      isMarquee: true,
      isActive: true,
      purchases: []
    });
    drafts.set(cat.tid, {
      id: draftId,
      tournamentId: cat.tid,
      categoryKey: cat.key,
      categoryLabel: cat.key,
      status: 'CONFIGURATION_IN_PROGRESS',
      selectionMode: 'HIDDEN_CARDS',
      version: 1,
      isPublicVisible: true,
      allocationFee: BigInt(30000),
      participatingTeamIds: [cat.teamId],
      requiredTotalFranchises: 1,
      tournament: { id: cat.tid, name: `GOKUL CUP - ${cat.key}`, categoryLabel: cat.key },
      currentTurnTeam: null,
      directAllocations: [],
      selectionOrders: [],
      allocations: [],
      auditLogs: [],
      revealedAt: null,
      finalizedAt: null,
      cards: [
        {
          id: `card-${cat.key}-1`,
          draftId,
          cardNumber: 1,
          status: 'AVAILABLE',
          playerId: null,
          player: null,
          marqueeFee: BigInt(30000),
          selectedByTeamId: null,
          selectedByTeam: null
        },
        {
          id: `card-${cat.key}-2`,
          draftId,
          cardNumber: 2,
          status: 'AVAILABLE',
          playerId: null,
          player: null,
          marqueeFee: BigInt(30000),
          selectedByTeamId: null,
          selectedByTeam: null
        }
      ]
    });
  }

  const orig = {
    tx: (prisma as any).$transaction,
    tFindUnique: prisma.tournament.findUnique,
    tFindFirst: prisma.tournament.findFirst,
    tFindMany: prisma.tournament.findMany,
    mdFindUnique: prisma.marqueeDraft.findUnique,
    mdFindMany: prisma.marqueeDraft.findMany,
    mdUpdate: prisma.marqueeDraft.update,
    mdcFindMany: prisma.marqueeDraftCard.findMany,
    mdcUpdate: prisma.marqueeDraftCard.update,
    mdaFindMany: prisma.marqueeDirectAllocation.findMany,
    pFindMany: prisma.player.findMany,
    pFindUnique: prisma.player.findUnique,
    pUpdate: prisma.player.update,
    teamFindMany: prisma.team.findMany,
    teamCount: prisma.team.count,
    auditCreate: prisma.marqueeDraftAuditLog.create,
    userFindUnique: prisma.user.findUnique
  };

  (prisma as any).$transaction = async (fn: any) => fn(prisma);
  (prisma.user as any).findUnique = async ({ where }: any) => ({
    id: where.id || 'admin-1',
    role: UserRole.SUPER_ADMIN,
    fullName: 'Test Admin',
    email: 'admin@auctionos.test',
    isActive: true,
    authorizedTournamentId: null,
    orgMemberships: []
  });
  (prisma.tournament as any).findUnique = async ({ where }: any) =>
    tournamentsMap.get(where.id || where.slug) || null;
  (prisma.tournament as any).findFirst = async ({ where }: any) =>
    tournamentsMap.get(where?.OR?.[0]?.id || where?.id) || Array.from(tournamentsMap.values())[0] || null;
  (prisma.tournament as any).findMany = async () => Array.from(tournamentsMap.values());
  (prisma.marqueeDraft as any).findUnique = async ({ where }: any) => {
    if (where.id) return Array.from(drafts.values()).find((d) => d.id === where.id) || null;
    if (where.tournamentId_categoryKey) {
      return drafts.get(where.tournamentId_categoryKey.tournamentId) || null;
    }
    return null;
  };
  (prisma.marqueeDraft as any).findMany = async ({ where }: any) => {
    const ids: string[] = where?.tournamentId?.in || [];
    return Array.from(drafts.values()).filter((d) => ids.length === 0 || ids.includes(d.tournamentId));
  };
  (prisma.marqueeDraft as any).update = async ({ where, data }: any) => {
    const d = Array.from(drafts.values()).find((x) => x.id === where.id);
    if (data.selectionMode) d.selectionMode = data.selectionMode;
    d.version += 1;
    return d;
  };
  (prisma.marqueeDraftCard as any).findMany = async () => [];
  (prisma.marqueeDraftCard as any).update = async ({ where, data }: any) => {
    for (const d of drafts.values()) {
      const card = d.cards.find((c: any) => c.id === where.id);
      if (card) {
        if ('playerId' in data) {
          card.playerId = data.playerId;
          card.player = data.playerId ? playersMap.get(data.playerId) || null : null;
        }
        if ('marqueeFee' in data) card.marqueeFee = data.marqueeFee;
        return card;
      }
    }
    return null;
  };
  (prisma.marqueeDirectAllocation as any).findMany = async () => [];
  (prisma.player as any).findMany = async ({ where }: any) =>
    Array.from(playersMap.values()).filter((p) => !where?.tournamentId || p.tournamentId === where.tournamentId);
  (prisma.player as any).findUnique = async ({ where }: any) => playersMap.get(where.id) || null;
  (prisma.player as any).update = async ({ where, data }: any) => {
    const p = playersMap.get(where.id);
    if (p) Object.assign(p, data);
    return p;
  };
  (prisma.team as any).findMany = async () => [];
  (prisma.team as any).count = async () => 2;
  (prisma.marqueeDraftAuditLog as any).create = async ({ data }: any) => data;
  (prisma as any).$queryRaw = async () => [];

  const app = createApp();
  const server = http.createServer(app);
  const ioServer = setupSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const socket = clientIo(`http://127.0.0.1:${port}`, { transports: ['websocket'] });

  try {
    await new Promise<void>((resolve) => socket.on('connect', () => resolve()));

    for (const cat of categories) {
      socket.emit(SOCKET_EVENTS.MARQUEE_JOIN, { tournamentId: cat.tid, categoryKey: cat.key });
      await new Promise((r) => setTimeout(r, 40));

      // Switch to DIRECT_ONLY showcase mode
      await MarqueeDraftService.confirmSelectionMode({
        draftId: `draft-${cat.key}`,
        selectionMode: 'DIRECT_ONLY',
        reason: 'Enable live card assignment visibility',
        actorId: 'admin-1'
      });

      const snapshots: any[] = [];
      const handler = (snap: any) => snapshots.push(snap);
      socket.on(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, handler);

      // Assign player 1 to Card #01 via API controller service
      const adminAfterAssign = await MarqueeDraftService.updateAdminCardPlayerAndPrice({
        draftId: `draft-${cat.key}`,
        cardId: `card-${cat.key}-1`,
        actorId: 'admin-1',
        playerId: cat.p1,
        marqueeFee: 32000,
        reason: 'Assign player 1 to card 1'
      });

      assert.ok(adminAfterAssign.cards[0].player?.photoUrl, 'Admin payload must include player photoUrl');
      assert.equal(adminAfterAssign.cards[0].player?.playerNumber, 7);

      // Reject duplicate assignment of player 1 to Card #02
      await assert.rejects(
        () =>
          MarqueeDraftService.updateAdminCardPlayerAndPrice({
            draftId: `draft-${cat.key}`,
            cardId: `card-${cat.key}-2`,
            actorId: 'admin-1',
            playerId: cat.p1,
            reason: 'Duplicate test'
          }),
        (err: any) => err?.statusCode === 409
      );

      // Spectator receives real-time Socket.IO snapshot showing assigned player on Card #01
      await new Promise((r) => setTimeout(r, 60));
      const latestSnap = snapshots[snapshots.length - 1];
      assert.ok(latestSnap, `Expected Socket.IO MARQUEE_STATE_SNAPSHOT for ${cat.key}`);
      assert.equal(latestSnap.cards[0].player?.fullName, `First ${cat.key} Player`);
      assert.equal(latestSnap.cards[0].player?.playerNumber, 7);
      assert.equal(latestSnap.cards[0].player?.playerCategory, cat.key);
      assert.equal(latestSnap.cards[1].player, null);

      // Change assignment to player 2 -> verify updated
      await MarqueeDraftService.updateAdminCardPlayerAndPrice({
        draftId: `draft-${cat.key}`,
        cardId: `card-${cat.key}-1`,
        actorId: 'admin-1',
        playerId: cat.p2,
        reason: 'Swap to second player'
      });
      const persistedAfterSwap = await MarqueeDraftService.getOwnerOrPublicState(cat.tid, cat.key, {
        role: 'SPECTATOR'
      });
      assert.equal(persistedAfterSwap.draft.cards[0].player?.fullName, `Second ${cat.key} Player`);

      // Unassign back to null -> verify unassigned state
      await MarqueeDraftService.updateAdminCardPlayerAndPrice({
        draftId: `draft-${cat.key}`,
        cardId: `card-${cat.key}-1`,
        actorId: 'admin-1',
        playerId: null,
        reason: 'Clear assignment'
      });
      const afterClear = await MarqueeDraftService.getAdminCardPlayers(cat.tid, cat.key);
      assert.equal(afterClear.cards[0].player, null);

      const currentDraft = drafts.get(cat.tid);
      const cardUpdate = {
        draftId: `draft-${cat.key}`,
        cardId: `card-${cat.key}-1`,
        actorId: 'admin-1',
        playerId: cat.p1,
        reason: 'Edit-state regression test'
      };

      currentDraft.status = 'REVEALED';
      currentDraft.revealedAt = new Date();
      await assert.rejects(
        () =>
          MarqueeDraftService.updateAdminCardPlayerAndPrice({
            ...cardUpdate,
            marqueeFee: 31000
          }),
        (err: any) => err?.statusCode === 409
      );

      currentDraft.status = 'REVEAL_IN_PROGRESS';
      currentDraft.revealedAt = null;
      await assert.rejects(
        () => MarqueeDraftService.updateAdminCardPlayerAndPrice(cardUpdate),
        (err: any) => err?.statusCode === 409
      );

      currentDraft.status = 'CONFIGURATION_IN_PROGRESS';
      currentDraft.finalizedAt = new Date();
      await assert.rejects(
        () => MarqueeDraftService.updateAdminCardPlayerAndPrice(cardUpdate),
        (err: any) => err?.statusCode === 409
      );

      currentDraft.finalizedAt = null;
      currentDraft.status = 'COMPLETED';
      await assert.rejects(
        () => MarqueeDraftService.updateAdminCardPlayerAndPrice(cardUpdate),
        (err: any) => err?.statusCode === 409
      );

      currentDraft.status = 'CONFIGURATION_IN_PROGRESS';
      await assert.rejects(
        () =>
          MarqueeDraftService.updateAdminCardPlayerAndPrice({
            ...cardUpdate,
            marqueeFee: 31000.5
          }),
        (err: any) => err?.statusCode === 400
      );
      await assert.rejects(
        () =>
          MarqueeDraftService.updateAdminCardPlayerAndPrice({
            ...cardUpdate,
            marqueeFee: -1
          }),
        (err: any) => err?.statusCode === 400
      );

      socket.off(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, handler);
    }
  } finally {
    socket.disconnect();
    await new Promise<void>((resolve) => ioServer.close(() => resolve()));
    await closeRedisClients().catch(() => {});
    (prisma as any).$transaction = orig.tx;
    (prisma.tournament as any).findUnique = orig.tFindUnique;
    (prisma.tournament as any).findFirst = orig.tFindFirst;
    (prisma.tournament as any).findMany = orig.tFindMany;
    (prisma.marqueeDraft as any).findUnique = orig.mdFindUnique;
    (prisma.marqueeDraft as any).findMany = orig.mdFindMany;
    (prisma.marqueeDraft as any).update = orig.mdUpdate;
    (prisma.marqueeDraftCard as any).findMany = orig.mdcFindMany;
    (prisma.marqueeDraftCard as any).update = orig.mdcUpdate;
    (prisma.marqueeDirectAllocation as any).findMany = orig.mdaFindMany;
    (prisma.player as any).findMany = orig.pFindMany;
    (prisma.player as any).findUnique = orig.pFindUnique;
    (prisma.player as any).update = orig.pUpdate;
    (prisma.team as any).findMany = orig.teamFindMany;
    (prisma.team as any).count = orig.teamCount;
    (prisma.marqueeDraftAuditLog as any).create = orig.auditCreate;
    (prisma.user as any).findUnique = orig.userFindUnique;
  }
});

test('OutboxWorker generates real 1199x1312 SOLD posters with original franchise logos across MEN, WOMEN, LEGENDS and Retry stays idempotent', async () => {
  const samplePurchases = [
    {
      id: 'pur-test-men-chv',
      lotId: 'lot-men-1',
      playerId: 'pl-men-1',
      teamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
      purchasePrice: BigInt(15000),
      isReversed: false,
      posterStatus: 'PENDING',
      posterUrl: null,
      posterTemplateRef: null,
      posterGeneratedAt: null,
      posterError: null,
      lot: { sequenceOrder: 1 },
      player: {
        id: 'pl-men-1',
        fullName: 'Aarav Patel',
        playerCategory: 'MEN',
        photoUrl: null,
        tournament: { id: 't-men', name: 'GOKUL CUP SEASON 2 - MEN' }
      },
      team: {
        id: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
        name: 'Chocovira Chargers',
        abbreviation: 'CHV',
        color: '#6D28D9',
        logoUrl: null, // tests automatic lookup from OFFICIAL_FRANCHISE_LOGO_ASSETS!
        tournamentId: 't-men'
      }
    },
    {
      id: 'pur-test-women-ssq',
      lotId: 'lot-women-1',
      playerId: 'pl-women-1',
      teamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
      purchasePrice: BigInt(18000),
      isReversed: false,
      posterStatus: 'PENDING',
      posterUrl: null,
      posterTemplateRef: null,
      posterGeneratedAt: null,
      posterError: null,
      lot: { sequenceOrder: 2 },
      player: {
        id: 'pl-women-1',
        fullName: 'Diya Shah',
        playerCategory: 'WOMEN',
        photoUrl: null,
        tournament: { id: 't-women', name: 'GOKUL CUP SEASON 2 - WOMEN' }
      },
      team: {
        id: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
        name: 'Sapphire Superqueens',
        abbreviation: 'SSQ',
        color: '#0EA5E9',
        logoUrl: '/images/franchises/60bd5f67-90cf-48df-bf01-c26d45dcf16f.jpeg',
        tournamentId: 't-women'
      }
    },
    {
      id: 'pur-test-legends-crw',
      lotId: 'lot-legends-1',
      playerId: 'pl-leg-1',
      teamId: 'b14af758-2756-472e-bfcd-30469d6cd47e',
      purchasePrice: BigInt(22000),
      isReversed: false,
      posterStatus: 'PENDING',
      posterUrl: null,
      posterTemplateRef: null,
      posterGeneratedAt: null,
      posterError: null,
      lot: { sequenceOrder: 3 },
      player: {
        id: 'pl-leg-1',
        fullName: 'Rajesh Gala',
        playerCategory: 'LEGENDS',
        photoUrl: null,
        tournament: { id: 't-legends', name: 'GOKUL CUP SEASON 2 - LEGENDS' }
      },
      team: {
        id: 'b14af758-2756-472e-bfcd-30469d6cd47e',
        name: 'Crown Warriors',
        abbreviation: 'CRW',
        color: '#D97706',
        logoUrl: '/images/franchises/b14af758-2756-472e-bfcd-30469d6cd47e.jpeg',
        tournamentId: 't-legends'
      }
    }
  ];

  const outboxRows = samplePurchases.map((p, idx) => ({
    id: `ob-${idx + 1}`,
    aggregateType: 'PURCHASE',
    aggregateId: p.id,
    eventType: 'PLAYER_SOLD',
    isProcessed: false,
    processedAt: null as Date | null,
    createdAt: new Date(),
    payload: {
      purchaseId: p.id,
      playerId: p.playerId,
      playerName: p.player.fullName,
      teamId: p.teamId,
      teamName: p.team.name,
      purchasePrice: Number(p.purchasePrice),
      auctionId: 'auc-1'
    }
  }));

  const orig = {
    purchaseFindUnique: prisma.purchase.findUnique,
    purchaseFindMany: prisma.purchase.findMany,
    purchaseUpdate: prisma.purchase.update,
    purchaseUpdateMany: prisma.purchase.updateMany,
    outboxFindMany: prisma.outboxEvent.findMany,
    outboxUpdate: prisma.outboxEvent.update,
    outboxUpdateMany: prisma.outboxEvent.updateMany,
    auctionFindUnique: prisma.auction.findUnique,
    tournamentFindUnique: prisma.tournament.findUnique,
    tournamentFindFirst: prisma.tournament.findFirst,
    playerFindUnique: prisma.player.findUnique,
    retainedFindMany: (prisma as any).retainedPlayer.findMany,
    userFindUnique: prisma.user.findUnique
  };

  (prisma.purchase as any).findUnique = async ({ where }: any) =>
    samplePurchases.find((p) => p.id === where.id) || null;
  (prisma.purchase as any).findMany = async () => samplePurchases.map((p) => ({ ...p, soldAt: new Date() }));
  (prisma.purchase as any).update = async ({ where, data }: any) => {
    const row = samplePurchases.find((p) => p.id === where.id);
    if (row) Object.assign(row, data);
    return row;
  };
  (prisma.purchase as any).updateMany = async ({ where, data }: any) => {
    let count = 0;
    for (const row of samplePurchases) {
      if (row.id === where.id && (!where.isReversed || row.isReversed === where.isReversed)) {
        Object.assign(row, data);
        count++;
      }
    }
    return { count };
  };
  (prisma.outboxEvent as any).findMany = async ({ where }: any) =>
    outboxRows.filter((o) => (where?.isProcessed === undefined ? true : o.isProcessed === where.isProcessed));
  (prisma.outboxEvent as any).update = async ({ where, data }: any) => {
    const row = outboxRows.find((o) => o.id === where.id);
    if (row) Object.assign(row, data);
    return row;
  };
  (prisma.outboxEvent as any).updateMany = async ({ where, data }: any) => {
    let count = 0;
    for (const o of outboxRows) {
      if (o.aggregateId === where.aggregateId && o.isProcessed === false) {
        Object.assign(o, data);
        count++;
      }
    }
    return { count };
  };
  (prisma.auction as any).findUnique = async () => ({ id: 'auc-1', tournamentId: 't-men' });
  (prisma.tournament as any).findUnique = async ({ where }: any) => ({
    id: where.id || 't-men',
    organizationId: 'org-1',
    isPublic: true,
    visibility: 'PUBLIC',
    status: 'LIVE',
    settings: { showPriceInPublic: true }
  });
  (prisma.tournament as any).findFirst = async () => ({
    id: 't-men',
    organizationId: 'org-1',
    isPublic: true,
    visibility: 'PUBLIC',
    status: 'LIVE',
    parentTournamentId: null,
    parentTournament: null,
    settings: { showPriceInPublic: true }
  });
  (prisma.player as any).findUnique = async () => null;
  (prisma as any).retainedPlayer.findMany = async () => [];
  (prisma.user as any).findUnique = async ({ where }: any) => ({
    id: where.id || 'admin-1',
    role: UserRole.SUPER_ADMIN,
    fullName: 'Test Admin',
    email: 'admin@auctionos.test',
    isActive: true,
    authorizedTournamentId: null,
    orgMemberships: []
  });

  const scratchDir =
    'C:/Users/prath/.gemini/antigravity/brain/c13ace56-6738-4416-8622-45e6d3373943/scratch/posters';
  fs.mkdirSync(scratchDir, { recursive: true });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;

  try {
    // 1. OutboxWorker processes all 3 PENDING purchases and awaits real poster rendering
    await processOutboxEvents();

    for (const p of samplePurchases) {
      assert.equal(p.posterStatus, 'READY', `Expected READY poster for ${p.id}, got ${p.posterStatus} (${p.posterError})`);
      const generatedFile = PosterService.getPosterFilePath(p.id);
      assert.ok(fs.existsSync(generatedFile), `Expected generated PNG at ${generatedFile}`);
      const buf = fs.readFileSync(generatedFile);
      // PNG magic bytes + width=1199 height=1312 IHDR check
      assert.equal(buf.readUInt32BE(0), 0x89504e47);
      assert.equal(buf.readUInt32BE(16), 1199);
      assert.equal(buf.readUInt32BE(20), 1312);
      // Save visual verification copy into conversation scratch dir
      fs.copyFileSync(generatedFile, path.join(scratchDir, `${p.id}.png`));
    }

    for (const ob of outboxRows) {
      assert.equal(ob.isProcessed, true, `Outbox event ${ob.id} must be PROCESSED`);
    }

    // 2. Test Retry endpoint idempotency + PNG download endpoint (without duplicating purchase)
    const token = signAdminToken();
    const retryRes = await fetch(`http://127.0.0.1:${port}/api/v1/posters/${samplePurchases[0].id}/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(retryRes.status, 200);
    const retryJson: any = await retryRes.json();
    assert.equal(retryJson.data.posterStatus, 'READY');
    assert.equal(retryJson.data.outboxStatus, 'PROCESSED');
    assert.equal(samplePurchases.length, 3, 'Retry must never duplicate purchases');

    // Verify PNG download endpoint serves valid image/png bytes
    const pngRes = await fetch(`http://127.0.0.1:${port}/api/v1/posters/${samplePurchases[0].id}.png`);
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get('content-type'), 'image/png');
    const pngBytes = Buffer.from(await pngRes.arrayBuffer());
    assert.equal(pngBytes.readUInt32BE(0), 0x89504e47);

    // Verify auction poster status list returns READY + PROCESSED + resolved winningTeamLogoUrl
    const listRes = await fetch(`http://127.0.0.1:${port}/api/v1/posters/auction/auc-1`);
    assert.equal(listRes.status, 200);
    const listJson: any = await listRes.json();
    assert.equal(listJson.data.length, 3);
    assert.equal(
      listJson.data[0].winningTeamLogoUrl,
      '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg'
    );
    assert.equal(listJson.data[0].outboxStatus, 'PROCESSED');
  } finally {
    // Clean up test PNG artifacts from API storage directory
    for (const p of samplePurchases) {
      const f = PosterService.getPosterFilePath(p.id);
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedisClients().catch(() => {});
    (prisma.purchase as any).findUnique = orig.purchaseFindUnique;
    (prisma.purchase as any).findMany = orig.purchaseFindMany;
    (prisma.purchase as any).update = orig.purchaseUpdate;
    (prisma.purchase as any).updateMany = orig.purchaseUpdateMany;
    (prisma.outboxEvent as any).findMany = orig.outboxFindMany;
    (prisma.outboxEvent as any).update = orig.outboxUpdate;
    (prisma.outboxEvent as any).updateMany = orig.outboxUpdateMany;
    (prisma.auction as any).findUnique = orig.auctionFindUnique;
    (prisma.tournament as any).findUnique = orig.tournamentFindUnique;
    (prisma.tournament as any).findFirst = orig.tournamentFindFirst;
    (prisma.player as any).findUnique = orig.playerFindUnique;
    (prisma as any).retainedPlayer.findMany = orig.retainedFindMany;
    (prisma.user as any).findUnique = orig.userFindUnique;
  }
});
