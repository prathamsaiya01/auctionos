-- AlterTable
ALTER TABLE "TournamentSettings" ADD COLUMN     "isChatEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "slowModeSeconds" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TournamentChatMessage" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "auctionId" TEXT,
    "senderType" TEXT NOT NULL DEFAULT 'USER_MESSAGE',
    "senderRole" TEXT NOT NULL DEFAULT 'AUDIENCE',
    "senderUserId" TEXT,
    "guestSessionId" TEXT,
    "senderName" TEXT NOT NULL,
    "senderSubLabel" TEXT,
    "message" TEXT NOT NULL,
    "eventType" TEXT,
    "eventKey" TEXT,
    "metadataJson" JSONB,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentChatMute" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "targetUserId" TEXT,
    "targetGuestSessionId" TEXT,
    "targetDisplayName" TEXT NOT NULL,
    "mutedById" TEXT,
    "reason" TEXT,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TournamentChatMute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TournamentChatMessage_tournamentId_createdAt_idx" ON "TournamentChatMessage"("tournamentId", "createdAt");

-- CreateIndex
CREATE INDEX "TournamentChatMessage_tournamentId_isDeleted_createdAt_idx" ON "TournamentChatMessage"("tournamentId", "isDeleted", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentChatMessage_tournamentId_eventKey_key" ON "TournamentChatMessage"("tournamentId", "eventKey");

-- CreateIndex
CREATE INDEX "TournamentChatMute_tournamentId_isActive_idx" ON "TournamentChatMute"("tournamentId", "isActive");

-- CreateIndex
CREATE INDEX "TournamentChatMute_tournamentId_targetGuestSessionId_idx" ON "TournamentChatMute"("tournamentId", "targetGuestSessionId");

-- CreateIndex
CREATE INDEX "TournamentChatMute_tournamentId_targetUserId_idx" ON "TournamentChatMute"("tournamentId", "targetUserId");

-- AddForeignKey
ALTER TABLE "TournamentChatMessage" ADD CONSTRAINT "TournamentChatMessage_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentChatMute" ADD CONSTRAINT "TournamentChatMute_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

