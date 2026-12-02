
-- AlterTable
ALTER TABLE "SupplyAgency" ADD COLUMN     "ratePence" INTEGER;

-- CreateTable
CREATE TABLE "SupplierInvoice" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "supplyAgencyId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "minutes" INTEGER NOT NULL,
    "amountPence" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "SupplierInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierInvoice_agencyId_status_idx" ON "SupplierInvoice"("agencyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_supplyAgencyId_reference_key" ON "SupplierInvoice"("supplyAgencyId", "reference");

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_supplyAgencyId_fkey" FOREIGN KEY ("supplyAgencyId") REFERENCES "SupplyAgency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

