/**
 * The wall AI (local only — ./flag.ts): its reading of a sheet says, pixel by pixel, 2x4 wall / 2x6 wall / neither.
 * An inside 2x6 click with Find walls' `everyInside` brings every inside wall that thickness on the sheet; this keeps
 * the stretches the AI reads as 2x6 (shelves, counters and dimension lines drawn 5½" apart aren't walls to it).
 * Plan Lab, 6 plans it never saw (2026-11-15): inside 2x6 walls in 6 clicks instead of 13; junk 117 ft (775 without
 * the AI's check).
 */
import type { Pt } from "@/lib/wall-detect";

/** Pixels per real inch the wall AI was taught at (a 2x4 is ~9 px thick, a 2x6 ~14). */
export const WALL_AI_PX_PER_INCH = 2.5;
export type WallAiMap = { cls: Uint8Array; W: number; H: number; S: number; ox: number; oy: number; unitsPerFoot: number };

/** What the AI reads at a plan point (looking 4" around): "2x4", "2x6" or null (no wall it's sure of). */
export function aiWallAt(map: WallAiMap, x: number, y: number): "2x4" | "2x6" | null {
  const cx = Math.round((x - map.ox) * map.S), cy = Math.round((y - map.oy) * map.S);
  const r = 10, c = [0, 0, 0];
  for (let dj = -r; dj <= r; dj++)
    for (let di = -r; di <= r; di++) {
      if (di * di + dj * dj > r * r) continue;
      const i = cx + di, j = cy + dj;
      if (i >= 0 && j >= 0 && i < map.W && j < map.H) c[map.cls[j * map.W + i]]++;
    }
  if (c[2] >= 8 && c[2] >= c[1]) return "2x6";
  if (c[1] >= 8) return "2x4";
  return null;
}

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** Room-detect's outside-the-house map (OutsideMap): 1 = yard or porch. */
type Outside = { x0: number; y0: number; cell: number; W: number; H: number; out: Uint8Array };

/**
 * Yard on both faces all along it (a dimension line or a slab edge out past the house): not a house wall.
 * Off the map counts as yard.
 */
function inYard(outside: Outside, a: Pt, b: Pt, inch: number): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
  const yard = (x: number, y: number) => {
    const i = Math.floor((x - outside.x0) / outside.cell), j = Math.floor((y - outside.y0) / outside.cell);
    return i < 0 || j < 0 || i >= outside.W || j >= outside.H || outside.out[j * outside.W + i] === 1;
  };
  for (const t of [0.25, 0.5, 0.75]) {
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    if (!yard(x + nx * 12 * inch, y + ny * 12 * inch) || !yard(x - nx * 12 * inch, y - ny * 12 * inch)) return false;
  }
  return true;
}

/**
 * Of Find walls' runs, the stretches the AI reads as 2x6 — a foot or more, small gaps (a door's jamb, a label)
 * bridged — and not out in the yard (`outside`, when it's known). The wall that was clicked always stays whole
 * (the contractor picked it).
 */
export function keepAi2x6(map: WallAiMap, runs: Pt[][], click: Pt, outside?: Outside): Pt[][] {
  const upf = map.unitsPerFoot, inch = upf / 12;
  const out: Pt[][] = [];
  for (const run of runs) {
    for (let k = 0; k + 1 < run.length; k++) {
      const a = run[k], b = run[k + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) continue;
      if (segDist(click, a, b) <= 8 * inch) {
        out.push([a, b]);
        continue;
      }
      const step = 2 * inch, n = Math.max(1, Math.round(len / step));
      const ok: boolean[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        ok.push(aiWallAt(map, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) === "2x6");
      }
      // bridge gaps up to 8" between 2x6 stretches
      const gap = Math.ceil((8 * inch) / (len / n));
      for (let i = 0; i < ok.length; ) {
        if (ok[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j < ok.length && !ok[j]) j++;
        if (i > 0 && j < ok.length && j - i <= gap) for (let q = i; q < j; q++) ok[q] = true;
        i = j;
      }
      for (let i = 0; i < ok.length; ) {
        if (!ok[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < ok.length && ok[j + 1]) j++;
        const t0 = i / n, t1 = j / n;
        const p: Pt = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], q: Pt = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        if ((t1 - t0) * len >= upf && !(outside && inYard(outside, p, q, inch))) out.push([p, q]);
        i = j + 1;
      }
    }
  }
  return out;
}

/** The walls' total length in feet. */
export const runsFt = (runs: Pt[][], unitsPerFoot: number) =>
  runs.reduce((sum, r) => sum + r.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0), 0) / unitsPerFoot;
