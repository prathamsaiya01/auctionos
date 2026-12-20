-- Configurable minimum base price per tournament / auction for automated On Hold & Maximum Bid calculation
ALTER TABLE "TournamentSettings"
  ADD COLUMN IF NOT EXISTS "minBasePrice" BIGINT;

ALTER TABLE "AuctionRule"
  ADD COLUMN IF NOT EXISTS "minBasePrice" BIGINT;

-- Enforce at database level that a player can never be counted twice in active (non-reversed) purchases
CREATE UNIQUE INDEX IF NOT EXISTS "Purchase_active_player_unique"
  ON "Purchase"("playerId")
  WHERE "isReversed" = false;
