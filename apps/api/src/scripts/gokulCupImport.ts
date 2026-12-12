import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import {
  AuctionMode,
  AuctionStatus,
  CricketRole,
  TournamentStatus,
  prisma
} from '@auctionos/database';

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
 * Idempotently syncs parsed Gokul Cup players into an existing category tournament,
 * preserving manual edits (non-blank existing details/notes/stats).
 */
export async function syncGokulPlayersToTournament(
  tx: any,
  tournamentId: string,
  players: GokulParsedPlayer[]
) {
  let created = 0;
  let updated = 0;

  const existing = await tx.player.findMany({
    where: { tournamentId },
    include: { stats: true }
  });
  const byNormalizedName = new Map<string, any>(
    existing.map((p: any) => [p.fullName.replace(/\s+/g, ' ').trim().toLowerCase(), p])
  );

  const primaryAuction = await tx.auction.findFirst({
    where: { tournamentId },
    orderBy: { createdAt: 'asc' },
    select: { id: true }
  });

  for (const p of players) {
    const key = p.fullName.replace(/\s+/g, ' ').trim().toLowerCase();
    const match = byNormalizedName.get(key);

    if (!match) {
      const createdPlayer = await tx.player.create({
        data: {
          tournamentId,
          playerNumber: p.playerNumber,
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
          isVerified: true,
          stats: {
            create: { ...p.stats }
          }
        }
      });

      if (primaryAuction) {
        const maxSeq = await tx.auctionLot.aggregate({
          where: { auctionId: primaryAuction.id },
          _max: { sequenceOrder: true }
        });
        await tx.auctionLot.create({
          data: {
            auctionId: primaryAuction.id,
            playerId: createdPlayer.id,
            sequenceOrder: (maxSeq._max.sequenceOrder || 0) + 1,
            basePrice: BigInt(p.basePrice),
            status: 'QUEUED'
          }
        });
      }
      created += 1;
    } else {
      await tx.player.update({
        where: { id: match.id },
        data: {
          photoUrl: match.photoUrl || p.photoUrl,
          dateOfBirth: match.dateOfBirth || p.dateOfBirth,
          age: match.age ?? p.age,
          city: match.city || p.city,
          previousTeam: match.previousTeam || p.previousTeam,
          notes: match.notes || p.notes
        }
      });

      const statPatch: Record<string, any> = {};
      const curStats = (match.stats || {}) as Record<string, any>;
      for (const [k, v] of Object.entries(p.stats)) {
        if (v !== null && v !== undefined && (curStats[k] === null || curStats[k] === undefined || curStats[k] === '')) {
          statPatch[k] = v;
        }
      }
      if (Object.keys(statPatch).length > 0) {
        await tx.playerStatistics.upsert({
          where: { playerId: match.id },
          update: statPatch,
          create: { playerId: match.id, ...statPatch }
        });
      }
      updated += 1;
    }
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

  return { created, updated, total: players.length };
}

const KNOWN_TEST_TOURNAMENT_SLUGS_OR_NAMES = [
  'mumbai-premier-league-2027',
  'auctionos-stress-test-01',
  'auctionos-stress-test-01-copy',
  'Mumbai Premier League 2027',
  'AuctionOS Stress Test 01',
  'AuctionOS Stress Test 01 (Copy)'
];

export async function replaceTestWithGokulCup(workbookPath: string) {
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

  const org = await prisma.organization.findFirst({
    where: { slug: 'apex-cricket-league' }
  }) || await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } });

  const hostUser = await prisma.user.findFirst({
    where: { email: 'admin@auctionos.com' }
  }) || await prisma.user.findFirst({
    where: { role: { in: ['SUPER_ADMIN', 'ORG_ADMIN', 'TOURNAMENT_ADMIN'] } }
  });

  if (!org || !hostUser) {
    throw new Error('Could not resolve host admin user or organization.');
  }

  const result = await prisma.$transaction(async (tx) => {
    const testTournaments = await tx.tournament.findMany({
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
        status: TournamentStatus.UPCOMING,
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
            initialPurse: BigInt(100000),
            minSquadLimit: 11,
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

    const specs: Array<{
      slug: string;
      name: string;
      cat: 'LEGENDS' | 'MEN' | 'WOMEN';
      desc: string;
    }> = [
      {
        slug: 'gokul-cup-legends',
        name: 'GOKUL CUP – LEGENDS',
        cat: 'LEGENDS',
        desc: 'Official Gokul Cup Season 2 Legends Category Player Auction (25 Players).'
      },
      {
        slug: 'gokul-cup-men',
        name: 'GOKUL CUP – MEN',
        cat: 'MEN',
        desc: 'Official Gokul Cup Season 2 Men Category Player Auction (101 Players).'
      },
      {
        slug: 'gokul-cup-women',
        name: 'GOKUL CUP – WOMEN',
        cat: 'WOMEN',
        desc: 'Official Gokul Cup Season 2 Women Category Player Auction (53 Players).'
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
          status: TournamentStatus.UPCOMING,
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
              initialPurse: BigInt(100000),
              minSquadLimit: 11,
              maxSquadLimit: 18,
              minBasePrice: BigInt(2000),
              categoriesConfigJson: [{ key: spec.cat, label: spec.cat, enabled: true }]
            }
          }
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
                minSquadLimit: 11,
                maxSquadLimit: 18,
                minBasePrice: BigInt(2000)
              }
            }
          }
        });
      }

      const syncStats = await syncGokulPlayersToTournament(
        tx,
        tournament.id,
        parsed.playersByCategory[spec.cat]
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
  }, { timeout: 60000 });

  return { parsed, result };
}

if (require.main === module) {
  const mode = process.argv.includes('--apply') ? 'APPLY' : 'DRY_RUN';
  const defaultPath = path.resolve(
    process.cwd(),
    process.argv.find((a) => a.endsWith('.xlsx')) ||
      'C:/Users/prath/.gemini/antigravity/brain/c3fa934e-bcb2-4242-adab-0e557700ae99/.user_uploaded/media_1797055778218_2c9e23ce.xlsx'
  );

  (async () => {
    try {
      if (mode === 'DRY_RUN') {
        const parsed = await parseGokulWorkbook(defaultPath);
        console.log('DRY RUN COUNTS:', parsed.counts);
        console.log('EXCLUDED COUNT:', parsed.excludedPlayers.length);
      } else {
        const { parsed, result } = await replaceTestWithGokulCup(defaultPath);
        console.log('APPLIED CLEANUP & GOKUL CUP IMPORT:');
        console.log(JSON.stringify({ counts: parsed.counts, ...result }, null, 2));
      }
    } finally {
      await prisma.$disconnect();
    }
  })();
}
