-- Package types and residents / patients (D59).
ALTER TYPE "PackageKind" ADD VALUE IF NOT EXISTS 'HOSPICE';
ALTER TYPE "PackageKind" ADD VALUE IF NOT EXISTS 'COMPANIONSHIP';
ALTER TYPE "PackageKind" ADD VALUE IF NOT EXISTS 'SUPPORTED_LIVING';
ALTER TYPE "PackageKind" ADD VALUE IF NOT EXISTS 'LIVE_IN';

CREATE TABLE IF NOT EXISTS "PackageMember" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "room" TEXT,
    "unit" TEXT,
    "language" TEXT,
    "startedOn" DATE,
    "endedOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PackageMember_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PackageMember_agencyId_idx" ON "PackageMember"("agencyId");
CREATE INDEX IF NOT EXISTS "PackageMember_packageId_idx" ON "PackageMember"("packageId");
DO $$ BEGIN
  ALTER TABLE "PackageMember" ADD CONSTRAINT "PackageMember_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "KeyPerson" ADD COLUMN IF NOT EXISTS "memberId" TEXT;
DO $$ BEGIN
  ALTER TABLE "KeyPerson" ADD CONSTRAINT "KeyPerson_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PackageMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
