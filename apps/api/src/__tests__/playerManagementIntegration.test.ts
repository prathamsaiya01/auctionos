import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { prisma } from '@auctionos/database';
import {
  AuctionMode,
  AuctionStatus,
  CricketRole,
  LotStatus,
  TournamentStatus,
  UserRole
} from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { AuctionService } from '../modules/auctions/auctionService';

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

test('Pre-Auction Player Management: RBAC, Privacy Redaction, 5-Tab Persistence, SOLD Lock & Blank Excel Preservation', async () => {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let httpServer: http.Server | null = null;
  let createdOrgId: string | null = null;
  const createdUserIds: string[] = [];

  try {
    const hostUser = await prisma.user.create({
      data: {
        email: `pm_host_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'PM Test Host',
        role: UserRole.TOURNAMENT_ADMIN,
        isActive: true,
        isVerified: true
      }
    });
    createdUserIds.push(hostUser.id);

    const org = await prisma.organization.create({
      data: {
        name: `PM Test Org ${unique}`,
        slug: `pm-test-org-${unique}`
      }
    });
    createdOrgId = org.id;

    const tournament = await prisma.tournament.create({
      data: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: `PM Gokul Test ${unique}`,
        slug: `pm-gokul-test-${unique}`,
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        settings: {
          create: {
            initialPurse: BigInt(1000000),
            minSquadLimit: 10,
            maxSquadLimit: 18,
            minBasePrice: BigInt(2000),
            categoriesConfigJson: [
              { key: 'LEGENDS', label: 'LEGENDS', enabled: true },
              { key: 'MEN', label: 'MEN', enabled: true },
              { key: 'WOMEN', label: 'WOMEN', enabled: true }
            ]
          }
        }
      }
    });

    const ownerUser = await prisma.user.create({
      data: {
        email: `pm_owner_${unique}@test.auctionos.local`,
        passwordHash: 'test-hash',
        fullName: 'PM Test Owner',
        role: UserRole.TEAM_OWNER,
        isActive: true,
        isVerified: true,
        authorizedTournamentId: tournament.id
      }
    });
    createdUserIds.push(ownerUser.id);

    const team = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name: `PM Strikers ${unique}`,
        abbreviation: 'PMS',
        initialPurse: BigInt(1000000),
        remainingPurse: BigInt(1000000),
        maxSquadSize: 15,
        memberships: {
          create: { userId: ownerUser.id, role: 'PRIMARY_OWNER', status: 'APPROVED', canBid: true }
        }
      }
    });

    const pLegend = await prisma.player.create({
      data: {
        tournamentId: tournament.id,
        playerNumber: 1,
        fullName: 'Arjun Deshmukh',
        role: CricketRole.ALL_ROUNDER,
        playerCategory: 'LEGENDS',
        basePrice: BigInt(5000),
        battingStyle: 'RIGHT_HAND',
        bowlingStyle: 'RIGHT_ARM_MEDIUM',
        city: 'Mumbai',
        age: 42,
        profileStatus: 'INCOMPLETE',
        isActive: true,
        stats: { create: {} }
      }
    });

    const pSoldMen = await prisma.player.create({
      data: {
        tournamentId: tournament.id,
        playerNumber: 2,
        fullName: 'Rohan Kulkarni',
        role: CricketRole.BATSMAN,
        playerCategory: 'MEN',
        basePrice: BigInt(3000),
        allocationStatus: 'SOLD',
        profileStatus: 'READY_FOR_AUCTION',
        isActive: true,
        stats: {
          create: {
            matches: 15,
            runs: 410
          }
        }
      }
    });

    const pWomen = await prisma.player.create({
      data: {
        tournamentId: tournament.id,
        playerNumber: 3,
        fullName: 'Kavya Nair',
        role: CricketRole.BOWLER,
        playerCategory: 'WOMEN',
        basePrice: BigInt(2000),
        profileStatus: 'NOT_STARTED',
        isActive: true,
        stats: { create: {} }
      }
    });

    const auction = await prisma.auction.create({
      data: {
        tournamentId: tournament.id,
        name: 'PM Live Auction',
        mode: AuctionMode.HYBRID,
        status: AuctionStatus.LIVE
      }
    });

    const activeLot = await prisma.auctionLot.create({
      data: {
        auctionId: auction.id,
        playerId: pLegend.id,
        sequenceOrder: 1,
        basePrice: BigInt(5000),
        status: LotStatus.ACTIVE
      }
    });

    await prisma.auction.update({
      where: { id: auction.id },
      data: { currentLotId: activeLot.id }
    });

    await prisma.purchase.create({
      data: {
        playerId: pSoldMen.id,
        teamId: team.id,
        purchasePrice: BigInt(10000),
        isReversed: false
      }
    });

    const app = createApp();
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const hostToken = jwt.sign({ id: hostUser.id }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: ownerUser.id }, config.jwtSecret, { expiresIn: '1h' });

    // 1. RBAC checks: Spectator (no token) and Owner must be blocked from Host player management routes
    const unauthSummary = await apiJson(baseUrl, 'GET', `/players/admin/summary?tournamentId=${tournament.id}`);
    assert.equal(unauthSummary.status, 401);

    const ownerSummary = await apiJson(baseUrl, 'GET', `/players/admin/summary?tournamentId=${tournament.id}`, ownerToken);
    assert.equal(ownerSummary.status, 403);

    const ownerGetPlayer = await apiJson(baseUrl, 'GET', `/players/${pLegend.id}`, ownerToken);
    assert.equal(ownerGetPlayer.status, 403);

    const ownerPatchPlayer = await apiJson(baseUrl, 'PATCH', `/players/${pLegend.id}`, ownerToken, { city: 'Pune' });
    assert.equal(ownerPatchPlayer.status, 403);

    // 2. Host Admin Summary & Paginated Manage Filter Checks
    const summaryRes = await apiJson(baseUrl, 'GET', `/players/admin/summary?tournamentId=${tournament.id}`, hostToken);
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.json.data.totalPlayers, 3);
    assert.equal(summaryRes.json.data.completedProfiles, 1);
    assert.equal(summaryRes.json.data.incompleteProfiles, 2);
    assert.equal(summaryRes.json.data.missingStatistics, 2);

    const womenFilterRes = await apiJson(
      baseUrl,
      'GET',
      `/players/admin/manage?tournamentId=${tournament.id}&category=WOMEN`,
      hostToken
    );
    assert.equal(womenFilterRes.status, 200);
    assert.equal(womenFilterRes.json.data.players.length, 1);
    assert.equal(womenFilterRes.json.data.players[0].fullName, 'Kavya Nair');

    // 3. Edit Player across 5 Tabs: verify null/blank stats NEVER coerce to 0, notes persist & reload works
    const patchRes = await apiJson(baseUrl, 'PATCH', `/players/${pLegend.id}`, hostToken, {
      city: 'Thane',
      mobileNumber: '9876543210',
      notes: 'Host Special Remark',
      auctionTags: 'Powerplay Specialist',
      internalAdminNotes: 'Private Vet Note - Do Not Expose',
      profileStatus: 'READY_FOR_AUCTION',
      stats: {
        matches: null,
        runs: null,
        wickets: 24,
        tournamentExperience: 'Played 3 Gokul Seasons',
        awards: 'Best All-Rounder 2025',
        specialSkills: 'Yorkers & Finishing',
        preferredBattingPosition: 'No. 5 Finisher',
        preferredBowlingType: 'Death Over Seam',
        additionalNotes: 'Very popular among local legends.',
        auctioneerNotes: 'Highlight death bowling record on stage.',
        statsSource: 'CricHeroes verified scorecard'
      }
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.data.city, 'Thane');
    assert.equal(patchRes.json.data.stats.matches, null);
    assert.equal(patchRes.json.data.stats.runs, null);
    assert.equal(patchRes.json.data.stats.wickets, 24);
    assert.equal(patchRes.json.data.stats.additionalNotes, 'Very popular among local legends.');
    assert.equal(patchRes.json.data.stats.auctioneerNotes, 'Highlight death bowling record on stage.');
    assert.equal(patchRes.json.data.internalAdminNotes, 'Private Vet Note - Do Not Expose');
    assert.equal(patchRes.json.data.profileStatus, 'READY_FOR_AUCTION');

    // Reload verify via GET /players/:id
    const reloadRes = await apiJson(baseUrl, 'GET', `/players/${pLegend.id}`, hostToken);
    assert.equal(reloadRes.status, 200);
    assert.equal(reloadRes.json.data.stats.matches, null);
    assert.equal(reloadRes.json.data.stats.awards, 'Best All-Rounder 2025');
    assert.equal(reloadRes.json.data.updatedByUser.fullName, 'PM Test Host');

    // 4. Privacy Verification: Public endpoint and Shared Auction Snapshot must redact all private notes & phone
    const publicListRes = await apiJson(baseUrl, 'GET', `/players/tournament/${tournament.id}/public`);
    assert.equal(publicListRes.status, 200);
    const pubLegend = publicListRes.json.data.find((p: any) => p.id === pLegend.id);
    assert.ok(pubLegend);
    assert.equal(pubLegend.mobileNumber, undefined);
    assert.equal(pubLegend.notes, undefined);
    assert.equal(pubLegend.internalAdminNotes, undefined);
    assert.equal(pubLegend.stats.auctioneerNotes, undefined);
    assert.equal(pubLegend.stats.additionalNotes, undefined);
    assert.equal(pubLegend.stats.awards, 'Best All-Rounder 2025');

    const snapshot = await AuctionService.getSnapshot(auction.id);
    assert.ok(snapshot?.currentLot?.player);
    assert.equal(snapshot.currentLot.player.notes, null);
    assert.equal(snapshot.currentLot.player.stats?.auctioneerNotes, undefined);
    assert.equal(snapshot.currentLot.player.stats?.additionalNotes, undefined);

    // 5. SOLD financial field lock check
    const soldLockRes = await apiJson(baseUrl, 'PATCH', `/players/${pSoldMen.id}`, hostToken, {
      basePrice: 99000,
      notes: 'Allowed edit check'
    });
    assert.equal(soldLockRes.status, 400);

    // 6. Excel Re-Import with blank cells must NOT overwrite manually entered details/notes/stats
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Players');
    ws.addRow([
      'player_number',
      'player_name',
      'category',
      'role',
      'base_price',
      'city',
      'matches',
      'wickets',
      'additional_notes',
      'auctioneer_notes'
    ]);
    ws.addRow([
      1,
      'Arjun Deshmukh',
      'LEGENDS',
      'ALL_ROUNDER',
      5000,
      '', // blank city should preserve 'Thane'
      '', // blank matches should preserve null
      '', // blank wickets should preserve 24
      '', // blank additional_notes should preserve manual entry
      ''  // blank auctioneer_notes should preserve manual entry
    ]);
    const buf = await wb.xlsx.writeBuffer();
    const form = new FormData();
    form.append('tournamentId', tournament.id);
    form.append('updateExisting', 'true');
    form.append('file', new Blob([buf as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'merge_check.xlsx');

    const uploadRes = await fetch(`${baseUrl}/api/v1/imports/players/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hostToken}` },
      body: form
    });
    const uploadJson: any = await uploadRes.json();
    assert.equal(uploadRes.status, 200);
    assert.equal(uploadJson.data.duplicateCount, 0);

    const confirmRes = await apiJson(baseUrl, 'POST', '/imports/players/confirm', hostToken, {
      importJobId: uploadJson.data.importJobId,
      tournamentId: tournament.id,
      updateExisting: true,
      autoQueue: false
    });
    assert.equal(confirmRes.status, 201);

    const afterImportGet = await apiJson(baseUrl, 'GET', `/players/${pLegend.id}`, hostToken);
    assert.equal(afterImportGet.status, 200);
    assert.equal(afterImportGet.json.data.city, 'Thane');
    assert.equal(afterImportGet.json.data.stats.wickets, 24);
    assert.equal(afterImportGet.json.data.stats.matches, null);
    assert.equal(afterImportGet.json.data.stats.additionalNotes, 'Very popular among local legends.');
    assert.equal(afterImportGet.json.data.stats.auctioneerNotes, 'Highlight death bowling record on stage.');
    assert.equal(afterImportGet.json.data.internalAdminNotes, 'Private Vet Note - Do Not Expose');
  } finally {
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
