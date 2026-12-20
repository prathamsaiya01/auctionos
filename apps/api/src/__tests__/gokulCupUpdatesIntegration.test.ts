import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '@auctionos/database';
import { bootstrapStagingAdmin } from '../scripts/bootstrapStagingAdmin';
import { replaceTestWithGokulCup } from '../scripts/gokulCupImport';
import {
  normalizeDrivePhotoUrl,
  runGokulCupTargetedUpdates,
  UrlCheckResult
} from '../scripts/gokulCupSyncUpdates';

const WORKBOOK_PATH =
  'C:/Users/prath/.gemini/antigravity/brain/c3fa934e-bcb2-4242-adab-0e557700ae99/.user_uploaded/media_1797055778218_2c9e23ce.xlsx';

test('Gokul Cup Targeted Photo Corrections & 8 New Player Additions: Match Safety, URL Validation, Rollback & Idempotency', async () => {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminEmail = `gk_upd_host_${unique}@test.auctionos.local`;
  const password = `GkUpd!_${unique}`;
  const orgSlug = `gk-upd-org-${unique}`;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  try {
    const boot = await bootstrapStagingAdmin({
      email: adminEmail,
      password,
      fullName: 'Gokul Update Tester',
      orgName: `Gokul Update Org ${unique}`,
      orgSlug
    });
    createdUserIds.push(boot.user.id);
    createdOrgId = boot.organization.id;

    const imported = await replaceTestWithGokulCup(WORKBOOK_PATH, {
      adminEmail,
      orgSlug,
      skipTestCleanup: true
    });

    const legendsId = imported.result.categoryResults.LEGENDS.tournamentId;
    const menId = imported.result.categoryResults.MEN.tournamentId;
    const womenId = imported.result.categoryResults.WOMEN.tournamentId;

    // Create an untouched franchise purse record in Men tournament to verify financial preservation
    const team = await prisma.team.create({
      data: {
        tournamentId: menId,
        name: 'Preserve Purse Strikers',
        abbreviation: 'PPS',
        initialPurse: BigInt(100000),
        remainingPurse: BigInt(100000)
      }
    });

    const existingJiaBefore = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Jia Viral Shah' }
    });
    const existingVijayBefore = await prisma.player.findFirstOrThrow({
      where: { tournamentId: legendsId, fullName: 'Vijay Popatlal Gala' }
    });

    // Simulate one Drive ID failing accessibility check (15aJ3nyEsWw5PkHurqn-VF-jcP4dvKHvd = Jia Viral Shah)
    const failingId = '15aJ3nyEsWw5PkHurqn-VF-jcP4dvKHvd';
    const mockUrlChecker = async (rawUrl: string): Promise<UrlCheckResult> => {
      const normalizedUrl = normalizeDrivePhotoUrl(rawUrl);
      if (rawUrl.includes(failingId)) {
        return {
          sourceUrl: rawUrl,
          normalizedUrl,
          accessible: false,
          status: 404,
          contentType: 'text/html; charset=utf-8',
          reason: 'HTTP 404 returned instead of an accessible image'
        };
      }
      return {
        sourceUrl: rawUrl,
        normalizedUrl,
        accessible: true,
        status: 200,
        contentType: 'image/jpeg'
      };
    };

    // 1. Dry-run must produce full plan with 0 DB mutations
    const dryRun = await runGokulCupTargetedUpdates({
      organizationId: createdOrgId,
      apply: false,
      urlChecker: mockUrlChecker
    });

    assert.equal(dryRun.mode, 'DRY_RUN');
    assert.deepEqual(dryRun.countsBefore, { LEGENDS: 25, MEN: 101, WOMEN: 53, TOTAL: 179 });
    assert.deepEqual(dryRun.countsAfter, { LEGENDS: 29, MEN: 102, WOMEN: 56, TOTAL: 187 });
    assert.equal(dryRun.imageCorrections.totalEntries, 74);
    assert.equal(dryRun.imageCorrections.intentionalKeepCount, 5);
    assert.equal(dryRun.imageCorrections.failedUrlCount, 1);
    assert.equal(dryRun.imageCorrections.unmatchedOrAmbiguousCount, 0);
    assert.equal(dryRun.newPlayers.totalRequested, 8);
    assert.equal(dryRun.newPlayers.createdCount, 8);

    assert.equal(
      await prisma.player.count({ where: { tournamentId: { in: [legendsId, menId, womenId] } } }),
      179
    );

    // 2. Apply targeted updates
    const applied = await runGokulCupTargetedUpdates({
      organizationId: createdOrgId,
      apply: true,
      urlChecker: mockUrlChecker
    });

    assert.equal(applied.mode, 'APPLY');
    assert.deepEqual(applied.countsAfter, { LEGENDS: 29, MEN: 102, WOMEN: 56, TOTAL: 187 });
    // 74 entries - 5 keeps - 1 simulated failed URL (Jia) = 68 updated
    assert.equal(applied.imageCorrections.updatedCount, 68);
    assert.equal(applied.newPlayers.createdCount, 8);
    assert.deepEqual(applied.newPlayers.byCategoryCreated, { LEGENDS: 4, MEN: 1, WOMEN: 3 });

    // Failed URL player keeps existing valid photoUrl
    const jiaAfter = await prisma.player.findUniqueOrThrow({ where: { id: existingJiaBefore.id } });
    assert.equal(jiaAfter.photoUrl, existingJiaBefore.photoUrl);

    // Intentional keep retains original photoUrl
    const vijayAfter = await prisma.player.findUniqueOrThrow({ where: { id: existingVijayBefore.id } });
    assert.equal(vijayAfter.photoUrl, existingVijayBefore.photoUrl);

    // Successful Drive URLs normalized properly (file/d and open?id)
    const kinjal = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Kinjal Dipesh Shah' }
    });
    assert.equal(
      kinjal.photoUrl,
      'https://drive.google.com/thumbnail?id=1xlKuKHwJbRFWqNRJqfOfScm9rKsI6S9r&sz=w800'
    );

    const shefali = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Shefali Kunal Gala' }
    });
    assert.equal(
      shefali.photoUrl,
      'https://drive.google.com/thumbnail?id=1y0A1UevVixFuPp7_4urHbd5I-9z3-ro3&sz=w800'
    );

    // Group B Legends update including previously photo-less Kishor Gangar (#22)
    const kishor = await prisma.player.findFirstOrThrow({
      where: { tournamentId: legendsId, fullName: 'Kishor Gangar' }
    });
    assert.equal(
      kishor.photoUrl,
      'https://drive.google.com/thumbnail?id=1KyVgaqGi07qixGy4ILbxTuTpmKLPXOx5&sz=w800'
    );

    // Verify new Women players exact ages & null stats & queued lots
    const sejal = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Sejal Rishi Mota' },
      include: { stats: true, lots: true }
    });
    assert.equal(sejal.age, 42);
    assert.equal(sejal.photoUrl, null);
    assert.equal(sejal.basePrice, BigInt(2000));
    assert.equal(sejal.isVerified, true);
    assert.equal(sejal.stats?.runs ?? null, null);
    assert.equal(sejal.lots.length, 1);
    assert.equal(sejal.lots[0].status, 'QUEUED');

    const daksha = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Daksha Shah' }
    });
    assert.equal(daksha.age, 61);

    const kajal = await prisma.player.findFirstOrThrow({
      where: { tournamentId: womenId, fullName: 'Kajal Upen Gada' }
    });
    assert.equal(kajal.age, 49);

    // Verify new Legends & Men have null age (not inferred) & queued lots
    const shlok = await prisma.player.findFirstOrThrow({
      where: { tournamentId: menId, fullName: 'Shlok Rupesh Nagda' },
      include: { lots: true }
    });
    assert.equal(shlok.age, null);
    assert.equal(shlok.playerNumber, 102);
    assert.equal(shlok.lots.length, 1);
    assert.equal(shlok.lots[0].sequenceOrder, 102);

    const rahulD = await prisma.player.findFirstOrThrow({
      where: { tournamentId: legendsId, fullName: 'Rahul D Shah' },
      include: { lots: true }
    });
    assert.equal(rahulD.age, null);
    assert.equal(rahulD.playerNumber, 29);
    assert.equal(rahulD.lots[0].sequenceOrder, 29);

    // Team purse untouched
    const teamAfter = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });
    assert.equal(teamAfter.remainingPurse, BigInt(100000));

    // 3. Idempotency check on second apply
    const secondApply = await runGokulCupTargetedUpdates({
      organizationId: createdOrgId,
      apply: true,
      urlChecker: mockUrlChecker
    });
    assert.equal(secondApply.imageCorrections.updatedCount, 0);
    assert.equal(secondApply.imageCorrections.alreadyCurrentCount, 68);
    assert.equal(secondApply.newPlayers.createdCount, 0);
    assert.equal(secondApply.newPlayers.alreadyExistsCount, 8);
    assert.deepEqual(secondApply.countsAfter, { LEGENDS: 29, MEN: 102, WOMEN: 56, TOTAL: 187 });
  } finally {
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
});
