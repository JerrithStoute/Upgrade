-- AlterTable
ALTER TABLE "TakeoffCondition" ADD COLUMN     "unitList" TEXT;

-- Each Doors / Windows takeoff gets its own list: the ones there now keep the job's list they showed.
UPDATE "TakeoffCondition" c SET "unitList" = p."doorList" FROM "Project" p WHERE c."projectId" = p."id" AND c."type" = 'DOOR' AND p."doorList" IS NOT NULL;
UPDATE "TakeoffCondition" c SET "unitList" = p."windowList" FROM "Project" p WHERE c."projectId" = p."id" AND c."type" = 'WINDOW' AND p."windowList" IS NOT NULL;
