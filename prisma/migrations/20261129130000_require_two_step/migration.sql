-- AlterTable
ALTER TABLE "Agency" ADD COLUMN     "requireTwoStep" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastTwoStepAt" TIMESTAMP(3);

