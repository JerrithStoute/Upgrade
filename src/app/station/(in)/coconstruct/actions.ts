"use server";

import { PURPOSE_NEEDED, readPurpose } from "@/lib/station-access";
import { systemDb } from "@/lib/db";
import { getStationUser, stationLog } from "@/lib/station-auth";
import { readSheet } from "@/lib/coconstruct/xlsx";
import { guessPlan, parseEstimate, planTotals, type CcEstimate, type CcPlan } from "@/lib/coconstruct/estimate";
import { importCoConstructJob } from "@/lib/coconstruct/import";
import { parseProjectData, type CcProjectData } from "@/lib/coconstruct/project-data";
import { clientNames, zipPlan, type CcZipNote } from "@/lib/coconstruct/zip-plan";
import { openCcZip } from "@/lib/coconstruct/zip";
import { newJobScheduleOn } from "@/lib/projects";
import { runAsCompany } from "@/lib/tenant";

/** What CoConstruct's whole ZIP adds to the screen. */
export type CcZipSummary = {
  notes: CcZipNote[];
  clients: CcProjectData["clients"];
  address: { address: string | null; city: string | null; state: string | null; zip: string | null };
  changeOrders: { title: string; status: string; total: number; approvedOn: string | null }[];
  payments: CcProjectData["payments"];
  basePrice: number | null;
  messages: number;
  files: number;
  copies: number;
  tasks: number;
  scheduleStart: string | null;
  /** The builder's setting for new jobs (Settings → Schedule). */
  scheduleDefault: boolean;
};

/** The estimate export, read; with what each category looks like it is. */
export type CcPreview = { error?: string; est?: CcEstimate; plan?: CcPlan; markupPct?: number; jobName?: string; clientFirst?: string; clientLast?: string; zip?: CcZipSummary };

async function stationOwner() {
  const me = await getStationUser();
  return me?.role === "OWNER" ? me : null;
}

/** CoConstruct's ZIP (Download Project Data), when one was added: its estimate, its Project Data page, its files. */
async function readZip(fd: FormData) {
  const f = fd.get("zip");
  if (!(f instanceof File) || f.size === 0) return null;
  if (!/\.zip$/i.test(f.name)) throw new Error("The project data must be the ZIP file from CoConstruct.");
  const z = await openCcZip(Buffer.from(await f.arrayBuffer()));
  if (!z.estimate || !z.estimateName) throw new Error("This ZIP has no estimate (Excel file). Download the project data again, with the estimate.");
  return { zip: z, pd: parseProjectData(z.html!), est: parseEstimate(readSheet(z.estimate)), name: z.estimateName };
}

/** The builder's "Use a schedule on new jobs" (on when no builder is picked yet). */
async function scheduleDefault(companyId: string) {
  if (!companyId || !(await systemDb.company.findUnique({ where: { id: companyId }, select: { id: true } }))) return true;
  return runAsCompany(companyId, () => newJobScheduleOn());
}

/** The usual profit: the % most of the lines carry. */
function usualMarkup(est: CcEstimate) {
  const count = new Map<number, number>();
  for (const c of est.categories) for (const i of c.items) if (i.markupPct > 0) count.set(i.markupPct, (count.get(i.markupPct) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 15;
}

/** Files in the ZIP that are exact copies of another (same name apart from "-2", "-3", and same size). */
function copies(files: { name: string; size: number }[]) {
  const stem = (n: string) => n.replace(/-\d+(\.[^.]+)$/, "$1").toLowerCase();
  const seen = new Set<string>();
  let n = 0;
  for (const f of files) {
    const k = `${stem(f.name)}|${f.size}`;
    if (seen.has(k)) n++;
    else seen.add(k);
  }
  return n;
}

async function readEstimate(fd: FormData) {
  const f = fd.get("estimate");
  if (!(f instanceof File) || f.size === 0) throw new Error("Add the estimate export (the Excel file).");
  if (!/\.xlsx$/i.test(f.name)) throw new Error("The estimate export must be an Excel file (.xlsx).");
  return { est: parseEstimate(readSheet(Buffer.from(await f.arrayBuffer()))), name: f.name };
}

/** "Estimate - Floyd and Charlee Jordan 2026-11-19 0838.xlsx" → the client's names. */
function namesFrom(file: string) {
  const who = file.replace(/\.xlsx$/i, "").replace(/^estimate\s*-\s*/i, "").replace(/\s+\d{4}-\d{2}-\d{2}.*$/, "").trim();
  const parts = who.split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : "";
  return { first: parts.join(" "), last };
}

export async function previewCoConstruct(fd: FormData): Promise<CcPreview> {
  if (!(await stationOwner())) return { error: "Only the Station's owner can import jobs." };
  try {
    const z = await readZip(fd);
    if (z) {
      const markupPct = usualMarkup(z.est);
      const { plan, notes } = zipPlan(z.est, z.pd, markupPct);
      const n = clientNames(z.pd);
      const { pd } = z;
      return {
        est: z.est,
        plan,
        markupPct,
        jobName: n.last || n.first,
        clientFirst: n.first,
        clientLast: n.last,
        zip: {
          notes,
          clients: pd.clients,
          address: { address: pd.address, city: pd.city, state: pd.state, zip: pd.zip },
          changeOrders: pd.changeOrders.map((c) => ({ title: c.title, status: c.status, total: c.total, approvedOn: c.approvedOn })),
          payments: pd.payments,
          basePrice: pd.basePrice,
          messages: pd.messages.length,
          files: z.zip.files.length,
          copies: copies(z.zip.files),
          tasks: pd.tasks.filter((t) => !t.isPhase).length,
          scheduleStart: pd.scheduleStart,
          scheduleDefault: await scheduleDefault(String(fd.get("builder") ?? "")),
        },
      };
    }
    const { est, name } = await readEstimate(fd);
    const markupPct = usualMarkup(est);
    const plan: CcPlan = { categories: est.categories.map((c) => guessPlan(c, markupPct)), basePrice: null };
    const n = namesFrom(name);
    return { est, plan, markupPct, jobName: n.last ? `${n.last}` : n.first, clientFirst: n.first, clientLast: n.last };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "The file could not be read." };
  }
}

export type CcBringIn = { error?: string; done?: string };

export async function bringInCoConstruct(fd: FormData): Promise<CcBringIn> {
  const me = await stationOwner();
  if (!me) return { error: "Only the Station's owner can import jobs." };
  const companyId = String(fd.get("builder") ?? "");
  const company = companyId ? await systemDb.company.findUnique({ where: { id: companyId }, select: { name: true } }) : null;
  if (!company) return { error: "Select the builder to import the job to." };
  const jobName = String(fd.get("jobName") ?? "").trim();
  if (!jobName) return { error: "Enter the job name (exactly as it appears in QuickBooks)." };
  const why = readPurpose(fd);
  if (!why) return { error: PURPOSE_NEEDED };
  try {
    const z = await readZip(fd);
    const { est } = z ?? (await readEstimate(fd));
    let plan: CcPlan;
    try {
      plan = JSON.parse(String(fd.get("plan") ?? "")) as CcPlan;
    } catch {
      return { error: "The selections were not received. Read the file again." };
    }
    const rows = new Set(est.categories.map((c) => c.row));
    if (!Array.isArray(plan.categories) || plan.categories.some((p) => !rows.has(p.row))) return { error: "The file has changed. Read it again." };
    const files = fd.getAll("pdfs").filter((f): f is File => f instanceof File && f.size > 0);
    const markupPct = Number(fd.get("markupPct"));
    const made = await importCoConstructJob(
      companyId,
      est,
      plan,
      {
        name: jobName,
        clientFirst: String(fd.get("clientFirst") ?? ""),
        clientLast: String(fd.get("clientLast") ?? ""),
        address: String(fd.get("address") ?? "") || null,
        city: String(fd.get("city") ?? "") || null,
        state: String(fd.get("state") ?? "") || null,
        zip: String(fd.get("zipCode") ?? "") || null,
        markupPct: Number.isFinite(markupPct) && markupPct >= 0 ? markupPct : 15,
        finalApproved: fd.get("finalApproved") === "on",
        email: String(fd.get("email") ?? "") || null,
        phone: String(fd.get("phone") ?? "") || null,
        clientNotes: String(fd.get("clientNotes") ?? "") || null,
      },
      files,
      z
        ? {
            pd: z.pd,
            match: zipPlan(z.est, z.pd, Number.isFinite(markupPct) ? markupPct : 15).match,
            files: z.zip.files,
            schedule: fd.get("schedule") === "on",
            scheduleOn: fd.get("scheduleOn") === "on",
          }
        : undefined,
    );
    const t = planTotals(est, plan);
    await stationLog(me.id, "job.imported", `Brought in CoConstruct job ${made.name} for ${company.name} as #${made.number} (contract ${t.contract.toFixed(2)}) — why: ${why}`, companyId);
    return { done: `Imported as #${made.number} ${made.name} for ${company.name}.` };
  } catch (err) {
    console.error("Bring in a CoConstruct job:", err);
    return { error: err instanceof Error ? err.message : "The import failed." };
  }
}
