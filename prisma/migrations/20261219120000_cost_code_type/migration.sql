-- Each cost code's type (Material, Labor, Subcontractor…): new estimate lines with the code take it.
ALTER TABLE "CostCode" ADD COLUMN "costType" TEXT NOT NULL DEFAULT 'MATERIAL';

-- Starting guess from the name, the same way new lines were guessed before.
UPDATE "CostCode" SET "costType" = CASE
  WHEN "name" ~* '(labor|install)' THEN 'LABOR'
  WHEN "name" ~* 'sub ?contract' THEN 'SUBCONTRACTOR'
  WHEN "name" ~* '(equipment|rental)' THEN 'EQUIPMENT'
  ELSE 'MATERIAL'
END;
