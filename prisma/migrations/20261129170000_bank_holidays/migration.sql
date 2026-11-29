-- AlterTable
ALTER TABLE "Agency" ADD COLUMN     "bankHolidayDivision" TEXT NOT NULL DEFAULT 'england-and-wales';

-- CreateTable
CREATE TABLE "BankHoliday" (
    "division" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankHoliday_pkey" PRIMARY KEY ("division","date")
);

