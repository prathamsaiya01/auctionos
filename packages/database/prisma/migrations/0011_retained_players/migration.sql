-- Additive migration: permanent RetainedPlayer assignments per franchise and category tournament.
CREATE TABLE IF NOT EXISTS "RetainedPlayer" (
  "id" TEXT NOT NULL,
  "tournamentId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "retentionPrice" BIGINT NOT NULL DEFAULT 0,
  "notes" TEXT,
  "retainedById" TEXT,
  "retainedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RetainedPlayer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RetainedPlayer_playerId_key"
  ON "RetainedPlayer"("playerId");

CREATE UNIQUE INDEX IF NOT EXISTS "RetainedPlayer_tournamentId_playerId_key"
  ON "RetainedPlayer"("tournamentId", "playerId");

CREATE INDEX IF NOT EXISTS "RetainedPlayer_tournamentId_idx"
  ON "RetainedPlayer"("tournamentId");

CREATE INDEX IF NOT EXISTS "RetainedPlayer_teamId_idx"
  ON "RetainedPlayer"("teamId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RetainedPlayer_tournamentId_fkey') THEN
    ALTER TABLE "RetainedPlayer"
      ADD CONSTRAINT "RetainedPlayer_tournamentId_fkey"
      FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RetainedPlayer_teamId_fkey') THEN
    ALTER TABLE "RetainedPlayer"
      ADD CONSTRAINT "RetainedPlayer_teamId_fkey"
      FOREIGN KEY ("teamId") REFERENCES "Team"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RetainedPlayer_playerId_fkey') THEN
    ALTER TABLE "RetainedPlayer"
      ADD CONSTRAINT "RetainedPlayer_playerId_fkey"
      FOREIGN KEY ("playerId") REFERENCES "Player"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
