import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { io as ioClient, Socket } from 'socket.io-client';
import { prisma } from '@auctionos/database';
import { SOCKET_EVENTS, UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { setupSocketServer } from '../sockets/socketServer';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { bootstrapStagingAdmin } from '../scripts/bootstrapStagingAdmin';
import { replaceTestWithGokulCup } from '../scripts/gokulCupImport';

const WORKBOOK_PATH =
  'C:/Users/prath/.gemini/antigravity/brain/c3fa934e-bcb2-4242-adab-0e557700ae99/.user_uploaded/media_1797055778218_2c9e23ce.xlsx';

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

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for event "${event}"`));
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

test('Gokul Cup 3-Tournament Frontend Integration: Public Discovery, Host Switching, Owner Authorization & Scoped Socket.IO', async () => {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminEmail = `gk_host_${unique}@test.auctionos.local`;
  const ownerEmail = `gk_owner_${unique}@test.auctionos.local`;
  const password = `GkPass!_${unique}`;
  const orgSlug = `gk-integ-org-${unique}`;
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];
  const sockets: Socket[] = [];

  try {
    const boot = await bootstrapStagingAdmin({
      email: adminEmail,
      password,
      fullName: 'Gokul Integration Host',
      orgName: `Gokul Integ Org ${unique}`,
      orgSlug
    });
    createdUserIds.push(boot.user.id);
    createdOrgId = boot.organization.id;

    const imported = await replaceTestWithGokulCup(WORKBOOK_PATH, {
      adminEmail,
      orgSlug,
      skipTestCleanup: true
    });

    const parentSeriesId = imported.result.parentSeriesId;
    const legendsTId = imported.result.categoryResults.LEGENDS.tournamentId;
    const menTId = imported.result.categoryResults.MEN.tournamentId;
    const womenTId = imported.result.categoryResults.WOMEN.tournamentId;
    const legendsAId = imported.result.categoryResults.LEGENDS.auctionId;
    const menAId = imported.result.categoryResults.MEN.auctionId;
    const womenAId = imported.result.categoryResults.WOMEN.auctionId;

    // Create 1 Franchise + Owner strictly inside MEN tournament to test cross-tournament owner isolation
    const ownerUser = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 10),
        fullName: 'Men Franchise Owner',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true,
        authorizedTournamentId: menTId
      }
    });
    createdUserIds.push(ownerUser.id);

    const menTeam = await prisma.team.create({
      data: {
        tournamentId: menTId,
        name: `Men Challengers ${unique}`,
        abbreviation: 'MCH',
        initialPurse: BigInt(100000),
        remainingPurse: BigInt(100000),
        maxSquadSize: 15,
        memberships: {
          create: { userId: ownerUser.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
        }
      }
    });

    const app = createApp();
    httpServer = http.createServer(app);
    ioServer = setupSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const hostToken = jwt.sign({ id: boot.user.id, email: boot.user.email, role: boot.user.role }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: ownerUser.id, email: ownerUser.email, role: ownerUser.role }, config.jwtSecret, { expiresIn: '1h' });

    // 1. Public Spectator Discovery API returns parent series + 3 categories (25, 101, 53 = 179)
    const pubListRes = await apiJson(baseUrl, 'GET', '/tournaments/public?includeChildren=true');
    assert.equal(pubListRes.status, 200);
    const seriesItem = (pubListRes.json.data || []).find((t: any) => t.id === parentSeriesId);
    assert.ok(seriesItem);
    assert.equal(seriesItem._count.players, 179);
    assert.equal(seriesItem.childAuctions.length, 3);

    const pubDetailLegends = await apiJson(baseUrl, 'GET', `/tournaments/public/${legendsTId}`);
    assert.equal(pubDetailLegends.status, 200);
    assert.equal(pubDetailLegends.json.data._count.players, 25);
    assert.equal(pubDetailLegends.json.data.parentTournament.childAuctions.length, 3);

    const [pubPlayersL, pubPlayersM, pubPlayersW] = await Promise.all([
      apiJson(baseUrl, 'GET', `/players/tournament/${legendsTId}/public`),
      apiJson(baseUrl, 'GET', `/players/tournament/${menTId}/public`),
      apiJson(baseUrl, 'GET', `/players/tournament/${womenTId}/public`)
    ]);
    assert.equal(pubPlayersL.json.data.length, 25);
    assert.equal(pubPlayersM.json.data.length, 101);
    assert.equal(pubPlayersW.json.data.length, 53);

    // 2. Host Dashboard & Auctioneer Hub APIs allow switching across Legends / Men / Women
    const hubRes = await apiJson(baseUrl, 'GET', '/tournaments/auctioneer-hub', hostToken);
    assert.equal(hubRes.status, 200);
    const hubItems = hubRes.json.data || [];
    const hubL = hubItems.find((i: any) => i.tournamentId === legendsTId);
    const hubM = hubItems.find((i: any) => i.tournamentId === menTId);
    const hubW = hubItems.find((i: any) => i.tournamentId === womenTId);
    assert.equal(hubL?.playersCount, 25);
    assert.equal(hubM?.playersCount, 101);
    assert.equal(hubW?.playersCount, 53);

    // 3. Franchise Owner Authorization: succeeds for assigned MEN tournament, 403 Forbidden for WOMEN & LEGENDS
    const ownerCommandRes = await apiJson(baseUrl, 'GET', `/owner-onboarding/command-center/${menTeam.id}`, ownerToken);
    assert.equal(ownerCommandRes.status, 200);

    const ownerMenLeague = await apiJson(baseUrl, 'GET', `/owner-onboarding/league-intelligence/${menAId}`, ownerToken);
    assert.equal(ownerMenLeague.status, 200);
    assert.equal(ownerMenLeague.json.data.completePlayerPool.length, 101);

    const ownerWomenBlocked = await apiJson(baseUrl, 'GET', `/owner-onboarding/league-intelligence/${womenAId}`, ownerToken);
    assert.equal(ownerWomenBlocked.status, 403);

    const ownerLegendsBlocked = await apiJson(baseUrl, 'GET', `/owner-onboarding/league-intelligence/${legendsAId}`, ownerToken);
    assert.equal(ownerLegendsBlocked.status, 403);

    // 4. Socket.IO scoping verification across Legends, Men, and Women auctions
    const specSocket = ioClient(baseUrl, { transports: ['websocket'] });
    sockets.push(specSocket);
    await new Promise<void>((resolve) => specSocket.on('connect', resolve));

    const legendsSnapP = waitForEvent(
      specSocket,
      SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT,
      (s: any) => s?.auctionId === legendsAId
    );
    specSocket.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId: legendsAId });
    const legendsSnap = await legendsSnapP;
    assert.equal(legendsSnap.tournamentId, legendsTId);

    const menSnapP = waitForEvent(
      specSocket,
      SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT,
      (s: any) => s?.auctionId === menAId
    );
    specSocket.emit(SOCKET_EVENTS.AUCTION_LEAVE, { auctionId: legendsAId, tournamentId: legendsTId });
    specSocket.emit(SOCKET_EVENTS.AUCTION_JOIN, { auctionId: menAId });
    const menSnap = await menSnapP;
    assert.equal(menSnap.tournamentId, menTId);
  } finally {
    sockets.forEach((s) => {
      try { s.disconnect(); } catch {}
    });
    if (ioServer) ioServer.close();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await closeRedisClients().catch(() => {});
  }
});
