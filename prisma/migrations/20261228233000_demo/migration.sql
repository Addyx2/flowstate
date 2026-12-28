-- AlterTable
ALTER TABLE "Agency" ADD COLUMN     "demoForId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Agency_demoForId_key" ON "Agency"("demoForId");

-- AddForeignKey
ALTER TABLE "Agency" ADD CONSTRAINT "Agency_demoForId_fkey" FOREIGN KEY ("demoForId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

