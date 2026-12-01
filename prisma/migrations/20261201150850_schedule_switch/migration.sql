-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "scheduleDefault" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "scheduleOn" BOOLEAN NOT NULL DEFAULT true;

