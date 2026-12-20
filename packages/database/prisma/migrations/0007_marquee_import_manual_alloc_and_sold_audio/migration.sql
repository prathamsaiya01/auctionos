-- Migration: Marquee classification on Player, Manual Allocation metadata on MarqueeDraftCard/MarqueeAllocation, and Sequential SOLD Audio cursor on Auction

ALTER TABLE "Player"
  ADD COLUMN IF NOT EXISTS "isMarquee" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "marqueeCardNo" INTEGER;

CREATE INDEX IF NOT EXISTS "Player_tournamentId_isMarquee_idx"
  ON "Player"("tournamentId", "isMarquee");

ALTER TABLE "Auction"
  ADD COLUMN IF NOT EXISTS "soldAudioCursorSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "soldAudioDurationSeconds" DOUBLE PRECISION NOT NULL DEFAULT 157,
  ADD COLUMN IF NOT EXISTS "soldAudioPlayCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "MarqueeDraftCard"
  ADD COLUMN IF NOT EXISTS "allocationMethod" TEXT NOT NULL DEFAULT 'OWNER',
  ADD COLUMN IF NOT EXISTS "allocatedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "allocationReason" TEXT;

ALTER TABLE "MarqueeAllocation"
  ADD COLUMN IF NOT EXISTS "allocationMethod" TEXT NOT NULL DEFAULT 'OWNER',
  ADD COLUMN IF NOT EXISTS "allocatedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "allocationReason" TEXT;
