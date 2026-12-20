import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { bigIntJsonReplacer, toSafeMonetaryNumber } from '../utils/jsonSafe';

test('toSafeMonetaryNumber & bigIntJsonReplacer convert safe BigInts accurately and preserve precision on oversized BigInts', () => {
  assert.equal(toSafeMonetaryNumber(BigInt(30000)), 30000);
  assert.equal(toSafeMonetaryNumber(null, null), null);
  assert.equal(toSafeMonetaryNumber(undefined, 0), 0);

  const huge = BigInt('9007199254740993123');
  assert.equal(toSafeMonetaryNumber(huge), '9007199254740993123');
  assert.equal(typeof toSafeMonetaryNumber(huge), 'string');

  const json = JSON.stringify({ id: BigInt('9007199254740993999'), fee: BigInt(30000) }, bigIntJsonReplacer);
  assert.equal(json, '{"id":"9007199254740993999","fee":"30000"}');
});

test('GET /api/v1/teams/tournament/:id & GET /api/v1/teams/:id serialize marqueePrice BigInt without HTTP 500, and keep PATCH /:id/owner protected', async () => {
  const tournamentId = '53ef1834-b8a1-4129-868b-10e73370d0ec';
  const teamId = '11111111-1111-4111-8111-111111111111';
  const adminId = '22222222-2222-4222-8222-222222222222';
  const ownerId = '22222222-2222-4222-8222-222222222223';

  const users = new Map<string, any>([
    [
      adminId,
      {
        id: adminId,
        email: 'admin@gokul.test',
        fullName: 'Tournament Admin',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        authorizedTournamentId: tournamentId,
        orgMemberships: [{ organizationId: 'org-1' }]
      }
    ],
    [
      ownerId,
      {
        id: ownerId,
        email: 'owner@gokul.test',
        fullName: 'Owner User',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        authorizedTournamentId: tournamentId,
        orgMemberships: []
      }
    ]
  ]);

  const womenTeam = {
    id: teamId,
    tournamentId,
    name: 'Sapphire Superqueens',
    abbreviation: 'SSQ',
    ownerName: 'Vibha Dedhia',
    logoUrl: '/images/franchises/ssq.jpeg',
    logoStatus: 'UPLOADED',
    color: '#0EA5E9',
    initialPurse: BigInt(200000),
    remainingPurse: BigInt(170000),
    minSquadSize: null,
    maxSquadSize: null,
    tournament: { id: tournamentId, name: 'GOKUL CUP – WOMEN', categoryLabel: 'WOMEN', season: '2' },
    memberships: [
      {
        id: 'mem-1',
        teamId,
        userId: ownerId,
        role: 'PRIMARY_OWNER',
        status: 'APPROVED',
        user: { id: ownerId, fullName: 'Vibha Dedhia', email: 'owner@gokul.test', phone: null, avatarUrl: null }
      }
    ],
    purchases: [
      {
        id: 'pur-women-marquee-1',
        lotId: null,
        teamId,
        playerId: 'pl-shriya',
        purchasePrice: BigInt(30000),
        acquisitionType: 'MARQUEE_DRAFT',
        soldAt: new Date('2026-12-18T12:00:00Z'),
        isReversed: false,
        player: {
          id: 'pl-shriya',
          playerNumber: 7,
          fullName: 'Shriya Gala',
          playerCategory: 'WOMEN',
          isMarquee: true,
          basePrice: BigInt(2000),
          marqueePrice: BigInt(30000),
          stats: null
        }
      }
    ],
    retainedPlayers: [
      {
        id: 'ret-women-1',
        tournamentId,
        teamId,
        playerId: 'pl-ret',
        retentionPrice: BigInt(15000),
        notes: null,
        retainedAt: new Date('2026-12-18T10:00:00Z'),
        player: {
          id: 'pl-ret',
          playerNumber: 9,
          fullName: 'Retained Star',
          role: 'ALL_ROUNDER',
          playerCategory: 'WOMEN',
          basePrice: BigInt(2000)
        }
      }
    ],
    purseLedgers: [
      {
        id: 'led-1',
        teamId,
        entryType: 'MARQUEE_ALLOCATION',
        amount: BigInt(-30000),
        balanceAfter: BigInt(170000),
        createdAt: new Date('2026-12-18T12:00:00Z')
      }
    ],
    invitations: [],
    _count: { purchases: 1, retainedPlayers: 1, bids: 0 }
  };

  const orig = {
    userFindUnique: prisma.user.findUnique,
    userFindMany: prisma.user.findMany,
    tournamentFindFirst: prisma.tournament.findFirst,
    tournamentFindUnique: prisma.tournament.findUnique,
    tournamentFindMany: prisma.tournament.findMany,
    tournamentMemberFindUnique: prisma.tournamentMember.findUnique,
    teamMembershipCount: prisma.teamMembership.count,
    teamFindMany: prisma.team.findMany,
    teamFindUnique: prisma.team.findUnique,
    auctionLotFindMany: prisma.auctionLot.findMany,
    lotCount: prisma.auctionLot.count,
    marqueeDraftFindMany: prisma.marqueeDraft.findMany
  };

  let server: http.Server | null = null;
  try {
    (prisma.user as any).findUnique = async ({ where }: any) => users.get(where.id) || null;
    (prisma.user as any).findMany = async () => [
      {
        id: ownerId,
        email: 'owner@gokul.test',
        fullName: 'Vibha Dedhia',
        phone: null,
        isActive: true,
        mustChangePassword: false,
        authorizedTournamentId: tournamentId,
        createdAt: new Date('2026-12-18T10:00:00Z'),
        teamMemberships: [
          {
            id: 'mem-1',
            teamId,
            role: 'PRIMARY_OWNER',
            status: 'APPROVED',
            canBid: true,
            reviewedAt: new Date('2026-12-18T10:00:00Z'),
            createdAt: new Date('2026-12-18T10:00:00Z'),
            team: {
              id: teamId,
              name: 'Sapphire Superqueens',
              abbreviation: 'SSQ',
              color: '#0EA5E9',
              tournamentId,
              tournament: { id: tournamentId, name: 'GOKUL CUP – WOMEN', categoryLabel: 'WOMEN' }
            }
          }
        ]
      }
    ];
    const womenTournamentMock = {
      id: tournamentId,
      organizationId: 'org-1',
      createdById: adminId,
      name: 'GOKUL CUP – WOMEN',
      slug: 'gokul-cup-women',
      sport: 'Cricket',
      season: '2',
      status: 'PAUSED',
      isPublic: true,
      isEventSeries: false,
      categoryLabel: 'WOMEN',
      parentTournamentId: null,
      parentTournament: null,
      childAuctions: [],
      customFields: [],
      members: [],
      teams: [womenTeam],
      settings: { initialPurse: BigInt(200000), minSquadLimit: 9, maxSquadLimit: 9, minBasePrice: BigInt(2000), basePriceRulesJson: null, categoriesConfigJson: null },
      auctions: [
        {
          id: 'auc-women',
          name: 'Gokul Cup Women Auction',
          status: 'PAUSED',
          isPaused: true,
          rules: { minSquadLimit: 9, maxSquadLimit: 9, minBasePrice: BigInt(2000), fixedIncrement: BigInt(500) }
        }
      ],
      _count: { players: 56, teams: 6 }
    };
    (prisma.tournament as any).findFirst = async () => womenTournamentMock;
    (prisma.tournament as any).findUnique = async ({ where }: any) =>
      where.id === tournamentId ? womenTournamentMock : null;
    (prisma.tournament as any).findMany = async () => [
      {
        id: tournamentId,
        name: 'GOKUL CUP – WOMEN',
        categoryLabel: 'WOMEN',
        parentTournamentId: null,
        parentTournament: null,
        isEventSeries: false,
        sport: 'Cricket',
        season: '2',
        logoUrl: null,
        scheduledAt: null,
        startDate: null,
        status: 'PAUSED',
        settings: { initialPurse: BigInt(200000), minBasePrice: BigInt(2000) },
        auctions: [{ id: 'auc-women', name: 'Women', status: 'PAUSED', isPaused: true, mode: 'MANUAL', _count: { lots: 50 } }],
        _count: { teams: 6, players: 56, childAuctions: 0 }
      }
    ];
    (prisma.tournamentMember as any).findUnique = async () => null;
    (prisma.teamMembership as any).count = async () => 6;
    (prisma.team as any).findMany = async () => [womenTeam];
    (prisma.team as any).findUnique = async ({ where }: any) => (where.id === teamId ? womenTeam : null);
    (prisma.auctionLot as any).findMany = async () => [];
    (prisma.auctionLot as any).count = async () => 50;
    (prisma.marqueeDraft as any).findMany = async () => [];

    const app = createApp();
    server = app.listen(0);
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;

    const adminToken = jwt.sign({ id: adminId }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: ownerId }, config.jwtSecret, { expiresIn: '1h' });

    // 1. Failing production endpoint: GET /api/v1/teams/tournament/:tournamentId
    const teamsRes = await fetch(`${baseUrl}/teams/tournament/${tournamentId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(teamsRes.status, 200);
    const teamsJson: any = await teamsRes.json();
    assert.equal(teamsJson.success, true);
    assert.equal(teamsJson.data[0].purchases[0].player.marqueePrice, 30000);
    assert.equal(teamsJson.data[0].purchases[0].player.basePrice, 2000);
    assert.equal(teamsJson.data[0].purchases[0].purchasePrice, 30000);

    // 2. GET /api/v1/teams/:id with marqueePrice BigInt
    const byIdRes = await fetch(`${baseUrl}/teams/${teamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(byIdRes.status, 200);
    const byIdJson: any = await byIdRes.json();
    assert.equal(byIdJson.data.purchases[0].player.marqueePrice, 30000);
    assert.equal(byIdJson.data.purseLedgers[0].amount, -30000);

    // 3. GET /api/v1/tournaments/:id with AuctionRules.minBasePrice BigInt
    const tourRes = await fetch(`${baseUrl}/tournaments/${tournamentId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(tourRes.status, 200);
    const tourJson: any = await tourRes.json();
    assert.equal(tourJson.data.auctions[0].rules.minBasePrice, 2000);
    assert.equal(tourJson.data.settings.initialPurse, 200000);

    // 4. GET /api/v1/tournaments/auctioneer-hub
    const hubRes = await fetch(`${baseUrl}/tournaments/auctioneer-hub`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(hubRes.status, 200);
    const hubJson: any = await hubRes.json();
    assert.equal(hubJson.data.length, 1);

    // 4b. GET /api/v1/teams/tournament/:id/public with marqueePrice BigInt
    const publicTeamsRes = await fetch(`${baseUrl}/teams/tournament/${tournamentId}/public`);
    assert.equal(publicTeamsRes.status, 200);
    const publicTeamsJson: any = await publicTeamsRes.json();
    assert.equal(publicTeamsJson.data[0].purchases[0].player.marqueePrice, 30000);

    // 4c. GET /api/v1/owner-onboarding/host/tournament/:id
    const ownerOnboardingRes = await fetch(`${baseUrl}/owner-onboarding/host/tournament/${tournamentId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(ownerOnboardingRes.status, 200);
    const ownerOnboardingJson: any = await ownerOnboardingRes.json();
    assert.equal(ownerOnboardingJson.data.teams[0].ownerName, 'Vibha Dedhia');

    // 5. Verify PATCH /api/v1/teams/:id/owner remains registered & protected
    const unauthOwner = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerName: 'Test Owner' })
    });
    assert.equal(unauthOwner.status, 401);

    const deniedOwner = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ ownerName: 'Test Owner' })
    });
    assert.equal(deniedOwner.status, 403);
  } finally {
    server?.close();
    prisma.user.findUnique = orig.userFindUnique;
    prisma.user.findMany = orig.userFindMany;
    prisma.tournament.findFirst = orig.tournamentFindFirst;
    prisma.tournament.findUnique = orig.tournamentFindUnique;
    prisma.tournament.findMany = orig.tournamentFindMany;
    prisma.tournamentMember.findUnique = orig.tournamentMemberFindUnique;
    prisma.teamMembership.count = orig.teamMembershipCount;
    prisma.team.findMany = orig.teamFindMany;
    prisma.team.findUnique = orig.teamFindUnique;
    prisma.auctionLot.findMany = orig.auctionLotFindMany;
    prisma.auctionLot.count = orig.lotCount;
    prisma.marqueeDraft.findMany = orig.marqueeDraftFindMany;
    await closeRedisClients().catch(() => {});
  }
});
