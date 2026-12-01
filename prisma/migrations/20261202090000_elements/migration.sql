-- CreateTable
CREATE TABLE "ElementInstall" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "installedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElementInstall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElementEvent" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "needsAttention" BOOLEAN NOT NULL DEFAULT false,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElementEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ElementInstall_installationId_idx" ON "ElementInstall"("installationId");

-- CreateIndex
CREATE UNIQUE INDEX "ElementInstall_agencyId_module_key" ON "ElementInstall"("agencyId", "module");

-- CreateIndex
CREATE UNIQUE INDEX "ElementEvent_eventId_key" ON "ElementEvent"("eventId");

-- CreateIndex
CREATE INDEX "ElementEvent_agencyId_needsAttention_resolvedAt_idx" ON "ElementEvent"("agencyId", "needsAttention", "resolvedAt");

-- AddForeignKey
ALTER TABLE "ElementInstall" ADD CONSTRAINT "ElementInstall_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElementEvent" ADD CONSTRAINT "ElementEvent_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

