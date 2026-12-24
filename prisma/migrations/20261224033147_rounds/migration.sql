-- AlterTable
ALTER TABLE "Routine" ADD COLUMN     "objectId" TEXT,
ADD COLUMN     "objectKind" TEXT,
ADD COLUMN     "objectLabel" TEXT;

-- CreateTable
CREATE TABLE "RoundTask" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "dueOn" DATE,
    "objectKind" TEXT,
    "objectId" TEXT,
    "objectLabel" VARCHAR(120),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoundTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoundTask_userId_doneAt_idx" ON "RoundTask"("userId", "doneAt");

-- AddForeignKey
ALTER TABLE "RoundTask" ADD CONSTRAINT "RoundTask_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoundTask" ADD CONSTRAINT "RoundTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
