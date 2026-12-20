-- Add SCHEDULED and REGISTRATION_OPEN to AuctionStatus safely
ALTER TYPE "AuctionStatus" ADD VALUE IF NOT EXISTS 'SCHEDULED';
ALTER TYPE "AuctionStatus" ADD VALUE IF NOT EXISTS 'REGISTRATION_OPEN';

-- Add Multi-Tournament Hierarchy & Scheduling metadata on Tournament
ALTER TABLE "Tournament"
  ADD COLUMN IF NOT EXISTS "parentTournamentId" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "isEventSeries" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Tournament_parentTournamentId_fkey'
  ) THEN
    ALTER TABLE "Tournament"
      ADD CONSTRAINT "Tournament_parentTournamentId_fkey"
      FOREIGN KEY ("parentTournamentId") REFERENCES "Tournament"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Tournament_parentTournamentId_idx" ON "Tournament"("parentTournamentId");

-- Add Scoped Unique Player Numbering & Soft Deactivation on Player (non-destructive backfill)
ALTER TABLE "Player"
  ADD COLUMN IF NOT EXISTS "playerNumber" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "updatedById" TEXT;

-- Safely assign sequential playerNumber (1..N per tournament) only where unset (playerNumber <= 0)
WITH numbered AS (
  SELECT
    p.id,
    ROW_NUMBER() OVER (PARTITION BY p."tournamentId" ORDER BY p."createdAt" ASC, p.id ASC) AS seq
  FROM "Player" p
)
UPDATE "Player" p
SET "playerNumber" = numbered.seq
FROM numbered
WHERE p.id = numbered.id AND p."playerNumber" <= 0;

CREATE UNIQUE INDEX IF NOT EXISTS "Player_tournamentId_playerNumber_key" ON "Player"("tournamentId", "playerNumber");
CREATE INDEX IF NOT EXISTS "Player_tournamentId_isActive_idx" ON "Player"("tournamentId", "isActive");
