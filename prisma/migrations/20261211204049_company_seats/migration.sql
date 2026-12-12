-- DropIndex
DROP INDEX "User_email_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "loginUserId" TEXT;

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_loginUserId_idx" ON "User"("loginUserId");

-- CreateIndex
CREATE UNIQUE INDEX "User_companyId_email_key" ON "User"("companyId", "email");


-- One main login per email (seats in other companies share it and point back with loginUserId).
CREATE UNIQUE INDEX "User_main_login_email_key" ON "User"("email") WHERE "loginUserId" IS NULL;
