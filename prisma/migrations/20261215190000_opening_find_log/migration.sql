-- CreateTable
CREATE TABLE "OpeningFindLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "projectId" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "conditionId" TEXT,
    "clickX" DOUBLE PRECISION NOT NULL,
    "clickY" DOUBLE PRECISION NOT NULL,
    "unitsPerFoot" DOUBLE PRECISION NOT NULL,
    "version" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "reason" TEXT,
    "ax" DOUBLE PRECISION,
    "ay" DOUBLE PRECISION,
    "bx" DOUBLE PRECISION,
    "by" DOUBLE PRECISION,
    "widthIn" DOUBLE PRECISION,
    "measurementId" TEXT,
    "ms" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpeningFindLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OpeningFindLog_companyId_idx" ON "OpeningFindLog"("companyId");

-- CreateIndex
CREATE INDEX "OpeningFindLog_sheetId_idx" ON "OpeningFindLog"("sheetId");

-- AddForeignKey
ALTER TABLE "OpeningFindLog" ADD CONSTRAINT "OpeningFindLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningFindLog" ADD CONSTRAINT "OpeningFindLog_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "TakeoffSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
