CREATE TABLE "NotificationDeliveryLog" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "recipientMasked" TEXT,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "error" TEXT,
    "segments" INTEGER NOT NULL DEFAULT 1,
    "estimatedCostKobo" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationDeliveryLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NotificationDeliveryLog_createdAt_channel_idx"
ON "NotificationDeliveryLog"("createdAt", "channel");

CREATE INDEX "NotificationDeliveryLog_category_createdAt_idx"
ON "NotificationDeliveryLog"("category", "createdAt");

CREATE INDEX "NotificationDeliveryLog_recipientHash_idx"
ON "NotificationDeliveryLog"("recipientHash");