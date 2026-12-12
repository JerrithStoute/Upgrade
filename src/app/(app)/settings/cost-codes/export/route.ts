import { requireView } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * The cost codes as a CSV, in the same layout Import from CSV reads (cost-code-csv.ts):
 * column A the group, column B the code and name. Used to move a list to another company.
 */
export async function GET() {
  await requireView("lists");
  const [codes, company] = await Promise.all([
    db.costCode.findMany({ orderBy: [{ sortOrder: "asc" }, { code: "asc" }, { name: "asc" }, { id: "asc" }], select: { code: true, name: true, division: true } }),
    db.company.findFirst({ select: { name: true } }),
  ]);
  const cell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = ["Group,Cost code", ...codes.map((c) => `${cell(c.division)},${cell(c.code ? `${c.code} ${c.name}` : c.name)}`)];
  const file = `${(company?.name ?? "Company").replace(/[^\w -]+/g, "").trim() || "Company"} cost codes.csv`;
  return new Response("﻿" + lines.join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" },
  });
}
