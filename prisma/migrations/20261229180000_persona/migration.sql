-- AlterTable
ALTER TABLE "Agency" ADD COLUMN     "suggestTuning" JSONB;

-- AlterTable
ALTER TABLE "AssistAction" ADD COLUMN     "undoId" TEXT;

-- CreateTable
CREATE TABLE "TeamNote" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "packageId" TEXT,
    "text" VARCHAR(240) NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChangeUndo" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" VARCHAR(1000) NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "requestId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "ChangeUndo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerReport" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "question" VARCHAR(1000) NOT NULL,
    "answer" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnswerReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamNote_agencyId_createdAt_idx" ON "TeamNote"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "ChangeUndo_agencyId_createdAt_idx" ON "ChangeUndo"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "AnswerReport_agencyId_createdAt_idx" ON "AnswerReport"("agencyId", "createdAt");

-- AddForeignKey
ALTER TABLE "TeamNote" ADD CONSTRAINT "TeamNote_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamNote" ADD CONSTRAINT "TeamNote_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeUndo" ADD CONSTRAINT "ChangeUndo_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerReport" ADD CONSTRAINT "AnswerReport_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

