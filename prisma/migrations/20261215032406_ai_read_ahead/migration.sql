-- AlterTable
ALTER TABLE "SheetAiRead" ADD COLUMN     "priority" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "TakeoffPlan" ADD COLUMN     "aiScannedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AiModelSet" (
    "id" TEXT NOT NULL,
    "rooms" TEXT NOT NULL,
    "walls" TEXT NOT NULL,
    "lines" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "byId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiModelSet_pkey" PRIMARY KEY ("id")
);

