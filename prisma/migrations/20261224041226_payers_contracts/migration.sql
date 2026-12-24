-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "payerId" TEXT,
ADD COLUMN     "reference" TEXT;

-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "feePence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tier" TEXT;

-- CreateTable
CREATE TABLE "Payer" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" TEXT NOT NULL,
    "contactName" VARCHAR(120),
    "email" VARCHAR(200),
    "phone" VARCHAR(40),
    "address" VARCHAR(400),
    "sendBy" TEXT NOT NULL DEFAULT 'EMAIL',
    "paymentMethod" TEXT NOT NULL DEFAULT 'BACS',
    "reference" VARCHAR(80),
    "paymentDays" INTEGER NOT NULL DEFAULT 30,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateCard" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "weekdayPence" INTEGER NOT NULL,
    "weekendPence" INTEGER,
    "bankHolidayPence" INTEGER,
    "minMinutes" INTEGER NOT NULL DEFAULT 0,
    "roundTo" INTEGER NOT NULL DEFAULT 1,
    "visitFeePence" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "payerId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "rateCardId" TEXT NOT NULL,
    "service" VARCHAR(80) NOT NULL,
    "reference" VARCHAR(80),
    "cycle" TEXT NOT NULL DEFAULT 'MONTHLY',
    "weeklyHours" DECIMAL(6,2),
    "priority" INTEGER NOT NULL DEFAULT 1,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payer_agencyId_active_idx" ON "Payer"("agencyId", "active");

-- CreateIndex
CREATE INDEX "RateCard_agencyId_idx" ON "RateCard"("agencyId");

-- CreateIndex
CREATE INDEX "Contract_agencyId_packageId_idx" ON "Contract"("agencyId", "packageId");

-- CreateIndex
CREATE INDEX "Contract_payerId_idx" ON "Contract"("payerId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "Payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payer" ADD CONSTRAINT "Payer_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateCard" ADD CONSTRAINT "RateCard_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "Payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_rateCardId_fkey" FOREIGN KEY ("rateCardId") REFERENCES "RateCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
