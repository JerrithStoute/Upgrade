-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "emailDueAt" TIMESTAMP(3),
ADD COLUMN     "emailedAt" TIMESTAMP(3),
ADD COLUMN     "hiddenFromClient" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MessageThread" ALTER COLUMN "projectId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "MessageThreadMember" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "threadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageThreadMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageThreadRead" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT current_setting('app.company_id'::text),
    "threadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageThreadRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MessageThreadMember_companyId_idx" ON "MessageThreadMember"("companyId");

-- CreateIndex
CREATE INDEX "MessageThreadMember_userId_idx" ON "MessageThreadMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageThreadMember_threadId_userId_key" ON "MessageThreadMember"("threadId", "userId");

-- CreateIndex
CREATE INDEX "MessageThreadRead_companyId_idx" ON "MessageThreadRead"("companyId");

-- CreateIndex
CREATE INDEX "MessageThreadRead_userId_idx" ON "MessageThreadRead"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageThreadRead_threadId_userId_key" ON "MessageThreadRead"("threadId", "userId");

-- CreateIndex
CREATE INDEX "Message_emailDueAt_idx" ON "Message"("emailDueAt");

-- AddForeignKey
ALTER TABLE "MessageThreadMember" ADD CONSTRAINT "MessageThreadMember_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "MessageThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageThreadMember" ADD CONSTRAINT "MessageThreadMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageThreadRead" ADD CONSTRAINT "MessageThreadRead_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "MessageThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageThreadRead" ADD CONSTRAINT "MessageThreadRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

