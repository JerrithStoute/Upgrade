-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "name" TEXT,
ADD COLUMN     "role" TEXT,
ADD COLUMN     "signs" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Invite" ADD COLUMN     "personId" TEXT;

-- CreateTable
CREATE TABLE "ClientPerson" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "clientId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "role" TEXT,
    "signs" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientSignature" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "estimateId" TEXT,
    "changeOrderId" TEXT,
    "personId" TEXT,
    "signerName" TEXT NOT NULL,
    "typed" TEXT NOT NULL,
    "userId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientPerson_userId_key" ON "ClientPerson"("userId");

-- CreateIndex
CREATE INDEX "ClientPerson_companyId_idx" ON "ClientPerson"("companyId");

-- CreateIndex
CREATE INDEX "ClientPerson_clientId_idx" ON "ClientPerson"("clientId");

-- CreateIndex
CREATE INDEX "ClientSignature_companyId_idx" ON "ClientSignature"("companyId");

-- CreateIndex
CREATE INDEX "ClientSignature_estimateId_idx" ON "ClientSignature"("estimateId");

-- CreateIndex
CREATE INDEX "ClientSignature_changeOrderId_idx" ON "ClientSignature"("changeOrderId");

-- AddForeignKey
ALTER TABLE "ClientPerson" ADD CONSTRAINT "ClientPerson_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPerson" ADD CONSTRAINT "ClientPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSignature" ADD CONSTRAINT "ClientSignature_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSignature" ADD CONSTRAINT "ClientSignature_changeOrderId_fkey" FOREIGN KEY ("changeOrderId") REFERENCES "ChangeOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSignature" ADD CONSTRAINT "ClientSignature_personId_fkey" FOREIGN KEY ("personId") REFERENCES "ClientPerson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

