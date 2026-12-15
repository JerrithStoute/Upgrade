-- CreateTable
CREATE TABLE "SheetAiRead" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "sheetId" TEXT NOT NULL,
    "unitsPerFoot" DOUBLE PRECISION NOT NULL,
    "models" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "rooms" BYTEA,
    "roomsAt" TEXT,
    "walls" BYTEA,
    "wallsAt" TEXT,
    "error" TEXT,
    "ms" INTEGER,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "SheetAiRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SheetAiRead_sheetId_key" ON "SheetAiRead"("sheetId");

-- CreateIndex
CREATE INDEX "SheetAiRead_companyId_idx" ON "SheetAiRead"("companyId");

-- CreateIndex
CREATE INDEX "SheetAiRead_status_askedAt_idx" ON "SheetAiRead"("status", "askedAt");

-- AddForeignKey
ALTER TABLE "SheetAiRead" ADD CONSTRAINT "SheetAiRead_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "TakeoffSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

