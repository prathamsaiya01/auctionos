-- Additive, non-destructive migration: align AuctionRule default increment with ₹2,000
-- without altering custom FIXED or custom PRICE_TIER configurations, purses, or purchases.
ALTER TABLE "AuctionRule"
  ALTER COLUMN "fixedIncrement" SET DEFAULT 2000;

UPDATE "AuctionRule"
SET "fixedIncrement" = 2000
WHERE "incrementType" = 'PRICE_TIER'
  AND "fixedIncrement" = 500
  AND "tiersJson" IS NULL;
