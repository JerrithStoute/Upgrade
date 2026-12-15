import "server-only";
import { deflateSync } from "zlib";
import path from "path";
import { Worker } from "worker_threads";
import { readUpload } from "@/lib/uploads";
import { pictureFor, readPicture } from "@/lib/room-ai/read";
import { wallArea } from "@/lib/room-ai/house-box";
import { WALL_AI_PX_PER_INCH } from "@/lib/room-ai/walls";
import type { RoomAiMap } from "@/lib/room-ai";
import { aiFileKey, type AiModels } from "./models";

/**
 * Reads one floor-plan sheet with the plan-reading AI, on the server's processor: the sheet drawn the way the AI was
 * taught (white paper, gray, a fixed detail per real inch), read in overlapping pieces — the rooms over the whole
 * sheet, then the walls around the house the rooms show (more detail, so only where the house is). The same steps the
 * browser took before (takeoff room-ai.ts), so the answers are the same.
 */

export type Placed = { W: number; H: number; S: number; ox: number; oy: number };
export type SheetReading = { rooms: Buffer; roomsAt: Placed; walls: Buffer | null; wallsAt: Placed | null };

// A few processors, never all of them: the app keeps answering while a sheet is read.
const THREADS = Math.max(1, Number(process.env.AI_THREADS) || 2);

/**
 * The models run in a helper thread (scripts/ai-read-worker.mjs): a piece takes the processor about a second, and run
 * here the app would stop answering for that second, every piece.
 */
type Reply = { id: number; cls?: Uint8Array; error?: string };
let helper: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (r: Reply) => void>();
const loaded = new Map<string, Promise<void>>();

function thread() {
  if (helper) return helper;
  const w = new Worker(path.join(process.cwd(), "scripts", "ai-read-worker.mjs"), { workerData: { threads: THREADS } });
  w.on("message", (r: Reply) => {
    waiting.get(r.id)?.(r);
    waiting.delete(r.id);
  });
  const lost = (why: string) => {
    for (const done of waiting.values()) done({ id: 0, error: why });
    waiting.clear();
    loaded.clear();
    helper = null;
  };
  w.on("error", (err) => lost(err.message));
  w.on("exit", () => lost("the AI helper stopped"));
  w.unref();
  return (helper = w);
}

function ask(m: object, transfer: ArrayBuffer[] = []): Promise<Reply> {
  const id = nextId++;
  return new Promise((done) => {
    waiting.set(id, done);
    thread().postMessage({ ...m, id }, transfer);
  });
}

/** The model loaded in the helper (once per version; an older version let go). */
async function model(name: "rooms" | "walls", version: string) {
  const key = `${name}@${version}`;
  let p = loaded.get(key);
  if (!p) {
    for (const k of [...loaded.keys()])
      if (k.startsWith(`${name}@`)) {
        loaded.delete(k);
        thread().postMessage({ type: "drop", key: k });
      }
    p = (async () => {
      const bytes = new Uint8Array(await readUpload(aiFileKey(name, version)));
      const r = await ask({ type: "load", key, bytes }, [bytes.buffer]);
      if (r.error) throw new Error(r.error);
    })();
    loaded.set(key, p);
    p.catch(() => loaded.delete(key));
  }
  await p;
  return key;
}

type Page = {
  getViewport(o: { scale: number; offsetX?: number; offsetY?: number }): { width: number; height: number };
  render(o: unknown): { promise: Promise<void> };
};

/** The sheet (or the part of it at ox, oy) as a gray picture: 0 black – 255 white. */
async function picture(page: Page, { S, ox, oy, W, H }: Placed) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, W, H);
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: S, offsetX: -ox * S, offsetY: -oy * S }) }).promise;
  const rgba = ctx.getImageData(0, 0, W, H).data;
  const gray = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const lum = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
    gray[i] = Math.round(255 - a * (255 - lum));
  }
  return gray;
}

async function read(name: "rooms" | "walls", version: string, gray: Uint8Array, W: number, H: number) {
  const key = await model(name, version);
  return readPicture(gray, W, H, async (piece, w, h) => {
    // (A copy goes over: readPicture fills the same piece each time.)
    const copy = piece.slice();
    const r = await ask({ type: "run", key, piece: copy, w, h }, [copy.buffer]);
    if (r.error || !r.cls) throw new Error(r.error ?? "no answer");
    return r.cls;
  });
}

/**
 * Reads page `pageNumber` of the PDF stored at `storagePath`, at this scale. `onRooms`: the rooms as soon as they're
 * read (Find area can use them while the walls are still being read — they take twice as long).
 */
export async function readSheet(
  storagePath: string,
  pageNumber: number,
  unitsPerFoot: number,
  models: AiModels,
  onRooms?: (rooms: Buffer, roomsAt: Placed) => Promise<void>,
): Promise<SheetReading> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await readUpload(storagePath));
  const task = pdfjs.getDocument({ data, verbosity: 0 });
  const doc = await task.promise;
  try {
    const page = (await doc.getPage(pageNumber)) as unknown as Page;
    const vp = page.getViewport({ scale: 1 });
    // Rooms: the whole sheet.
    const { S, W, H } = pictureFor(vp.width, vp.height, unitsPerFoot);
    const roomsAt: Placed = { S, ox: 0, oy: 0, W, H };
    const rooms = await read("rooms", models.rooms, await picture(page, roomsAt), W, H);
    const packed = deflateSync(rooms);
    await onRooms?.(packed, roomsAt);
    const map: RoomAiMap = { cls: rooms, W, H, S, ox: 0, oy: 0, unitsPerFoot };
    // Walls: around the house.
    const wallsAt = wallArea(map, vp.width, vp.height, unitsPerFoot, WALL_AI_PX_PER_INCH);
    const walls = wallsAt ? await read("walls", models.walls, await picture(page, wallsAt), wallsAt.W, wallsAt.H) : null;
    return { rooms: packed, roomsAt, walls: walls && deflateSync(walls), wallsAt };
  } finally {
    await task.destroy();
  }
}
