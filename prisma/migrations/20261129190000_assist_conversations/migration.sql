-- AlterTable
ALTER TABLE "AssistAction" ADD COLUMN     "conversationId" TEXT;

-- CreateTable
CREATE TABLE "AssistConversation" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "turns" JSONB NOT NULL DEFAULT '[]',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistConversation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistConversation_userId_updatedAt_idx" ON "AssistConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AssistAction_conversationId_idx" ON "AssistAction"("conversationId");

-- AddForeignKey
ALTER TABLE "AssistConversation" ADD CONSTRAINT "AssistConversation_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistConversation" ADD CONSTRAINT "AssistConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

