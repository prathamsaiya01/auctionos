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
  UserRole,
  AuctionSnapshot
} from '@auctionos/shared';
import { setupSocketServer } from '../sockets/socketServer';
import { AuctionService } from '../modules/auctions/auctionService';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';

function waitForEvent<T = any>(socket: Socket, event: string, predicate?: (data: T) => boolean, timeoutMs = 6000): Promise<T> {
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

test('Automated Purse Management End-to-End Integration & Real-Time Socket.IO Scenarios (1-10)', async () => {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  let owner1Socket: Socket | null = null;
  let owner2Socket: Socket | null = null;
  let createdOrgId: string | null = null;
  let createdUsers: string[] = [];

  try {
    // 1. Setup isolated test organization, host, 2 franchise owners, tournament (₹2,00,000 kitty, 10 max squad, ₹2,000 min base), 2 teams, 12 players, and auction
    const hostUser = await prisma.user.create({
      data: {
        email: `purse_host_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Purse Test Host',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        isVerified: true
      }
    });
    createdUsers.push(hostUser.id);

    const owner1 = await prisma.user.create({
      data: {
        email: `purse_owner1_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Owner One',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true
      }
    });
    const owner2 = await prisma.user.create({
      data: {
        email: `purse_owner2_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'Owner Two',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true
      }
    });
    createdUsers.push(owner1.id, owner2.id);

    const org = await prisma.organization.create({
      data: {
        name: `Purse Test Org ${unique}`,
        slug: `purse-test-org-${unique}`
      }
    });
    createdOrgId = org.id;

    const tournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `GKUG Test Tournament ${unique}`,
        slug: `gkug-test-${unique}`,
        status: TournamentStatus.LIVE,
        isPublic: true,
        settings: {
          create: {
            initialPurse: BigInt(200000),
            minSquadLimit: 5,
            maxSquadLimit: 10,
            minBasePrice: BigInt(2000)
          }
        }
      }
    });

    const team1 = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name: 'Royal Lions',
        abbreviation: 'RLN',
        initialPurse: BigInt(200000),
        remainingPurse: BigInt(200000),
        memberships: {
          create: {
            userId: owner1.id,
            role: 'PRIMARY_OWNER',
            status: 'APPROVED',
            canBid: true
          }
        }
      }
    });

    const team2 = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name: 'Emerald Eagles',
        abbreviation: 'EEG',
        initialPurse: BigInt(200000),
        remainingPurse: BigInt(200000),
        memberships: {
          create: {
            userId: owner2.id,
            role: 'PRIMARY_OWNER',
            status: 'APPROVED',
            canBid: true
          }
        }
      }
    });

    const players: Array<{ id: string }> = [];
    for (let i = 1; i <= 12; i++) {
      const p = await prisma.player.create({
        data: {
          tournamentId: tournament.id,
          playerNumber: i,
          fullName: `Test Player ${i}`,
          role: CricketRole.ALL_ROUNDER,
          basePrice: BigInt(2000),
          isActive: true
        }
      });
      players.push(p);
    }

    const auction = await prisma.auction.create({
      data: {
        tournamentId: tournament.id,
        name: `GKUG Live Auction ${unique}`,
        mode: AuctionMode.HYBRID,
        status: AuctionStatus.LIVE,
        rules: {
          create: {
            incrementType: 'PRICE_TIER',
            minSquadLimit: 5,
            maxSquadLimit: 10,
            minBasePrice: BigInt(2000)
          }
        }
      }
    });

    const lots: Array<{ id: string }> = [];
    for (let i = 0; i < players.length; i++) {
      const lot = await prisma.auctionLot.create({
        data: {
          auctionId: auction.id,
          playerId: players[i].id,
          sequenceOrder: i + 1,
          basePrice: BigInt(2000),
          status: i === 0 ? LotStatus.ACTIVE : LotStatus.QUEUED
        }
      });
      lots.push(lot);
    }

    await prisma.auction.update({
      where: { id: auction.id },
      data: { currentLotId: lots[0].id }
    });

    // Spin up real Socket.IO server and connect 2 simultaneous franchise owner clients (Scenario 8 & 9)
    httpServer = http.createServer();
    ioServer = setupSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const url = `http://127.0.0.1:${port}`;

    const token1 = jwt.sign({ id: owner1.id }, config.jwtSecret, { expiresIn: '1h' });
    const token2 = jwt.sign({ id: owner2.id }, config.jwtSecret, { expiresIn: '1h' });

    owner1Socket = ioClient(url, { auth: { token: token1, teamId: team1.id }, transports: ['websocket'] });
    owner2Socket = ioClient(url, { auth: { token: token2, teamId: team2.id }, transports: ['websocket'] });

    const [snap1Init, snap2Init] = await Promise.all([
      waitForEvent<AuctionSnapshot>(owner1Socket, SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT),
      waitForEvent<AuctionSnapshot>(owner2Socket, SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT)
    ]).catch(async () => {
      // Emit join once connected
      await Promise.all([
        new Promise<void>((res) => (owner1Socket!.connected ? res() : owner1Socket!.once('connect', () => res()))),
        new Promise<void>((res) => (owner2Socket!.connected ? res() : owner2Socket!.once('connect', () => res())))
      ]);
      const p1 = waitForEvent<AuctionSnapshot>(owner1Socket!, SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT);
      const p2 = waitForEvent<AuctionSnapshot>(owner2Socket!, SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT);
      owner1Socket!.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId: auction.id, teamId: team1.id });
      owner2Socket!.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId: auction.id, teamId: team2.id });
      return Promise.all([p1, p2]);
    });

    // SCENARIO 1: Newly created franchise with zero purchases
    const t1Init = snap1Init.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1Init.totalKitty, 200000);
    assert.equal(t1Init.amountSpent, 0);
    assert.equal(t1Init.squadCount, 0);
    assert.equal(t1Init.remainingSlots, 10);
    assert.equal(t1Init.onHold, 20000);
    assert.equal(t1Init.availableBalance, 200000);
    assert.equal(t1Init.maximumBid, 180000);
    assert.equal(snap2Init.teams.find((t) => t.teamId === team1.id)!.maximumBid, 180000);

    // SCENARIO 2: Purchase of the first player (₹15,000) + Real-time Socket.IO verification
    await AuctionService.placeBid({
      auctionId: auction.id,
      lotId: lots[0].id,
      teamId: team1.id,
      bidAmount: 15000,
      bidSource: BidSource.HOST_MANUAL,
      userId: hostUser.id
    });

    const p1Snap1 = waitForEvent<AuctionSnapshot>(
      owner1Socket,
      SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT,
      (s) => s.teams.find((t) => t.teamId === team1.id)?.squadCount === 1
    );
    const p2Snap1 = waitForEvent<AuctionSnapshot>(
      owner2Socket,
      SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT,
      (s) => s.teams.find((t) => t.teamId === team1.id)?.squadCount === 1
    );
    const p1PurseEvt = waitForEvent(owner1Socket, SOCKET_EVENTS.PURSE_UPDATED, (e: any) => e.teamId === team1.id);

    await AuctionService.markSold(auction.id, lots[0].id, team1.id, 15000);

    const [afterFirst1, afterFirst2, purseEvt] = await Promise.all([p1Snap1, p2Snap1, p1PurseEvt]);
    const t1After1 = afterFirst1.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1After1.amountSpent, 15000);
    assert.equal(t1After1.squadCount, 1);
    assert.equal(t1After1.remainingSlots, 9);
    assert.equal(t1After1.onHold, 18000);
    assert.equal(t1After1.availableBalance, 185000);
    assert.equal(t1After1.maximumBid, 167000);
    assert.equal(afterFirst2.teams.find((t) => t.teamId === team1.id)!.maximumBid, 167000);
    assert.equal(purseEvt.purse.maximumBid, 167000);

    // Concurrency test: concurrent markSold on already-sold lot must fail cleanly without double-counting
    await assert.rejects(
      () => AuctionService.markSold(auction.id, lots[0].id, team1.id, 15000),
      /not active|already been sold/i
    );

    // SCENARIO 3: Purchase of multiple players (4 more players totaling ₹40,000 => 5 players, ₹55,000 spent)
    const prices = [10000, 10000, 10000, 10000];
    for (let idx = 1; idx <= 4; idx++) {
      await AuctionService.nextPlayer(auction.id, lots[idx].id);
      await AuctionService.markSold(auction.id, lots[idx].id, team1.id, prices[idx - 1]);
    }

    const snap5 = await AuctionService.getSnapshot(auction.id);
    const t1After5 = snap5!.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1After5.totalKitty, 200000);
    assert.equal(t1After5.squadCount, 5);
    assert.equal(t1After5.remainingSlots, 5);
    assert.equal(t1After5.onHold, 10000);
    assert.equal(t1After5.amountSpent, 55000);
    assert.equal(t1After5.availableBalance, 145000);
    assert.equal(t1After5.maximumBid, 135000);

    // SCENARIO 5: Team having insufficient funds / exceeding Maximum Bid (Available 145,000, Max Bid 135,000)
    await AuctionService.nextPlayer(auction.id, lots[5].id);
    await assert.rejects(
      () =>
        AuctionService.placeBid({
          auctionId: auction.id,
          lotId: lots[5].id,
          teamId: team1.id,
          bidAmount: 140000,
          bidSource: BidSource.HOST_MANUAL,
          userId: hostUser.id
        }),
      /Maximum allowed bid is ₹1,35,000/i
    );

    // SCENARIO 6: UNSOLD player must NOT affect any team's purse
    await AuctionService.markUnsold(auction.id, lots[5].id);
    const snapAfterUnsold = await AuctionService.getSnapshot(auction.id);
    const t1AfterUnsold = snapAfterUnsold!.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1AfterUnsold.amountSpent, 55000);
    assert.equal(t1AfterUnsold.squadCount, 5);
    assert.equal(t1AfterUnsold.maximumBid, 135000);

    // SCENARIO 7: Reversal of a SOLD transaction (reverse lot[4] of ₹10,000 -> back to 4 players, ₹45,000 spent)
    const snapBeforeRevWait = waitForEvent<AuctionSnapshot>(
      owner1Socket,
      SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT,
      (s) => s.teams.find((t) => t.teamId === team1.id)?.squadCount === 4
    );
    await AuctionService.reverseAction(auction.id, lots[4].id, 'Host correction test', hostUser.id);
    const snapAfterRev = await snapBeforeRevWait;
    const t1AfterRev = snapAfterRev.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1AfterRev.squadCount, 4);
    assert.equal(t1AfterRev.remainingSlots, 6);
    assert.equal(t1AfterRev.onHold, 12000);
    assert.equal(t1AfterRev.amountSpent, 45000);
    assert.equal(t1AfterRev.availableBalance, 155000);
    assert.equal(t1AfterRev.maximumBid, 143000);

    // Re-buy lots[4] and fill up to maximum squad size 10 (lots[4], lots[6..10]) -> SCENARIO 4
    await AuctionService.markSold(auction.id, lots[4].id, team1.id, 10000);
    for (let idx = 6; idx <= 10; idx++) {
      await AuctionService.nextPlayer(auction.id, lots[idx].id);
      await AuctionService.markSold(auction.id, lots[idx].id, team1.id, 5000);
    }

    const snapFull = await AuctionService.getSnapshot(auction.id);
    const t1Full = snapFull!.teams.find((t) => t.teamId === team1.id)!;
    assert.equal(t1Full.squadCount, 10);
    assert.equal(t1Full.remainingSlots, 0);
    assert.equal(t1Full.onHold, 0);
    assert.equal(t1Full.amountSpent, 80000);
    assert.equal(t1Full.availableBalance, 120000);
    assert.equal(t1Full.maximumBid, 0);
    assert.equal(t1Full.isSquadFull, true);
    assert.equal(t1Full.canBid, false);

    // Bidding after reaching max squad size must fail on server
    await AuctionService.nextPlayer(auction.id, lots[11].id);
    await assert.rejects(
      () =>
        AuctionService.placeBid({
          auctionId: auction.id,
          lotId: lots[11].id,
          teamId: team1.id,
          bidAmount: 2000,
          bidSource: BidSource.HOST_MANUAL,
          userId: hostUser.id
        }),
      /squad is full/i
    );

    // SCENARIO 10: Different tournament configuration (e.g. Women's Tournament: ₹1,00,000 kitty, 8 max squad, ₹1,500 min base)
    const womensTournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `Womens League ${unique}`,
        slug: `womens-league-${unique}`,
        status: TournamentStatus.LIVE,
        isPublic: true,
        settings: {
          create: {
            initialPurse: BigInt(100000),
            minSquadLimit: 4,
            maxSquadLimit: 8,
            minBasePrice: BigInt(1500)
          }
        }
      }
    });
    const womensTeam = await prisma.team.create({
      data: {
        tournamentId: womensTournament.id,
        name: 'Womens Stars',
        abbreviation: 'WST',
        initialPurse: BigInt(100000),
        remainingPurse: BigInt(100000)
      }
    });
    const womensAuction = await prisma.auction.create({
      data: {
        tournamentId: womensTournament.id,
        name: `Womens Auction ${unique}`,
        status: AuctionStatus.LIVE,
        rules: {
          create: {
            minSquadLimit: 4,
            maxSquadLimit: 8,
            minBasePrice: BigInt(1500)
          }
        }
      }
    });
    const womensSnap = await AuctionService.getSnapshot(womensAuction.id);
    const wt = womensSnap!.teams.find((t) => t.teamId === womensTeam.id)!;
    assert.equal(wt.totalKitty, 100000);
    assert.equal(wt.maxSquadLimit, 8);
    assert.equal(wt.minBasePrice, 1500);
    assert.equal(wt.onHold, 12000);
    assert.equal(wt.maximumBid, 88000);
  } finally {
    if (owner1Socket) owner1Socket.disconnect();
    if (owner2Socket) owner2Socket.disconnect();
    if (ioServer) {
      await new Promise<void>((resolve) => ioServer!.close(() => resolve()));
    } else if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUsers.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUsers } } }).catch(() => {});
    }
    await closeRedisClients();
    await prisma.$disconnect();
  }
});
