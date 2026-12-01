-- AlterTable
ALTER TABLE "Carer" ADD COLUMN     "smsOptOutAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Pushbot" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Pushbot',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "waveSize" INTEGER NOT NULL DEFAULT 5,
    "waveGapMins" INTEGER NOT NULL DEFAULT 15,
    "number" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pushbot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushbotCampaign" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "outcome" TEXT,
    "wave" INTEGER NOT NULL DEFAULT 0,
    "waveSize" INTEGER NOT NULL DEFAULT 5,
    "waveGapMins" INTEGER NOT NULL DEFAULT 15,
    "nextWaveAt" TIMESTAMP(3),
    "offersSent" INTEGER NOT NULL DEFAULT 0,
    "startedById" TEXT,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushbotCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftOffer" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "campaignId" TEXT,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OFFERED',
    "note" TEXT,
    "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "ShiftOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsMessage" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "carerId" TEXT,
    "offerId" TEXT,
    "direction" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "providerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pushbot_agencyId_key" ON "Pushbot"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "Pushbot_number_key" ON "Pushbot"("number");

-- CreateIndex
CREATE INDEX "PushbotCampaign_agencyId_status_idx" ON "PushbotCampaign"("agencyId", "status");

-- CreateIndex
CREATE INDEX "PushbotCampaign_shiftId_idx" ON "PushbotCampaign"("shiftId");

-- CreateIndex
CREATE INDEX "ShiftOffer_agencyId_code_idx" ON "ShiftOffer"("agencyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftOffer_shiftId_carerId_key" ON "ShiftOffer"("shiftId", "carerId");

-- CreateIndex
CREATE INDEX "SmsMessage_agencyId_createdAt_idx" ON "SmsMessage"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "SmsMessage_phone_createdAt_idx" ON "SmsMessage"("phone", "createdAt");

-- AddForeignKey
ALTER TABLE "Pushbot" ADD CONSTRAINT "Pushbot_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushbotCampaign" ADD CONSTRAINT "PushbotCampaign_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushbotCampaign" ADD CONSTRAINT "PushbotCampaign_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftOffer" ADD CONSTRAINT "ShiftOffer_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftOffer" ADD CONSTRAINT "ShiftOffer_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftOffer" ADD CONSTRAINT "ShiftOffer_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PushbotCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

