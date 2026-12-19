-- Mystery Marquee Player Draft System Migration
DO $$ BEGIN
  CREATE TYPE "MarqueeDraftStatus" AS ENUM (
    'NOT_CONFIGURED',
    'CONFIGURATION_IN_PROGRESS',
    'CONFIGURATION_LOCKED',
    'ORDER_DRAWN',
    'SELECTION_IN_PROGRESS',
    'READY_FOR_REVEAL',
    'REVEAL_IN_PROGRESS',
    'REVEALED',
    'COMPLETED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MarqueeCardStatus" AS ENUM (
    'AVAILABLE',
    'SELECTED',
    'REVEALED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Player"
  ADD COLUMN IF NOT EXISTS "allocationStatus" TEXT NOT NULL DEFAULT 'AVAILABLE';

ALTER TABLE "Purchase"
  ALTER COLUMN "lotId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "acquisitionType" TEXT NOT NULL DEFAULT 'AUCTION';

CREATE TABLE IF NOT EXISTS "MarqueeDraft" (
  "id" TEXT NOT NULL,
  "tournamentId" TEXT NOT NULL,
  "categoryKey" TEXT NOT NULL,
  "categoryLabel" TEXT NOT NULL,
  "status" "MarqueeDraftStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
  "version" INTEGER NOT NULL DEFAULT 1,
  "cardBackImageUrl" TEXT,
  "cardFrontImageUrl" TEXT,
  "ceremonyBgImageUrl" TEXT,
  "allocationFee" BIGINT NOT NULL DEFAULT 0,
  "isPublicVisible" BOOLEAN NOT NULL DEFAULT false,
  "participatingTeamIds" JSONB,
  "participatingTeamCount" INTEGER NOT NULL DEFAULT 0,
  "currentTurnPosition" INTEGER,
  "currentTurnTeamId" TEXT,
  "configLockedAt" TIMESTAMP(3),
  "configLockedById" TEXT,
  "orderDrawnAt" TIMESTAMP(3),
  "orderDrawnById" TEXT,
  "selectionStartedAt" TIMESTAMP(3),
  "revealStartedAt" TIMESTAMP(3),
  "revealedAt" TIMESTAMP(3),
  "revealedById" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarqueeDraft_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MarqueeDraftCard" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "cardNumber" INTEGER NOT NULL,
  "playerId" TEXT,
  "status" "MarqueeCardStatus" NOT NULL DEFAULT 'AVAILABLE',
  "selectedByTeamId" TEXT,
  "selectedByUserId" TEXT,
  "selectionPosition" INTEGER,
  "selectedAt" TIMESTAMP(3),
  "revealedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarqueeDraftCard_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MarqueeSelectionOrder" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "hasSelected" BOOLEAN NOT NULL DEFAULT false,
  "isSkipped" BOOLEAN NOT NULL DEFAULT false,
  "selectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarqueeSelectionOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MarqueeAllocation" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "cardId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "selectionPosition" INTEGER,
  "allocationFee" BIGINT NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'MARQUEE_ALLOCATED',
  "purchaseId" TEXT,
  "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "correctedAt" TIMESTAMP(3),
  "correctedById" TEXT,
  "correctionReason" TEXT,
  CONSTRAINT "MarqueeAllocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MarqueeDraftAuditLog" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "details" JSONB,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarqueeDraftAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDraft_tournamentId_categoryKey_key" ON "MarqueeDraft"("tournamentId", "categoryKey");
CREATE INDEX IF NOT EXISTS "MarqueeDraft_tournamentId_idx" ON "MarqueeDraft"("tournamentId");
CREATE INDEX IF NOT EXISTS "MarqueeDraft_status_idx" ON "MarqueeDraft"("status");

CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDraftCard_draftId_cardNumber_key" ON "MarqueeDraftCard"("draftId", "cardNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDraftCard_draftId_playerId_key" ON "MarqueeDraftCard"("draftId", "playerId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeDraftCard_draftId_selectedByTeamId_key" ON "MarqueeDraftCard"("draftId", "selectedByTeamId");
CREATE INDEX IF NOT EXISTS "MarqueeDraftCard_draftId_status_idx" ON "MarqueeDraftCard"("draftId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeSelectionOrder_draftId_position_key" ON "MarqueeSelectionOrder"("draftId", "position");
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeSelectionOrder_draftId_teamId_key" ON "MarqueeSelectionOrder"("draftId", "teamId");
CREATE INDEX IF NOT EXISTS "MarqueeSelectionOrder_draftId_position_idx" ON "MarqueeSelectionOrder"("draftId", "position");

CREATE INDEX IF NOT EXISTS "MarqueeAllocation_cardId_idx" ON "MarqueeAllocation"("cardId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeAllocation_purchaseId_key" ON "MarqueeAllocation"("purchaseId");
CREATE INDEX IF NOT EXISTS "MarqueeAllocation_draftId_idx" ON "MarqueeAllocation"("draftId");
CREATE INDEX IF NOT EXISTS "MarqueeAllocation_teamId_idx" ON "MarqueeAllocation"("teamId");
CREATE INDEX IF NOT EXISTS "MarqueeAllocation_playerId_idx" ON "MarqueeAllocation"("playerId");

-- Enforce strict active marquee uniqueness at database level
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeAllocation_active_card_unique"
  ON "MarqueeAllocation"("cardId")
  WHERE "status" = 'MARQUEE_ALLOCATED';
CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeAllocation_active_player_unique"
  ON "MarqueeAllocation"("playerId")
  WHERE "status" = 'MARQUEE_ALLOCATED';

CREATE UNIQUE INDEX IF NOT EXISTS "MarqueeAllocation_active_draft_team_unique"
  ON "MarqueeAllocation"("draftId", "teamId")
  WHERE "status" = 'MARQUEE_ALLOCATED';

CREATE INDEX IF NOT EXISTS "MarqueeDraftAuditLog_draftId_createdAt_idx" ON "MarqueeDraftAuditLog"("draftId", "createdAt");
