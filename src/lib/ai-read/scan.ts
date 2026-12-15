import "server-only";
import { systemDb } from "@/lib/db";
import { recommendScale, scaleFromDimensions } from "@/lib/scale-recommend";
import { looksLikeFloorPlan } from "@/lib/room-detect/sheet-kind";
import { PDF_UNITS_PER_INCH } from "@/lib/takeoff";
import { readUpload } from "@/lib/uploads";
import { extractSegments, extractTextItems, pageText, type DoorSwing } from "@/app/(app)/projects/[id]/takeoff/[planId]/_components/pdf-vectors";
import { aiModels, modelsKey } from "./models";

/**
 * A new plan upload, looked over for floor plans to read ahead: each sheet that looks like a floor plan (doors drawn
 * as doors, or door swings that say its scale) is put in line to be read at the scale it suggests — or 1/4" = 1'-0"
 * when it suggests none (most house plans; about half suggest nothing) — before anyone opens it, so the AI is ready
 * by the first click. Nobody is asked anything and nothing is set: the sheet's scale stays the contractor's pick. If
 * they pick another, the sheet is read again at theirs (queue.ts askAiRead). Only new uploads (the last 3 days).
 */
const RECENT_MS = 3 * 24 * 3600_000;
/** 1/4" = 1'-0", page units per foot. */
const QUARTER_INCH = 0.25 * PDF_UNITS_PER_INCH;
type PdfJs = typeof import("pdfjs-dist");

/** Looks over the next new plan, if there is one. False: none waiting. */
export async function scanNextPlan(): Promise<boolean> {
  const models = await aiModels();
  if (!models) return false;
  const plan = await systemDb.takeoffPlan.findFirst({
    where: { kind: "PDF", aiScannedAt: null, supersededAt: null, createdAt: { gt: new Date(Date.now() - RECENT_MS) } },
    orderBy: { createdAt: "asc" },
    select: { id: true, companyId: true, pageCount: true, file: { select: { storagePath: true } } },
  });
  if (!plan) return false;
  // (Taken once: a plan that can't be read isn't tried forever.)
  const taken = await systemDb.takeoffPlan.updateMany({ where: { id: plan.id, aiScannedAt: null }, data: { aiScannedAt: new Date() } });
  if (!taken.count) return true;
  const t0 = Date.now();
  try {
    const n = await scanPlan(plan, modelsKey(models));
    console.info(`[ai-read] new plan looked over in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${n} floor plan${n === 1 ? "" : "s"} to read ahead`);
  } catch (err) {
    console.error("[ai-read] couldn't look over a new plan:", err);
  }
  return true;
}

async function scanPlan(plan: { id: string; companyId: string; pageCount: number | null; file: { storagePath: string } }, key: string) {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfJs;
  const task = pdfjs.getDocument({ data: new Uint8Array(await readUpload(plan.file.storagePath)), verbosity: 0 });
  const doc = await task.promise;
  try {
    // Its sheets, as the plan viewer makes them the first time it's opened (whichever comes first).
    const pages = doc.numPages;
    await systemDb.takeoffSheet.createMany({
      data: Array.from({ length: pages }, (_, i) => ({ companyId: plan.companyId, planId: plan.id, pageNumber: i + 1, name: `Page ${i + 1}` })),
      skipDuplicates: true,
    });
    if (plan.pageCount == null) await systemDb.takeoffPlan.update({ where: { id: plan.id }, data: { pageCount: pages } });
    const sheets = await systemDb.takeoffSheet.findMany({
      where: { planId: plan.id, aiRead: null },
      orderBy: { pageNumber: "asc" },
      select: { id: true, pageNumber: true, unitsPerFoot: true },
    });
    let found = 0;
    for (const sheet of sheets) {
      // (The app's own work in between pages.)
      await new Promise((done) => setImmediate(done));
      const page = await doc.getPage(sheet.pageNumber);
      const arcRadii: number[] = [];
      const swings: DoorSwing[] = [];
      const segments = await extractSegments(pdfjs, page, arcRadii, [], swings, []);
      let upf = sheet.unitsPerFoot;
      let byDoors = false;
      if (!upf) {
        const text = await pageText(page).catch(() => "");
        const items = await extractTextItems(pdfjs, page).catch(() => []);
        const rec = recommendScale({ arcRadii, text, dimensionsUpf: scaleFromDimensions(items, segments) });
        upf = rec ? rec.paperInchesPerFoot * PDF_UNITS_PER_INCH : QUARTER_INCH;
        byDoors = !!rec?.why.includes("door swings");
      }
      page.cleanup();
      if (!byDoors && !looksLikeFloorPlan(segments, swings, upf)) continue;
      await systemDb.sheetAiRead.upsert({
        where: { sheetId: sheet.id },
        create: { companyId: plan.companyId, sheetId: sheet.id, unitsPerFoot: upf, models: key, priority: 0 },
        update: {},
      });
      found++;
    }
    return found;
  } finally {
    await task.destroy();
  }
}
