import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as ioClient, Socket } from 'socket.io-client';
import { prisma } from '@auctionos/database';
import {
  AuctionMode,
  AuctionStatus,
  BidSource,
  CricketRole,
  LotStatus,
  SOCKET_EVENTS,
  TournamentStatus,
  UserRole
} from '@auctionos/shared';
import { createApp } from '../app';
import { setupSocketServer } from '../sockets/socketServer';
import {
  AuctionService,
  computeNextSoldAudioSegment,
  DEFAULT_SOLD_AUDIO_DURATION_SECONDS
} from '../modules/auctions/auctionService';
import { ExcelImportService } from '../modules/imports/importService';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 6000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

test('computeNextSoldAudioSegment progresses 4s slices, clamps final slice, and wraps to 0:00', () => {
  const s1 = computeNextSoldAudioSegment({ currentCursorSeconds: 0, durationSeconds: 157.776, playCount: 0 });
  assert.equal(s1.segmentStart, 0);
  assert.equal(s1.segmentEnd, 4);
  assert.equal(s1.nextCursor, 4);
  assert.equal(s1.playCount, 1);

  const s2 = computeNextSoldAudioSegment({ currentCursorSeconds: s1.nextCursor, durationSeconds: 157.776, playCount: s1.playCount });
  assert.equal(s2.segmentStart, 4);
  assert.equal(s2.segmentEnd, 8);
  assert.equal(s2.nextCursor, 8);
  assert.equal(s2.playCount, 2);

  const partial = computeNextSoldAudioSegment({ currentCursorSeconds: 156, durationSeconds: 157.776, playCount: 39 });
  assert.equal(partial.segmentStart, 156);
  assert.equal(partial.segmentEnd, 157.776);
  assert.equal(partial.nextCursor, 0);
  assert.equal(partial.playCount, 40);

  const wrapped = computeNextSoldAudioSegment({ currentCursorSeconds: partial.nextCursor, durationSeconds: 157.776, playCount: partial.playCount });
  assert.equal(wrapped.segmentStart, 0);
  assert.equal(wrapped.segmentEnd, 4);
  assert.equal(wrapped.playCount, 41);
});

test('End-to-End Integration: Marquee Excel Import, Manual Card Allocation, Regular Pool Exclusion, Purse Overbid Rejection & Sequential SOLD Audio', async () => {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  let hostSocket: Socket | null = null;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  try {
    const hostUser = await prisma.user.create({
      data: {
        email: `nf_host_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'NewFeatures Host',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        isVerified: true
      }
    });
    createdUserIds.push(hostUser.id);

    const org = await prisma.organization.create({
      data: {
        name: `NF Test Org ${unique}`,
        slug: `nf-org-${unique}`
      }
    });
    createdOrgId = org.id;

    const tournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `Gokul Cup Test ${unique}`,
        slug: `gokul-nf-${unique}`,
        categoryLabel: "Men's",
        status: TournamentStatus.LIVE,
        isPublic: true,
        settings: {
          create: {
            initialPurse: BigInt(100000),
            minSquadLimit: 2,
            maxSquadLimit: 5,
            minBasePrice: BigInt(5000)
          }
        }
      }
    });

    const owner1 = await prisma.user.create({
      data: {
        email: `nf_owner1_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Owner 1',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true,
        authorizedTournamentId: tournament.id
      }
    });
    createdUserIds.push(owner1.id);

    const owner2 = await prisma.user.create({
      data: {
        email: `nf_owner2_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Owner 2',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true,
        authorizedTournamentId: tournament.id
      }
    });
    createdUserIds.push(owner2.id);

    const team1 = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name: 'Mumbai Strikers',
        abbreviation: 'MS',
        initialPurse: BigInt(100000),
        remainingPurse: BigInt(100000),
        memberships: {
          create: { userId: owner1.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
        }
      }
    });

    const team2 = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name: 'Royal Challengers',
        abbreviation: 'RC',
        initialPurse: BigInt(100000),
        remainingPurse: BigInt(100000),
        memberships: {
          create: { userId: owner2.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
        }
      }
    });

    // Validate Excel player rows with Is Marquee and Marquee Card No
    const excelValidation = await ExcelImportService.validatePlayerRows(
      tournament.id,
      ['Player Name', 'Category', 'Role', 'Base Price', 'Is Marquee', 'Marquee Card No'],
      [
        { 'Player Name': 'Rohit Star', Category: 'Men', Role: 'Batsman', 'Base Price': 20000, 'Is Marquee': 'YES', 'Marquee Card No': 1 },
        { 'Player Name': 'Virat Star', Category: 'Men', Role: 'Batsman', 'Base Price': 20000, 'Is Marquee': 'YES', 'Marquee Card No': 2 },
        { 'Player Name': 'Valid Regular', Category: 'Men', Role: 'Bowler', 'Base Price': 5000, 'Is Marquee': 'NO', 'Marquee Card No': '' },
        { 'Player Name': 'Invalid Card Regular', Category: 'Men', Role: 'Bowler', 'Base Price': 5000, 'Is Marquee': 'NO', 'Marquee Card No': 3 },
        { 'Player Name': 'Dup Card Marquee', Category: 'Men', Role: 'All-Rounder', 'Base Price': 20000, 'Is Marquee': 'YES', 'Marquee Card No': 1 }
      ]
    );

    assert.equal(excelValidation.parsedRows[0].isValid, true);
    assert.equal(excelValidation.parsedRows[0].mapped.isMarquee, true);
    assert.equal(excelValidation.parsedRows[0].mapped.marqueeCardNo, 1);

    assert.equal(excelValidation.parsedRows[2].isValid, true);
    assert.equal(excelValidation.parsedRows[2].mapped.isMarquee, false);

    assert.equal(excelValidation.parsedRows[3].isValid, false);
    assert.ok(excelValidation.parsedRows[3].errors.some((e) => e.toLowerCase().includes('marquee card no')));

    assert.equal(excelValidation.parsedRows[4].isValid, false);
    assert.ok(excelValidation.parsedRows[4].errors.some((e) => e.toLowerCase().includes('duplicate')));

    // Create 2 Marquee players & 3 Regular players in DB
    const [mPlayer1, mPlayer2] = await Promise.all([
      prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: 1,
          fullName: 'Marquee Icon One',
          role: CricketRole.BATSMAN,
          playerCategory: 'Men',
          isMarquee: true,
          marqueeCardNo: 1,
          basePrice: BigInt(20000),
          isActive: true
        }
      }),
      prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: 2,
          fullName: 'Marquee Icon Two',
          role: CricketRole.ALL_ROUNDER,
          playerCategory: 'Men',
          isMarquee: true,
          marqueeCardNo: 2,
          basePrice: BigInt(20000),
          isActive: true
        }
      }),
      prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: 3,
          fullName: 'Regular Player Alpha',
          role: CricketRole.BOWLER,
          playerCategory: 'Men',
          isMarquee: false,
          basePrice: BigInt(5000),
          isActive: true
        }
      }),
      prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: 4,
          fullName: 'Regular Player Beta',
          role: CricketRole.WICKET_KEEPER,
          playerCategory: 'Men',
          isMarquee: false,
          basePrice: BigInt(5000),
          isActive: true
        }
      }),
      prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: 5,
          fullName: 'Regular Player Gamma',
          role: CricketRole.BATSMAN,
          playerCategory: 'Men',
          isMarquee: false,
          basePrice: BigInt(5000),
          isActive: true
        }
      })
    ]);

    // Boot Express + Socket.IO server
    const app = createApp();
    httpServer = http.createServer(app);
    ioServer = setupSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', () => resolve()));
    const address = httpServer.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    const hostToken = jwt.sign({ id: hostUser.id }, config.jwtSecret, { expiresIn: '1h' });
    const owner1Token = jwt.sign({ id: owner1.id }, config.jwtSecret, { expiresIn: '1h' });

    const apiFetch = async (path: string, method: string, token: string, body?: any) => {
      const res = await fetch(`${baseUrl}/api/v1${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const json = (await res.json()) as any;
      return { status: res.status, json };
    };

    // --- PART A: Host Manual Mystery Card Allocation ---
    const configRes = await apiFetch(
      `/marquee-draft/host/tournaments/${tournament.id}/configure`,
      'POST',
      hostToken,
      {
        categoryKey: 'MEN',
        allocationFee: 20000,
        isPublicVisible: true,
        participatingTeamIds: [team1.id, team2.id],
        assignments: [
          { cardNumber: 1, playerId: mPlayer1.id },
          { cardNumber: 2, playerId: mPlayer2.id }
        ]
      }
    );
    assert.equal(configRes.status, 200);
    const draftId = configRes.json.data.draft.id;

    const lockRes = await apiFetch(`/marquee-draft/host/drafts/${draftId}/lock`, 'POST', hostToken, {});
    assert.equal(lockRes.status, 200);

    const drawRes = await apiFetch(`/marquee-draft/host/drafts/${draftId}/draw-order`, 'POST', hostToken, {});
    assert.equal(drawRes.status, 200);
    const orderedTeamIds: string[] = drawRes.json.data.selectionOrder.map((o: any) => o.teamId);
    const firstTurnTeamId = orderedTeamIds[0];
    const secondTurnTeamId = orderedTeamIds[1];

    const startRes = await apiFetch(`/marquee-draft/host/drafts/${draftId}/start-selection`, 'POST', hostToken, {});
    assert.equal(startRes.status, 200);

    const card01 = startRes.json.data.cards.find((c: any) => c.cardNumber === 1);
    const card02 = startRes.json.data.cards.find((c: any) => c.cardNumber === 2);

    // 1. Owner cannot call host manual-allocate
    const ownerForbidden = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/manual-allocate`,
      'POST',
      owner1Token,
      { teamId: firstTurnTeamId, cardId: card01.id }
    );
    assert.equal(ownerForbidden.status, 403);

    // 2. Out-of-turn team rejected without explicit override
    const outOfTurnBlocked = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/manual-allocate`,
      'POST',
      hostToken,
      { teamId: secondTurnTeamId, cardId: card01.id }
    );
    assert.equal(outOfTurnBlocked.status, 409);

    // 3. Host manually allocates Card 01 to current-turn Team 1
    const manualSuccess = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/manual-allocate`,
      'POST',
      hostToken,
      {
        teamId: firstTurnTeamId,
        cardId: card01.id,
        reason: 'Franchise owner network timeout'
      }
    );
    assert.equal(manualSuccess.status, 200);
    const manualDraft1 = manualSuccess.json.data.draft || manualSuccess.json.data;
    assert.equal(manualDraft1.currentTurnPosition, 2);
    assert.equal(manualDraft1.currentTurnTeamId, secondTurnTeamId);

    const updatedCard01 = manualDraft1.cards.find((c: any) => c.id === card01.id);
    assert.equal(updatedCard01.status, 'SELECTED');
    assert.equal(updatedCard01.selectedByTeamId, firstTurnTeamId);
    assert.equal(updatedCard01.allocationMethod, 'MANUAL');

    // Public state must still hide identity prior to reveal
    const publicBeforeReveal = await apiFetch(
      `/marquee-draft/public/tournaments/${tournament.id}?category=MEN`,
      'GET',
      hostToken
    );
    assert.equal(publicBeforeReveal.status, 200);
    const pubDraft = publicBeforeReveal.json.data.draft || publicBeforeReveal.json.data;
    const pubCard01 = pubDraft.cards.find((c: any) => c.id === card01.id);
    assert.equal(pubCard01.playerId, null);
    assert.equal(pubCard01.player, null);

    // 4. Duplicate card allocation rejected
    const dupCardAttempt = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/manual-allocate`,
      'POST',
      hostToken,
      { teamId: secondTurnTeamId, cardId: card01.id }
    );
    assert.equal(dupCardAttempt.status, 409);

    // 5. Complete second turn with Card 02 and trigger Grand Reveal
    const manualSecond = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/manual-allocate`,
      'POST',
      hostToken,
      {
        teamId: secondTurnTeamId,
        cardId: card02.id,
        reason: 'Host fallback completion'
      }
    );
    assert.equal(manualSecond.status, 200);

    const revealRes = await apiFetch(`/marquee-draft/host/drafts/${draftId}/reveal`, 'POST', hostToken, {});
    assert.equal(revealRes.status, 200);
    const revealedDraft = revealRes.json.data.draft || revealRes.json.data;
    assert.equal(revealedDraft.allocations.length, 2);
    assert.equal(revealedDraft.isFinalized, false);

    // Stage B: Finalize marquee allocations to deduct ₹20k purses and mark players MARQUEE_ALLOCATED
    const finalizeRes = await apiFetch(
      `/marquee-draft/host/drafts/${draftId}/finalize`,
      'POST',
      hostToken,
      {}
    );
    assert.equal(finalizeRes.status, 200);
    const finalizedDraft = finalizeRes.json.data.draft || finalizeRes.json.data;
    assert.equal(finalizedDraft.isFinalized, true);
    const publicManualAlloc = finalizedDraft.allocations.find((a: any) => a.cardId === card01.id);
    assert.equal(publicManualAlloc.allocationMethod, 'MANUAL');

    // Host workspace retains private reason & actor audit fields + TeamPurchase created for squads
    const hostPostReveal = await apiFetch(
      `/marquee-draft/host/tournaments/${tournament.id}?category=MEN`,
      'GET',
      hostToken
    );
    assert.equal(hostPostReveal.status, 200);
    const hostManualAlloc = hostPostReveal.json.data.draft.allocations.find(
      (a: any) => a.cardId === card01.id
    );
    assert.equal(hostManualAlloc.allocationMethod, 'MANUAL');
    assert.equal(hostManualAlloc.allocationReason, 'Franchise owner network timeout');
    assert.equal(hostManualAlloc.allocatedByUserId, hostUser.id);
    assert.ok(hostPostReveal.json.data.auditLogs.length >= 2);

    // --- PART B: Regular Auction Pool Exclusion + Overbid Rejection + Sequential SOLD Audio ---
    const auction = await prisma.auction.create({
      data: {
        tournamentId: tournament.id,
        name: `Men Regular Auction ${unique}`,
        status: AuctionStatus.DRAFT,
        mode: AuctionMode.HYBRID,
        rules: { create: { minSquadLimit: 2, maxSquadLimit: 5, minBasePrice: BigInt(5000) } }
      }
    });

    await AuctionService.startAuction(auction.id);
    const lots = await prisma.auctionLot.findMany({ where: { auctionId: auction.id } });
    // Only the 3 regular players should be in lots (the 2 marquee players MUST be excluded!)
    assert.equal(lots.length, 3);
    assert.ok(!lots.some((l) => l.playerId === mPlayer1.id || l.playerId === mPlayer2.id));

    hostSocket = ioClient(baseUrl, {
      auth: { token: hostToken },
      transports: ['websocket']
    });
    await new Promise<void>((resolve) =>
      hostSocket!.connected ? resolve() : hostSocket!.once('connect', () => resolve())
    );
    const joinSnapshotPromise = waitForEvent<any>(hostSocket, SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT);
    hostSocket.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId: auction.id });
    await joinSnapshotPromise;

    // Activate Lot 1 and mark UNSOLD -> audio cursor MUST stay at 0
    await prisma.auctionLot.update({
      where: { id: lots[0].id },
      data: { status: LotStatus.ACTIVE, currentBid: lots[0].basePrice, startedAt: new Date() }
    });
    await AuctionService.markUnsold(auction.id, lots[0].id);
    const afterUnsoldAuction = await prisma.auction.findUnique({ where: { id: auction.id } });
    assert.equal(afterUnsoldAuction?.soldAudioCursorSeconds, 0);
    assert.equal(afterUnsoldAuction?.soldAudioPlayCount, 0);

    // Activate Lot 2 -> attempt overbid beyond maximumBid (Team 1 has 80,000 remaining after marquee 20k, needs 3 more slots * 5,000 = 15,000 hold => maxBid = 65,000)
    await prisma.auctionLot.update({
      where: { id: lots[1].id },
      data: { status: LotStatus.ACTIVE, currentBid: BigInt(5000), startedAt: new Date() }
    });
    await assert.rejects(
      async () => {
        await AuctionService.placeBid({
          auctionId: auction.id,
          lotId: lots[1].id,
          teamId: team1.id,
          bidAmount: 70000,
          bidSource: BidSource.HOST_MANUAL
        });
      },
      (err: any) => String(err.message).toLowerCase().includes('maximum allowed bid')
    );

    // Place valid bid + execute SOLD 1 -> plays 0:00-0:04 & emits light audioSegment on PLAYER_SOLD
    await AuctionService.placeBid({
      auctionId: auction.id,
      lotId: lots[1].id,
      teamId: team1.id,
      bidAmount: 10000,
      bidSource: BidSource.HOST_MANUAL
    });

    const soldEvent1Promise = waitForEvent<any>(
      hostSocket,
      SOCKET_EVENTS.PLAYER_SOLD,
      (payload) => payload?.lotId === lots[1].id
    );
    const sale1 = await AuctionService.markSold(auction.id, lots[1].id, team1.id, 10000);
    const soldEvent1 = await soldEvent1Promise;

    assert.equal(sale1.audioSegment.segmentStart, 0);
    assert.equal(sale1.audioSegment.segmentEnd, 4);
    assert.equal(sale1.audioSegment.nextCursor, 4);
    assert.equal(soldEvent1.audioSegment.eventId, sale1.id);
    assert.equal(soldEvent1.audioSegment.segmentStart, 0);
    assert.equal(soldEvent1.audioSegment.durationSeconds, 157);

    // Activate Lot 3 + execute SOLD 2 -> plays 0:04-0:08
    await prisma.auctionLot.update({
      where: { id: lots[2].id },
      data: { status: LotStatus.ACTIVE, currentBid: BigInt(5000), startedAt: new Date() }
    });
    await AuctionService.placeBid({
      auctionId: auction.id,
      lotId: lots[2].id,
      teamId: team2.id,
      bidAmount: 12000,
      bidSource: BidSource.HOST_MANUAL
    });
    const sale2 = await AuctionService.markSold(auction.id, lots[2].id, team2.id, 12000);
    assert.equal(sale2.audioSegment.segmentStart, 4);
    assert.equal(sale2.audioSegment.segmentEnd, 8);
    assert.equal(sale2.audioSegment.nextCursor, 8);
    assert.equal(sale2.audioSegment.playCount, 2);

    // Snapshot preserves persisted cursor across page refresh
    const snapshotAfterSales = await AuctionService.getSnapshot(auction.id);
    assert.ok(snapshotAfterSales);
    assert.equal(snapshotAfterSales.soldAudioCursorSeconds, 8);
    assert.equal(snapshotAfterSales.soldAudioPlayCount, 2);
  } finally {
    hostSocket?.disconnect();
    await new Promise<void>((resolve) => {
      if (ioServer) ioServer.close(() => resolve());
      else resolve();
    });
    await new Promise<void>((resolve) => {
      if (httpServer) httpServer.close(() => resolve());
      else resolve();
    });
    await closeRedisClients();
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
});
