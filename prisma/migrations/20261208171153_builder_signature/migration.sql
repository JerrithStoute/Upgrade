-- AlterTable
ALTER TABLE "ChangeOrder" ADD COLUMN     "builderSignedAt" TIMESTAMP(3),
ADD COLUMN     "builderSignedBy" TEXT,
ADD COLUMN     "builderSignerId" TEXT;

-- AlterTable
ALTER TABLE "Estimate" ADD COLUMN     "builderSignedAt" TIMESTAMP(3),
ADD COLUMN     "builderSignedBy" TEXT,
ADD COLUMN     "builderSignerId" TEXT;

