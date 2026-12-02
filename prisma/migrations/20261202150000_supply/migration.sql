
-- AlterEnum
ALTER TYPE "ShiftStatus" ADD VALUE 'SUPPLIED';

-- CreateTable
CREATE TABLE "SupplyAgency" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "rank" INTEGER NOT NULL DEFAULT 100,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplyAgency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplyRequest" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "supplyAgencyId" TEXT NOT NULL,
    "linkId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "workerName" TEXT,
    "workerContact" TEXT,
    "checksConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "minutesWorked" INTEGER,
    "sentById" TEXT,
    "respondedAt" TIMESTAMP(3),
    "bookedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplyAgency_agencyId_active_idx" ON "SupplyAgency"("agencyId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyRequest_linkId_key" ON "SupplyRequest"("linkId");

-- CreateIndex
CREATE INDEX "SupplyRequest_agencyId_status_idx" ON "SupplyRequest"("agencyId", "status");

-- CreateIndex
CREATE INDEX "SupplyRequest_shiftId_idx" ON "SupplyRequest"("shiftId");

-- AddForeignKey
ALTER TABLE "SupplyAgency" ADD CONSTRAINT "SupplyAgency_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_supplyAgencyId_fkey" FOREIGN KEY ("supplyAgencyId") REFERENCES "SupplyAgency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

