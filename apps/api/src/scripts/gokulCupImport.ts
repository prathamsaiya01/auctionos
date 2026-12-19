import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import dotenv from 'dotenv';
import ExcelJS from 'exceljs';
import {
  AuctionMode,
  AuctionStatus,
  CricketRole,
  TournamentStatus,
  prisma
} from '@auctionos/database';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export interface GokulParsedPlayer {
  rowNumber: number;
  playerNumber: number;
  fullName: string;
  category: 'LEGENDS' | 'MEN' | 'WOMEN';
  role: CricketRole;
  basePrice: number;
  photoUrl: string | null;
  dateOfBirth: Date | null;
  age: number | null;
  city: string | null;
  previousTeam: string | null;
  notes: string | null;
  stats: {
    matches: number | null;
    innings: number | null;
    runs: number | null;
    highestScore: number | null;
    battingAverage: number | null;
    strikeRate: number | null;
    centuries: number | null;
    fifties: number | null;
    fours: number | null;
    sixes: number | null;
    wickets: number | null;
    overs: number | null;
    runsConceded: number | null;
    bowlingAverage: number | null;
    economy: number | null;
    bestBowling: string | null;
    fiveWicketHauls: number | null;
    catches: number | null;
    stumpings: number | null;
    dismissals: number | null;
    wicketkeepingExperience: string | null;
    fieldingAchievements: string | null;
    achievements: string | null;
    playerIntro: string | null;
    strengths: string | null;
    experience: string | null;
    captaincyExperience: string | null;
    auctioneerNotes: string | null;
  };
}

export interface GokulParseResult {
  playersByCategory: Record<'LEGENDS' | 'MEN' | 'WOMEN', GokulParsedPlayer[]>;
  excludedPlayers: Array<{ rowNumber: number; name: string; category: string; reason: string }>;
  counts: { LEGENDS: number; MEN: number; WOMEN: number; KIDS: number; TOTAL: number };
}

function unwrapCell(val: any): any {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    if (typeof val.hyperlink === 'string' && val.hyperlink.trim()) return val.hyperlink.trim();
    if (typeof val.text === 'string') return val.text.trim();
    if (Array.isArray(val.richText)) return val.richText.map((r: any) => r.text || '').join('').trim();
    if (val.result !== undefined) return unwrapCell(val.result);
  }
  return val;
}

function cleanStr(val: any): string | null {
  const raw = unwrapCell(val);
  if (raw === null || raw === undefined) return null;
  const s = String(raw).replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
}

function cleanPreserveNewlines(val: any): string | null {
  const raw = unwrapCell(val);
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  return s === '' ? null : s;
}

function normalizePhotoUrl(val: any): string | null {
  const raw = cleanStr(val);
  if (!raw || /^offline\s*registration$/i.test(raw)) return null;
  const openMatch = raw.match(/drive\.google\.com\/open\?id=([A-Za-z0-9_-]+)/i);
  if (openMatch) return `https://drive.google.com/thumbnail?id=${openMatch[1]}&sz=w800`;
  const fileMatch = raw.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
  if (fileMatch) return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w800`;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}

function toNullableInt(val: any): number | null {
  const raw = unwrapCell(val);
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function toNullableFloat(val: any): number | null {
  const raw = unwrapCell(val);
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function normalizeRole(val: any): CricketRole {
  const s = (cleanStr(val) || '').toLowerCase();
  if (s.includes('wicket')) return CricketRole.WICKET_KEEPER;
  if (s.includes('all')) return CricketRole.ALL_ROUNDER;
  if (s.includes('bowl')) return CricketRole.BOWLER;
  return CricketRole.BATSMAN;
}

function computeAgeFromDob(dob: Date | null): number | null {
  if (!dob || Number.isNaN(dob.getTime())) return null;
  const ref = new Date();
  let age = ref.getFullYear() - dob.getFullYear();
  const m = ref.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) age -= 1;
  return age >= 5 && age <= 90 ? age : null;
}

/**
 * Parses the official Gokul Cup workbook without replacing missing stats with zeros.
 * Removes Kids category (20 rows) and exact "Vijay Damji Saiya" (row 105, whitespace-normalized)
 * while preserving every other Vijay-named player.
 */
export async function parseGokulWorkbook(
  workbookPath: string,
  defaultBasePrices: { LEGENDS: number; MEN: number; WOMEN: number } = { LEGENDS: 2000, MEN: 2000, WOMEN: 2000 }
): Promise<GokulParseResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(workbookPath);
  const ws = wb.worksheets.find((s) => s.name.trim().toLowerCase() === 'players') || wb.worksheets[0];
  if (!ws) throw new Error('Workbook has no Players worksheet.');

  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, colIdx) => {
    headers[colIdx] = String(unwrapCell(cell.value) || '').trim().toLowerCase();
  });

  const playersByCategory: Record<'LEGENDS' | 'MEN' | 'WOMEN', GokulParsedPlayer[]> = {
    LEGENDS: [],
    MEN: [],
    WOMEN: []
  };
  const excludedPlayers: GokulParseResult['excludedPlayers'] = [];
  const categoryNumbers: Record<'LEGENDS' | 'MEN' | 'WOMEN', number> = {
    LEGENDS: 0,
    MEN: 0,
    WOMEN: 0
  };

  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw: Record<string, any> = {};
    headers.forEach((h, colIdx) => {
      if (h) raw[h] = row.getCell(colIdx).value;
    });

    const fullName = cleanStr(raw.player_name);
    const catRaw = (cleanStr(raw.category) || '').toUpperCase();
    if (!fullName) return;

    if (catRaw === 'KIDS' || catRaw.includes('KID')) {
      excludedPlayers.push({ rowNumber, name: fullName, category: catRaw, reason: 'KIDS_CATEGORY_REMOVED' });
      return;
    }

    if (fullName.toLowerCase() === 'vijay damji saiya' && catRaw === 'MEN') {
      excludedPlayers.push({ rowNumber, name: fullName, category: catRaw, reason: 'EXACT_PLAYER_WITHDRAWN' });
      return;
    }

    const category: 'LEGENDS' | 'MEN' | 'WOMEN' =
      catRaw === 'LEGENDS' ? 'LEGENDS' : catRaw === 'WOMEN' ? 'WOMEN' : 'MEN';

    categoryNumbers[category] += 1;

    const rawDob = unwrapCell(raw.date_of_birth);
    const parsedDob = rawDob instanceof Date ? rawDob : rawDob ? new Date(String(rawDob)) : null;
    const validDob = parsedDob && !Number.isNaN(parsedDob.getTime()) ? parsedDob : null;
    const explicitAge = toNullableInt(raw.age);
    const parsedBase = toNullableInt(raw.base_price);

    playersByCategory[category].push({
      rowNumber,
      playerNumber: categoryNumbers[category],
      fullName,
      category,
      role: normalizeRole(raw.role),
      basePrice: parsedBase !== null && parsedBase > 0 ? parsedBase : defaultBasePrices[category],
      photoUrl: normalizePhotoUrl(raw.photo_url),
      dateOfBirth: validDob,
      age: explicitAge ?? computeAgeFromDob(validDob),
      city: cleanStr(raw.city),
      previousTeam: cleanStr(raw.previous_team),
      notes: cleanPreserveNewlines(raw.notes),
      stats: {
        matches: toNullableInt(raw.matches),
        innings: toNullableInt(raw.innings),
        runs: toNullableInt(raw.runs),
        highestScore: toNullableInt(raw.highest_score),
        battingAverage: toNullableFloat(raw.batting_average),
        strikeRate: toNullableFloat(raw.strike_rate),
        centuries: toNullableInt(raw.centuries),
        fifties: toNullableInt(raw.fifties),
        fours: toNullableInt(raw.fours),
        sixes: toNullableInt(raw.sixes),
        wickets: toNullableInt(raw.wickets),
        overs: toNullableFloat(raw.overs),
        runsConceded: toNullableInt(raw.runs_conceded),
        bowlingAverage: toNullableFloat(raw.bowling_average),
        economy: toNullableFloat(raw.economy),
        bestBowling: cleanStr(raw.best_bowling),
        fiveWicketHauls: toNullableInt(raw.five_wicket_hauls),
        catches: toNullableInt(raw.catches),
        stumpings: toNullableInt(raw.stumpings),
        dismissals: toNullableInt(raw.dismissals),
        wicketkeepingExperience: cleanPreserveNewlines(raw.wicketkeeping_experience),
        fieldingAchievements: cleanPreserveNewlines(raw.fielding_achievements),
        achievements: cleanPreserveNewlines(raw.achievements),
        playerIntro: cleanPreserveNewlines(raw.player_intro),
        strengths: cleanPreserveNewlines(raw.strengths),
        experience: cleanPreserveNewlines(raw.experience),
        captaincyExperience: cleanPreserveNewlines(raw.captaincy_experience),
        auctioneerNotes: cleanPreserveNewlines(raw.auctioneer_notes)
      }
    });
  });

  const counts = {
    LEGENDS: playersByCategory.LEGENDS.length,
    MEN: playersByCategory.MEN.length,
    WOMEN: playersByCategory.WOMEN.length,
    KIDS: 0,
    TOTAL:
      playersByCategory.LEGENDS.length +
      playersByCategory.MEN.length +
      playersByCategory.WOMEN.length
  };

  return { playersByCategory, excludedPlayers, counts };
}

/**
 * Idempotently syncs parsed Gokul Cup players into an existing category tournament
 * using bulk inserts (`createMany`) and diff-only updates to minimize round-trips
 * across pooled/remote Postgres connections (such as Neon) while preserving
 * manual edits (non-blank existing details/notes/stats).
 */
export async function syncGokulPlayersToTournament(
  tx: any,
  tournamentId: string,
  players: GokulParsedPlayer[],
  explicitAuctionId?: string
) {
  let updated = 0;

  const [existing, resolvedAuction] = await Promise.all([
    tx.player.findMany({
      where: { tournamentId },
      include: { stats: true }
    }),
    explicitAuctionId
      ? Promise.resolve({ id: explicitAuctionId })
      : tx.auction.findFirst({
          where: { tournamentId },
          orderBy: { createdAt: 'asc' },
          select: { id: true }
        })
  ]);

  const auctionId: string | undefined = resolvedAuction?.id;

  const existingLots: Array<{ playerId: string; sequenceOrder: number }> = auctionId
    ? await tx.auctionLot.findMany({
        where: { auctionId },
        select: { playerId: true, sequenceOrder: true }
      })
    : [];

  const existingLotPlayerIds = new Set(existingLots.map((l) => l.playerId));
  let nextLotSeq = existingLots.reduce(
    (max, l) => (l.sequenceOrder > max ? l.sequenceOrder : max),
    0
  );

  const byNormalizedName = new Map<string, any>(
    existing.map((p: any) => [p.fullName.replace(/\s+/g, ' ').trim().toLowerCase(), p])
  );
  const usedPlayerNumbers = new Set<number>(
    existing.map((p: any) => p.playerNumber).filter((n: unknown): n is number => typeof n === 'number')
  );
  let maxPlayerNumber = existing.reduce(
    (max: number, p: any) => (typeof p.playerNumber === 'number' && p.playerNumber > max ? p.playerNumber : max),
    0
  );

  const playersToCreate: any[] = [];
  const statsToCreate: any[] = [];
  const lotsToCreate: any[] = [];
  const playerPatches: Array<{ id: string; data: Record<string, any> }> = [];
  const statsPatches: Array<{ playerId: string; patch: Record<string, any> }> = [];

  for (const p of players) {
    const key = p.fullName.replace(/\s+/g, ' ').trim().toLowerCase();
    const match = byNormalizedName.get(key);

    if (!match) {
      let assignedNumber = p.playerNumber;
      if (usedPlayerNumbers.has(assignedNumber)) {
        assignedNumber = Math.max(maxPlayerNumber + 1, 1);
        while (usedPlayerNumbers.has(assignedNumber)) {
          assignedNumber += 1;
        }
      }
      usedPlayerNumbers.add(assignedNumber);
      if (assignedNumber > maxPlayerNumber) maxPlayerNumber = assignedNumber;

      const playerId = randomUUID();
      playersToCreate.push({
        id: playerId,
        tournamentId,
        playerNumber: assignedNumber,
        fullName: p.fullName,
        displayName: p.fullName.split(' ')[0],
        dateOfBirth: p.dateOfBirth,
        age: p.age,
        city: p.city,
        photoUrl: p.photoUrl,
        role: p.role,
        playerCategory: p.category,
        previousTeam: p.previousTeam,
        notes: p.notes,
        basePrice: BigInt(p.basePrice),
        profileStatus: 'INCOMPLETE',
        isVerified: true
      });

      statsToCreate.push({
        id: randomUUID(),
        playerId,
        ...p.stats
      });

      if (auctionId) {
        nextLotSeq += 1;
        lotsToCreate.push({
          id: randomUUID(),
          auctionId,
          playerId,
          sequenceOrder: nextLotSeq,
          basePrice: BigInt(p.basePrice),
          status: 'QUEUED'
        });
      }
    } else {
      const playerPatch: Record<string, any> = {};
      if (!match.photoUrl && p.photoUrl) playerPatch.photoUrl = p.photoUrl;
      if (!match.dateOfBirth && p.dateOfBirth) playerPatch.dateOfBirth = p.dateOfBirth;
      if (match.age === null && p.age !== null) playerPatch.age = p.age;
      if (!match.city && p.city) playerPatch.city = p.city;
      if (!match.previousTeam && p.previousTeam) playerPatch.previousTeam = p.previousTeam;
      if (!match.notes && p.notes) playerPatch.notes = p.notes;

      if (Object.keys(playerPatch).length > 0) {
        playerPatches.push({ id: match.id, data: playerPatch });
      }

      const statPatch: Record<string, any> = {};
      const curStats = (match.stats || {}) as Record<string, any>;
      for (const [k, v] of Object.entries(p.stats)) {
        if (v !== null && v !== undefined && (curStats[k] === null || curStats[k] === undefined || curStats[k] === '')) {
          statPatch[k] = v;
        }
      }
      if (Object.keys(statPatch).length > 0) {
        statsPatches.push({ playerId: match.id, patch: statPatch });
      }

      if (auctionId && !existingLotPlayerIds.has(match.id)) {
        nextLotSeq += 1;
        lotsToCreate.push({
          id: randomUUID(),
          auctionId,
          playerId: match.id,
          sequenceOrder: nextLotSeq,
          basePrice: BigInt(p.basePrice),
          status: 'QUEUED'
        });
        existingLotPlayerIds.add(match.id);
      }

      updated += 1;
    }
  }

  // Bulk inserts reduce ~540 remote round-trips down to 3 single statements
  if (playersToCreate.length > 0) {
    await tx.player.createMany({
      data: playersToCreate,
      skipDuplicates: true
    });
  }
  if (statsToCreate.length > 0) {
    await tx.playerStatistics.createMany({
      data: statsToCreate,
      skipDuplicates: true
    });
  }
  if (lotsToCreate.length > 0) {
    await tx.auctionLot.createMany({
      data: lotsToCreate,
      skipDuplicates: true
    });
  }

  // Diff-only updates (0 queries on unchanged idempotent re-runs)
  for (const item of playerPatches) {
    await tx.player.update({
      where: { id: item.id },
      data: item.data
    });
  }
  for (const item of statsPatches) {
    await tx.playerStatistics.upsert({
      where: { playerId: item.playerId },
      update: item.patch,
      create: { playerId: item.playerId, ...item.patch }
    });
  }

  // Ensure any leftover Kids rows or withdrawn Vijay Damji Saiya rows are absent
  await tx.player.deleteMany({
    where: {
      tournamentId,
      OR: [
        { playerCategory: { contains: 'kid', mode: 'insensitive' } },
        { fullName: { equals: 'Vijay Damji Saiya', mode: 'insensitive' } },
        { fullName: { equals: 'Vijay  Damji Saiya', mode: 'insensitive' } }
      ]
    }
  });

  return { created: playersToCreate.length, updated, total: players.length };
}

const KNOWN_TEST_TOURNAMENT_SLUGS_OR_NAMES = [
  'mumbai-premier-league-2027',
  'auctionos-stress-test-01',
  'auctionos-stress-test-01-copy',
  'Mumbai Premier League 2027',
  'AuctionOS Stress Test 01',
  'AuctionOS Stress Test 01 (Copy)'
];

export interface GokulImportOptions {
  adminEmail?: string;
  orgSlug?: string;
  skipTestCleanup?: boolean;
}

const HOST_ALLOWED_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'TOURNAMENT_ADMIN'];

const CREATOR_PERMISSIONS = {
  canConfigure: true,
  canManageTeams: true,
  canManagePlayers: true,
  canRunAuction: true,
  canAdjustPurse: true,
  canManageOwners: true
};

export async function resolveHostAdminAndOrganization(options: GokulImportOptions = {}) {
  const requestedEmail = (
    options.adminEmail ??
    process.env.BOOTSTRAP_ADMIN_EMAIL ??
    process.env.GOKUL_HOST_EMAIL ??
    ''
  )
    .trim()
    .toLowerCase();

  const requestedOrgSlug = (
    options.orgSlug ??
    process.env.BOOTSTRAP_ORG_SLUG ??
    process.env.GOKUL_ORG_SLUG ??
    ''
  )
    .trim()
    .toLowerCase();

  let hostUser = requestedEmail
    ? await prisma.user.findFirst({
        where: { email: { equals: requestedEmail, mode: 'insensitive' } },
        include: { orgMemberships: { include: { organization: true }, take: 1 } }
      })
    : (await prisma.user.findFirst({
        where: { email: 'admin@auctionos.com', isActive: true },
        include: { orgMemberships: { include: { organization: true }, take: 1 } }
      })) ||
      (await prisma.user.findFirst({
        where: {
          role: { in: HOST_ALLOWED_ROLES as any },
          isActive: true,
          orgMemberships: { some: {} }
        },
        include: { orgMemberships: { include: { organization: true }, take: 1 } },
        orderBy: { createdAt: 'asc' }
      })) ||
      (await prisma.user.findFirst({
        where: { role: { in: HOST_ALLOWED_ROLES as any }, isActive: true },
        include: { orgMemberships: { include: { organization: true }, take: 1 } },
        orderBy: { createdAt: 'asc' }
      }));

  if (!hostUser) {
    if (requestedEmail) {
      throw new Error(
        `Host Admin user "${requestedEmail}" was not found. Bootstrap the initial Host Admin first (e.g. npm run bootstrap:staging --workspace=@auctionos/api).`
      );
    }
    throw new Error(
      'No active Host Admin user found in the database. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD and run staging bootstrap first.'
    );
  }

  if (!hostUser.isActive) {
    throw new Error(`Host Admin user "${hostUser.email}" is deactivated (isActive=false).`);
  }

  if (!HOST_ALLOWED_ROLES.includes(hostUser.role)) {
    throw new Error(
      `User "${hostUser.email}" has role "${hostUser.role}" which is not permitted to host Gokul Cup tournaments.`
    );
  }

  let org = requestedOrgSlug
    ? await prisma.organization.findUnique({ where: { slug: requestedOrgSlug } })
    : hostUser.orgMemberships[0]?.organization ||
      (await prisma.organization.findFirst({ where: { slug: 'apex-cricket-league' } })) ||
      (await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } }));

  if (!org) {
    if (requestedOrgSlug) {
      throw new Error(
        `Organization "${requestedOrgSlug}" was not found. Run staging bootstrap to create the organization and owner membership first.`
      );
    }
    throw new Error(
      'No organization found in the database. Run staging bootstrap (bootstrapStagingAdmin) before importing Gokul Cup data.'
    );
  }

  if (requestedOrgSlug && hostUser.role !== 'SUPER_ADMIN') {
    const member = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: org.id,
          userId: hostUser.id
        }
      }
    });
    if (!member) {
      throw new Error(
        `Host Admin "${hostUser.email}" does not have membership in organization "${org.slug}". Re-run staging bootstrap to link membership.`
      );
    }
  }

  return { hostUser, org };
}

export async function replaceTestWithGokulCup(
  workbookPath: string,
  options: GokulImportOptions = {}
) {
  if (!fs.existsSync(workbookPath)) {
    throw new Error(
      `Gokul Cup workbook file not found at "${workbookPath}". Pass --file <path> or set GOKUL_IMPORT_FILE.`
    );
  }

  const parsed = await parseGokulWorkbook(workbookPath, {
    LEGENDS: 2000,
    MEN: 2000,
    WOMEN: 2000
  });

  if (
    parsed.counts.LEGENDS !== 25 ||
    parsed.counts.MEN !== 101 ||
    parsed.counts.WOMEN !== 53 ||
    parsed.counts.KIDS !== 0 ||
    parsed.counts.TOTAL !== 179
  ) {
    throw new Error(`Unexpected parsed player counts: ${JSON.stringify(parsed.counts)}`);
  }

  const { hostUser, org } = await resolveHostAdminAndOrganization(options);

  const dbUrl = process.env.DATABASE_URL || '';
  if (dbUrl.includes('-pooler.') && !dbUrl.includes('pgbouncer=true')) {
    console.warn(
      '[gokulCupImport] Notice: Pooled connection string detected without "?pgbouncer=true". For heavy bulk imports on Neon, consider passing Neon\'s direct URL or adding "?pgbouncer=true&connect_timeout=15".'
    );
  }

  // Wake Neon serverless compute / warm TLS pool before starting the transaction clock
  await prisma.$queryRaw`SELECT 1`;

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
    const testTournaments = options.skipTestCleanup
      ? []
      : await tx.tournament.findMany({
          where: {
            OR: [
              { slug: { in: KNOWN_TEST_TOURNAMENT_SLUGS_OR_NAMES } },
              { name: { in: KNOWN_TEST_TOURNAMENT_SLUGS_OR_NAMES } },
              { name: { contains: 'Stress Test', mode: 'insensitive' } }
            ]
          },
          select: { id: true, name: true, slug: true }
        });

    const removedTestTournaments = testTournaments.map((t) => ({ id: t.id, name: t.name }));
    const testIds = testTournaments.map((t) => t.id);

    if (testIds.length > 0) {
      // Preserve all User accounts — simply clear authorizedTournamentId pointing to deleted test tournaments
      await tx.user.updateMany({
        where: { authorizedTournamentId: { in: testIds } },
        data: { authorizedTournamentId: null }
      });

      await tx.tournament.deleteMany({
        where: { id: { in: testIds } }
      });
    }

    // Create or reuse Parent Event Series: GOKUL CUP — SEASON 2
    const parentSeries = await tx.tournament.upsert({
        where: { organizationId_slug: { organizationId: org.id, slug: 'gokul-cup-season-2' } },
      update: {
        name: 'GOKUL CUP — SEASON 2',
        description: 'Official Gokul Cup Season 2 Multi-Category Cricket Auction featuring Legends, Men & Women.',
        season: 'Season 2',
        sport: 'Cricket',
        isPublic: true,
        isEventSeries: true,
        logoUrl: '/images/gokul/gokul_cup_logo.jpg'
      },
      create: {
        organizationId: org.id,
        createdById: hostUser.id,
        name: 'GOKUL CUP — SEASON 2',
        slug: 'gokul-cup-season-2',
        description: 'Official Gokul Cup Season 2 Multi-Category Cricket Auction featuring Legends, Men & Women.',
        season: 'Season 2',
        sport: 'Cricket',
        status: TournamentStatus.UPCOMING,
        isPublic: true,
        isEventSeries: true,
        logoUrl: '/images/gokul/gokul_cup_logo.jpg',
        settings: {
          create: {
            initialPurse: BigInt(200000),
            minSquadLimit: 10,
            maxSquadLimit: 11,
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

    await tx.tournamentMember.upsert({
      where: { tournamentId_userId: { tournamentId: parentSeries.id, userId: hostUser.id } },
      update: { isActive: true },
      create: {
        tournamentId: parentSeries.id,
        userId: hostUser.id,
        role: 'CREATOR',
        permissionsJson: CREATOR_PERMISSIONS,
        isActive: true
      }
    });

    const specs: Array<{
      slug: string;
      name: string;
      cat: 'LEGENDS' | 'MEN' | 'WOMEN';
      desc: string;
      minSquad: number;
      maxSquad: number;
    }> = [
      {
        slug: 'gokul-cup-legends',
        name: 'GOKUL CUP – LEGENDS',
        cat: 'LEGENDS',
        desc: 'Official Gokul Cup Season 2 Legends Category Player Auction (29 Players).',
        minSquad: 10,
        maxSquad: 10
      },
      {
        slug: 'gokul-cup-men',
        name: 'GOKUL CUP – MEN',
        cat: 'MEN',
        desc: 'Official Gokul Cup Season 2 Men Category Player Auction (103 Players).',
        minSquad: 11,
        maxSquad: 11
      },
      {
        slug: 'gokul-cup-women',
        name: 'GOKUL CUP – WOMEN',
        cat: 'WOMEN',
        desc: 'Official Gokul Cup Season 2 Women Category Player Auction (56 Players).',
        minSquad: 10,
        maxSquad: 10
      }
    ];

    const categoryResults: Record<string, any> = {};

    for (const spec of specs) {
      const tournament = await tx.tournament.upsert({
        where: { organizationId_slug: { organizationId: org.id, slug: spec.slug } },
        update: {
          name: spec.name,
          description: spec.desc,
          season: 'Season 2',
          sport: 'Cricket',
          categoryLabel: spec.cat,
          parentTournamentId: parentSeries.id,
          isEventSeries: false,
          isPublic: true,
          logoUrl: '/images/gokul/gokul_cup_logo.jpg'
        },
        create: {
          organizationId: org.id,
          createdById: hostUser.id,
          parentTournamentId: parentSeries.id,
          categoryLabel: spec.cat,
          isEventSeries: false,
          name: spec.name,
          slug: spec.slug,
          description: spec.desc,
          season: 'Season 2',
          sport: 'Cricket',
          status: TournamentStatus.UPCOMING,
          isPublic: true,
          logoUrl: '/images/gokul/gokul_cup_logo.jpg',
          settings: {
            create: {
              initialPurse: BigInt(200000),
              minSquadLimit: spec.minSquad,
              maxSquadLimit: spec.maxSquad,
              minBasePrice: BigInt(2000),
              categoriesConfigJson: [{ key: spec.cat, label: spec.cat, enabled: true }]
            }
          }
        }
      });

      await tx.tournamentMember.upsert({
        where: { tournamentId_userId: { tournamentId: tournament.id, userId: hostUser.id } },
        update: { isActive: true },
        create: {
          tournamentId: tournament.id,
          userId: hostUser.id,
          role: 'CREATOR',
          permissionsJson: CREATOR_PERMISSIONS,
          isActive: true
        }
      });

      let primaryAuction = await tx.auction.findFirst({
        where: { tournamentId: tournament.id },
        orderBy: { createdAt: 'asc' }
      });
      if (!primaryAuction) {
        primaryAuction = await tx.auction.create({
          data: {
            tournamentId: tournament.id,
            name: `${spec.name} Auction`,
            mode: AuctionMode.HYBRID,
            status: AuctionStatus.READY,
            rules: {
              create: {
                minSquadLimit: spec.minSquad,
                maxSquadLimit: spec.maxSquad,
                minBasePrice: BigInt(2000)
              }
            }
          }
        });
      }

      const syncStats = await syncGokulPlayersToTournament(
        tx,
        tournament.id,
        parsed.playersByCategory[spec.cat],
        primaryAuction.id
      );
      categoryResults[spec.cat] = {
        tournamentId: tournament.id,
        name: spec.name,
        auctionId: primaryAuction.id,
        ...syncStats
      };
    }

    return {
      removedTestTournaments,
      parentSeriesId: parentSeries.id,
      categoryResults
    };
  }, { maxWait: 20000, timeout: 90000 });
  } catch (err: any) {
    const rawMsg = String(err?.message || err);
    if (
      err?.code === 'P2028' ||
      rawMsg.includes('Transaction not found') ||
      rawMsg.includes('Transaction API error')
    ) {
      throw new Error(
        `Database transaction rolled back cleanly without partial changes due to a connection/transaction timeout (${rawMsg}). If running against Neon pooled URL, retry with Neon's direct (unpooled) connection string or add "?pgbouncer=true&connect_timeout=15" to DATABASE_URL.`
      );
    }
    throw new Error(`Gokul Cup import rolled back cleanly due to error: ${rawMsg}`);
  }

  return { parsed, result };
}

function resolveCliWorkbookPath(argv: string[]): string {
  const eqArg = argv.find((a) => a.startsWith('--file='));
  const fileFlagIdx = argv.indexOf('--file');
  const flagPath = eqArg
    ? eqArg.slice('--file='.length)
    : fileFlagIdx !== -1 && argv[fileFlagIdx + 1]
    ? argv[fileFlagIdx + 1]
    : undefined;
  const positionalXlsx = argv.find((a) => !a.startsWith('--') && a.toLowerCase().endsWith('.xlsx'));
  const envPath = process.env.GOKUL_IMPORT_FILE;

  const candidate = flagPath || positionalXlsx || envPath;
  if (candidate) {
    const resolved = path.resolve(process.cwd(), candidate);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Workbook file not found at "${resolved}".`);
    }
    return resolved;
  }

  const localCandidates = [
    path.resolve(process.cwd(), 'AuctionOS_Player_Import_Template_(2).xlsx'),
    path.resolve(process.cwd(), 'AuctionOS_Player_Import_Template.xlsx'),
    'C:/Users/prath/.gemini/antigravity/brain/c3fa934e-bcb2-4242-adab-0e557700ae99/.user_uploaded/media_1797055778218_2c9e23ce.xlsx'
  ];
  const found = localCandidates.find((c) => fs.existsSync(c));
  if (!found) {
    throw new Error(
      'No Gokul Cup workbook path specified or found. Pass --file /path/to/AuctionOS_Player_Import_Template.xlsx or set GOKUL_IMPORT_FILE.'
    );
  }
  return found;
}

if (require.main === module) {
  const mode = process.argv.includes('--apply') ? 'APPLY' : 'DRY_RUN';

  (async () => {
    try {
      const workbookPath = resolveCliWorkbookPath(process.argv.slice(2));
      if (mode === 'DRY_RUN') {
        const parsed = await parseGokulWorkbook(workbookPath);
        console.log('DRY RUN COUNTS:', parsed.counts);
        console.log('EXCLUDED COUNT:', parsed.excludedPlayers.length);
      } else {
        const { parsed, result } = await replaceTestWithGokulCup(workbookPath);
        console.log('APPLIED CLEANUP & GOKUL CUP IMPORT:');
        console.log(JSON.stringify({ counts: parsed.counts, ...result }, null, 2));
      }
    } catch (err: any) {
      console.error(`GOKUL CUP IMPORT FAILED: ${err?.message || err}`);
      process.exitCode = 1;
    } finally {
      await prisma.$disconnect();
    }
  })();
}
