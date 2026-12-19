-- Additive migration: store informational franchise ownerName (without creating User/TeamMembership)
-- and explicit logoStatus (PENDING vs UPLOADED).
ALTER TABLE "Team" ADD COLUMN IF NOT EXISTS "ownerName" TEXT;
ALTER TABLE "Team" ADD COLUMN IF NOT EXISTS "logoStatus" TEXT NOT NULL DEFAULT 'PENDING';

UPDATE "Team"
SET "logoStatus" = CASE
  WHEN "logoUrl" IS NOT NULL AND BTRIM("logoUrl") <> '' THEN 'UPLOADED'
  ELSE 'PENDING'
END;
