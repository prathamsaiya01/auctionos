-- Migration: Pre-Auction Player Management profile fields & detailed statistics/notes

ALTER TABLE "Player"
  ADD COLUMN IF NOT EXISTS "profileStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS "auctionTags" TEXT,
  ADD COLUMN IF NOT EXISTS "internalAdminNotes" TEXT;

ALTER TABLE "PlayerStatistics"
  ADD COLUMN IF NOT EXISTS "tournamentExperience" TEXT,
  ADD COLUMN IF NOT EXISTS "awards" TEXT,
  ADD COLUMN IF NOT EXISTS "specialSkills" TEXT,
  ADD COLUMN IF NOT EXISTS "preferredBattingPosition" TEXT,
  ADD COLUMN IF NOT EXISTS "preferredBowlingType" TEXT,
  ADD COLUMN IF NOT EXISTS "additionalNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "statsSource" TEXT;
