import { db } from "./db";
import { COST_TYPES, type CostType } from "./estimate-sheet";
import { followCostType, parseMarkupTable } from "./markup";

export const isCostType = (v: string): v is CostType => COST_TYPES.some((t) => t.value === v);

/**
 * Sets cost codes' type. Lines with the code that still had its old type follow — on open
 * estimates (not approved, not locked) and templates — with their profit and tax as the table
 * has them for the new type. Lines you changed by hand keep theirs. Returns lines changed.
 */
export async function setCostCodeType(ids: string[], costType: CostType) {
  const codes = await db.costCode.findMany({
    where: { id: { in: ids }, costType: { not: costType } },
    select: { id: true, costType: true },
  });
  let changed = 0;
  for (const c of codes) {
    await db.costCode.update({ where: { id: c.id }, data: { costType } });
    const items = await db.estimateItem.findMany({
      where: {
        costCodeId: c.id,
        costType: c.costType,
        estimate: {
          status: { not: "APPROVED" },
          approvedAt: null,
          lockedAt: null,
        },
      },
      select: {
        id: true,
        costType: true,
        markupPct: true,
        taxPct: true,
        estimate: { select: { markupTable: true, defaultMarkup: true } },
      },
    });
    for (const i of items) {
      await db.estimateItem.update({
        where: { id: i.id },
        data: followCostType(parseMarkupTable(i.estimate.markupTable, i.estimate.defaultMarkup), i, costType),
      });
      changed++;
    }
    const tItems = await db.estimateTemplateItem.findMany({
      where: { costCodeId: c.id, costType: c.costType },
      select: {
        id: true,
        costType: true,
        markupPct: true,
        taxPct: true,
        template: { select: { markupTable: true, defaultMarkup: true } },
      },
    });
    for (const i of tItems) {
      await db.estimateTemplateItem.update({
        where: { id: i.id },
        data: followCostType(parseMarkupTable(i.template.markupTable, i.template.defaultMarkup), i, costType),
      });
      changed++;
    }
  }
  return changed;
}
