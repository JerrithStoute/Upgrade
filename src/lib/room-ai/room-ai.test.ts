/**
 * Find area + the room AI on a made-up AI reading. Run with `npm test`.
 * Scale: 12 page units per foot; the picture is 1 pixel per page unit (S = 1).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hybridRoom, type RoomAiMap } from "./index";
import type { Pt } from "@/lib/wall-detect";

// A 200×120 picture: room A floor at x 10–109, y 10–109 (100×100 px); room B at x 120–189; edge pixels between.
function map(): RoomAiMap {
  const W = 200, H = 120, cls = new Uint8Array(W * H);
  for (let y = 10; y < 110; y++) {
    for (let x = 10; x < 110; x++) cls[y * W + x] = 1;
    for (let x = 120; x < 190; x++) cls[y * W + x] = 1;
  }
  return { cls, W, H, S: 1, ox: 0, oy: 0, unitsPerFoot: 12 };
}
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

describe("hybridRoom", () => {
  it("keeps Find area's room when the AI agrees", () => {
    const find = box(8, 8, 112, 112);
    const r = hybridRoom(map(), [50, 50], find);
    assert.equal(r?.why, "find");
    assert.deepEqual(r?.outline, find);
  });

  it("uses the AI's room when Find area found none", () => {
    const r = hybridRoom(map(), [50, 50], null);
    assert.equal(r?.why, "ai");
    // 100 px floor + 3 px grown on each side ≈ 106 px square = 106" ≈ 78 sf (corners rounded off a little)
    assert.ok(r && r.areaSf > 74 && r.areaSf < 79, `area ${r?.areaSf}`);
  });

  it("cuts Find area back when it ran into the next room", () => {
    const r = hybridRoom(map(), [50, 50], box(8, 8, 192, 112));
    assert.equal(r?.why, "cut");
    const xs = r!.outline.map((p) => p[0]);
    assert.ok(Math.max(...xs) < 125, `right edge ${Math.max(...xs)}`);
  });

  it("finds nothing where neither does (outside, on blank paper)", () => {
    assert.equal(hybridRoom(map(), [5, 5], null), null);
  });
});
