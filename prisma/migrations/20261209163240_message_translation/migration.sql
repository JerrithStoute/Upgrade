-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "lang" TEXT,
ADD COLUMN     "translations" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "language" TEXT;

