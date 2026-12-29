-- CreateTable
CREATE TABLE "Decision" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "via" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "rank" INTEGER,
    "clearCount" INTEGER NOT NULL,
    "reason" TEXT,
    "endedHow" TEXT,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionOption" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "rank" INTEGER,
    "score" INTEGER NOT NULL,
    "rapport" TEXT NOT NULL,
    "reasons" TEXT[],
    "blockers" TEXT[],

    CONSTRAINT "DecisionOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Decision_agencyId_createdAt_idx" ON "Decision"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "Decision_shiftId_idx" ON "Decision"("shiftId");

-- CreateIndex
CREATE INDEX "Decision_carerId_idx" ON "Decision"("carerId");

-- CreateIndex
CREATE INDEX "Decision_packageId_idx" ON "Decision"("packageId");

-- CreateIndex
CREATE INDEX "DecisionOption_decisionId_idx" ON "DecisionOption"("decisionId");

-- CreateIndex
CREATE INDEX "DecisionOption_carerId_idx" ON "DecisionOption"("carerId");

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionOption" ADD CONSTRAINT "DecisionOption_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "Decision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionOption" ADD CONSTRAINT "DecisionOption_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

