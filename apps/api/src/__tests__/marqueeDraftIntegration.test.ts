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
import { MarqueeDraftService } from '../modules/marqueeDraft/marqueeDraftService';
import { AuctionService } from '../modules/auctions/auctionService';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 7000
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

async function apiJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string | null,
  body?: any
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('Mystery Marquee Player Draft: End-to-End RBAC, Privacy, Concurrency, Socket.IO & Squad Integration', async () => {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  const sockets: Socket[] = [];
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  try {
    // 1. Provision isolated Event Series (Gokul-style) with Men's (10 teams, 10+2 players) and Women's (5 teams, 5+2 players)
    const hostUser = await prisma.user.create({
      data: {
        email: `mq_host_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Marquee Host',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        isVerified: true
      }
    });
    createdUserIds.push(hostUser.id);

    const org = await prisma.organization.create({
      data: {
        name: `Marquee Test Org ${unique}`,
        slug: `mq-test-org-${unique}`
      }
    });
    createdOrgId = org.id;

    const parentTournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `Gokul Cup Test ${unique}`,
        slug: `gokul-mq-${unique}`,
        isEventSeries: true,
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        settings: { create: { initialPurse: BigInt(200000), minSquadLimit: 5, maxSquadLimit: 12 } }
      }
    });

    const mensTournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        parentTournamentId: parentTournament.id,
        categoryLabel: "Men's",
        name: `Gokul Cup Men's ${unique}`,
        slug: `gokul-mens-${unique}`,
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        settings: {
          create: { initialPurse: BigInt(200000), minSquadLimit: 5, maxSquadLimit: 12, minBasePrice: BigInt(2000) }
        }
      }
    });

    const womensTournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        parentTournamentId: parentTournament.id,
        categoryLabel: "Women's",
        name: `Gokul Cup Women's ${unique}`,
        slug: `gokul-womens-${unique}`,
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        settings: {
          create: { initialPurse: BigInt(100000), minSquadLimit: 4, maxSquadLimit: 10, minBasePrice: BigInt(1000) }
        }
      }
    });

    // Create 10 Men's franchises & owners
    const mensTeams: Array<{ id: string; name: string; ownerId: string; ownerToken: string }> = [];
    for (let i = 1; i <= 10; i++) {
      const owner = await prisma.user.create({
        data: {
          email: `mq_m_owner_${i}_${unique}@test.auctionos.local`,
          passwordHash: 'test-hash',
          fullName: `Men Owner ${i}`,
          role: UserRole.TEAM_OWNER,
          isActive: true,
          isVerified: true,
          authorizedTournamentId: mensTournament.id
        }
      });
      createdUserIds.push(owner.id);

      const team = await prisma.team.create({
        data: {
          tournamentId: mensTournament.id,
          name: `Men Franchise ${i}`,
          abbreviation: `MF${i}`,
          initialPurse: BigInt(200000),
          remainingPurse: BigInt(200000),
          memberships: {
            create: { userId: owner.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
          }
        }
      });

      mensTeams.push({
        id: team.id,
        name: team.name,
        ownerId: owner.id,
        ownerToken: jwt.sign({ id: owner.id }, config.jwtSecret, { expiresIn: '1h' })
      });
    }

    // Create 5 Women's franchises & owners
    const womensTeams: Array<{ id: string; name: string; ownerId: string; ownerToken: string }> = [];
    for (let i = 1; i <= 5; i++) {
      const owner = await prisma.user.create({
        data: {
          email: `mq_w_owner_${i}_${unique}@test.auctionos.local`,
          passwordHash: 'test-hash',
          fullName: `Women Owner ${i}`,
          role: UserRole.TEAM_OWNER,
          isActive: true,
          isVerified: true,
          authorizedTournamentId: womensTournament.id
        }
      });
      createdUserIds.push(owner.id);

      const team = await prisma.team.create({
        data: {
          tournamentId: womensTournament.id,
          name: `Women Franchise ${i}`,
          abbreviation: `WF${i}`,
          initialPurse: BigInt(100000),
          remainingPurse: BigInt(100000),
          memberships: {
            create: { userId: owner.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
          }
        }
      });

      womensTeams.push({
        id: team.id,
        name: team.name,
        ownerId: owner.id,
        ownerToken: jwt.sign({ id: owner.id }, config.jwtSecret, { expiresIn: '1h' })
      });
    }

    // Create 12 Men's players (10 marquee + 2 regular) & 1 Auction with queued lots
    const mensPlayers: Array<{ id: string; fullName: string }> = [];
    for (let i = 1; i <= 12; i++) {
      const p = await prisma.player.create({
        data: {
          tournamentId: mensTournament.id,
          playerNumber: i,
          fullName: `Men Star ${i}`,
          role: CricketRole.ALL_ROUNDER,
          playerCategory: i <= 10 ? "Men's Marquee" : "Men's Regular",
          basePrice: BigInt(2000),
          isActive: true
        }
      });
      mensPlayers.push({ id: p.id, fullName: p.fullName });
    }

    const mensAuction = await prisma.auction.create({
      data: {
        tournamentId: mensTournament.id,
        name: `Men's Auction ${unique}`,
        mode: AuctionMode.HYBRID,
        status: AuctionStatus.READY,
        rules: { create: { minSquadLimit: 5, maxSquadLimit: 12, minBasePrice: BigInt(2000) } }
      }
    });

    for (let i = 0; i < mensPlayers.length; i++) {
      await prisma.auctionLot.create({
        data: {
          auctionId: mensAuction.id,
          playerId: mensPlayers[i].id,
          sequenceOrder: i + 1,
          basePrice: BigInt(2000),
          status: LotStatus.QUEUED
        }
      });
    }

    // Create 7 Women's players (5 marquee + 2 extra for correction test)
    const womensPlayers: Array<{ id: string; fullName: string }> = [];
    for (let i = 1; i <= 7; i++) {
      const p = await prisma.player.create({
        data: {
          tournamentId: womensTournament.id,
          playerNumber: i,
          fullName: `Women Star ${i}`,
          role: CricketRole.BATSMAN,
          playerCategory: "Women's Marquee",
          basePrice: BigInt(1000),
          isActive: true
        }
      });
      womensPlayers.push({ id: p.id, fullName: p.fullName });
    }

    // Create 1 Women's player inside Men's tournament to verify category mismatch rejection
    const wrongCatPlayer = await prisma.player.create({
      data: {
        tournamentId: mensTournament.id,
        playerNumber: 99,
        fullName: 'Wrong Category Player',
        role: CricketRole.BOWLER,
        playerCategory: "Women's",
        basePrice: BigInt(2000),
        isActive: true
      }
    });

    // Spin up real Express + Socket.IO server
    const app = createApp();
    httpServer = http.createServer(app);
    ioServer = setupSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const hostToken = jwt.sign({ id: hostUser.id }, config.jwtSecret, { expiresIn: '1h' });

    // =========================================================================
    // TEST 1: Setup Validation & RBAC Protection
    // =========================================================================

    // Owner cannot access host workspace
    const ownerHostAttempt = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/host/tournaments/${parentTournament.id}?category=MEN`,
      mensTeams[0].ownerToken
    );
    assert.equal(ownerHostAttempt.status, 403);

    // Spectator cannot access draft when isPublicVisible is false
    const spectatorBlocked = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${parentTournament.id}?category=MEN`
    );
    assert.equal(spectatorBlocked.status, 403);

    // Duplicate player mapping rejected
    const dupRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${parentTournament.id}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: mensTeams.map((t) => t.id),
        assignments: mensTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: mensPlayers[0].id // duplicate!
        }))
      }
    );
    assert.equal(dupRes.status, 400);

    // Category mismatch rejected (Women's player in Men's draft)
    const wrongCatRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${parentTournament.id}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: mensTeams.map((t) => t.id),
        assignments: mensTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: idx === 0 ? wrongCatPlayer.id : mensPlayers[idx].id
        }))
      }
    );
    assert.equal(wrongCatRes.status, 400);

    // Incomplete mapping cannot be locked
    const incompleteSave = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${parentTournament.id}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: mensTeams.map((t) => t.id),
        assignments: mensTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: idx < 9 ? mensPlayers[idx].id : null
        }))
      }
    );
    assert.equal(incompleteSave.status, 200);
    const incompleteDraftId = incompleteSave.json.data.draft.id;

    const lockIncomplete = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${incompleteDraftId}/lock`,
      hostToken,
      {}
    );
    assert.equal(lockIncomplete.status, 400);

    // Complete & valid Men's configuration (10 franchises, 10 cards, 10 players, ₹0 fee)
    const mensConfigRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${parentTournament.id}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: mensTeams.map((t) => t.id),
        assignments: mensTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: mensPlayers[idx].id
        })),
        allocationFee: 0,
        cardBackImageUrl: '/api/v1/marquee-draft/assets/marquee_sample.png',
        isPublicVisible: true
      }
    );
    assert.equal(mensConfigRes.status, 200);
    const mensDraftId = mensConfigRes.json.data.draft.id;

    // Lock Men's configuration
    const lockMensRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/lock`,
      hostToken,
      {}
    );
    assert.equal(lockMensRes.status, 200);
    assert.equal(lockMensRes.json.data.status, 'CONFIGURATION_LOCKED');

    // Configure & lock Women's independently (5 franchises, 5 cards, 5 players, ₹10,000 fee)
    const womensConfigRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${parentTournament.id}/configure`,
      hostToken,
      {
        categoryKey: 'WOMEN',
        participatingTeamIds: womensTeams.map((t) => t.id),
        assignments: womensTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: womensPlayers[idx].id
        })),
        allocationFee: 10000,
        isPublicVisible: false
      }
    );
    assert.equal(womensConfigRes.status, 200);
    const womensDraftId = womensConfigRes.json.data.draft.id;

    const lockWomensRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/lock`,
      hostToken,
      {}
    );
    assert.equal(lockWomensRes.status, 200);

    // =========================================================================
    // TEST 2: Zero Player Leakage Pre-Reveal (REST + Socket.IO)
    // =========================================================================
    const ownerStatePre = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/owner/tournaments/${parentTournament.id}?category=MEN`,
      mensTeams[0].ownerToken
    );
    assert.equal(ownerStatePre.status, 200);
    assert.equal(ownerStatePre.json.data.draft.totalFranchises, 10);
    assert.equal(ownerStatePre.json.data.draft.totalCards, 10);
    for (const c of ownerStatePre.json.data.draft.cards) {
      assert.equal(c.playerId, null);
      assert.equal(c.player, null);
    }

    // Connect Owner 1, Owner 2, Host, AND an unauthenticated Spectator Socket.IO client to Men's room
    const owner1Socket = ioClient(baseUrl, {
      auth: { token: mensTeams[0].ownerToken, teamId: mensTeams[0].id },
      transports: ['websocket']
    });
    const owner2Socket = ioClient(baseUrl, {
      auth: { token: mensTeams[1].ownerToken, teamId: mensTeams[1].id },
      transports: ['websocket']
    });
    const hostSocket = ioClient(baseUrl, {
      auth: { token: hostToken },
      transports: ['websocket']
    });
    const spectatorSocket = ioClient(baseUrl, {
      transports: ['websocket']
    });
    sockets.push(owner1Socket, owner2Socket, hostSocket, spectatorSocket);

    await Promise.all(
      [owner1Socket, owner2Socket, hostSocket, spectatorSocket].map(
        (s) => new Promise<void>((res) => (s.connected ? res() : s.once('connect', () => res())))
      )
    );

    const joinPromises = [owner1Socket, owner2Socket, hostSocket, spectatorSocket].map((s) =>
      waitForEvent(s, SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT)
    );
    for (const s of [owner1Socket, owner2Socket, hostSocket, spectatorSocket]) {
      s.emit(SOCKET_EVENTS.MARQUEE_JOIN, {
        tournamentId: mensTournament.id,
        categoryKey: 'MEN'
      });
    }
    const [joinSnap1, joinSnap2, joinHostSnap, joinSpecSnap] = await Promise.all(joinPromises);
    assert.equal(joinSnap1.cards[0].player, null);
    assert.equal(joinSnap2.cards[0].playerId, null);
    assert.equal(joinHostSnap.cards[0].player, null);
    assert.equal(joinSpecSnap.cards[0].player, null);
    assert.equal(joinSpecSnap.cards[0].playerId, null);

    // =========================================================================
    // TEST 3: Cryptographic Random Draw + Concurrent Draw Race Protection
    // =========================================================================
    const ownerDrawBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/draw-order`,
      mensTeams[0].ownerToken,
      {}
    );
    assert.equal(ownerDrawBlocked.status, 403);

    const ceremonyPromise = waitForEvent(owner1Socket, SOCKET_EVENTS.MARQUEE_CEREMONY_STARTED);
    const specCeremonyPromise = waitForEvent(spectatorSocket, SOCKET_EVENTS.MARQUEE_CEREMONY_STARTED);

    // Fire 2 simultaneous draw requests -> exactly ONE succeeds (200), ONE fails (409)
    const [drawA, drawB] = await Promise.all([
      apiJson(baseUrl, 'POST', `/marquee-draft/host/drafts/${mensDraftId}/draw-order`, hostToken, {}),
      apiJson(baseUrl, 'POST', `/marquee-draft/host/drafts/${mensDraftId}/draw-order`, hostToken, {})
    ]);
    const drawStatuses = [drawA.status, drawB.status].sort();
    assert.deepEqual(drawStatuses, [200, 409]);

    const [ceremonyPayload, specCeremonyPayload] = await Promise.all([
      ceremonyPromise,
      specCeremonyPromise
    ]);
    assert.equal(ceremonyPayload.selectionOrder.length, 10);
    assert.deepEqual(
      specCeremonyPayload.selectionOrder.map((o: any) => o.teamId),
      ceremonyPayload.selectionOrder.map((o: any) => o.teamId)
    );
    let drawnOrder = ceremonyPayload.selectionOrder;
    const uniqueTeamSet = new Set(drawnOrder.map((o: any) => o.teamId));
    const uniquePosSet = new Set(drawnOrder.map((o: any) => o.position));
    assert.equal(uniqueTeamSet.size, 10);
    assert.deepEqual(Array.from(uniquePosSet).sort((a: any, b: any) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    // Persistence check on reload
    const reloadState = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/owner/tournaments/${parentTournament.id}?category=MEN`,
      mensTeams[0].ownerToken
    );
    assert.deepEqual(
      reloadState.json.data.draft.selectionOrder.map((o: any) => o.teamId),
      drawnOrder.map((o: any) => o.teamId)
    );

    // Draw Women's order independently -> 5 unique positions
    const drawWomensRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/draw-order`,
      hostToken,
      {}
    );
    assert.equal(drawWomensRes.status, 200);
    assert.equal(drawWomensRes.json.data.selectionOrder.length, 5);

    // =========================================================================
    // TEST 4: Active-Turn Owner Selection, RBAC, Spectator Privacy, Race & Undo
    // =========================================================================
    const startSelRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/start-selection`,
      hostToken,
      {}
    );
    assert.equal(startSelRes.status, 200);
    assert.equal(startSelRes.json.data.status, 'SELECTION_IN_PROGRESS');

    const mensCards = startSelRes.json.data.cards;
    const teamById = new Map(mensTeams.map((t) => [t.id, t]));
    const firstTurnTeam = teamById.get(drawnOrder[0].teamId)!;
    const secondTurnTeam = teamById.get(drawnOrder[1].teamId)!;

    // Public/unauthenticated visitor cannot select a card (401)
    const unauthSelectBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/owner/drafts/${mensDraftId}/select`,
      undefined,
      { cardId: mensCards[0].id }
    );
    assert.equal(unauthSelectBlocked.status, 401);

    // Out-of-turn owner (position #2 during position #1's turn) MUST fail (403)
    const outOfTurnOwnerBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/owner/drafts/${mensDraftId}/select`,
      secondTurnTeam.ownerToken,
      { cardId: mensCards[0].id }
    );
    assert.equal(outOfTurnOwnerBlocked.status, 403);

    // Owner cannot manually allocate via host endpoint (403)
    const ownerManualBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      firstTurnTeam.ownerToken,
      { teamId: firstTurnTeam.id, cardId: mensCards[0].id }
    );
    assert.equal(ownerManualBlocked.status, 403);

    // Host cannot allocate out-of-turn without explicit override confirmation (409)
    const outOfTurnHostBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      hostToken,
      { teamId: secondTurnTeam.id, cardId: mensCards[0].id, confirmOutOfTurnOverride: false }
    );
    assert.equal(outOfTurnHostBlocked.status, 409);

    // Concurrent Active-Turn Owner race for firstTurnTeam on TWO different cards -> only 1 succeeds (200), second fails (409)
    const [raceSel1, raceSel2] = await Promise.all([
      apiJson(baseUrl, 'POST', `/marquee-draft/owner/drafts/${mensDraftId}/select`, firstTurnTeam.ownerToken, {
        cardId: mensCards[0].id
      }),
      apiJson(baseUrl, 'POST', `/marquee-draft/owner/drafts/${mensDraftId}/select`, firstTurnTeam.ownerToken, {
        cardId: mensCards[1].id
      })
    ]);
    const raceStatuses = [raceSel1.status, raceSel2.status].sort();
    assert.equal(raceStatuses[0], 200);
    assert.equal(raceStatuses[1], 409);

    // Determine which card firstTurnTeam received & verify turn advanced to #2
    const afterFirstState = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${parentTournament.id}?category=MEN`
    );
    assert.equal(afterFirstState.status, 200);
    const chosenCard0 = afterFirstState.json.data.draft.cards.find(
      (c: any) => c.selectedByTeamId === firstTurnTeam.id
    );
    assert.ok(chosenCard0);
    assert.equal(afterFirstState.json.data.draft.currentTurnPosition, 2);
    assert.equal(afterFirstState.json.data.draft.currentTurnTeamId, secondTurnTeam.id);
    // Spectator sees zero pre-reveal player identities or per-card fees
    assert.ok(
      afterFirstState.json.data.draft.cards.every(
        (c: any) => c.player === null && c.playerId === null && c.marqueeFee === null
      )
    );
    // First-turn owner already holds a selected card -> duplicate selection attempt rejected (409)
    const doublePickBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/owner/drafts/${mensDraftId}/select`,
      firstTurnTeam.ownerToken,
      { cardId: mensCards[2].id }
    );
    assert.equal(doublePickBlocked.status, 409);

    const thirdTurnTeam = teamById.get(drawnOrder[2].teamId)!;
    const outOfTurnThirdBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/owner/drafts/${mensDraftId}/select`,
      thirdTurnTeam.ownerToken,
      { cardId: mensCards[2].id }
    );
    assert.equal(outOfTurnThirdBlocked.status, 403);

    // Owner cannot undo (403)
    const ownerUndoBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/undo-selection`,
      firstTurnTeam.ownerToken,
      {}
    );
    assert.equal(ownerUndoBlocked.status, 403);

    // Host Undoes Latest Selection -> restores chosenCard0 to AVAILABLE & restores Position #1 turn!
    const undoEventPromise = waitForEvent(owner1Socket, SOCKET_EVENTS.MARQUEE_SELECTION_UNDONE);
    const hostUndoRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/undo-selection`,
      hostToken,
      { reason: 'QA verification of undo-selection' }
    );
    assert.equal(hostUndoRes.status, 200);
    assert.equal(hostUndoRes.json.data.selectedCount, 0);
    assert.equal(hostUndoRes.json.data.currentTurnTeamId, firstTurnTeam.id);
    assert.equal(hostUndoRes.json.data.currentTurnPosition, 1);
    const undoEvt = await undoEventPromise;
    assert.equal(undoEvt.cardId, chosenCard0.id);
    assert.equal(undoEvt.teamId, firstTurnTeam.id);

    // Host re-assigns firstTurnTeam via manual-allocate, then test Reset Marquee Draft with confirmation!
    const specLockPromise = waitForEvent(spectatorSocket, SOCKET_EVENTS.MARQUEE_CARD_SELECTED);
    const reAssignFirst = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      hostToken,
      { teamId: firstTurnTeam.id, cardId: chosenCard0.id }
    );
    assert.equal(reAssignFirst.status, 200);
    assert.equal(reAssignFirst.json.data.currentTurnTeamId, secondTurnTeam.id);
    const specLockEvt = await specLockPromise;
    assert.equal(specLockEvt.teamId, firstTurnTeam.id);
    assert.equal(specLockEvt.cardId, chosenCard0.id);

    // Reset without explicit confirmation must be rejected (409) once selections started
    const resetUnconfirmed = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reset-order`,
      hostToken,
      { reason: 'Reset without confirmation attempt', confirmOverride: false }
    );
    assert.equal(resetUnconfirmed.status, 409);

    // Reset WITH confirmation clears picked card & selection order back to CONFIGURATION_LOCKED
    const specResetPromise = waitForEvent(
      spectatorSocket,
      SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED,
      (e: any) => e?.type === 'ORDER_RESET'
    );
    const resetConfirmed = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reset-order`,
      hostToken,
      { reason: 'QA verification of Reset Marquee Draft', confirmOverride: true }
    );
    assert.equal(resetConfirmed.status, 200);
    assert.equal(resetConfirmed.json.data.status, 'CONFIGURATION_LOCKED');
    assert.equal(resetConfirmed.json.data.selectedCount, 0);
    const specResetEvt = await specResetPromise;
    assert.equal(specResetEvt.draft.status, 'CONFIGURATION_LOCKED');

    // Re-draw selection order and start selection freshly for all 10 Men's franchises
    const reDrawRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/draw-order`,
      hostToken,
      {}
    );
    assert.equal(reDrawRes.status, 200);
    drawnOrder = reDrawRes.json.data.selectionOrder;

    const reStartSel = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/start-selection`,
      hostToken,
      {}
    );
    assert.equal(reStartSel.status, 200);

    const freshFirstTeam = teamById.get(drawnOrder[0].teamId)!;
    const freshSecondTeam = teamById.get(drawnOrder[1].teamId)!;
    const freshCard0 = reStartSel.json.data.cards[0];

    const freshAssign0 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      hostToken,
      { teamId: freshFirstTeam.id, cardId: freshCard0.id }
    );
    assert.equal(freshAssign0.status, 200);

    // Duplicate card selection by Host for Position #2 on already selected card must fail (409)
    const dupCardAttempt = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      hostToken,
      { teamId: freshSecondTeam.id, cardId: freshCard0.id }
    );
    assert.equal(dupCardAttempt.status, 409);

    // Premature reveal before all 10 selections are complete must fail (400)
    const prematureReveal = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(prematureReveal.status, 400);

    // Complete positions 2..10 strictly in turn by Host
    for (let posIdx = 1; posIdx < drawnOrder.length; posIdx++) {
      const turnTeam = teamById.get(drawnOrder[posIdx].teamId)!;
      const curState = await apiJson(
        baseUrl,
        'GET',
        `/marquee-draft/owner/tournaments/${parentTournament.id}?category=MEN`,
        turnTeam.ownerToken
      );
      const nextAvailCard = curState.json.data.draft.cards.find((c: any) => c.status === 'AVAILABLE');
      assert.ok(nextAvailCard);

      const selRes = await apiJson(
        baseUrl,
        'POST',
        `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
        hostToken,
        { teamId: turnTeam.id, cardId: nextAvailCard.id }
      );
      assert.equal(selRes.status, 200);
    }

    // Check status is READY_FOR_REVEAL, then verify Undo from READY_FOR_REVEAL reverts to SELECTION_IN_PROGRESS
    const readyCheck = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${parentTournament.id}?category=MEN`
    );
    assert.equal(readyCheck.json.data.draft.status, 'READY_FOR_REVEAL');
    assert.equal(readyCheck.json.data.draft.selectedCount, 10);
    assert.equal(readyCheck.json.data.draft.cards[0].player, null); // STILL HIDDEN BEFORE REVEAL!

    const undoFromReady = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/undo-selection`,
      hostToken,
      { reason: 'Verify undo from READY_FOR_REVEAL reverts back to active turn' }
    );
    assert.equal(undoFromReady.status, 200);
    assert.equal(undoFromReady.json.data.status, 'SELECTION_IN_PROGRESS');
    assert.equal(undoFromReady.json.data.selectedCount, 9);

    // Re-assign the final 10th card back to READY_FOR_REVEAL
    const finalTurnTeamId = undoFromReady.json.data.currentTurnTeamId;
    const finalAvailCard = undoFromReady.json.data.cards.find((c: any) => c.status === 'AVAILABLE');
    const reFinishRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/manual-allocate`,
      hostToken,
      { teamId: finalTurnTeamId, cardId: finalAvailCard.id }
    );
    assert.equal(reFinishRes.status, 200);
    assert.equal(reFinishRes.json.data.status, 'READY_FOR_REVEAL');

    const womensCheck = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/owner/tournaments/${parentTournament.id}?category=WOMEN`,
      womensTeams[0].ownerToken
    );
    assert.equal(womensCheck.json.data.draft.status, 'ORDER_DRAWN');

    // =========================================================================
    // TEST 5: Grand Reveal, Idempotency, Squad Allocation & Pool Exclusion
    // =========================================================================
    // Owner cannot trigger reveal (403)
    const ownerRevealBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reveal`,
      firstTurnTeam.ownerToken,
      {}
    );
    assert.equal(ownerRevealBlocked.status, 403);

    const revealEventPromise = waitForEvent(
      owner1Socket,
      SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED,
      (s: any) => s.isRevealed === true
    );
    const specRevealPromise = waitForEvent(
      spectatorSocket,
      SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED,
      (s: any) => s.isRevealed === true
    );
    const hostRevealPromise = waitForEvent(
      hostSocket,
      SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED,
      (s: any) => s.isRevealed === true
    );

    // Stage A: Trigger Grand Reveal (REVEALED state only — NO purse deduction or Purchase creation yet!)
    const revealRes1 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(revealRes1.status, 200);
    assert.equal(revealRes1.json.alreadyRevealed, false);
    assert.equal(revealRes1.json.data.status, 'REVEALED');
    assert.equal(revealRes1.json.data.isRevealed, true);
    assert.equal(revealRes1.json.data.isFinalized, false);

    const revealRes2 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(revealRes2.status, 200);
    assert.equal(revealRes2.json.alreadyRevealed, true);

    const [revealedSocketSnap, specRevealedSnap, hostRevealedSnap] = await Promise.all([
      revealEventPromise,
      specRevealPromise,
      hostRevealPromise
    ]);
    assert.equal(revealedSocketSnap.allocations.length, 10);
    assert.equal(specRevealedSnap.allocations.length, 10);
    assert.equal(hostRevealedSnap.allocations.length, 10);
    assert.equal(revealedSocketSnap.isFinalized, false);
    assert.ok(revealedSocketSnap.cards.every((c: any) => c.status === 'REVEALED' && c.player?.fullName));
    assert.ok(specRevealedSnap.cards.every((c: any) => c.status === 'REVEALED' && c.player?.fullName));

    // Verify 0 Purchase records exist before Stage B Finalize!
    const mensPurchasesPreFinalize = await prisma.purchase.findMany({
      where: { team: { tournamentId: mensTournament.id }, isReversed: false }
    });
    assert.equal(mensPurchasesPreFinalize.length, 0);

    // Stage B: Finalize Allocations -> idempotent squad assignment, purse deduction once, & lot withdrawal
    const finalizeEventPromise = waitForEvent(
      owner1Socket,
      SOCKET_EVENTS.MARQUEE_DRAFT_FINALIZED,
      (s: any) => s.isFinalized === true
    );
    const finalizeRes1 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/finalize`,
      hostToken,
      {}
    );
    assert.equal(finalizeRes1.status, 200);
    assert.equal(finalizeRes1.json.alreadyFinalized, false);
    assert.equal(finalizeRes1.json.data.status, 'COMPLETED');
    assert.equal(finalizeRes1.json.data.isFinalized, true);

    // Repeat Finalize call must be safely idempotent (zero duplicate purchases/deductions)
    const finalizeRes2 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/finalize`,
      hostToken,
      {}
    );
    assert.equal(finalizeRes2.status, 200);
    assert.equal(finalizeRes2.json.alreadyFinalized, true);

    const finalizedSocketSnap = await finalizeEventPromise;
    assert.equal(finalizedSocketSnap.isFinalized, true);

    // Verify all 10 Men's franchises got 1 marquee player at ₹0 fee, and all 10 marquee players are removed from auction pool!
    const mensPurchases = await prisma.purchase.findMany({
      where: { team: { tournamentId: mensTournament.id }, isReversed: false }
    });
    assert.equal(mensPurchases.length, 10);
    assert.ok(mensPurchases.every((p) => p.acquisitionType === 'MARQUEE_DRAFT' && Number(p.purchasePrice) === 0));

    const allocatedPlayers = await prisma.player.findMany({
      where: { id: { in: mensPlayers.slice(0, 10).map((p) => p.id) } }
    });
    assert.ok(allocatedPlayers.every((p) => p.allocationStatus === 'MARQUEE_ALLOCATED'));

    const withdrawnLots = await prisma.auctionLot.findMany({
      where: { auctionId: mensAuction.id, playerId: { in: mensPlayers.slice(0, 10).map((p) => p.id) } }
    });
    assert.ok(withdrawnLots.every((l) => l.status === LotStatus.WITHDRAWN));

    // AuctionService.nextPlayer must skip all 10 MARQUEE_ALLOCATED players and nominate Men Star 11,
    // and regular manual bidding + SOLD workflow must remain completely unaffected!
    await prisma.auction.update({ where: { id: mensAuction.id }, data: { status: AuctionStatus.LIVE } });
    const nextAucSnap = await AuctionService.nextPlayer(mensAuction.id);
    assert.equal(nextAucSnap?.currentLot?.player.fullName, 'Men Star 11');
    const regBid = await AuctionService.placeBid({
      auctionId: mensAuction.id,
      lotId: nextAucSnap!.currentLot!.lotId,
      teamId: mensTeams[0].id,
      bidAmount: 2500,
      bidSource: BidSource.HOST_MANUAL,
      userId: hostUser.id
    });
    assert.equal(Number(regBid.bidAmount), 2500);
    const regSoldSnap = await AuctionService.markSold(
      mensAuction.id,
      nextAucSnap!.currentLot!.lotId,
      mensTeams[0].id,
      2500
    );
    assert.ok(regSoldSnap);
    const regPurchased = await prisma.purchase.findFirst({
      where: { playerId: nextAucSnap!.currentLot!.player.id, isReversed: false }
    });
    assert.ok(regPurchased && Number(regPurchased.purchasePrice) === 2500);

    // =========================================================================
    // TEST 6: Women's Draft with ₹10,000 Fee + Purse Deduction + Correction
    // =========================================================================
    await apiJson(baseUrl, 'POST', `/marquee-draft/host/drafts/${womensDraftId}/start-selection`, hostToken, {});
    const wTeamById = new Map(womensTeams.map((t) => [t.id, t]));
    const wOrder = drawWomensRes.json.data.selectionOrder;

    for (const entry of wOrder) {
      const wt = wTeamById.get(entry.teamId)!;
      const st = await apiJson(
        baseUrl,
        'GET',
        `/marquee-draft/owner/tournaments/${parentTournament.id}?category=WOMEN`,
        wt.ownerToken
      );
      const avail = st.json.data.draft.cards.find((c: any) => c.status === 'AVAILABLE');
      const sel = await apiJson(
        baseUrl,
        'POST',
        `/marquee-draft/host/drafts/${womensDraftId}/manual-allocate`,
        hostToken,
        { teamId: wt.id, cardId: avail.id }
      );
      assert.equal(sel.status, 200);
    }

    // Verify undo is rejected after reveal on Men's draft (409)
    const undoPostReveal = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${mensDraftId}/undo-selection`,
      hostToken,
      {}
    );
    assert.equal(undoPostReveal.status, 409);

    const wReveal = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(wReveal.status, 200);
    assert.equal(wReveal.json.data.status, 'REVEALED');
    assert.equal(wReveal.json.data.isFinalized, false);

    // Purses MUST NOT be deducted on Stage A reveal alone
    const wTeamsPreFinalize = await prisma.team.findMany({ where: { tournamentId: womensTournament.id } });
    assert.ok(wTeamsPreFinalize.every((t) => Number(t.remainingPurse) === 100000));

    // Stage B: Finalize Women's Draft -> Check ₹10,000 purse deduction ONCE (100,000 -> 90,000)
    const wFinalize = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/finalize`,
      hostToken,
      {}
    );
    assert.equal(wFinalize.status, 200);
    assert.equal(wFinalize.json.alreadyFinalized, false);
    assert.equal(wFinalize.json.data.isFinalized, true);

    const wFinalizeRepeat = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/finalize`,
      hostToken,
      {}
    );
    assert.equal(wFinalizeRepeat.status, 200);
    assert.equal(wFinalizeRepeat.json.alreadyFinalized, true);

    const wTeamsDb = await prisma.team.findMany({ where: { tournamentId: womensTournament.id } });
    assert.ok(wTeamsDb.every((t) => Number(t.remainingPurse) === 90000));

    // Test audited Host Allocation Correction (swap 1st allocation to Women Star 6)
    const firstWAlloc = wFinalize.json.data.allocations[0];
    const correctRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womensDraftId}/allocations/${firstWAlloc.id}/correct`,
      hostToken,
      {
        newPlayerId: womensPlayers[5].id,
        reason: 'Host audited swap verification test',
        confirmCorrection: true
      }
    );
    assert.equal(correctRes.status, 200);

    const oldPlayerAfterSwap = await prisma.player.findUnique({ where: { id: firstWAlloc.playerId } });
    const newPlayerAfterSwap = await prisma.player.findUnique({ where: { id: womensPlayers[5].id } });
    assert.equal(oldPlayerAfterSwap?.allocationStatus, 'AVAILABLE');
    assert.equal(newPlayerAfterSwap?.allocationStatus, 'MARQUEE_ALLOCATED');

    const teamPurseAfterSwap = await prisma.team.findUnique({ where: { id: firstWAlloc.teamId } });
    assert.equal(Number(teamPurseAfterSwap?.remainingPurse), 90000); // Still ₹90,000 (refunded & re-applied once)

    // Separate standalone tournament maintains completely isolated Marquee Draft state
    const isolatedTournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `Other Isolated League ${unique}`,
        slug: `other-isolated-${unique}`,
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        settings: { create: { initialPurse: BigInt(100000), minSquadLimit: 2, maxSquadLimit: 10 } }
      }
    });
    const isolatedState = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/host/tournaments/${isolatedTournament.id}?category=MEN`,
      hostToken
    );
    assert.equal(isolatedState.status, 200);
    assert.equal(isolatedState.json.data.draft.status, 'NOT_CONFIGURED');
    assert.equal(isolatedState.json.data.draft.cards.length, 0);

    // Test Reconnect Sync: disconnect & reconnect owner1Socket AND spectatorSocket -> receive persisted REVEALED state
    owner1Socket.disconnect();
    spectatorSocket.disconnect();
    owner1Socket.connect();
    spectatorSocket.connect();
    await Promise.all([
      new Promise<void>((res) => (owner1Socket.connected ? res() : owner1Socket.once('connect', () => res()))),
      new Promise<void>((res) => (spectatorSocket.connected ? res() : spectatorSocket.once('connect', () => res())))
    ]);
    const reconnectSnapPromise = waitForEvent(owner1Socket, SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT);
    const specReconnectSnapPromise = waitForEvent(spectatorSocket, SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT);
    owner1Socket.emit(SOCKET_EVENTS.MARQUEE_JOIN, {
      tournamentId: mensTournament.id,
      categoryKey: 'MEN'
    });
    spectatorSocket.emit(SOCKET_EVENTS.MARQUEE_JOIN, {
      tournamentId: mensTournament.id,
      categoryKey: 'MEN'
    });
    const [reconnectSnap, specReconnectSnap] = await Promise.all([
      reconnectSnapPromise,
      specReconnectSnapPromise
    ]);
    assert.equal(reconnectSnap.isRevealed, true);
    assert.equal(reconnectSnap.allocations.length, 10);
    assert.equal(specReconnectSnap.isRevealed, true);
    assert.equal(specReconnectSnap.allocations.length, 10);
  } finally {
    for (const s of sockets) s.disconnect();
    if (ioServer) {
      await new Promise<void>((resolve) => ioServer!.close(() => resolve()));
    } else if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await closeRedisClients();
    await prisma.$disconnect();
  }
});
