-- CreateEnum
CREATE TYPE "CaseKind" AS ENUM ('SUPERVISION', 'SPOT_CHECK', 'CONCERN', 'COMPLAINT', 'ABSENCE', 'DISCIPLINARY', 'GRIEVANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "CarerCase" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "kind" "CaseKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "detail" VARCHAR(2000),
    "status" "CaseStatus" NOT NULL DEFAULT 'OPEN',
    "dueOn" DATE,
    "outcome" VARCHAR(500),
    "openedById" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "CarerCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarerComment" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarerComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CarerCase_agencyId_carerId_idx" ON "CarerCase"("agencyId", "carerId");

-- CreateIndex
CREATE INDEX "CarerComment_carerId_createdAt_idx" ON "CarerComment"("carerId", "createdAt");

-- AddForeignKey
ALTER TABLE "CarerCase" ADD CONSTRAINT "CarerCase_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarerCase" ADD CONSTRAINT "CarerCase_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarerCase" ADD CONSTRAINT "CarerCase_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarerComment" ADD CONSTRAINT "CarerComment_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarerComment" ADD CONSTRAINT "CarerComment_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarerComment" ADD CONSTRAINT "CarerComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
