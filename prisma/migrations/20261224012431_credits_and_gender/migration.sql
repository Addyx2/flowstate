-- AlterTable
ALTER TABLE "Carer" ADD COLUMN     "gender" TEXT;

-- AlterTable
ALTER TABLE "Package" ADD COLUMN     "preferredCarerGender" TEXT;

-- AlterTable
ALTER TABLE "PackageMember" ADD COLUMN     "preferredCarerGender" TEXT;

-- CreateTable
CREATE TABLE "CreditUse" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "outcome" TEXT NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CreditUse_agencyId_createdAt_idx" ON "CreditUse"("agencyId", "createdAt");

-- AddForeignKey
ALTER TABLE "CreditUse" ADD CONSTRAINT "CreditUse_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
