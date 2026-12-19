import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { formatRetainedPlayerDto } from '../modules/auctions/purseHelper';

test('formatRetainedPlayerDto populates nested player object and flat compatibility fields cleanly without changing purse', () => {
  const dto = formatRetainedPlayerDto(
    {
      id: '93dcbf96-6a6d-46b8-a057-694deff5509c',
      tournamentId: '06b06c32-c7da-4391-b57d-c039fc3d4703',
      teamId: '7ac315bc-d0e2-40df-9a70-bfacb473075b',
      playerId: '54f4ffad-c613-4fb6-ac7f-88bd2131193a',
      retentionPrice: BigInt(10000),
      notes: 'Official Gokul Cup Season 2 Retention Sync',
      retainedAt: new Date('2026-12-18T14:50:19.031Z'),
      player: {
        id: '54f4ffad-c613-4fb6-ac7f-88bd2131193a',
        playerNumber: 3,
        fullName: 'Pratham Vijay Saiya',
        displayName: 'Pratham',
        photoUrl: 'https://drive.google.com/thumbnail?id=1PAHsIF4vbyXctplC_LkePEMhSV5HlqP-&sz=w800',
        role: 'ALL_ROUNDER',
        playerCategory: 'MEN',
        basePrice: BigInt(2000),
        city: 'Mumbai'
      }
    },
    '7ac315bc-d0e2-40df-9a70-bfacb473075b',
    '06b06c32-c7da-4391-b57d-c039fc3d4703'
  );

  assert.equal(dto.playerId, '54f4ffad-c613-4fb6-ac7f-88bd2131193a');
  assert.equal(dto.acquisitionType, 'RETAINED');
  assert.equal(dto.isRetained, true);
  assert.equal(dto.retentionPrice, 10000);

  // Nested contract
  assert.equal(dto.player.id, '54f4ffad-c613-4fb6-ac7f-88bd2131193a');
  assert.equal(dto.player.fullName, 'Pratham Vijay Saiya');
  assert.equal(dto.player.name, 'Pratham Vijay Saiya');
  assert.equal(dto.player.role, 'ALL_ROUNDER');
  assert.equal(dto.player.playerCategory, 'MEN');
  assert.equal(dto.player.category, 'MEN');
  assert.equal(
    dto.player.photoUrl,
    'https://drive.google.com/thumbnail?id=1PAHsIF4vbyXctplC_LkePEMhSV5HlqP-&sz=w800'
  );

  // Backward-compatible flat contract for UI views
  assert.equal(dto.playerName, 'Pratham Vijay Saiya');
  assert.equal(dto.playerRole, 'ALL_ROUNDER');
  assert.equal(dto.playerCategory, 'MEN');
  assert.equal(dto.playerNumber, 3);
  assert.equal(
    dto.playerPhotoUrl,
    'https://drive.google.com/thumbnail?id=1PAHsIF4vbyXctplC_LkePEMhSV5HlqP-&sz=w800'
  );
});

test('Teams API endpoints return complete retained player, marquee, direct, and auction player details across MEN/WOMEN/LEGENDS', async () => {
  const tournamentId = '06b06c32-c7da-4391-b57d-c039fc3d4703';
  const teamId = '7ac315bc-d0e2-40df-9a70-bfacb473075b';
  const adminId = '22222222-2222-4222-8222-222222222222';

  const teamRecord = {
    id: teamId,
    tournamentId,
    name: 'Goregaon Titans',
    abbreviation: 'GRT',
    ownerName: 'Tarachand Gosar and Vijay Saiya',
    logoUrl: '/images/franchises/7ac315bc-d0e2-40df-9a70-bfacb473075b.jpeg',
    logoStatus: 'UPLOADED',
    color: '#0284C7',
    initialPurse: BigInt(200000),
    remainingPurse: BigInt(158000),
    minSquadSize: null,
    maxSquadSize: null,
    tournament: { id: tournamentId, name: 'GOKUL CUP – MEN', categoryLabel: 'MEN', season: '2' },
    memberships: [],
    retainedPlayers: [
      {
        id: 'ret-1',
        tournamentId,
        teamId,
        playerId: 'pl-pratham',
        retentionPrice: BigInt(10000),
        notes: 'Retained',
        retainedAt: new Date('2026-12-18T14:50:19Z'),
        player: {
          id: 'pl-pratham',
          playerNumber: 3,
          fullName: 'Pratham Vijay Saiya',
          displayName: 'Pratham',
          photoUrl: null,
          role: 'ALL_ROUNDER',
          playerCategory: 'MEN',
          basePrice: BigInt(2000),
          city: 'Mumbai'
        }
      },
      {
        id: 'ret-2',
        tournamentId,
        teamId,
        playerId: 'pl-tarachand',
        retentionPrice: BigInt(2000),
        notes: 'Retained',
        retainedAt: new Date('2026-12-18T14:50:21Z'),
        player: {
          id: 'pl-tarachand',
          playerNumber: 75,
          fullName: 'Tarachand Ratansi Gosar',
          displayName: 'Tarachand',
          photoUrl: 'https://example.com/tarachand.jpg',
          role: 'ALL_ROUNDER',
          playerCategory: 'LEGENDS',
          basePrice: BigInt(2000),
          city: 'Mumbai'
        }
      }
    ],
    purchases: [
      {
        id: 'pur-marquee',
        lotId: null,
        teamId,
        playerId: 'pl-ankur',
        acquisitionType: 'DIRECT_ALLOCATION',
        purchasePrice: BigInt(30000),
        soldAt: new Date('2026-12-19T12:00:00Z'),
        isReversed: false,
        player: {
          id: 'pl-ankur',
          playerNumber: 5,
          fullName: 'Ankur Gala',
          playerCategory: 'WOMEN',
          isMarquee: true,
          role: 'BATSMAN',
          photoUrl: null,
          basePrice: BigInt(2000),
          marqueePrice: BigInt(30000),
          stats: null
        }
      }
    ],
    purseLedgers: [],
    invitations: [],
    _count: { purchases: 1, retainedPlayers: 2, bids: 0 }
  };

  const orig = {
    userFindUnique: prisma.user.findUnique,
    tournamentFindFirst: prisma.tournament.findFirst,
    tournamentFindUnique: prisma.tournament.findUnique,
    tournamentMemberFindUnique: prisma.tournamentMember.findUnique,
    teamFindMany: prisma.team.findMany,
    teamFindUnique: prisma.team.findUnique
  };

  let server: http.Server | null = null;
  try {
    (prisma.user as any).findUnique = async () => ({
      id: adminId,
      email: 'admin@gokul.test',
      fullName: 'Host Admin',
      role: UserRole.TOURNAMENT_ADMIN,
      isActive: true,
      authorizedTournamentId: tournamentId,
      orgMemberships: []
    });
    const tourMock = {
      id: tournamentId,
      organizationId: 'org-1',
      createdById: adminId,
      name: 'GOKUL CUP – MEN',
      slug: 'gokul-cup-men',
      status: 'PAUSED',
      isPublic: true,
      isEventSeries: false,
      categoryLabel: 'MEN',
      parentTournamentId: null,
      parentTournament: null,
      childAuctions: [],
      settings: { initialPurse: BigInt(200000), minSquadLimit: 10, maxSquadLimit: 10, minBasePrice: BigInt(2000), basePriceRulesJson: null },
      auctions: [{ id: 'auc-1', status: 'PAUSED', isPaused: true, rules: { minSquadLimit: 10, maxSquadLimit: 10, minBasePrice: BigInt(2000) } }]
    };
    (prisma.tournament as any).findFirst = async () => tourMock;
    (prisma.tournament as any).findUnique = async () => tourMock;
    (prisma.tournamentMember as any).findUnique = async () => null;
    (prisma.team as any).findMany = async () => [teamRecord];
    (prisma.team as any).findUnique = async () => teamRecord;

    const app = createApp();
    server = app.listen(0);
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;
    const adminToken = jwt.sign({ id: adminId }, config.jwtSecret, { expiresIn: '1h' });

    for (const url of [
      `${baseUrl}/teams/tournament/${tournamentId}`,
      `${baseUrl}/teams/tournament/${tournamentId}/public`
    ]) {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.equal(res.status, 200);
      const json: any = await res.json();
      const team = json.data[0];

      assert.equal(team.retainedCount, 2);
      assert.equal(team.retainedSpent, 12000);
      assert.equal(team.auctionSpent, 30000);
      assert.equal(team.spentPurse, 42000);
      assert.equal(team.remainingPurse, 158000);

      assert.equal(team.retainedPlayers[0].playerName, 'Pratham Vijay Saiya');
      assert.equal(team.retainedPlayers[0].player.name, 'Pratham Vijay Saiya');
      assert.equal(team.retainedPlayers[0].playerRole, 'ALL_ROUNDER');
      assert.equal(team.retainedPlayers[0].playerCategory, 'MEN');
      assert.equal(team.retainedPlayers[0].acquisitionType, 'RETAINED');
      assert.equal(team.retainedPlayers[1].player.fullName, 'Tarachand Ratansi Gosar');
      assert.equal(team.retainedPlayers[1].playerPhotoUrl, 'https://example.com/tarachand.jpg');
      assert.equal(team.purchases[0].player.fullName, 'Ankur Gala');
      assert.equal(team.purchases[0].acquisitionType, 'DIRECT_ALLOCATION');
    }
  } finally {
    server?.close();
    prisma.user.findUnique = orig.userFindUnique;
    prisma.tournament.findFirst = orig.tournamentFindFirst;
    prisma.tournament.findUnique = orig.tournamentFindUnique;
    prisma.tournamentMember.findUnique = orig.tournamentMemberFindUnique;
    prisma.team.findMany = orig.teamFindMany;
    prisma.team.findUnique = orig.teamFindUnique;
    await closeRedisClients().catch(() => {});
  }
});
