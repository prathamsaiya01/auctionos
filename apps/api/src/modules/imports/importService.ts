import ExcelJS from 'exceljs';
import { prisma, CricketRole, BattingStyle, BowlingStyle } from '@auctionos/database';
import { TournamentService } from '../tournaments/tournamentService';

export interface FranchiseParsedRow {
  rowIndex: number;
  raw: Record<string, any>;
  mapped: {
    team_name: string;
    short_name: string;
    initial_purse?: number | null;
    max_squad_size?: number | null;
    min_squad_size?: number | null;
    logo_url?: string | null;
    description?: string | null;
    owner_email?: string | null;
  };
  ownerAccountStatus: 'NONE' | 'EXISTING' | 'NEEDS_HOST_CREATION';
  existingOwnerId?: string | null;
  isValid: boolean;
  isDuplicate: boolean;
  errors: string[];
}

export interface PlayerParsedRow {
  rowIndex: number;
  raw: Record<string, any>;
  mapped: {
    fullName: string;
    playerNumber?: number | null;
    playerCategory: string;
    role: CricketRole;
    basePrice: number;
    isMarquee: boolean;
    marqueeCardNo?: number | null;
    photoUrl?: string | null;
    dateOfBirth?: string | null;
    age?: number | null;
    city?: string | null;
    battingStyle?: BattingStyle | null;
    bowlingStyle?: BowlingStyle | null;
    previousTeam?: string | null;
    notes?: string | null;
    auctionTags?: string | null;
    internalAdminNotes?: string | null;
    stats: Record<string, any>;
    customFields: Record<string, any>;
  };
  isValid: boolean;
  isDuplicate: boolean;
  willUpdateExisting?: boolean;
  errors: string[];
}

const KNOWN_FRANCHISE_HEADERS: Record<string, string> = {
  team_name: 'team_name',
  'team name': 'team_name',
  franchise_name: 'team_name',
  'franchise name': 'team_name',
  name: 'team_name',
  short_name: 'short_name',
  'short name': 'short_name',
  short_code: 'short_name',
  'short code': 'short_name',
  abbreviation: 'short_name',
  abbr: 'short_name',
  initial_purse: 'initial_purse',
  'initial purse': 'initial_purse',
  purse: 'initial_purse',
  max_squad_size: 'max_squad_size',
  'max squad size': 'max_squad_size',
  min_squad_size: 'min_squad_size',
  'min squad size': 'min_squad_size',
  logo_url: 'logo_url',
  'logo url': 'logo_url',
  logo: 'logo_url',
  description: 'description',
  owner_email: 'owner_email',
  'owner email': 'owner_email',
  email: 'owner_email'
};

const KNOWN_PLAYER_HEADERS: Record<string, string> = {
  player_number: 'player_number',
  'player number': 'player_number',
  player_no: 'player_number',
  'player no': 'player_number',
  jersey_number: 'player_number',
  'jersey number': 'player_number',
  number: 'player_number',
  '#': 'player_number',
  player_name: 'player_name',
  'player name': 'player_name',
  full_name: 'player_name',
  'full name': 'player_name',
  name: 'player_name',
  category: 'category',
  player_category: 'category',
  'player category': 'category',
  grade: 'category',
  role: 'role',
  playing_role: 'role',
  'playing role': 'role',
  base_price: 'base_price',
  'base price': 'base_price',
  base: 'base_price',
  is_marquee: 'is_marquee',
  'is marquee': 'is_marquee',
  marquee: 'is_marquee',
  marquee_player: 'is_marquee',
  'marquee player': 'is_marquee',
  marquee_card_no: 'marquee_card_no',
  'marquee card no': 'marquee_card_no',
  'marquee card number': 'marquee_card_no',
  marquee_card_number: 'marquee_card_no',
  card_no: 'marquee_card_no',
  'card no': 'marquee_card_no',
  photo_url: 'photo_url',
  'photo url': 'photo_url',
  photo: 'photo_url',
  avatar: 'photo_url',
  date_of_birth: 'date_of_birth',
  'date of birth': 'date_of_birth',
  dob: 'date_of_birth',
  age: 'age',
  city: 'city',
  batting_style: 'batting_style',
  'batting style': 'batting_style',
  batting: 'batting_style',
  bowling_style: 'bowling_style',
  'bowling style': 'bowling_style',
  bowling: 'bowling_style',
  previous_team: 'previous_team',
  'previous team': 'previous_team',
  notes: 'notes',
  matches: 'matches',
  innings: 'innings',
  runs: 'runs',
  highest_score: 'highest_score',
  'highest score': 'highest_score',
  batting_average: 'batting_average',
  'batting average': 'batting_average',
  strike_rate: 'strike_rate',
  'strike rate': 'strike_rate',
  centuries: 'centuries',
  '100s': 'centuries',
  fifties: 'fifties',
  '50s': 'fifties',
  fours: 'fours',
  '4s': 'fours',
  sixes: 'sixes',
  '6s': 'sixes',
  wickets: 'wickets',
  overs: 'overs',
  runs_conceded: 'runs_conceded',
  'runs conceded': 'runs_conceded',
  bowling_average: 'bowling_average',
  'bowling average': 'bowling_average',
  economy: 'economy',
  best_bowling: 'best_bowling',
  'best bowling': 'best_bowling',
  five_wicket_hauls: 'five_wicket_hauls',
  'five wicket hauls': 'five_wicket_hauls',
  catches: 'catches',
  stumpings: 'stumpings',
  dismissals: 'dismissals',
  wicketkeeping_experience: 'wicketkeeping_experience',
  'wicketkeeping experience': 'wicketkeeping_experience',
  fielding_achievements: 'fielding_achievements',
  'fielding achievements': 'fielding_achievements',
  achievements: 'achievements',
  player_intro: 'player_intro',
  'player intro': 'player_intro',
  strengths: 'strengths',
  experience: 'experience',
  captaincy_experience: 'captaincy_experience',
  'captaincy experience': 'captaincy_experience',
  auctioneer_notes: 'auctioneer_notes',
  'auctioneer notes': 'auctioneer_notes',
  additional_notes: 'additional_notes',
  'additional notes': 'additional_notes',
  tournament_experience: 'tournament_experience',
  'tournament experience': 'tournament_experience',
  awards: 'awards',
  special_skills: 'special_skills',
  'special skills': 'special_skills',
  preferred_batting_position: 'preferred_batting_position',
  'preferred batting position': 'preferred_batting_position',
  preferred_bowling_type: 'preferred_bowling_type',
  'preferred bowling type': 'preferred_bowling_type',
  stats_source: 'stats_source',
  'stats source': 'stats_source',
  statistics_source: 'stats_source',
  'statistics source': 'stats_source',
  auction_tags: 'auction_tags',
  'auction tags': 'auction_tags',
  internal_admin_notes: 'internal_admin_notes',
  'internal admin notes': 'internal_admin_notes',
  mobile_number: 'mobile_number',
  'mobile number': 'mobile_number',
  mobile: 'mobile_number',
  email: 'email'
};

function unwrapCellValue(val: any): any {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') {
    if (val instanceof Date) return val.toISOString().split('T')[0];
    if ('text' in val && typeof val.text === 'string') return val.text;
    if ('hyperlink' in val && typeof val.hyperlink === 'string') return val.hyperlink;
    if ('result' in val) return val.result;
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r: any) => r.text).join('');
    }
  }
  return val;
}

function isBlank(val: any): boolean {
  if (val === null || val === undefined) return true;
  return String(val).trim() === '';
}

function normalizePhotoUrl(val: string): string | null {
  const s = val.trim();
  if (!s || /^offline\s*registration$/i.test(s)) return null;
  const openMatch = s.match(/drive\.google\.com\/open\?id=([A-Za-z0-9_-]+)/i);
  if (openMatch) return `https://drive.google.com/thumbnail?id=${openMatch[1]}&sz=w800`;
  const fileMatch = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
  if (fileMatch) return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w800`;
  return s;
}

function isValidUrl(val: string): boolean {
  try {
    const u = new URL(val.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function parseOptionalInt(val: any, fieldLabel: string, errors: string[]): number | null {
  if (isBlank(val)) return null;
  const n = Number(String(val).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    errors.push(`${fieldLabel} must be a non-negative whole number when provided.`);
    return null;
  }
  return n;
}

function parseOptionalDecimal(val: any, fieldLabel: string, errors: string[]): number | null {
  if (isBlank(val)) return null;
  const n = Number(String(val).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n < 0) {
    errors.push(`${fieldLabel} must be a non-negative number when provided.`);
    return null;
  }
  return n;
}

export class ExcelImportService {
  static async parseWorkbook(
    buffer: any,
    preferredSheetNames: string[] = []
  ): Promise<{ headers: string[]; rows: Record<string, any>[]; sheetName: string }> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    let worksheet =
      workbook.worksheets.find((ws) =>
        preferredSheetNames.some((n) => ws.name.trim().toLowerCase() === n.toLowerCase())
      ) || workbook.worksheets[0];

    if (!worksheet) {
      throw new Error('Workbook contains no readable worksheets.');
    }

    const headers: string[] = [];
    const rows: Record<string, any>[] = [];

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const rawValues = Array.isArray(row.values) ? row.values.slice(1) : [];
      if (rowNumber === 1) {
        rawValues.forEach((v) => headers.push(String(unwrapCellValue(v) || '').trim()));
      } else {
        const rowData: Record<string, any> = {};
        let hasAnyValue = false;
        headers.forEach((header, idx) => {
          if (!header) return;
          const cellVal = unwrapCellValue(rawValues[idx]);
          if (!isBlank(cellVal)) hasAnyValue = true;
          rowData[header] = cellVal !== undefined && cellVal !== null ? cellVal : null;
        });
        if (hasAnyValue) rows.push(rowData);
      }
    });

    return { headers: headers.filter(Boolean), rows, sheetName: worksheet.name };
  }

  // Backward-compatible wrapper
  static detectColumnMapping(headers: string[]) {
    const mapping: Record<string, string> = {};
    headers.forEach((h) => {
      const canonical = KNOWN_PLAYER_HEADERS[h.trim().toLowerCase()];
      if (canonical === 'player_name') mapping.fullName = h;
      else if (canonical === 'category') mapping.playerCategory = h;
      else if (canonical === 'role') mapping.role = h;
      else if (canonical === 'base_price') mapping.basePrice = h;
      else if (canonical === 'photo_url') mapping.photoUrl = h;
      else if (canonical === 'matches') mapping.matches = h;
      else if (canonical === 'runs') mapping.runs = h;
      else if (canonical === 'wickets') mapping.wickets = h;
    });
    return mapping as any;
  }

  static async parseBuffer(buffer: any) {
    const res = await ExcelImportService.parseWorkbook(buffer, ['Players']);
    return { headers: res.headers, rows: res.rows };
  }

  static validateAndMapRows(rows: Record<string, any>[], mapping: Record<string, string>) {
    return rows.map((raw, idx) => {
      const errors: string[] = [];
      const fullName = String(raw[mapping.fullName] || '').trim();
      if (!fullName) errors.push('Player name is required.');
      return {
        rowIndex: idx + 2,
        raw,
        mapped: {
          fullName,
          role: CricketRole.ALL_ROUNDER,
          playerCategory: raw[mapping.playerCategory] || 'MEN',
          basePrice: Number(raw[mapping.basePrice]) || 1000
        },
        isValid: errors.length === 0,
        errors
      };
    });
  }

  static async validateFranchiseRows(
    tournamentId: string,
    headers: string[],
    rows: Record<string, any>[]
  ): Promise<{
    parsedRows: FranchiseParsedRow[];
    unknownColumns: string[];
    missingRequiredColumns: string[];
    hasPurseConflict: boolean;
    tournamentInitialPurse: number;
  }> {
    const headerToCanonical = new Map<string, string>();
    const unknownColumns: string[] = [];

    for (const h of headers) {
      const key = h.trim().toLowerCase();
      const canonical = KNOWN_FRANCHISE_HEADERS[key];
      if (canonical) {
        headerToCanonical.set(h, canonical);
      } else {
        unknownColumns.push(h);
      }
    }

    const presentCanonicals = new Set(headerToCanonical.values());
    const missingRequiredColumns: string[] = [];
    if (!presentCanonicals.has('team_name')) missingRequiredColumns.push('team_name');
    if (!presentCanonicals.has('short_name')) missingRequiredColumns.push('short_name');

    const [tournament, existingTeams] = await Promise.all([
      prisma.tournament.findUnique({
        where: { id: tournamentId },
        include: { settings: true }
      }),
      prisma.team.findMany({
        where: { tournamentId },
        select: { name: true, abbreviation: true }
      })
    ]);

    const tournamentInitialPurse = Number(tournament?.settings?.initialPurse || 50000);
    const existingNames = new Set(existingTeams.map((t) => t.name.trim().toLowerCase()));
    const existingAbbrs = new Set(existingTeams.map((t) => t.abbreviation.trim().toUpperCase()));
    const seenNamesInSheet = new Set<string>();
    const seenAbbrsInSheet = new Set<string>();

    // Batch lookup owner emails cleanly
    const emailsToCheck = new Set<string>();
    rows.forEach((raw) => {
      for (const [h, can] of headerToCanonical.entries()) {
        if (can === 'owner_email' && !isBlank(raw[h])) {
          emailsToCheck.add(String(raw[h]).trim().toLowerCase());
        }
      }
    });

    const existingOwners = emailsToCheck.size
      ? await prisma.user.findMany({
          where: { email: { in: Array.from(emailsToCheck) } },
          select: { id: true, email: true, role: true }
        })
      : [];
    const ownerByEmail = new Map(existingOwners.map((u) => [u.email.toLowerCase(), u]));

    let hasPurseConflict = false;
    const parsedRows: FranchiseParsedRow[] = rows.map((raw, idx) => {
      const errors: string[] = [];
      let isDuplicate = false;

      if (missingRequiredColumns.length > 0) {
        errors.push(`Missing required worksheet column(s): ${missingRequiredColumns.join(', ')}`);
      }

      const norm: Record<string, any> = {};
      for (const [h, can] of headerToCanonical.entries()) {
        norm[can] = raw[h];
      }

      const teamName = !isBlank(norm.team_name) ? String(norm.team_name).trim() : '';
      const shortName = !isBlank(norm.short_name) ? String(norm.short_name).trim().toUpperCase() : '';

      if (!teamName) errors.push('team_name is required.');
      if (!shortName) {
        errors.push('short_name is required.');
      } else if (shortName.length < 2 || shortName.length > 5) {
        errors.push('short_name must be 2 to 5 characters.');
      }

      if (teamName) {
        const key = teamName.toLowerCase();
        if (existingNames.has(key) || seenNamesInSheet.has(key)) {
          isDuplicate = true;
          errors.push(`Duplicate franchise name '${teamName}'.`);
        }
        seenNamesInSheet.add(key);
      }

      if (shortName) {
        if (existingAbbrs.has(shortName) || seenAbbrsInSheet.has(shortName)) {
          isDuplicate = true;
          errors.push(`Duplicate short_name '${shortName}'.`);
        }
        seenAbbrsInSheet.add(shortName);
      }

      let initialPurse: number | null = null;
      if (!isBlank(norm.initial_purse)) {
        const parsedPurse = Number(String(norm.initial_purse).replace(/,/g, '').trim());
        if (!Number.isFinite(parsedPurse) || parsedPurse <= 0) {
          errors.push('initial_purse must be a positive number when provided.');
        } else {
          initialPurse = Math.round(parsedPurse);
          if (initialPurse !== tournamentInitialPurse) {
            hasPurseConflict = true;
          }
        }
      }

      const minSquad = parseOptionalInt(norm.min_squad_size, 'min_squad_size', errors);
      const maxSquad = parseOptionalInt(norm.max_squad_size, 'max_squad_size', errors);
      if (minSquad !== null && maxSquad !== null && minSquad > maxSquad) {
        errors.push('min_squad_size cannot exceed max_squad_size.');
      }

      let logoUrl: string | null = null;
      if (!isBlank(norm.logo_url)) {
        const s = String(norm.logo_url).trim();
        if (!isValidUrl(s)) {
          errors.push('logo_url must be a valid http(s) URL when provided.');
        } else {
          logoUrl = s;
        }
      }

      let ownerEmail: string | null = null;
      let ownerAccountStatus: 'NONE' | 'EXISTING' | 'NEEDS_HOST_CREATION' = 'NONE';
      let existingOwnerId: string | null = null;

      if (!isBlank(norm.owner_email)) {
        const em = String(norm.owner_email).trim().toLowerCase();
        if (!isValidEmail(em)) {
          errors.push('owner_email is not a valid email address.');
        } else {
          ownerEmail = em;
          const found = ownerByEmail.get(em);
          if (found) {
            ownerAccountStatus = 'EXISTING';
            existingOwnerId = found.id;
          } else {
            ownerAccountStatus = 'NEEDS_HOST_CREATION';
          }
        }
      }

      return {
        rowIndex: idx + 2,
        raw,
        mapped: {
          team_name: teamName,
          short_name: shortName,
          initial_purse: initialPurse,
          max_squad_size: maxSquad,
          min_squad_size: minSquad,
          logo_url: logoUrl,
          description: !isBlank(norm.description) ? String(norm.description).trim() : null,
          owner_email: ownerEmail
        },
        ownerAccountStatus,
        existingOwnerId,
        isValid: errors.length === 0,
        isDuplicate,
        errors
      };
    });

    return {
      parsedRows,
      unknownColumns,
      missingRequiredColumns,
      hasPurseConflict,
      tournamentInitialPurse
    };
  }

  static async validatePlayerRows(
    tournamentId: string,
    headers: string[],
    rows: Record<string, any>[],
    customMapping?: Record<string, string>,
    options?: { updateExisting?: boolean }
  ): Promise<{
    parsedRows: PlayerParsedRow[];
    unknownColumns: string[];
    missingRequiredColumns: string[];
    allowedCategories: string[];
  }> {
    const [tournament, existingPlayers, customFields] = await Promise.all([
      prisma.tournament.findUnique({
        where: { id: tournamentId },
        include: { settings: true }
      }),
      prisma.player.findMany({
        where: { tournamentId },
        select: {
          fullName: true,
          playerNumber: true,
          isMarquee: true,
          marqueeCardNo: true,
          playerCategory: true
        }
      }),
      prisma.tournamentCustomField.findMany({
        where: { tournamentId, importFromExcel: true },
        orderBy: { displayOrder: 'asc' }
      })
    ]);

    const categoryConfigs = TournamentService.getCategoriesFromSettings(tournament?.settings).filter(
      (c) => c.enabled !== false
    );
    const allowedCategories = categoryConfigs.map((c) => c.label);
    const categoryLookup = new Map<string, string>();
    categoryConfigs.forEach((c) => {
      categoryLookup.set(c.key.trim().toUpperCase(), c.label);
      categoryLookup.set(c.label.trim().toUpperCase(), c.label);
    });
    // Always support canonical LEGENDS/MEN/WOMEN aliases if matching
    ['LEGENDS', 'MEN', 'WOMEN', 'MARQUEE', 'REGULAR'].forEach((alias) => {
      if (categoryLookup.has(alias)) return;
      const found = categoryConfigs.find((c) => c.key.toUpperCase() === alias || c.label.toUpperCase() === alias);
      if (found) categoryLookup.set(alias, found.label);
    });

    const customFieldByHeader = new Map<string, any>();
    customFields.forEach((cf) => {
      customFieldByHeader.set(cf.fieldKey.trim().toLowerCase(), cf);
      customFieldByHeader.set(cf.label.trim().toLowerCase(), cf);
    });

    const headerToCanonical = new Map<string, string>();
    const headerToCustomField = new Map<string, any>();
    const unknownColumns: string[] = [];

    for (const h of headers) {
      const clean = h.trim().toLowerCase();
      const mappedOverride = customMapping?.[h];
      if (mappedOverride && KNOWN_PLAYER_HEADERS[mappedOverride.toLowerCase()]) {
        headerToCanonical.set(h, KNOWN_PLAYER_HEADERS[mappedOverride.toLowerCase()]);
        continue;
      }
      if (KNOWN_PLAYER_HEADERS[clean]) {
        headerToCanonical.set(h, KNOWN_PLAYER_HEADERS[clean]);
      } else if (customFieldByHeader.has(clean)) {
        headerToCustomField.set(h, customFieldByHeader.get(clean));
      } else {
        unknownColumns.push(h);
      }
    }

    const presentCanonicals = new Set(headerToCanonical.values());
    const missingRequiredColumns: string[] = [];
    if (!presentCanonicals.has('player_name')) missingRequiredColumns.push('player_name');
    if (!presentCanonicals.has('category')) missingRequiredColumns.push('category');
    if (!presentCanonicals.has('role')) missingRequiredColumns.push('role');
    if (!presentCanonicals.has('base_price')) missingRequiredColumns.push('base_price');

    const existingNames = new Set(existingPlayers.map((p) => p.fullName.trim().toLowerCase()));
    const existingNumbers = new Set(
      existingPlayers.map((p) => p.playerNumber).filter((n) => typeof n === 'number' && n > 0)
    );
    const existingMarqueeCardKeys = new Set(
      existingPlayers
        .filter((p) => p.isMarquee && typeof p.marqueeCardNo === 'number' && p.marqueeCardNo > 0)
        .map((p) => `${String(p.playerCategory || '').trim().toUpperCase()}:${p.marqueeCardNo}`)
    );
    const seenInFile = new Set<string>();
    const seenNumbersInFile = new Set<number>();
    const seenMarqueeCardKeysInFile = new Set<string>();

    const parsedRows: PlayerParsedRow[] = rows.map((raw, idx) => {
      const errors: string[] = [];
      let isDuplicate = false;
      let willUpdateExisting = false;

      if (missingRequiredColumns.length > 0) {
        errors.push(`Missing required column(s): ${missingRequiredColumns.join(', ')}`);
      }

      const norm: Record<string, any> = {};
      for (const [h, can] of headerToCanonical.entries()) {
        norm[can] = raw[h];
      }

      let playerNumber: number | null = null;
      if (!isBlank(norm.player_number)) {
        const cleanedNum = String(norm.player_number).replace(/^#/, '').trim();
        const parsedNum = Number(cleanedNum);
        if (!Number.isInteger(parsedNum) || parsedNum < 1 || parsedNum > 999999) {
          errors.push(`player_number '${norm.player_number}' must be a positive integer.`);
        } else if ((existingNumbers.has(parsedNum) && !options?.updateExisting) || seenNumbersInFile.has(parsedNum)) {
          isDuplicate = true;
          errors.push(`Duplicate player_number '#${String(parsedNum).padStart(3, '0')}'.`);
        } else {
          playerNumber = parsedNum;
          seenNumbersInFile.add(parsedNum);
        }
      }

      const fullName = !isBlank(norm.player_name) ? String(norm.player_name).trim() : '';
      if (!fullName) {
        errors.push('player_name is required.');
      } else {
        const lower = fullName.toLowerCase();
        if (seenInFile.has(lower)) {
          isDuplicate = true;
          errors.push(`Duplicate player '${fullName}'.`);
        } else if (existingNames.has(lower)) {
          if (options?.updateExisting) {
            willUpdateExisting = true;
          } else {
            isDuplicate = true;
            errors.push(`Duplicate player '${fullName}'.`);
          }
        }
        seenInFile.add(lower);
      }

      // Strict case-insensitive category match against tournament categories
      const rawCat = !isBlank(norm.category) ? String(norm.category).trim() : '';
      let resolvedCategory = rawCat;
      if (!rawCat) {
        errors.push('category is required.');
      } else {
        const matched = categoryLookup.get(rawCat.toUpperCase());
        if (!matched) {
          errors.push(
            `Invalid category '${rawCat}'. Allowed: ${allowedCategories.join(', ')}.`
          );
        } else {
          resolvedCategory = matched;
        }
      }

      // Strict role validation (never silently invent new roles)
      const rawRole = !isBlank(norm.role) ? String(norm.role).trim() : '';
      let resolvedRole: CricketRole = CricketRole.ALL_ROUNDER;
      if (!rawRole) {
        errors.push('role is required.');
      } else {
        const rUpper = rawRole.toUpperCase().replace(/[\s-]+/g, '_');
        if (rUpper === 'BATSMAN' || rUpper === 'BATTER') resolvedRole = CricketRole.BATSMAN;
        else if (rUpper === 'BOWLER') resolvedRole = CricketRole.BOWLER;
        else if (rUpper === 'ALL_ROUNDER' || rUpper === 'ALLROUNDER') resolvedRole = CricketRole.ALL_ROUNDER;
        else if (rUpper === 'WICKET_KEEPER' || rUpper === 'WICKETKEEPER' || rUpper === 'WK') resolvedRole = CricketRole.WICKET_KEEPER;
        else {
          errors.push(
            `Invalid role '${rawRole}'. Allowed: BATSMAN, BOWLER, ALL_ROUNDER, WICKET_KEEPER.`
          );
        }
      }

      // Required base_price (allow blank only when updating existing player so existing price is preserved)
      let basePrice = willUpdateExisting ? -1 : 0;
      if (isBlank(norm.base_price)) {
        if (!willUpdateExisting) {
          errors.push('base_price is required.');
        }
      } else {
        const bp = Number(String(norm.base_price).replace(/,/g, '').trim());
        if (!Number.isFinite(bp) || bp < 0) {
          errors.push('base_price must be a valid non-negative number.');
        } else {
          basePrice = Math.round(bp);
        }
      }

      // Optional Is Marquee (YES / NO / blank) + Marquee Card No
      let isMarquee = false;
      if (!isBlank(norm.is_marquee)) {
        const mqRaw = String(norm.is_marquee).trim().toUpperCase();
        if (['YES', 'Y', 'TRUE', '1', 'MARQUEE'].includes(mqRaw)) {
          isMarquee = true;
        } else if (['NO', 'N', 'FALSE', '0', 'REGULAR'].includes(mqRaw)) {
          isMarquee = false;
        } else {
          errors.push(`Invalid is_marquee '${norm.is_marquee}'. Allowed: YES or NO (or leave blank).`);
        }
      }

      let marqueeCardNo: number | null = null;
      if (!isBlank(norm.marquee_card_no)) {
        const cleanedCard = String(norm.marquee_card_no).replace(/^#/, '').trim();
        const parsedCard = Number(cleanedCard);
        if (!isMarquee) {
          errors.push(
            `Invalid marquee assignment: Marquee Card No '${norm.marquee_card_no}' requires Is Marquee = YES.`
          );
        } else if (!Number.isInteger(parsedCard) || parsedCard < 1 || parsedCard > 999) {
          errors.push(`marquee_card_no '${norm.marquee_card_no}' must be a positive whole number.`);
        } else {
          const cardScopeKey = `${resolvedCategory.trim().toUpperCase()}:${parsedCard}`;
          if (existingMarqueeCardKeys.has(cardScopeKey) || seenMarqueeCardKeysInFile.has(cardScopeKey)) {
            isDuplicate = true;
            errors.push(
              `Duplicate Marquee Card No '${String(parsedCard).padStart(2, '0')}' in category ${resolvedCategory}.`
            );
          } else {
            marqueeCardNo = parsedCard;
            seenMarqueeCardKeysInFile.add(cardScopeKey);
          }
        }
      }

      // Optional photo_url
      let photoUrl: string | null = null;
      if (!isBlank(norm.photo_url)) {
        const normalizedPhoto = normalizePhotoUrl(String(norm.photo_url));
        if (normalizedPhoto) {
          if (!isValidUrl(normalizedPhoto)) {
            errors.push('photo_url must be a valid http(s) URL when provided.');
          } else {
            photoUrl = normalizedPhoto;
          }
        }
      }

      // Optional date_of_birth
      let dateOfBirth: string | null = null;
      if (!isBlank(norm.date_of_birth)) {
        const d = new Date(String(norm.date_of_birth).trim());
        if (Number.isNaN(d.getTime())) {
          errors.push('date_of_birth is not a valid date.');
        } else {
          dateOfBirth = d.toISOString();
        }
      }

      const age = parseOptionalInt(norm.age, 'age', errors);

      let battingStyle: BattingStyle | null = null;
      if (!isBlank(norm.batting_style)) {
        const bs = String(norm.batting_style).trim().toUpperCase();
        if (bs.includes('LEFT')) battingStyle = BattingStyle.LEFT_HAND;
        else if (bs.includes('RIGHT')) battingStyle = BattingStyle.RIGHT_HAND;
        else errors.push(`Invalid batting_style '${norm.batting_style}'.`);
      }

      let bowlingStyle: BowlingStyle | null = null;
      if (!isBlank(norm.bowling_style)) {
        const bw = String(norm.bowling_style).trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (bw in BowlingStyle) bowlingStyle = bw as BowlingStyle;
        else if (bw.includes('LEFT') && bw.includes('FAST')) bowlingStyle = BowlingStyle.LEFT_ARM_FAST;
        else if (bw.includes('LEFT') && bw.includes('MEDIUM')) bowlingStyle = BowlingStyle.LEFT_ARM_MEDIUM;
        else if (bw.includes('LEFT') && bw.includes('SPIN')) bowlingStyle = BowlingStyle.LEFT_ARM_SPIN;
        else if (bw.includes('RIGHT') && bw.includes('FAST')) bowlingStyle = BowlingStyle.RIGHT_ARM_FAST;
        else if (bw.includes('RIGHT') && bw.includes('SPIN')) bowlingStyle = BowlingStyle.RIGHT_ARM_SPIN;
        else if (bw.includes('RIGHT') && bw.includes('MEDIUM')) bowlingStyle = BowlingStyle.RIGHT_ARM_MEDIUM;
        else if (bw === 'NONE') bowlingStyle = BowlingStyle.NONE;
        else bowlingStyle = BowlingStyle.RIGHT_ARM_MEDIUM;
      }

      // Optional stats — STRICTLY NULL WHEN BLANK (NEVER coerce to 0!)
      const stats: Record<string, any> = {
        matches: parseOptionalInt(norm.matches, 'matches', errors),
        innings: parseOptionalInt(norm.innings, 'innings', errors),
        runs: parseOptionalInt(norm.runs, 'runs', errors),
        highestScore: parseOptionalInt(norm.highest_score, 'highest_score', errors),
        battingAverage: parseOptionalDecimal(norm.batting_average, 'batting_average', errors),
        strikeRate: parseOptionalDecimal(norm.strike_rate, 'strike_rate', errors),
        centuries: parseOptionalInt(norm.centuries, 'centuries', errors),
        fifties: parseOptionalInt(norm.fifties, 'fifties', errors),
        fours: parseOptionalInt(norm.fours, 'fours', errors),
        sixes: parseOptionalInt(norm.sixes, 'sixes', errors),
        wickets: parseOptionalInt(norm.wickets, 'wickets', errors),
        overs: parseOptionalDecimal(norm.overs, 'overs', errors),
        runsConceded: parseOptionalInt(norm.runs_conceded, 'runs_conceded', errors),
        bowlingAverage: parseOptionalDecimal(norm.bowling_average, 'bowling_average', errors),
        economy: parseOptionalDecimal(norm.economy, 'economy', errors),
        bestBowling: !isBlank(norm.best_bowling) ? String(norm.best_bowling).trim() : null,
        fiveWicketHauls: parseOptionalInt(norm.five_wicket_hauls, 'five_wicket_hauls', errors),
        catches: parseOptionalInt(norm.catches, 'catches', errors),
        stumpings: parseOptionalInt(norm.stumpings, 'stumpings', errors),
        dismissals: parseOptionalInt(norm.dismissals, 'dismissals', errors),
        wicketkeepingExperience: !isBlank(norm.wicketkeeping_experience) ? String(norm.wicketkeeping_experience).trim() : null,
        fieldingAchievements: !isBlank(norm.fielding_achievements) ? String(norm.fielding_achievements).trim() : null,
        achievements: !isBlank(norm.achievements) ? String(norm.achievements).trim() : null,
        playerIntro: !isBlank(norm.player_intro) ? String(norm.player_intro).trim() : null,
        strengths: !isBlank(norm.strengths) ? String(norm.strengths).trim() : null,
        experience: !isBlank(norm.experience) ? String(norm.experience).trim() : null,
        tournamentExperience: !isBlank(norm.tournament_experience) ? String(norm.tournament_experience).trim() : null,
        awards: !isBlank(norm.awards) ? String(norm.awards).trim() : null,
        captaincyExperience: !isBlank(norm.captaincy_experience) ? String(norm.captaincy_experience).trim() : null,
        specialSkills: !isBlank(norm.special_skills) ? String(norm.special_skills).trim() : null,
        preferredBattingPosition: !isBlank(norm.preferred_batting_position) ? String(norm.preferred_batting_position).trim() : null,
        preferredBowlingType: !isBlank(norm.preferred_bowling_type) ? String(norm.preferred_bowling_type).trim() : null,
        additionalNotes: !isBlank(norm.additional_notes) ? String(norm.additional_notes).trim() : null,
        statsSource: !isBlank(norm.stats_source) ? String(norm.stats_source).trim() : null,
        auctioneerNotes: !isBlank(norm.auctioneer_notes) ? String(norm.auctioneer_notes).trim() : null
      };

      // Optional tournament custom fields
      const mappedCustomFields: Record<string, any> = {};
      for (const [h, cf] of headerToCustomField.entries()) {
        const cellVal = raw[h];
        if (isBlank(cellVal)) {
          if (cf.isRequired) {
            errors.push(`Custom required field '${cf.label}' is missing.`);
          }
          continue;
        }
        if (cf.fieldType === 'NUMBER') {
          const num = parseOptionalDecimal(cellVal, cf.label, errors);
          if (num !== null) mappedCustomFields[cf.fieldKey] = num;
        } else if (cf.fieldType === 'BOOLEAN') {
          mappedCustomFields[cf.fieldKey] = ['true', 'yes', '1'].includes(String(cellVal).trim().toLowerCase());
        } else {
          mappedCustomFields[cf.fieldKey] = String(cellVal).trim();
        }
      }

      // Check required custom fields defined for tournament even if column omitted
      customFields.forEach((cf) => {
        if (cf.isRequired && mappedCustomFields[cf.fieldKey] === undefined) {
          errors.push(`Required tournament field '${cf.label}' was not provided.`);
        }
      });

      return {
        rowIndex: idx + 2,
        raw,
        mapped: {
          fullName,
          playerNumber,
          playerCategory: resolvedCategory,
          role: resolvedRole,
          basePrice,
          isMarquee,
          marqueeCardNo,
          photoUrl,
          dateOfBirth,
          age,
          city: !isBlank(norm.city) ? String(norm.city).trim() : null,
          battingStyle,
          bowlingStyle,
          previousTeam: !isBlank(norm.previous_team) ? String(norm.previous_team).trim() : null,
          notes: !isBlank(norm.notes) ? String(norm.notes).trim() : null,
          auctionTags: !isBlank(norm.auction_tags) ? String(norm.auction_tags).trim() : null,
          internalAdminNotes: !isBlank(norm.internal_admin_notes) ? String(norm.internal_admin_notes).trim() : null,
          stats,
          customFields: mappedCustomFields
        },
        isValid: errors.length === 0,
        isDuplicate,
        willUpdateExisting,
        errors
      };
    });

    return {
      parsedRows,
      unknownColumns,
      missingRequiredColumns,
      allowedCategories
    };
  }

  static async buildFranchiseTemplateWorkbook(): Promise<ExcelJS.Workbook> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'AuctionOS Platform';
    workbook.created = new Date();

    const ws = workbook.addWorksheet('Franchises');
    ws.columns = [
      { header: 'team_name', key: 'team_name', width: 28 },
      { header: 'short_name', key: 'short_name', width: 14 },
      { header: 'initial_purse', key: 'initial_purse', width: 16 },
      { header: 'max_squad_size', key: 'max_squad_size', width: 16 },
      { header: 'min_squad_size', key: 'min_squad_size', width: 16 },
      { header: 'logo_url', key: 'logo_url', width: 42 },
      { header: 'description', key: 'description', width: 34 },
      { header: 'owner_email', key: 'owner_email', width: 30 }
    ];

    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D234B' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    ws.addRow({
      team_name: 'Mumbai Strikers',
      short_name: 'MBS',
      initial_purse: 50000,
      max_squad_size: 15,
      min_squad_size: 11,
      logo_url: 'https://example.com/logos/mbs.png',
      description: 'Premier Mumbai cricket franchise',
      owner_email: 'owner.mbs@example.com'
    });
    ws.addRow({
      team_name: 'Coastal Titans',
      short_name: 'CTN',
      initial_purse: 50000,
      max_squad_size: 15,
      min_squad_size: 11,
      logo_url: '',
      description: 'Competitive coastal roster (blank optional URL OK)',
      owner_email: ''
    });
    ws.addRow({
      team_name: 'Deccan Royals',
      short_name: 'DCR',
      initial_purse: null,
      max_squad_size: null,
      min_squad_size: null,
      logo_url: '',
      description: 'Uses tournament Universal Initial Purse when left blank',
      owner_email: ''
    });

    ws.getColumn('initial_purse').numFmt = '#,##0';
    ws.getColumn('max_squad_size').numFmt = '#,##0';
    ws.getColumn('min_squad_size').numFmt = '#,##0';

    const instr = workbook.addWorksheet('Instructions');
    instr.columns = [
      { header: 'Column Name', key: 'col', width: 22 },
      { header: 'Requirement', key: 'req', width: 16 },
      { header: 'Format / Allowed Values', key: 'fmt', width: 58 }
    ];
    instr.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    instr.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF126BFF' } };

    const guide = [
      ['team_name', 'REQUIRED', 'Unique franchise full name within the tournament.'],
      ['short_name', 'REQUIRED', 'Unique 2 to 5 uppercase letters/digits (e.g., MBS, CTN).'],
      ['initial_purse', 'OPTIONAL', 'Positive whole INR amount. If left blank, tournament Universal Initial Purse is used. If filled with values differing from Universal Purse, host explicitly chooses in UI whether to keep imported individual purses or apply Universal Purse.'],
      ['max_squad_size', 'OPTIONAL', 'Maximum squad players allowed for this franchise.'],
      ['min_squad_size', 'OPTIONAL', 'Minimum squad players required (must be <= max_squad_size).'],
      ['logo_url', 'OPTIONAL', 'Valid http:// or https:// image URL. Leave blank if unavailable.'],
      ['description', 'OPTIONAL', 'Short description of the franchise.'],
      ['owner_email', 'OPTIONAL', 'Owner account email. Existing AuctionOS owner accounts are matched cleanly. Never store plaintext passwords in Excel; hosts create/manage owner credentials inside Host Console.']
    ];
    guide.forEach(([col, req, fmt]) => instr.addRow({ col, req, fmt }));

    return workbook;
  }

  static async buildPlayerTemplateWorkbook(tournamentId?: string): Promise<ExcelJS.Workbook> {
    let categories = ['LEGENDS', 'MEN', 'WOMEN'];
    let customFields: any[] = [];

    if (tournamentId) {
      const [t, cf] = await Promise.all([
        prisma.tournament.findUnique({ where: { id: tournamentId }, include: { settings: true } }),
        prisma.tournamentCustomField.findMany({
          where: { tournamentId, importFromExcel: true },
          orderBy: { displayOrder: 'asc' }
        })
      ]);
      if (t?.settings) {
        const cfg = TournamentService.getCategoriesFromSettings(t.settings).filter((c) => c.enabled !== false);
        if (cfg.length > 0) categories = cfg.map((c) => c.label.toUpperCase());
      }
      customFields = cf;
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'AuctionOS Platform';
    workbook.created = new Date();

    const ws = workbook.addWorksheet('Players');
    const cols: Array<{ header: string; key: string; width: number }> = [
      { header: 'player_number', key: 'player_number', width: 14 },
      { header: 'player_name', key: 'player_name', width: 24 },
      { header: 'category', key: 'category', width: 16 },
      { header: 'role', key: 'role', width: 18 },
      { header: 'base_price', key: 'base_price', width: 14 },
      { header: 'is_marquee', key: 'is_marquee', width: 14 },
      { header: 'marquee_card_no', key: 'marquee_card_no', width: 18 },
      { header: 'photo_url', key: 'photo_url', width: 32 },
      { header: 'date_of_birth', key: 'date_of_birth', width: 14 },
      { header: 'age', key: 'age', width: 8 },
      { header: 'city', key: 'city', width: 16 },
      { header: 'batting_style', key: 'batting_style', width: 16 },
      { header: 'bowling_style', key: 'bowling_style', width: 20 },
      { header: 'previous_team', key: 'previous_team', width: 20 },
      { header: 'notes', key: 'notes', width: 24 },
      { header: 'matches', key: 'matches', width: 10 },
      { header: 'innings', key: 'innings', width: 10 },
      { header: 'runs', key: 'runs', width: 10 },
      { header: 'highest_score', key: 'highest_score', width: 14 },
      { header: 'batting_average', key: 'batting_average', width: 16 },
      { header: 'strike_rate', key: 'strike_rate', width: 13 },
      { header: 'centuries', key: 'centuries', width: 11 },
      { header: 'fifties', key: 'fifties', width: 10 },
      { header: 'fours', key: 'fours', width: 9 },
      { header: 'sixes', key: 'sixes', width: 9 },
      { header: 'wickets', key: 'wickets', width: 10 },
      { header: 'overs', key: 'overs', width: 10 },
      { header: 'runs_conceded', key: 'runs_conceded', width: 15 },
      { header: 'bowling_average', key: 'bowling_average', width: 16 },
      { header: 'economy', key: 'economy', width: 11 },
      { header: 'best_bowling', key: 'best_bowling', width: 14 },
      { header: 'five_wicket_hauls', key: 'five_wicket_hauls', width: 18 },
      { header: 'catches', key: 'catches', width: 10 },
      { header: 'stumpings', key: 'stumpings', width: 11 },
      { header: 'dismissals', key: 'dismissals', width: 12 },
      { header: 'wicketkeeping_experience', key: 'wicketkeeping_experience', width: 24 },
      { header: 'fielding_achievements', key: 'fielding_achievements', width: 24 },
      { header: 'achievements', key: 'achievements', width: 28 },
      { header: 'player_intro', key: 'player_intro', width: 28 },
      { header: 'strengths', key: 'strengths', width: 24 },
      { header: 'experience', key: 'experience', width: 22 },
      { header: 'captaincy_experience', key: 'captaincy_experience', width: 22 },
      { header: 'auctioneer_notes', key: 'auctioneer_notes', width: 26 }
    ];

    customFields.forEach((cf) => {
      cols.push({ header: cf.fieldKey, key: cf.fieldKey, width: 22 });
    });

    ws.columns = cols;
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D234B' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    // Sample Row 1: Complete statistics (Regular Player)
    ws.addRow({
      player_name: 'Viraj Deshmukh',
      category: categories[0] || 'LEGENDS',
      role: 'BATSMAN',
      base_price: 2000,
      is_marquee: 'NO',
      marquee_card_no: '',
      photo_url: '',
      date_of_birth: '1991-05-14',
      age: 35,
      city: 'Mumbai',
      batting_style: 'RIGHT_HAND',
      bowling_style: 'NONE',
      previous_team: 'Mumbai Strikers',
      notes: 'Experienced opener',
      matches: 48,
      innings: 46,
      runs: 1820,
      highest_score: 112,
      batting_average: 42.33,
      strike_rate: 141.5,
      centuries: 3,
      fifties: 11,
      fours: 185,
      sixes: 64,
      catches: 22,
      achievements: 'Season 1 Golden Bat Winner',
      player_intro: 'Consistent top-order run scorer',
      strengths: 'Powerplay boundary hitting'
    });

    // Sample Row 2: ONLY 4 required fields (all optional stats left completely blank!)
    ws.addRow({
      player_name: 'Aarav Patel (Minimal)',
      category: categories[1] || categories[0] || 'MEN',
      role: 'ALL_ROUNDER',
      base_price: 1000,
      is_marquee: 'NO'
    });

    // Sample Row 3: Marquee Player classification with optional card reference
    ws.addRow({
      player_name: 'Rohit Sharma (Marquee Sample)',
      category: categories[1] || categories[0] || 'MEN',
      role: 'BATSMAN',
      base_price: 5000,
      is_marquee: 'YES',
      marquee_card_no: '01'
    });

    // Apply number formats & category/role/marquee dropdown validations for rows 2..200
    ws.getColumn('base_price').numFmt = '#,##0';
    ws.getColumn('batting_average').numFmt = '0.00';
    ws.getColumn('strike_rate').numFmt = '0.00';
    ws.getColumn('bowling_average').numFmt = '0.00';
    ws.getColumn('economy').numFmt = '0.00';
    ws.getColumn('overs').numFmt = '0.0';

    const colLetterByKey = (key: string): string | null => {
      const idx = cols.findIndex((c) => c.key === key);
      if (idx < 0) return null;
      let n = idx + 1;
      let letter = '';
      while (n > 0) {
        const rem = (n - 1) % 26;
        letter = String.fromCharCode(65 + rem) + letter;
        n = Math.floor((n - 1) / 26);
      }
      return letter;
    };

    const catCol = colLetterByKey('category');
    const roleCol = colLetterByKey('role');
    const marqueeCol = colLetterByKey('is_marquee');
    const catFormula = `"${categories.join(',')}"`;
    const roleFormula = '"BATSMAN,BOWLER,ALL_ROUNDER,WICKET_KEEPER"';
    const marqueeFormula = '"YES,NO"';
    for (let r = 2; r <= 200; r++) {
      if (catCol) {
        ws.getCell(`${catCol}${r}`).dataValidation = {
          type: 'list',
          allowBlank: false,
          formulae: [catFormula]
        };
      }
      if (roleCol) {
        ws.getCell(`${roleCol}${r}`).dataValidation = {
          type: 'list',
          allowBlank: false,
          formulae: [roleFormula]
        };
      }
      if (marqueeCol) {
        ws.getCell(`${marqueeCol}${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [marqueeFormula]
        };
      }
    }

    const instr = workbook.addWorksheet('Instructions');
    instr.columns = [
      { header: 'Field Group / Column', key: 'col', width: 28 },
      { header: 'Requirement', key: 'req', width: 16 },
      { header: 'Rules & Behavior (Blank Cells Never Convert To Zero)', key: 'fmt', width: 66 }
    ];
    instr.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    instr.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF126BFF' } };

    const guide = [
      ['player_name', 'REQUIRED', 'Full player name (duplicate names in same tournament are skipped safely).'],
      ['category', 'REQUIRED', `Allowed values: ${categories.join(', ')} (case-insensitive).`],
      ['role', 'REQUIRED', 'Allowed values: BATSMAN, BOWLER, ALL_ROUNDER, WICKET_KEEPER (case-insensitive).'],
      ['base_price', 'REQUIRED', 'Non-negative integer base price in INR (e.g., 1000).'],
      ['is_marquee', 'OPTIONAL', 'YES or NO (or blank). YES classifies player as MARQUEE (excluded from regular auction pool, eligible for Mystery Marquee Draft). NO or blank classifies player as REGULAR.'],
      ['marquee_card_no', 'OPTIONAL', 'Optional positive card assignment reference (e.g., 01) for Marquee players ONLY. Must be unique per category; cannot be set when is_marquee is NO or blank.'],
      ['photo_url, age, city, batting_style, bowling_style, date_of_birth, previous_team, notes', 'OPTIONAL', 'Leave blank if unavailable. Empty cells are ignored without errors.'],
      ['Batting Stats (matches..sixes)', 'OPTIONAL', 'Leave blank when unavailable! AuctionOS NEVER converts blank cells to 0 and hides unavailable stats on showcase.'],
      ['Bowling Stats (wickets..five_wicket_hauls)', 'OPTIONAL', 'Leave blank when unavailable. Numeric fields validate only when non-blank.'],
      ['Fielding & Custom Statements', 'OPTIONAL', 'catches, stumpings, dismissals, achievements, player_intro, strengths, experience, captaincy_experience, auctioneer_notes.'],
      ['Minimal 4-Column Upload Supported', 'INFO', 'A spreadsheet containing ONLY player_name, category, role, base_price imports 100% cleanly! Unknown extra columns are flagged in the import preview.']
    ];
    guide.forEach(([col, req, fmt]) => instr.addRow({ col, req, fmt }));

    return workbook;
  }
}
