-- AlterTable
ALTER TABLE "Auction" ADD COLUMN     "randomizedAt" TIMESTAMP(3),
ADD COLUMN     "sequenceLocked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TournamentSettings" ADD COLUMN     "isReactionsEnabled" BOOLEAN NOT NULL DEFAULT true;

