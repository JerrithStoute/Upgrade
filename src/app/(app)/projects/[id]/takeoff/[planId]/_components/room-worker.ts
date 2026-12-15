/// <reference lib="webworker" />
// Find area runs here, off the page: however a plan is drawn, the page never stops answering while a room is
// worked out (room-find.ts sends the jobs, and stops this worker if one runs far past its time).
import { findRoom, houseOutsideMap, prepareRoomFind, type RoomFindOptions } from "@/lib/room-detect";
import type { Pt } from "@/lib/wall-detect";
import { LineModel, type LineModelJson } from "@/lib/line-ai/model";

type Sheet = { segments: Float32Array; fills: RoomFindOptions["fills"]; doors: RoomFindOptions["doors"] };
export type RoomJob =
  | { type: "sheet"; key: string; segments: Float32Array; fills: RoomFindOptions["fills"]; doors: RoomFindOptions["doors"] }
  | { type: "prepare"; id: number; key: string; unitsPerFoot: number }
  | { type: "outside"; id: number; key: string; unitsPerFoot: number; lines?: string }
  | { type: "find"; id: number; key: string; click: Pt; unitsPerFoot: number; fence?: RoomFindOptions["fence"] };

// The line-reading AI (on when the server has the plan-reading AI's models): its weights from the server, once.
let lineModel: Promise<LineModel | null> | null = null;
const loadLineModel = (url: string) =>
  (lineModel ??= fetch(new URL(url, self.location.origin))
    .then((r) => (r.ok ? r.json() : null))
    .then((j: LineModelJson | null) => (j ? new LineModel(j) : null))
    .catch(() => null));

// The last few sheets (the same arrays each time, so what was read ahead is kept for the clicks).
const sheets = new Map<string, Sheet>();

self.onmessage = async (e: MessageEvent<RoomJob>) => {
  const job = e.data;
  if (job.type === "sheet") {
    sheets.delete(job.key);
    sheets.set(job.key, { segments: job.segments, fills: job.fills, doors: job.doors });
    while (sheets.size > 4) sheets.delete(sheets.keys().next().value!);
    return;
  }
  self.postMessage({ id: job.id, started: true });
  const sheet = sheets.get(job.key);
  try {
    if (job.type === "prepare") {
      const readable = sheet ? prepareRoomFind(sheet.segments, { unitsPerFoot: job.unitsPerFoot, fills: sheet.fills }) : true;
      self.postMessage({ id: job.id, readable });
    } else if (job.type === "outside") {
      // What's outside the house, for Find walls (a porch's back wall is an outside wall).
      const outside = sheet ? houseOutsideMap(sheet.segments, { unitsPerFoot: job.unitsPerFoot, fills: sheet.fills }) : null;
      // And which lines are wall faces (the line AI reads the sheet once; each Find walls click looks it up).
      let lineAi: { lines: Float32Array; cls: Uint8Array } | null = null;
      const model = sheet && job.lines ? await loadLineModel(job.lines) : null;
      if (model && sheet) {
        const r = model.read(sheet.segments, job.unitsPerFoot, outside);
        lineAi = { lines: r.graph.lines, cls: r.cls };
      }
      self.postMessage({ id: job.id, outside, lineAi });
    } else {
      const result = sheet ? findRoom(sheet.segments, job.click, { unitsPerFoot: job.unitsPerFoot, fills: sheet.fills, doors: sheet.doors, ...(job.fence ? { fence: job.fence, closeHouse: false } : {}) }) : { ok: false, reason: "too-small" };
      self.postMessage({ id: job.id, result });
    }
  } catch (err) {
    self.postMessage({ id: job.id, error: err instanceof Error ? err.message : "Find area failed" });
  }
};
