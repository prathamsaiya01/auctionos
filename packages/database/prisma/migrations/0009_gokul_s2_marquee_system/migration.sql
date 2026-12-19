-- Gokul Cup S2 Marquee Player System Migration (Additive & Backward-Compatible)

-- 1. Variable per-player marquee pricing on Player & MarqueeDraftCard
ALTER TABLE "Player"
  ADD COLUMN IF NOT EXISTS "marqueePrice" BIGINT;

ALTER TABLE "MarqueeDraftCard"
  ADD COLUMN IF NOT EXISTS "marqueeFee" BIGINT;

-- 2. Configurable selection mode, required franchise count, and separated finalize metadata
ALTER TABLE "MarqueeDraft"
  ADD COLUMN IF NOT EXISTS "selectionMode" TEXT NOT NULL DEFAULT 'HIDDEN_CARDS',
  ADD COLUMN IF NOT EXISTS "requiredTotalFranchises" INTEGER,
  ADD COLUMN IF NOT EXISTS "finalizedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "finalizedById" TEXT;

-- 3. Direct allocation support on MarqueeAllocation (cardId nullable for direct allocations)
ALTER TABLE "MarqueeAllocation"
  ALTER COLUMN "cardId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "isDirectAllocation" BOOLEAN NOT NULL DEFAULT false;

-- 4. Direct allocation configuration table (supports pending franchise linkage before Team exists)
CREATE TABLE IF NOT EXISTS "MarqueeDirectAllocation" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "teamId" TEXT,
  "targetTeamName" TEXT,
  "playerId" TEXT NOT NULL,
  "allocationFee" BIGINT NOT NULL DEFAULT 0,
  "allocatedById" TEXT,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarqueeDirectAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarqueeDirectAllocation_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "MarqueeDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MarqueeDirectAllocation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "MarqueeDirectAllocation_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDirectAllocation_draftId_playerId_key"
  ON "MarqueeDirectAllocation"("draftId", "playerId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDirectAllocation_draftId_teamId_unique"
  ON "MarqueeDirectAllocation"("draftId", "teamId")
  WHERE "teamId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "MarqueeDirectAllocation_draftId_idx"
  ON "MarqueeDirectAllocation"("draftId");
CREATE INDEX IF NOT EXISTS "MarqueeDirectAllocation_teamId_idx"
  ON "MarqueeDirectAllocation"("teamId");

-- 5. Active purchase & marquee card uniqueness safety invariants
CREATE UNIQUE INDEX IF NOT EXISTS "Purchase_active_player_unique"
  ON "Purchase"("playerId")
  WHERE "isReversed" = false;
