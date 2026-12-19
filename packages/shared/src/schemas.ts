import { z } from 'zod';
import {
  UserRole,
  TournamentStatus,
  AuctionMode,
  AuctionStatus,
  CricketRole,
  BattingStyle,
  BowlingStyle,
  BidSource
} from './enums';

export const registerSchema = z.object({
  fullName: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().regex(/^\+?[1-9]\d{7,14}$/, 'Invalid phone number in E.164 format').optional().or(z.literal('')),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.nativeEnum(UserRole).default(UserRole.TOURNAMENT_ADMIN)
});

export const loginSchema = z.object({
  email: z.string().min(2, 'Username or email is required'),
  password: z.string().min(1, 'Password is required')
});

export const createOrganizationSchema = z.object({
  name: z.string().min(2, 'Organization name required'),
  slug: z.string().min(2).optional(),
  logoUrl: z.string().url().optional().or(z.literal('')),
  primaryColor: z.string().optional()
});

export const createTournamentSchema = z.object({
  organizationId: z.string().uuid(),
  parentTournamentId: z.string().uuid().optional().nullable(),
  categoryLabel: z.string().optional().nullable(),
  isEventSeries: z.boolean().optional(),
  scheduledAt: z.string().optional().nullable(),
  categoryAuctions: z
    .array(
      z.object({
        label: z.string().min(2),
        scheduledAt: z.string().optional().nullable(),
        initialPurse: z.number().positive().optional(),
        minSquadSize: z.number().int().min(1).optional(),
        maxSquadSize: z.number().int().min(1).optional(),
        minBasePrice: z.number().int().nonnegative().optional()
      })
    )
    .optional(),
  name: z.string().min(3, 'Tournament name must be at least 3 characters'),
  description: z.string().optional(),
  organizerName: z.string().optional(),
  logoUrl: z.string().url().optional().or(z.literal('')),
  bannerUrl: z.string().url().optional().or(z.literal('')),
  sport: z.string().default('Cricket'),
  season: z.string().default('2027'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  location: z.string().optional(),
  currency: z.string().default('INR'),
  isPublic: z.boolean().default(true),
  isTemplate: z.boolean().optional(),
  templateName: z.string().optional(),
  themeJson: z.any().optional(),
  initialPurse: z.number().positive().default(50000),
  purseMode: z.enum(['UNIVERSAL', 'INDIVIDUAL', 'IMPORTED']).default('UNIVERSAL'),
  minSquadSize: z.number().int().min(1).default(11),
  maxSquadSize: z.number().int().min(1).default(15),
  minBasePrice: z.number().int().nonnegative().optional(),
  categoriesConfig: z.array(z.any()).optional(),
  bidIncrementRules: z.any().optional(),
  basePriceRules: z.any().optional(),
  playerOrderMode: z.string().optional(),
  allowUnsoldRound: z.boolean().optional(),
  showcaseConfig: z.any().optional(),
  auctionFormat: z.nativeEnum(AuctionMode).optional(),
  countdownSeconds: z.number().int().min(5).max(120).optional(),
  bidExtensionSeconds: z.number().int().min(0).max(30).optional(),
  extensionThresholdSeconds: z.number().int().min(1).max(20).optional()
});

const mediaAssetUrlSchema = z.string().refine(
  (value) => {
    const trimmed = value.trim();
    if (!trimmed) return true;
    if (trimmed.startsWith('/images/')) return !trimmed.includes('..');
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Enter a valid http(s) URL or /images/ asset path' }
);

export const createTeamSchema = z.object({
  tournamentId: z.string().uuid(),
  name: z.string().min(2, 'Team name required'),
  abbreviation: z.string().min(2).max(5, '2 to 5 characters for abbreviation'),
  ownerName: z.string().trim().max(120).optional().nullable(),
  logoUrl: mediaAssetUrlSchema.optional().or(z.literal('')),
  bannerUrl: mediaAssetUrlSchema.optional().or(z.literal('')),
  description: z.string().optional(),
  color: z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i, 'Invalid hex color').default('#2563EB'),
  initialPurse: z.number().positive().optional(),
  minSquadSize: z.number().int().min(1).optional(),
  maxSquadSize: z.number().int().min(1).optional()
});

export const updateTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name must be at least 2 characters').optional(),
  abbreviation: z.string().trim().min(2).max(5, '2 to 5 characters for abbreviation').optional(),
  ownerName: z.string().trim().max(120).optional().nullable(),
  color: z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i, 'Invalid hex color').optional(),
  logoUrl: mediaAssetUrlSchema.optional().or(z.literal('')).nullable(),
  bannerUrl: mediaAssetUrlSchema.optional().or(z.literal('')).nullable(),
  description: z.string().optional().nullable()
});

export const updateTeamOwnerSchema = z.object({
  ownerName: z
    .string()
    .trim()
    .min(1, 'New owner name is required')
    .max(120, 'Owner name must be 120 characters or fewer')
});

export const retainPlayerSchema = z.object({
  playerId: z.string().uuid('Valid playerId is required'),
  retentionPrice: z.number().int('Retention price must be a whole number').min(0, 'Retention price cannot be negative'),
  notes: z.string().trim().max(500).optional().nullable()
});

export const updateRetainedPlayerSchema = z.object({
  retentionPrice: z.number().int('Retention price must be a whole number').min(0, 'Retention price cannot be negative'),
  notes: z.string().trim().max(500).optional().nullable()
});

export const inviteTeamOwnerSchema = z.object({
  teamId: z.string().uuid(),
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  role: z.enum(['PRIMARY_OWNER', 'CO_OWNER', 'MANAGER']).default('PRIMARY_OWNER')
});

export const createPlayerSchema = z.object({
  tournamentId: z.string().uuid(),
  playerNumber: z.number().int().min(1).max(999999).optional(),
  fullName: z.string().min(2),
  displayName: z.string().optional(),
  dateOfBirth: z.string().optional(),
  age: z.number().int().min(10).max(80).optional(),
  mobileNumber: z.string().optional(),
  whatsappNumber: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  city: z.string().optional(),
  state: z.string().optional(),
  photoUrl: z.string().url().optional().or(z.literal('')),
  role: z.nativeEnum(CricketRole).default(CricketRole.ALL_ROUNDER),
  battingStyle: z.nativeEnum(BattingStyle).optional(),
  bowlingStyle: z.nativeEnum(BowlingStyle).optional(),
  playerCategory: z.string().default('Regular'),
  previousTeam: z.string().optional(),
  notes: z.string().optional(),
  auctionTags: z.string().optional(),
  internalAdminNotes: z.string().optional(),
  profileStatus: z.enum(['NOT_STARTED', 'INCOMPLETE', 'READY_FOR_AUCTION']).optional(),
  customFieldsJson: z.record(z.any()).optional(),
  stats: z.record(z.any()).optional(),
  basePrice: z.number().int().nonnegative().default(1000),
  isMarquee: z.boolean().optional().default(false),
  marqueeCardNo: z.number().int().positive().nullable().optional()
});

export const updatePlayerSchema = z.object({
  playerNumber: z.number().int().min(1).max(999999).optional(),
  fullName: z.string().min(2).optional(),
  displayName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  age: z.number().int().min(5).max(90).optional().nullable(),
  mobileNumber: z.string().optional().nullable(),
  whatsappNumber: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  photoUrl: z.string().url().optional().or(z.literal('')).nullable(),
  role: z.nativeEnum(CricketRole).optional(),
  battingStyle: z.nativeEnum(BattingStyle).optional().nullable(),
  bowlingStyle: z.nativeEnum(BowlingStyle).optional().nullable(),
  playerCategory: z.string().optional(),
  previousTeam: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  auctionTags: z.string().optional().nullable(),
  internalAdminNotes: z.string().optional().nullable(),
  profileStatus: z.enum(['NOT_STARTED', 'INCOMPLETE', 'READY_FOR_AUCTION']).optional(),
  customFieldsJson: z.record(z.any()).optional().nullable(),
  stats: z.record(z.any()).optional().nullable(),
  basePrice: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
  isMarquee: z.boolean().optional(),
  marqueeCardNo: z.number().int().positive().nullable().optional()
});

export const placeBidSchema = z.object({
  auctionId: z.string().uuid(),
  lotId: z.string().uuid(),
  teamId: z.string().uuid(),
  bidAmount: z.number().int().positive(),
  bidSource: z.nativeEnum(BidSource).default(BidSource.ONLINE_OWNER),
  idempotencyKey: z.string().optional()
});

export const createAuctionSchema = z.object({
  tournamentId: z.string().uuid(),
  name: z.string().min(3),
  mode: z.nativeEnum(AuctionMode).default(AuctionMode.HYBRID),
  countdownSeconds: z.number().int().min(5).max(120).default(30),
  bidExtensionSeconds: z.number().int().min(0).max(30).default(10),
  extensionThresholdSeconds: z.number().int().min(1).max(20).default(5),
  currency: z.string().default('INR')
});
