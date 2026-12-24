-- CreateTable
CREATE TABLE "RoundEntry" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "detail" VARCHAR(2000),
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "objectKind" TEXT,
    "objectId" TEXT,
    "objectLabel" VARCHAR(120),
    "chatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoundEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoundEntry_userId_createdAt_idx" ON "RoundEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RoundEntry_agencyId_createdAt_idx" ON "RoundEntry"("agencyId", "createdAt");

-- AddForeignKey
ALTER TABLE "RoundEntry" ADD CONSTRAINT "RoundEntry_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoundEntry" ADD CONSTRAINT "RoundEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
