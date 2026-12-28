-- AlterTable
ALTER TABLE "Pushbot" ADD COLUMN     "numberError" TEXT,
ADD COLUMN     "numberPaidMonth" TEXT,
ADD COLUMN     "numberSid" TEXT,
ADD COLUMN     "numberStatus" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "numberTriedAt" TIMESTAMP(3),
ADD COLUMN     "reminderAt" TEXT NOT NULL DEFAULT '17:00',
ADD COLUMN     "reminders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "senderId" VARCHAR(11),
ADD COLUMN     "textAs" TEXT NOT NULL DEFAULT 'name';

-- AlterTable
ALTER TABLE "SmsMessage" ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "needsReply" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sentById" TEXT;

-- CreateTable
CREATE TABLE "ShiftReminder" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TextRequest" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "carerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "shiftIds" TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TextRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxItem" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "href" TEXT,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboxItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShiftReminder_carerId_day_key" ON "ShiftReminder"("carerId", "day");

-- CreateIndex
CREATE INDEX "TextRequest_carerId_usedAt_idx" ON "TextRequest"("carerId", "usedAt");

-- CreateIndex
CREATE INDEX "InboxItem_agencyId_doneAt_idx" ON "InboxItem"("agencyId", "doneAt");

-- CreateIndex
CREATE UNIQUE INDEX "InboxItem_agencyId_key_key" ON "InboxItem"("agencyId", "key");

-- AddForeignKey
ALTER TABLE "ShiftReminder" ADD CONSTRAINT "ShiftReminder_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TextRequest" ADD CONSTRAINT "TextRequest_carerId_fkey" FOREIGN KEY ("carerId") REFERENCES "Carer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxItem" ADD CONSTRAINT "InboxItem_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxItem" ADD CONSTRAINT "InboxItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

