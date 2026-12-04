import { guessPlan, type CcCategory, type CcCategoryPlan, type CcEstimate } from "./estimate";
import type { CcChangeOrderInfo, CcProjectData, CcSelectionInfo } from "./project-data";

/**
 * With CoConstruct's whole ZIP, the screen starts from what CoConstruct itself says, not a guess:
 * each estimate category matched to its Specs & Selections item (same division and name, in order),
 * then its change order (approved → a change order here; declined or voided → left out), its allowance,
 * and whether a choice was made. Plain functions (no database) — tested in zip-plan.test.ts.
 */

const key = (division: string, name: string) => `${division}|${name}`.replace(/\s+/g, " ").trim().toLowerCase();

/** Each estimate category's Specs & Selections item (by its row). */
export function matchSelections(est: CcEstimate, pd: CcProjectData) {
  const used = new Set<number>();
  const out = new Map<number, CcSelectionInfo>();
  for (const c of est.categories) {
    const want = key(c.division, c.name);
    const i = pd.selections.findIndex((s, k) => !used.has(k) && key(s.division, s.name) === want);
    if (i < 0) continue;
    used.add(i);
    out.set(c.row, pd.selections[i]);
  }
  return out;
}

/** A change order by its title: the approved one when CoConstruct has the same title twice (one voided). */
export function changeOrderNamed(pd: CcProjectData, title: string | null) {
  if (!title) return null;
  const same = pd.changeOrders.filter((c) => c.title.trim().toLowerCase() === title.trim().toLowerCase());
  return same.find((c) => c.approved) ?? same[0] ?? null;
}

export type CcZipNote = { row: number; notes: string[] };

/** The plan for one category, from CoConstruct's own data; and what the screen says about it. */
export function zipCategoryPlan(c: CcCategory, s: CcSelectionInfo | undefined, pd: CcProjectData, markupPct: number): { plan: CcCategoryPlan; notes: string[] } {
  const plan = guessPlan(c, markupPct);
  const notes: string[] = [];
  if (!s) return { plan, notes: ["Not found in CoConstruct's Specs & Selections"] };
  const co: CcChangeOrderInfo | null = changeOrderNamed(pd, s.changeOrder);
  if (co) {
    notes.push(`Change order “${co.title}”: ${co.status}${co.approved ? "" : " (comes in as a record only, not in the contract)"}`);
    if (co.approved) return { plan: { ...plan, role: "CO", selection: false, coTitle: co.title, coDate: co.approvedOn ?? "" }, notes };
    return { plan: { ...plan, role: "SKIP", selection: false }, notes };
  }
  if (plan.role === "CO") {
    // Looked like a change order, but CoConstruct has it on none: counted twice, or never approved.
    notes.push("Not on any CoConstruct change order");
    return { plan: { ...plan, role: "SKIP" }, notes };
  }
  if (c.isAllowance && s.allowance !== null) {
    notes.push(`Allowance ${s.allowance.toLocaleString("en-US", { style: "currency", currency: "USD" })}`);
    if (c.choice) plan.allowance = s.allowance;
  }
  if (s.choice && !/^declined$/i.test(s.choice)) notes.push(`Choice made${s.locked ? ", locked" : ", not locked"}`);
  return { plan, notes };
}

/** The whole screen's starting point from the ZIP. */
export function zipPlan(est: CcEstimate, pd: CcProjectData, markupPct: number) {
  const match = matchSelections(est, pd);
  const notes: CcZipNote[] = [];
  const categories = est.categories.map((c) => {
    const r = zipCategoryPlan(c, match.get(c.row), pd, markupPct);
    notes.push({ row: c.row, notes: r.notes });
    return r.plan;
  });
  return { plan: { categories, basePrice: pd.basePrice }, notes, match };
}

/** "Floyd and Charlee Jordan" with clients Charlee Jordan + Floyd Jordan → first "Floyd and Charlee", last "Jordan". */
export function clientNames(pd: CcProjectData) {
  const lasts = new Set(pd.clients.map((p) => p.name.split(/\s+/).pop() ?? ""));
  const words = pd.job.trim().split(/\s+/);
  if (lasts.size === 1 && words.length > 1 && lasts.has(words[words.length - 1])) return { first: words.slice(0, -1).join(" "), last: words[words.length - 1] };
  const p = pd.clients[0]?.name.split(/\s+/) ?? words;
  return { first: p.slice(0, -1).join(" ") || p[0] || "", last: p.length > 1 ? p[p.length - 1] : "" };
}

/**
 * CoConstruct's clients on a job as a household (two or more; one = none, the screen's name is used): split into
 * first and last names, in the order the screen names them ("Floyd and Charlee" → Floyd first).
 */
export function ccHousehold(people: { name: string; email: string | null; phone: string | null }[], firstNames: string) {
  const named = people.filter((p) => p.name.trim());
  if (named.length < 2) return [];
  const order = firstNames.toLowerCase();
  return named
    .map((p) => {
      const w = p.name.trim().split(/\s+/);
      return { firstName: w.length > 1 ? w.slice(0, -1).join(" ") : w[0], lastName: w.length > 1 ? w[w.length - 1] : "", email: p.email?.trim().toLowerCase() || null, phone: p.phone?.trim() || null };
    })
    .map((p, i) => ({ p, at: order.indexOf(p.firstName.toLowerCase()), i }))
    .sort((a, b) => (a.at < 0 ? 1e6 + a.i : a.at) - (b.at < 0 ? 1e6 + b.i : b.at))
    .map((x) => x.p);
}
