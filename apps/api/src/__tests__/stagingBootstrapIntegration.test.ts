import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { bootstrapStagingAdmin } from '../scripts/bootstrapStagingAdmin';
import { replaceTestWithGokulCup, resolveHostAdminAndOrganization } from '../scripts/gokulCupImport';

const WORKBOOK_PATH =
  'C:/Users/prath/.gemini/antigravity/brain/c3fa934e-bcb2-4242-adab-0e557700ae99/.user_uploaded/media_1797055778218_2c9e23ce.xlsx';

async function apiJson(
  baseUrl: string,
  method: string,
  route: string,
  token?: string | null,
  body?: any
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}/api/v1${route}`, {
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

test('Staging Bootstrap & Gokul Cup Import: Validation, Hashing, Idempotency, Auth Login & 179-Player Verification', async () => {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminEmail = `staging_host_${unique}@test.auctionos.local`;
  const ownerEmail = `staging_owner_${unique}@test.auctionos.local`;
  const adminPassword = `StagePass!_${unique}`;
  const orgSlug = `staging-gokul-org-${unique}`;
  let httpServer: http.Server | null = null;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  const prevEmail = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const prevPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const prevOrgSlug = process.env.BOOTSTRAP_ORG_SLUG;

  try {
    // 1. Validation checks before any DB writes
    await assert.rejects(
      () =>
        bootstrapStagingAdmin({
          email: '',
          password: adminPassword,
          orgSlug
        }),
      /BOOTSTRAP_ADMIN_EMAIL/
    );

    await assert.rejects(
      () =>
        bootstrapStagingAdmin({
          email: adminEmail,
          password: 'short',
          orgSlug
        }),
      /at least 8 characters/
    );

    await assert.rejects(
      () =>
        bootstrapStagingAdmin({
          email: adminEmail,
          password: adminPassword,
          role: 'TEAM_OWNER',
          orgSlug
        }),
      /BOOTSTRAP_ADMIN_ROLE/
    );

    await assert.rejects(
      () =>
        resolveHostAdminAndOrganization({
          adminEmail: `missing_${unique}@test.auctionos.local`,
          orgSlug
        }),
      /was not found/
    );

    await assert.rejects(
      () =>
        replaceTestWithGokulCup('Z:/nonexistent_gokul_workbook.xlsx', {
          adminEmail,
          orgSlug,
          skipTestCleanup: true
        }),
      /workbook file not found/i
    );

    // 2. Refuse escalating an existing TEAM_OWNER account via bootstrap
    const existingOwner = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(adminPassword, 10),
        fullName: 'Owner Should Not Escalate',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true
      }
    });
    createdUserIds.push(existingOwner.id);

    await assert.rejects(
      () =>
        bootstrapStagingAdmin({
          email: ownerEmail,
          password: adminPassword,
          orgSlug
        }),
      /Refusing to escalate/
    );

    // 3. Clean idempotent bootstrap of initial Host Admin & Organization
    const firstBoot = await bootstrapStagingAdmin({
      email: adminEmail,
      password: adminPassword,
      fullName: 'Staging Host Admin',
      orgName: `Gokul Cup Staging ${unique}`,
      orgSlug
    });

    createdUserIds.push(firstBoot.user.id);
    createdOrgId = firstBoot.organization.id;

    assert.equal(firstBoot.userCreated, true);
    assert.equal(firstBoot.orgCreated, true);
    assert.equal(firstBoot.membershipCreated, true);
    assert.equal(firstBoot.user.role, UserRole.TOURNAMENT_ADMIN);
    assert.equal(firstBoot.user.isVerified, true);
    assert.equal(firstBoot.user.isActive, true);
    assert.equal(firstBoot.membership.role, 'OWNER');

    const dbUser = await prisma.user.findUnique({ where: { id: firstBoot.user.id } });
    assert.ok(dbUser);
    assert.notEqual(dbUser.passwordHash, adminPassword);
    assert.equal(await bcrypt.compare(adminPassword, dbUser.passwordHash), true);

    const dbSub = await prisma.subscription.findUnique({ where: { organizationId: firstBoot.organization.id } });
    assert.equal(dbSub?.status, 'ACTIVE');

    // 4. Re-run bootstrap idempotently -> zero duplicates, preserves existing state
    const secondBoot = await bootstrapStagingAdmin({
      email: adminEmail,
      fullName: 'Different Name Ignored',
      orgName: `Gokul Cup Staging ${unique}`,
      orgSlug
    });
    assert.equal(secondBoot.userCreated, false);
    assert.equal(secondBoot.orgCreated, false);
    assert.equal(secondBoot.membershipCreated, false);
    assert.equal(secondBoot.user.id, firstBoot.user.id);
    assert.equal(secondBoot.organization.id, firstBoot.organization.id);

    // 5. Real HTTP Login & Locked Public Registration Verification
    const app = createApp();
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const regAttempt = await apiJson(baseUrl, 'POST', '/auth/register', null, {
      email: `public_${unique}@test.auctionos.local`,
      password: adminPassword
    });
    assert.equal(regAttempt.status, 403);

    const loginRes = await apiJson(baseUrl, 'POST', '/auth/login', null, {
      email: adminEmail,
      password: adminPassword
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.json.data?.token);
    assert.equal(loginRes.json.data.user.role, UserRole.TOURNAMENT_ADMIN);
    assert.equal(loginRes.json.data.user.organization?.slug, orgSlug);

    const hostToken: string = loginRes.json.data.token;

    // 6. Execute Gokul Cup Import using the bootstrapped Host Admin & Organization
    const imported1 = await replaceTestWithGokulCup(WORKBOOK_PATH, {
      adminEmail,
      orgSlug,
      skipTestCleanup: true
    });

    assert.deepEqual(imported1.parsed.counts, {
      LEGENDS: 25,
      MEN: 101,
      WOMEN: 53,
      KIDS: 0,
      TOTAL: 179
    });
    assert.equal(imported1.result.categoryResults.LEGENDS.created, 25);
    assert.equal(imported1.result.categoryResults.MEN.created, 101);
    assert.equal(imported1.result.categoryResults.WOMEN.created, 53);

    // Verify Host Admin actually has HTTP API permissions over the imported tournaments & 179 players
    const hubRes = await apiJson(baseUrl, 'GET', '/tournaments/auctioneer-hub', hostToken);
    assert.equal(hubRes.status, 200);

    const mensId = imported1.result.categoryResults.MEN.tournamentId;
    const mensSummary = await apiJson(baseUrl, 'GET', `/players/admin/summary?tournamentId=${mensId}`, hostToken);
    assert.equal(mensSummary.status, 200);
    assert.equal(mensSummary.json.data.totalPlayers, 101);

    // Verify Vijay Damji Saiya is excluded in this tournament while Pratham Vijay Saiya is retained
    const withdrawnCount = await prisma.player.count({
      where: {
        tournamentId: mensId,
        OR: [
          { fullName: { equals: 'Vijay Damji Saiya', mode: 'insensitive' } },
          { fullName: { equals: 'Vijay  Damji Saiya', mode: 'insensitive' } }
        ]
      }
    });
    assert.equal(withdrawnCount, 0);

    const retainedVijayCount = await prisma.player.count({
      where: {
        tournamentId: {
          in: [
            imported1.result.categoryResults.LEGENDS.tournamentId,
            imported1.result.categoryResults.MEN.tournamentId,
            imported1.result.categoryResults.WOMEN.tournamentId
          ]
        },
        fullName: { contains: 'Vijay', mode: 'insensitive' }
      }
    });
    assert.equal(retainedVijayCount, 9);

    // Verify bulk AuctionLot and PlayerStatistics integrity (25 + 101 + 53 = 179)
    const legendsAuctionId = imported1.result.categoryResults.LEGENDS.auctionId;
    const mensAuctionId = imported1.result.categoryResults.MEN.auctionId;
    const womensAuctionId = imported1.result.categoryResults.WOMEN.auctionId;

    const [legendsLotsCount, mensLotsCount, womensLotsCount, statsCount] = await Promise.all([
      prisma.auctionLot.count({ where: { auctionId: legendsAuctionId } }),
      prisma.auctionLot.count({ where: { auctionId: mensAuctionId } }),
      prisma.auctionLot.count({ where: { auctionId: womensAuctionId } }),
      prisma.playerStatistics.count({
        where: {
          player: {
            tournamentId: {
              in: [
                imported1.result.categoryResults.LEGENDS.tournamentId,
                imported1.result.categoryResults.MEN.tournamentId,
                imported1.result.categoryResults.WOMEN.tournamentId
              ]
            }
          }
        }
      })
    ]);
    assert.equal(legendsLotsCount, 25);
    assert.equal(mensLotsCount, 101);
    assert.equal(womensLotsCount, 53);
    assert.equal(statsCount, 179);

    // 7. Re-run Gokul Cup Import idempotently -> 0 new players or lots or auctions created
    const imported2 = await replaceTestWithGokulCup(WORKBOOK_PATH, {
      adminEmail,
      orgSlug,
      skipTestCleanup: true
    });
    assert.equal(imported2.result.categoryResults.LEGENDS.created, 0);
    assert.equal(imported2.result.categoryResults.MEN.created, 0);
    assert.equal(imported2.result.categoryResults.WOMEN.created, 0);

    const [mensLotsAfter, auctionsCountAfter] = await Promise.all([
      prisma.auctionLot.count({ where: { auctionId: mensAuctionId } }),
      prisma.auction.count({ where: { tournamentId: { in: [mensId] } } })
    ]);
    assert.equal(mensLotsAfter, 101);
    assert.equal(auctionsCountAfter, 1);
  } finally {
    process.env.BOOTSTRAP_ADMIN_EMAIL = prevEmail;
    process.env.BOOTSTRAP_ADMIN_PASSWORD = prevPassword;
    process.env.BOOTSTRAP_ORG_SLUG = prevOrgSlug;

    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
  }
});
