import "server-only";
import { db, systemDb } from "@/lib/db";
import { aiModels, modelsKey } from "./models";
import { readSheet, type Placed } from "./reader";
import { scanNextPlan } from "./scan";

/**
 * The plan-reading AI's sheet readings (SheetAiRead), read one at a time in the background on the server and kept for
 * every click after — on any computer, for everyone on the job. Put in line two ways:
 *   - read ahead: a new upload's floor plans, at the scale each suggests (scan.ts) — usually done before it's opened;
 *   - opened: a sheet someone has open at a scale — read next, ahead of the rest.
 * The rooms are saved as soon as they're read, the walls after. Re-read when the sheet's scale (more than a little) or
 * the AI's models change. Until one is ready, Find area and Find walls work as they always have.
 */

/** Readings this close to the sheet's scale are kept (a calibrated scale a hair off the suggested one). */
const SAME_SCALE = 0.02;
export const sameScale = (a: number, b: number) => Math.abs(a / b - 1) <= SAME_SCALE;

/** A sheet opened at a scale: read it next, if it hasn't been (at this scale, with these models). False: the AI is off. */
export async function askAiRead(sheetId: string): Promise<boolean> {
  const models = await aiModels();
  if (!models) return false;
  const sheet = await db.takeoffSheet.findUnique({
    where: { id: sheetId },
    select: {
      unitsPerFoot: true,
      aiRead: {
        select: { id: true, unitsPerFoot: true, models: true, priority: true },
      },
    },
  });
  if (!sheet?.unitsPerFoot) return false;
  const key = modelsKey(models);
  const r = sheet.aiRead;
  if (r && sameScale(r.unitsPerFoot, sheet.unitsPerFoot) && r.models === key) {
    // (Read ahead and still waiting its turn: it's next now.)
    if (r.priority < 1)
      await db.sheetAiRead.update({
        where: { id: r.id },
        data: { priority: 1 },
      });
    return true;
  }
  const fresh = {
    unitsPerFoot: sheet.unitsPerFoot,
    models: key,
    status: "waiting",
    priority: 1,
    tries: 0,
    rooms: null,
    roomsAt: null,
    walls: null,
    wallsAt: null,
    error: null,
    ms: null,
    askedAt: new Date(),
    startedAt: null,
    doneAt: null,
  };
  await db.sheetAiRead.upsert({
    where: { sheetId },
    create: { sheetId, ...fresh },
    update: fresh,
  });
  return true;
}

export type AiMapOut = Placed & { data: string };
/** `lines`: the line-reading AI's version (its weights at /api/ai/lines?v=…), when it's there. */
export type AiReadOut = {
  on: boolean;
  status: "none" | "waiting" | "reading" | "done" | "failed";
  lines?: string;
  unitsPerFoot?: number;
  rooms?: AiMapOut;
  walls?: AiMapOut | null;
};

/** A sheet's reading as the takeoff page gets it (the maps deflated, as base64). */
export async function aiReadFor(sheetId: string): Promise<AiReadOut> {
  const models = await aiModels();
  if (!models) return { on: false, status: "none" };
  const r = await db.sheetAiRead.findUnique({ where: { sheetId } });
  const lines = models.lines ? { lines: models.lines } : {};
  if (!r || r.models !== modelsKey(models)) return { on: true, status: "none", ...lines };
  const status = r.status as AiReadOut["status"];
  if (!r.rooms || !r.roomsAt) return { on: true, status, ...lines, unitsPerFoot: r.unitsPerFoot };
  // The rooms as soon as they're read; the walls once it's done (null: done, no house found to read walls around).
  const map = (data: Uint8Array, at: string): AiMapOut => ({
    ...(JSON.parse(at) as Placed),
    data: Buffer.from(data).toString("base64"),
  });
  const walls = status === "done" ? (r.walls && r.wallsAt ? map(r.walls, r.wallsAt) : null) : undefined;
  return {
    on: true,
    status,
    ...lines,
    unitsPerFoot: r.unitsPerFoot,
    rooms: map(r.rooms, r.roomsAt),
    ...(walls !== undefined ? { walls } : {}),
  };
}

// ── The reader: one sheet at a time — opened sheets first, then new uploads looked over, then the read-ahead. ──

const TRIES = 3;
// (A reading started this long ago and never finished — the server restarted mid-sheet: tried again.)
const STUCK_MS = 15 * 60_000;
let busy = false;

async function readNext(): Promise<boolean> {
  const models = await aiModels();
  if (!models) return false;
  const key = modelsKey(models);
  const find = (priority: number) =>
    systemDb.sheetAiRead.findFirst({
      where: {
        models: key,
        priority,
        tries: { lt: TRIES },
        OR: [
          { status: "waiting" },
          {
            status: "reading",
            startedAt: { lt: new Date(Date.now() - STUCK_MS) },
          },
        ],
      },
      orderBy: { askedAt: "asc" },
      select: {
        id: true,
        status: true,
        askedAt: true,
        unitsPerFoot: true,
        sheet: {
          select: {
            pageNumber: true,
            plan: { select: { file: { select: { storagePath: true } } } },
          },
        },
      },
    });
  let next = await find(1);
  if (!next && (await scanNextPlan())) return true;
  next ??= await find(0);
  if (!next) return false;
  // Taken only if it's still as it was (another server may have taken it, or it was asked again).
  const taken = await systemDb.sheetAiRead.updateMany({
    where: { id: next.id, status: next.status, askedAt: next.askedAt },
    data: { status: "reading", startedAt: new Date(), tries: { increment: 1 } },
  });
  if (!taken.count) return true;
  const t0 = Date.now();
  try {
    const asked = { id: next.id, askedAt: next.askedAt };
    const r = await readSheet(next.sheet.plan.file.storagePath, next.sheet.pageNumber, next.unitsPerFoot, models, async (rooms, roomsAt) => {
      await systemDb.sheetAiRead.updateMany({
        where: asked,
        data: {
          rooms: new Uint8Array(rooms),
          roomsAt: JSON.stringify(roomsAt),
        },
      });
    });
    // (Saved only if nobody asked again meanwhile — a new scale is read fresh.)
    await systemDb.sheetAiRead.updateMany({
      where: { id: next.id, askedAt: next.askedAt },
      data: {
        status: "done",
        rooms: new Uint8Array(r.rooms),
        roomsAt: JSON.stringify(r.roomsAt),
        walls: r.walls && new Uint8Array(r.walls),
        wallsAt: r.wallsAt && JSON.stringify(r.wallsAt),
        error: null,
        ms: Date.now() - t0,
        doneAt: new Date(),
      },
    });
    console.info(`[ai-read] sheet read in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (err) {
    console.error("[ai-read] couldn't read a sheet:", err);
    const msg = err instanceof Error ? err.message : String(err);
    await systemDb.sheetAiRead
      .updateMany({
        where: { id: next.id, askedAt: next.askedAt },
        data: {
          status: "failed",
          error: msg.slice(0, 500),
          ms: Date.now() - t0,
        },
      })
      .catch(() => {});
    // (Tried fewer than 3 times: back in line.)
    await systemDb.sheetAiRead
      .updateMany({
        where: { id: next.id, askedAt: next.askedAt, tries: { lt: TRIES } },
        data: { status: "waiting" },
      })
      .catch(() => {});
  }
  return true;
}

/** Starts the reader (instrumentation.ts): looks for sheets to read every few seconds. AI_READER=off: not here. */
export function startAiReader() {
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      while (await readNext());
    } catch (err) {
      console.error("[ai-read] reader:", err);
    } finally {
      busy = false;
    }
  };
  setInterval(() => void tick(), 5_000).unref();
}
