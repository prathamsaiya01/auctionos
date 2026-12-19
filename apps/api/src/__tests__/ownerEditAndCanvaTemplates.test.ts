import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import {
  OFFICIAL_CANVA_TEMPLATES,
  OFFICIAL_MARQUEE_CARD_CANVA_URL,
  OFFICIAL_SOLD_POSTER_CANVA_URL,
  SOCKET_EVENTS,
  UserRole,
  updateTeamOwnerSchema
} from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';

test('updateTeamOwnerSchema rejects empty/whitespace names and accepts valid trimmed names', () => {
  assert.equal(updateTeamOwnerSchema.safeParse({ ownerName: '' }).success, false);
  assert.equal(updateTeamOwnerSchema.safeParse({ ownerName: '   ' }).success, false);
  assert.equal(updateTeamOwnerSchema.safeParse({}).success, false);
  assert.equal(updateTeamOwnerSchema.safeParse({ ownerName: 'x'.repeat(121) }).success, false);

  const ok = updateTeamOwnerSchema.safeParse({ ownerName: '  Ankur Rajendra Gala  ' });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.data.ownerName, 'Ankur Rajendra Gala');
  }
});

test('PATCH /api/v1/teams/:id/owner enforces Admin auth, updates Team.ownerName & PRIMARY_OWNER fullName transactionally, logs TournamentAuditLog, and preserves credentials/purse/squad', async () => {
  const tournamentId = '55555555-5555-4555-8555-555555555555';
  const teamId = '66666666-6666-4666-8666-666666666666';
  const adminId = '77777777-7777-4777-8777-777777777771';
  const primaryOwnerId = '77777777-7777-4777-8777-777777777772';
  const coOwnerId = '77777777-7777-4777-8777-777777777773';
  const auctioneerId = '77777777-7777-4777-8777-777777777774';
  const unauthorizedAdminId = '77777777-7777-4777-8777-777777777775';

  const users = new Map<string, any>([
    [
      adminId,
      {
        id: adminId,
        email: 'admin@gokul.test',
        passwordHash: 'hashed-admin-pw',
        fullName: 'Tournament Admin',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        authorizedTournamentId: tournamentId,
        orgMemberships: [{ organizationId: 'org-1' }]
      }
    ],
    [
      primaryOwnerId,
      {
        id: primaryOwnerId,
        email: 'owner.gccl@gokul.test',
        passwordHash: 'hashed-owner-pw-unchanged',
        fullName: 'Old Owner Name',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        mustChangePassword: false,
        authorizedTournamentId: tournamentId,
        orgMemberships: []
      }
    ],
    [
      coOwnerId,
      {
        id: coOwnerId,
        email: 'coowner.gccl@gokul.test',
        passwordHash: 'hashed-coowner-pw',
        fullName: 'Co Owner Unchanged',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        authorizedTournamentId: tournamentId,
        orgMemberships: []
      }
    ],
    [
      auctioneerId,
      {
        id: auctioneerId,
        email: 'auc@gokul.test',
        passwordHash: 'hashed-auc-pw',
        fullName: 'Auctioneer User',
        role: UserRole.AUCTIONEER,
        isActive: true,
        authorizedTournamentId: tournamentId,
        orgMemberships: []
      }
    ],
    [
      unauthorizedAdminId,
      {
        id: unauthorizedAdminId,
        email: 'otheradmin@gokul.test',
        passwordHash: 'hashed-other-pw',
        fullName: 'Other Tournament Admin',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        authorizedTournamentId: '99999999-9999-4999-8999-999999999999',
        orgMemberships: []
      }
    ]
  ]);

  const teamRecord = {
    id: teamId,
    tournamentId,
    name: 'GCC Legends',
    abbreviation: 'GCCL',
    ownerName: 'Old Owner Name',
    logoUrl: '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg',
    initialPurse: BigInt(200000),
    remainingPurse: BigInt(180000),
    tournament: {
      id: tournamentId,
      name: 'GOKUL CUP – MEN',
      categoryLabel: 'MEN',
      season: '2',
      organizationId: 'org-1',
      createdById: adminId,
      parentTournamentId: null
    }
  };

  const memberships = [
    {
      id: 'mem-primary',
      teamId,
      userId: primaryOwnerId,
      role: 'PRIMARY_OWNER',
      status: 'APPROVED',
      createdAt: new Date('2026-12-10T10:00:00Z'),
      user: users.get(primaryOwnerId)
    },
    {
      id: 'mem-co',
      teamId,
      userId: coOwnerId,
      role: 'CO_OWNER',
      status: 'APPROVED',
      createdAt: new Date('2026-12-10T10:05:00Z'),
      user: users.get(coOwnerId)
    }
  ];

  const preservedPurchases = [{ id: 'pur-1', teamId, playerId: 'pl-1', purchasePrice: BigInt(20000) }];
  const preservedRetentions = [{ id: 'ret-1', teamId, playerId: 'pl-2', retentionPrice: BigInt(10000) }];
  const auditLogs: any[] = [];
  let transactionCallCount = 0;

  const orig = {
    userFindUnique: prisma.user.findUnique,
    tournamentFindUnique: prisma.tournament.findUnique,
    tournamentMemberFindUnique: prisma.tournamentMember.findUnique,
    teamFindUnique: prisma.team.findUnique,
    auctionFindMany: prisma.auction.findMany,
    transaction: prisma.$transaction
  };

  let server: http.Server | null = null;
  try {
    (prisma.user as any).findUnique = async ({ where }: any) => users.get(where.id) || null;
    (prisma.tournament as any).findUnique = async ({ where }: any) =>
      where.id === tournamentId
        ? {
            id: tournamentId,
            organizationId: 'org-1',
            createdById: adminId,
            status: 'LIVE',
            name: 'GOKUL CUP – MEN',
            parentTournamentId: null
          }
        : null;
    (prisma.tournamentMember as any).findUnique = async () => null;
    (prisma.team as any).findUnique = async ({ where }: any) =>
      where.id === teamId ? { ...teamRecord } : null;
    (prisma.auction as any).findMany = async () => [];
    (prisma as any).$transaction = async (fn: any) => {
      transactionCallCount += 1;
      const snapshotTeam = { ...teamRecord };
      const snapshotPrimary = { ...users.get(primaryOwnerId) };
      try {
        return await fn({
          teamMembership: {
            findMany: async ({ where }: any) =>
              memberships.filter(
                (m) =>
                  m.teamId === where.teamId &&
                  m.role === where.role &&
                  m.status !== 'REVOKED'
              )
          },
          team: {
            update: async ({ where, data }: any) => {
              assert.equal(where.id, teamId);
              assert.deepEqual(Object.keys(data), ['ownerName']);
              Object.assign(teamRecord, data);
              return { ...teamRecord };
            }
          },
          user: {
            update: async ({ where, data }: any) => {
              assert.deepEqual(Object.keys(data), ['fullName']);
              const u = users.get(where.id);
              assert.ok(u);
              Object.assign(u, data);
              return { ...u };
            }
          },
          tournamentAuditLog: {
            create: async ({ data }: any) => {
              auditLogs.push(data);
              return { id: `audit-${auditLogs.length}`, ...data };
            }
          }
        });
      } catch (err) {
        // Simulate DB rollback on transaction error
        Object.assign(teamRecord, snapshotTeam);
        Object.assign(users.get(primaryOwnerId), snapshotPrimary);
        throw err;
      }
    };

    const app = createApp();
    server = app.listen(0);
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

    const adminToken = jwt.sign({ id: adminId }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: primaryOwnerId }, config.jwtSecret, { expiresIn: '1h' });
    const aucToken = jwt.sign({ id: auctioneerId }, config.jwtSecret, { expiresIn: '1h' });
    const otherAdminToken = jwt.sign({ id: unauthorizedAdminId }, config.jwtSecret, {
      expiresIn: '1h'
    });

    // 1. Unauthenticated -> 401
    const unauth = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerName: 'Hacked Owner' })
    });
    assert.equal(unauth.status, 401);

    // 2. Owner / Auctioneer / Unscoped Admin -> 403
    for (const [label, tok] of [
      ['TEAM_OWNER', ownerToken],
      ['AUCTIONEER', aucToken],
      ['OTHER_TOURNAMENT_ADMIN', otherAdminToken]
    ] as const) {
      const denied = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`
        },
        body: JSON.stringify({ ownerName: `Denied By ${label}` })
      });
      assert.equal(denied.status, 403, `${label} must be rejected with 403`);
    }
    assert.equal(teamRecord.ownerName, 'Old Owner Name');
    assert.equal(users.get(primaryOwnerId).fullName, 'Old Owner Name');

    // 3. Empty name -> 400
    const emptyRes = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ ownerName: '   ' })
    });
    assert.equal(emptyRes.status, 400);

    // 4. Authorized Admin valid update -> 200 & transactional updates
    const okRes = await fetch(`${baseUrl}/teams/${teamId}/owner`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ ownerName: '  Ankur Bhai Gala  ' })
    });
    assert.equal(okRes.status, 200);
    const body: any = await okRes.json();
    assert.equal(body.success, true);
    assert.equal(body.data.ownerName, 'Ankur Bhai Gala');
    assert.equal(body.data.previousOwnerName, 'Old Owner Name');
    assert.deepEqual(body.data.linkedPrimaryOwnerUserIds, [primaryOwnerId]);

    // Verify Team & PRIMARY_OWNER updated in same transaction while Co-Owner/credentials/purse/squad stayed intact
    assert.equal(transactionCallCount, 1);
    assert.equal(teamRecord.ownerName, 'Ankur Bhai Gala');
    assert.equal(teamRecord.id, teamId);
    assert.equal(teamRecord.name, 'GCC Legends');
    assert.equal(teamRecord.abbreviation, 'GCCL');
    assert.equal(teamRecord.initialPurse, BigInt(200000));
    assert.equal(teamRecord.remainingPurse, BigInt(180000));
    assert.equal(teamRecord.logoUrl, '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg');

    const updatedOwnerUser = users.get(primaryOwnerId);
    assert.equal(updatedOwnerUser.fullName, 'Ankur Bhai Gala');
    assert.equal(updatedOwnerUser.email, 'owner.gccl@gokul.test');
    assert.equal(updatedOwnerUser.passwordHash, 'hashed-owner-pw-unchanged');
    assert.equal(updatedOwnerUser.role, UserRole.TEAM_OWNER);
    assert.equal(updatedOwnerUser.mustChangePassword, false);

    // Co-Owner unaffected
    assert.equal(users.get(coOwnerId).fullName, 'Co Owner Unchanged');
    // Purchases & Retentions unaffected
    assert.equal(preservedPurchases[0].purchasePrice, BigInt(20000));
    assert.equal(preservedRetentions[0].retentionPrice, BigInt(10000));

    // Audit log recorded cleanly
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'FRANCHISE_OWNER_UPDATED');
    assert.equal(auditLogs[0].tournamentId, tournamentId);
    assert.equal(auditLogs[0].actorId, adminId);
    assert.equal(auditLogs[0].details.franchiseId, teamId);
    assert.equal(auditLogs[0].details.previousOwnerName, 'Old Owner Name');
    assert.equal(auditLogs[0].details.newOwnerName, 'Ankur Bhai Gala');
    assert.ok(auditLogs[0].details.timestamp);

    assert.equal(SOCKET_EVENTS.TEAM_OWNER_UPDATED, 'team:owner:updated');
  } finally {
    server?.close();
    prisma.user.findUnique = orig.userFindUnique;
    prisma.tournament.findUnique = orig.tournamentFindUnique;
    prisma.tournamentMember.findUnique = orig.tournamentMemberFindUnique;
    prisma.team.findUnique = orig.teamFindUnique;
    prisma.auction.findMany = orig.auctionFindMany;
    prisma.$transaction = orig.transaction;
    await closeRedisClients().catch(() => {});
  }
});

test('Centralized OFFICIAL_CANVA_TEMPLATES distinguishes Regular Sold, Marquee, and Retained templates and API files use it cleanly', () => {
  assert.equal(OFFICIAL_SOLD_POSTER_CANVA_URL, 'https://canva.link/n3z1yc4aqewaim7');
  assert.equal(OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.canvaDesignId, 'DAHcZqenrLs');
  assert.equal(OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.officialUrl, 'https://canva.link/n3z1yc4aqewaim7');
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef,
    'https://canva.link/n3z1yc4aqewaim7'
  );
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath,
    '/images/posters/canva-sold-master-base.png'
  );
  assert.equal(OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.sharedWithSoldPoster, true);

  // Marquee uses a separate Canva design (DAHdWFCWfXc), new official link, and separate card-front plate
  assert.equal(OFFICIAL_MARQUEE_CARD_CANVA_URL, 'https://canva.link/pmvdnlxqglir1ft');
  assert.equal(OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.canvaDesignId, 'DAHdWFCWfXc');
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.officialUrl,
    'https://canva.link/pmvdnlxqglir1ft'
  );
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef,
    'https://canva.link/pmvdnlxqglir1ft'
  );
  assert.equal(
    OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath,
    '/images/marquee/marquee-player-card-front-base.png'
  );
  assert.equal(OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.sharedWithSoldPoster, false);

  // Retained players have no separate Canva poster/card template
  assert.equal(OFFICIAL_CANVA_TEMPLATES.RETAINED_PLAYER.canvaDesignId, null);
  assert.equal(OFFICIAL_CANVA_TEMPLATES.RETAINED_PLAYER.baseAssetPath, null);
  assert.equal(OFFICIAL_CANVA_TEMPLATES.RETAINED_PLAYER.sharedWithSoldPoster, false);

  const auctionServiceSrc = fs.readFileSync(
    path.join(__dirname, '../modules/auctions/auctionService.ts'),
    'utf8'
  );
  const posterServiceSrc = fs.readFileSync(
    path.join(__dirname, '../modules/posters/posterService.ts'),
    'utf8'
  );
  assert.match(auctionServiceSrc, /OFFICIAL_CANVA_TEMPLATES\.REGULAR_SOLD_POSTER\.templateRef/);
  assert.doesNotMatch(auctionServiceSrc, /'CANVA_DAHcZqenrLs'/);
  assert.match(posterServiceSrc, /OFFICIAL_CANVA_TEMPLATES\.REGULAR_SOLD_POSTER\.templateRef/);
  assert.doesNotMatch(posterServiceSrc, /CANVA_DAHcZqenrLs_REF_V1/);
});
