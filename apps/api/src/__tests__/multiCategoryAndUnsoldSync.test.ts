import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { prisma } from '@auctionos/database';
import { LotStatus, SOCKET_EVENTS, SOCKET_ROOMS, updateTeamSchema } from '@auctionos/shared';
import { AuctionService } from '../modules/auctions/auctionService';
import { ChatService } from '../modules/chat/chatService';
import { closeRedisClients } from '../config/redis';
import { setupSocketServer } from '../sockets/socketServer';
import { normalizeCategoryKey, resolveTournamentCategoryScope } from '../middleware/tournamentAccess';
import { GOKUL_S2_FRANCHISE_LOGO_SPECS } from '../scripts/gokulCupS2SyncFranchiseLogos';

test('M1: resolveTournamentCategoryScope orders MEN -> WOMEN -> LEGENDS sibling tournaments when includeAllCategories=true', async () => {
  const origFindUnique = prisma.tournament.findUnique;
  (prisma.tournament as any).findUnique = async () => ({
    id: 't-men',
    name: 'GOKUL CUP - MEN',
    season: 'Season 2',
    status: 'LIVE',
    isEventSeries: false,
    categoryLabel: 'MEN',
    parentTournamentId: 't-series',
    settings: null,
    auctions: [{ id: 'a-men', status: 'LIVE', isPaused: false, rules: null }],
    childAuctions: [],
    parentTournament: {
      id: 't-series',
      childAuctions: [
        {
          id: 't-legends',
          name: 'GOKUL CUP - LEGENDS',
          season: 'Season 2',
          status: 'UPCOMING',
          isEventSeries: false,
          categoryLabel: 'LEGENDS',
          parentTournamentId: 't-series',
          settings: null,
          auctions: [{ id: 'a-legends', status: 'UPCOMING', isPaused: false, rules: null }]
        },
        {
          id: 't-women',
          name: 'GOKUL CUP - WOMEN',
          season: 'Season 2',
          status: 'UPCOMING',
          isEventSeries: false,
          categoryLabel: 'WOMEN',
          parentTournamentId: 't-series',
          settings: null,
          auctions: [{ id: 'a-women', status: 'UPCOMING', isPaused: false, rules: null }]
        },
        {
          id: 't-men',
          name: 'GOKUL CUP - MEN',
          season: 'Season 2',
          status: 'LIVE',
          isEventSeries: false,
          categoryLabel: 'MEN',
          parentTournamentId: 't-series',
          settings: null,
          auctions: [{ id: 'a-men', status: 'LIVE', isPaused: false, rules: null }]
        }
      ]
    }
  });

  try {
    assert.equal(normalizeCategoryKey('MEN', 'Gokul Cup Men'), 'MEN');
    assert.equal(normalizeCategoryKey('WOMEN', 'Gokul Cup Women'), 'WOMEN');
    assert.equal(normalizeCategoryKey('LEGENDS', 'Gokul Cup Legends'), 'LEGENDS');

    const allScope = await resolveTournamentCategoryScope('t-men', true);
    assert.ok(allScope);
    assert.deepEqual(
      allScope.categories.map((c) => c.categoryKey),
      ['MEN', 'WOMEN', 'LEGENDS']
    );
    assert.deepEqual(allScope.scopeTournamentIds, ['t-men', 't-women', 't-legends']);

    const singleScope = await resolveTournamentCategoryScope('t-men', false);
    assert.ok(singleScope);
    assert.deepEqual(singleScope.scopeTournamentIds, ['t-men']);
  } finally {
    (prisma.tournament as any).findUnique = origFindUnique;
  }
});

test('M2: AuctionService.markUnsold emits authoritative PLAYER_UNSOLD event to auction room after commit', async () => {
  const auctionId = 'auc-unsold-sync';
  const lotId = 'lot-unsold-sync';
  const emitted: Array<{ room: string; event: string; payload: any }> = [];

  const httpServer = http.createServer();
  const io = setupSocketServer(httpServer);
  const origTo = io.to.bind(io);
  (io as any).to = (room: string) => {
    const broadcaster = origTo(room);
    return {
      emit(event: string, payload: any) {
        emitted.push({ room, event, payload });
        return broadcaster.emit(event, payload);
      }
    };
  };

  const origTx = prisma.$transaction;
  const origBroadcast = AuctionService.broadcastSnapshot;
  const origEmitChat = ChatService.emitSystemEvent;

  (AuctionService as any).broadcastSnapshot = async () => ({
    auctionId,
    tournamentId: 'tour-sync',
    version: 12,
    currentLot: null,
    teams: [],
    recentSoldLots: []
  });
  (ChatService as any).emitSystemEvent = async () => null;
  (prisma as any).$transaction = async (fn: any) => {
    const tx = {
      auctionLot: {
        findUnique: async () => ({
          id: lotId,
          auctionId,
          playerId: 'player-sync-1',
          sequenceOrder: 14,
          status: LotStatus.ACTIVE,
          basePrice: BigInt(2000),
          player: {
            id: 'player-sync-1',
            fullName: 'Kiran Gala',
            playerNumber: 14,
            role: 'ALL_ROUNDER',
            playerCategory: 'MEN',
            photoUrl: null
          }
        }),
        update: async () => ({ id: lotId, status: LotStatus.UNSOLD })
      },
      player: {
        update: async () => ({ id: 'player-sync-1', allocationStatus: 'UNSOLD' })
      },
      auction: {
        update: async () => ({ tournamentId: 'tour-sync', version: 12 })
      }
    };
    return fn(tx);
  };

  try {
    const res: any = await AuctionService.markUnsold(auctionId, lotId);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].room, SOCKET_ROOMS.auction(auctionId));
    assert.equal(emitted[0].event, SOCKET_EVENTS.PLAYER_UNSOLD);
    assert.equal(emitted[0].payload.playerName, 'Kiran Gala');
    assert.equal(emitted[0].payload.basePrice, 2000);
    assert.equal(emitted[0].payload.lotNumber, 14);
    assert.equal(res.unsoldEvent.eventId, `unsold_${lotId}_v12`);
  } finally {
    (prisma as any).$transaction = origTx;
    (AuctionService as any).broadcastSnapshot = origBroadcast;
    (ChatService as any).emitSystemEvent = origEmitChat;
    await io.close();
    httpServer.close();
    await closeRedisClients();
  }
});

test('M3: Tech Ninjas MEN logo spec maps 60a6703a-0653-4ec2-8992-05570ace7ebe to uploaded webp on disk', () => {
  const tnSpec = GOKUL_S2_FRANCHISE_LOGO_SPECS.find(
    (s) => s.teamId === '60a6703a-0653-4ec2-8992-05570ace7ebe'
  );
  assert.ok(tnSpec);
  assert.equal(tnSpec.category, 'MEN');
  assert.equal(tnSpec.franchiseName, 'Tech Ninjas');
  assert.equal(tnSpec.abbreviation, 'TN');
  assert.equal(tnSpec.expectedOwnerName, 'Bharat Chheda');
  assert.equal(tnSpec.sourceFilename, 'TECH_NINJAS_MEN.webp');
  assert.equal(tnSpec.expectedLogoStatus, 'UPLOADED');
  assert.equal(tnSpec.logoUrl, '/images/franchises/60a6703a-0653-4ec2-8992-05570ace7ebe.webp');

  const diskPath = path.resolve(
    process.cwd(),
    fs.existsSync(path.join(process.cwd(), '../../apps/web/public'))
      ? '../../apps/web/public/images/franchises/60a6703a-0653-4ec2-8992-05570ace7ebe.webp'
      : 'apps/web/public/images/franchises/60a6703a-0653-4ec2-8992-05570ace7ebe.webp'
  );
  assert.ok(fs.existsSync(diskPath), `Missing Tech Ninjas logo on disk: ${diskPath}`);
  const bytes = fs.readFileSync(diskPath);
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');
  assert.ok(bytes.byteLength > 20_000, `Unexpected tiny WebP size: ${bytes.byteLength}`);
  assert.ok(updateTeamSchema.safeParse({ logoUrl: tnSpec.logoUrl, ownerName: 'Bharat Chheda' }).success);
});
