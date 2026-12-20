-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TournamentStatus" ADD VALUE 'UPCOMING';
ALTER TYPE "TournamentStatus" ADD VALUE 'LIVE';
ALTER TYPE "TournamentStatus" ADD VALUE 'PAUSED';

-- AlterTable
ALTER TABLE "ExcelImport" ADD COLUMN     "duplicateRows" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "importType" TEXT NOT NULL DEFAULT 'PLAYER',
ADD COLUMN     "importedById" TEXT;

-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "customFieldsJson" JSONB,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "previousTeam" TEXT;

-- AlterTable
ALTER TABLE "PlayerStatistics" ADD COLUMN     "achievements" TEXT,
ADD COLUMN     "auctioneerNotes" TEXT,
ADD COLUMN     "bestBowling" TEXT,
ADD COLUMN     "captaincyExperience" TEXT,
ADD COLUMN     "centuries" INTEGER,
ADD COLUMN     "dismissals" INTEGER,
ADD COLUMN     "experience" TEXT,
ADD COLUMN     "fieldingAchievements" TEXT,
ADD COLUMN     "fifties" INTEGER,
ADD COLUMN     "fiveWicketHauls" INTEGER,
ADD COLUMN     "fours" INTEGER,
ADD COLUMN     "innings" INTEGER,
ADD COLUMN     "overs" DECIMAL(6,1),
ADD COLUMN     "playerIntro" TEXT,
ADD COLUMN     "runsConceded" INTEGER,
ADD COLUMN     "sixes" INTEGER,
ADD COLUMN     "strengths" TEXT,
ADD COLUMN     "stumpings" INTEGER,
ADD COLUMN     "wicketkeepingExperience" TEXT,
ALTER COLUMN "matches" DROP NOT NULL,
ALTER COLUMN "matches" DROP DEFAULT,
ALTER COLUMN "runs" DROP NOT NULL,
ALTER COLUMN "runs" DROP DEFAULT,
ALTER COLUMN "battingAverage" DROP NOT NULL,
ALTER COLUMN "battingAverage" DROP DEFAULT,
ALTER COLUMN "strikeRate" DROP NOT NULL,
ALTER COLUMN "strikeRate" DROP DEFAULT,
ALTER COLUMN "highestScore" DROP NOT NULL,
ALTER COLUMN "highestScore" DROP DEFAULT,
ALTER COLUMN "wickets" DROP NOT NULL,
ALTER COLUMN "wickets" DROP DEFAULT,
ALTER COLUMN "bowlingAverage" DROP NOT NULL,
ALTER COLUMN "bowlingAverage" DROP DEFAULT,
ALTER COLUMN "economy" DROP NOT NULL,
ALTER COLUMN "economy" DROP DEFAULT,
ALTER COLUMN "catches" DROP NOT NULL,
ALTER COLUMN "catches" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PurseLedger" ADD COLUMN     "actorId" TEXT,
ADD COLUMN     "reason" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "description" TEXT,
ADD COLUMN     "maxSquadSize" INTEGER,
ADD COLUMN     "minSquadSize" INTEGER;

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "isTemplate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "organizerName" TEXT,
ADD COLUMN     "templateName" TEXT,
ADD COLUMN     "themeJson" JSONB;

-- AlterTable
ALTER TABLE "TournamentSettings" ADD COLUMN     "allowUnsoldRound" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "basePriceRulesJson" JSONB,
ADD COLUMN     "bidIncrementRulesJson" JSONB,
ADD COLUMN     "categoriesConfigJson" JSONB,
ADD COLUMN     "playerOrderMode" TEXT NOT NULL DEFAULT 'CATEGORY_SEQUENCE',
ADD COLUMN     "purseMode" TEXT NOT NULL DEFAULT 'UNIVERSAL',
ADD COLUMN     "showcaseConfigJson" JSONB;

-- CreateTable
CREATE TABLE "TournamentMember" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'OPERATOR',
    "permissionsJson" JSONB,
    "invitedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TournamentMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentCustomField" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldType" TEXT NOT NULL DEFAULT 'SHORT_TEXT',
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "applicableCategory" TEXT,
    "applicableRole" TEXT,
    "showInShowcase" BOOLEAN NOT NULL DEFAULT true,
    "showInLiveAuction" BOOLEAN NOT NULL DEFAULT false,
    "importFromExcel" BOOLEAN NOT NULL DEFAULT true,
    "optionsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TournamentCustomField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentAuditLog" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TournamentMember_userId_idx" ON "TournamentMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentMember_tournamentId_userId_key" ON "TournamentMember"("tournamentId", "userId");

-- CreateIndex
CREATE INDEX "TournamentCustomField_tournamentId_displayOrder_idx" ON "TournamentCustomField"("tournamentId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentCustomField_tournamentId_fieldKey_key" ON "TournamentCustomField"("tournamentId", "fieldKey");

-- CreateIndex
CREATE INDEX "TournamentAuditLog_tournamentId_createdAt_idx" ON "TournamentAuditLog"("tournamentId", "createdAt");

-- CreateIndex
CREATE INDEX "Tournament_createdById_idx" ON "Tournament"("createdById");

-- AddForeignKey
ALTER TABLE "TournamentMember" ADD CONSTRAINT "TournamentMember_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMember" ADD CONSTRAINT "TournamentMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMember" ADD CONSTRAINT "TournamentMember_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentCustomField" ADD CONSTRAINT "TournamentCustomField_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentAuditLog" ADD CONSTRAINT "TournamentAuditLog_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentAuditLog" ADD CONSTRAINT "TournamentAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
