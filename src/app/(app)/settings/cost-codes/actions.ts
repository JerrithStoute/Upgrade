"use server";

import { friendly } from "@/lib/friendly-action";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireEdit } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { costCodeLabel, str, strOrNull, intField } from "@/lib/utils";
import { parseCostCodeCsv, planCostCodeImport } from "@/lib/cost-code-csv";
import { STARTER_COST_CODES } from "@/lib/starter-cost-codes";
import { recheckFields } from "@/lib/price-recheck";
import { guessCostType } from "@/lib/estimate-sheet";
import { isCostType, setCostCodeType } from "@/lib/cost-code-type";

function done() {
  revalidatePath("/settings/cost-codes");
  revalidatePath("/projects", "layout");
}

export const createCostCode = friendly(async function createCostCode(formData: FormData) {
  const admin = await requireEdit("lists");
  const code = strOrNull(formData, "code");
  const name = str(formData, "name");
  const division = str(formData, "division") || "General";
  if (!name) throw new Error("Name is required.");
  if (code && (await db.costCode.findFirst({ where: { code } }))) throw new Error(`Cost code ${code} already exists.`);

  const type = str(formData, "costType");
  const costType = isCostType(type) ? type : guessCostType(name);
  await db.costCode.create({
    data: {
      code,
      name,
      division,
      costType,
      sortOrder: intField(formData, "sortOrder", 0),
      active: true,
      ...recheckFields(formData),
    },
  });
  await logActivity({
    userId: admin.id,
    type: "cost_code.created",
    description: `Added cost code ${costCodeLabel({ code, name }, " ")}`,
  });
  done();
  redirect("/settings/cost-codes");
});

export const toggleCostCodeActive = friendly(async function toggleCostCodeActive(formData: FormData) {
  await requireEdit("lists");
  const id = str(formData, "id");
  const current = await db.costCode.findUnique({ where: { id } });
  if (!current) throw new Error("Cost code not found.");
  await db.costCode.update({
    where: { id },
    data: { active: !current.active },
  });
  done();
});

export const deleteCostCode = friendly(async function deleteCostCode(formData: FormData) {
  const admin = await requireEdit("lists");
  const id = str(formData, "id");
  const current = await db.costCode.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          estimateItems: true,
          changeOrderItems: true,
          expenses: true,
          selections: true,
          invoiceItems: true,
        },
      },
    },
  });
  if (!current) throw new Error("Cost code not found.");
  const refs = current._count.estimateItems + current._count.changeOrderItems + current._count.expenses + current._count.selections + current._count.invoiceItems;

  if (refs > 0) {
    await db.costCode.update({ where: { id }, data: { active: false } });
    await logActivity({
      userId: admin.id,
      type: "cost_code.deactivated",
      description: `Deactivated cost code ${costCodeLabel(current, " ")} (in use by ${refs} records)`,
    });
  } else {
    await db.costCode.delete({ where: { id } });
    await logActivity({
      userId: admin.id,
      type: "cost_code.deleted",
      description: `Deleted cost code ${costCodeLabel(current, " ")}`,
    });
  }
  done();
  redirect("/settings/cost-codes");
});

/**
 * Replaces the whole cost code library with the uploaded CSV (column A = group,
 * column B = cost code, optionally starting with a number). Existing codes with the
 * same name are kept (so estimates, expenses, etc. stay linked) and updated to the
 * file's group, number and order; every other existing code is deleted and any
 * records using it lose their cost code. All-or-nothing.
 */
export const replaceCostCodesFromCsv = friendly(async function replaceCostCodesFromCsv(formData: FormData) {
  const admin = await requireEdit("lists");
  const csv = String(formData.get("csv") ?? "");
  const parsed = parseCostCodeCsv(csv);
  if (parsed.errors.length) throw new Error(`The CSV file has problems: ${parsed.errors.slice(0, 5).join(" ")}`);

  const existing = await db.costCode.findMany({
    include: {
      _count: {
        select: {
          estimateItems: true,
          templateItems: true,
          changeOrderItems: true,
          expenses: true,
          selections: true,
        },
      },
    },
  });
  const plan = planCostCodeImport(
    parsed.codes,
    existing.map((e) => ({
      id: e.id,
      code: e.code,
      name: e.name,
      division: e.division,
      refs: Object.values(e._count).reduce((a, b) => a + b, 0),
    })),
  );
  const matchedIds = plan.rows.flatMap((r) => (r.match ? [r.match.id] : []));

  await db.$transaction(
    async (tx) => {
      if (plan.removed.length)
        await tx.costCode.deleteMany({
          where: { id: { in: plan.removed.map((r) => r.id) } },
        });
      // Clear kept codes' numbers first so numbers can move between codes without unique clashes.
      if (matchedIds.length)
        await tx.costCode.updateMany({
          where: { id: { in: matchedIds } },
          data: { code: null },
        });
      for (const [i, row] of plan.rows.entries()) {
        const data = {
          code: row.code,
          name: row.name,
          division: row.group,
          sortOrder: (i + 1) * 10,
          active: true,
        };
        if (row.match) await tx.costCode.update({ where: { id: row.match.id }, data });
        else
          await tx.costCode.create({
            data: { ...data, costType: guessCostType(row.name) },
          });
      }
    },
    { timeout: 60_000 },
  );

  const kept = matchedIds.length;
  await logActivity({
    userId: admin.id,
    type: "cost_code.imported",
    description: `Replaced cost codes from CSV: ${parsed.codes.length} codes in ${parsed.groups.length} groups (${kept} kept, ${parsed.codes.length - kept} new, ${plan.removed.length} deleted)`,
  });
  done();
  redirect("/settings/cost-codes?imported=1");
});

/**
 * The NAHB-style starter list: adds the codes you tick (or every one you don't have yet).
 * Codes you already have — by number — are never changed or doubled.
 */
export const addStarterCostCodes = friendly(async function addStarterCostCodes(formData: FormData) {
  const admin = await requireEdit("lists");
  const have = new Set(
    (
      await db.costCode.findMany({
        where: { code: { not: null } },
        select: { code: true },
      })
    ).map((c) => c.code!),
  );
  const missing = STARTER_COST_CODES.filter((c) => !have.has(c.code));
  const picked = formData.get("all") === "1" ? missing : missing.filter((c) => formData.getAll("code").includes(c.code));
  if (!picked.length) redirect("/settings/cost-codes");
  const last = await db.costCode.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  let order = (last?.sortOrder ?? 0) + 10;
  for (const c of picked) {
    await db.costCode.create({
      data: {
        code: c.code,
        name: c.name,
        division: c.division,
        costType: guessCostType(c.name),
        sortOrder: order,
        active: true,
      },
    });
    order += 10;
  }
  await logActivity({
    userId: admin.id,
    type: "cost_code.created",
    description: `Added ${picked.length} cost code${picked.length === 1 ? "" : "s"} from the NAHB-style starter list`,
  });
  done();
  redirect(`/settings/cost-codes?starter=${picked.length}`);
});

/** Fields that can be changed right in the cost code table. */
export type CostCodeCell = "code" | "name" | "division" | "sortOrder" | "recheck" | "costType";

/**
 * Saves a box changed right in the cost code table — on one code, or (group, type and recheck
 * time) on every ticked row. `recheck` is "3|weeks", or "" for never. A new type carries to
 * the code's lines on open estimates and templates.
 */
export async function saveCostCodeCell(ids: string[], field: CostCodeCell, value: string): Promise<{ error?: string }> {
  await requireEdit("lists");
  try {
    const v = value.trim();
    const codes = await db.costCode.findMany({
      where: { id: { in: ids.slice(0, 2000) } },
      select: { id: true, code: true },
    });
    if (!codes.length) return { error: "Cost code not found." };
    if (field === "costType") {
      if (!isCostType(v)) return { error: "Select a type." };
      await setCostCodeType(
        codes.map((c) => c.id),
        v,
      );
    } else if (field === "code" || field === "name" || field === "sortOrder") {
      const id = codes[0].id;
      if (field === "name") {
        if (!v) return { error: "Name is required." };
        await db.costCode.update({ where: { id }, data: { name: v } });
      } else if (field === "code") {
        if (v && v !== codes[0].code && (await db.costCode.findFirst({ where: { code: v } }))) return { error: `Cost code ${v} already exists.` };
        await db.costCode.update({ where: { id }, data: { code: v || null } });
      } else {
        const n = Math.round(Number(v));
        if (!Number.isFinite(n)) return { error: "Sort order must be a number." };
        await db.costCode.update({ where: { id }, data: { sortOrder: n } });
      }
    } else {
      const data =
        field === "division"
          ? { division: v.replace(/\s+/g, " ") || "General" }
          : (() => {
              const [every, unit] = v.split("|");
              const fd = new FormData();
              fd.set("priceRecheckEvery", every ?? "");
              fd.set("priceRecheckUnit", unit ?? "");
              return recheckFields(fd);
            })();
      await db.costCode.updateMany({
        where: { id: { in: codes.map((c) => c.id) } },
        data,
      });
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't save" };
  }
  done();
  return {};
}
