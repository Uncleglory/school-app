CREATE TABLE "SmsBudgetUsage" (
    "month" TEXT NOT NULL,
    "reservedKobo" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SmsBudgetUsage_pkey" PRIMARY KEY ("month")
);
