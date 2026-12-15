/**
 * The line-reading AI's view of a sheet: every straight line 6" and longer is one dot (node), with what's
 * around it (the lines running alongside at each distance, hatching, lines ending on it, the yard), and
 * links (edges) to the lines near it. The same code builds the practice data and runs in the app, so what
 * the AI learned on is exactly what it sees.
 *
 * Node features (F = NODE_F), in the line's own frame: lines are turned to point along +x..(0..180°), so
 * "side 0" is the left of the line as drawn that way and "side 1" the right.
 */
export type OutsideMap = { x0: number; y0: number; cell: number; W: number; H: number; out: Uint8Array };

export type LineGraph = {
  /** x1, y1, x2, y2 per node (page units). */
  lines: Float32Array;
  n: number;
  x: Float32Array; // n × NODE_F
  src: Int32Array; // edge j → i: src = j
  dst: Int32Array; // dst = i
  e: Float32Array; // m × EDGE_F, in the receiver's (dst's) frame
};

const PROFILE_BINS = 28; // per side: 0.25–14" in ½" bins
const HATCH_BINS = 10; // per side: 0–10" in 1" bins
const YARD_D = [6, 12, 24, 48]; // inches out each side
export const NODE_F = 6 + 2 * PROFILE_BINS + 2 * HATCH_BINS + 4 + 2 * YARD_D.length;
export const EDGE_F = 6;
/** Which features swap when the sheet is mirrored (side 0 ↔ side 1): pairs of [a, b] index ranges. */
export const SIDE_PAIRS: [number, number, number][] = [
  [6, 6 + PROFILE_BINS, PROFILE_BINS],
  [6 + 2 * PROFILE_BINS, 6 + 2 * PROFILE_BINS + HATCH_BINS, HATCH_BINS],
  [6 + 2 * PROFILE_BINS + 2 * HATCH_BINS, 6 + 2 * PROFILE_BINS + 2 * HATCH_BINS + 1, 1],
  [6 + 2 * PROFILE_BINS + 2 * HATCH_BINS + 4, 6 + 2 * PROFILE_BINS + 2 * HATCH_BINS + 4 + YARD_D.length, YARD_D.length],
];
/** Edge features that flip sign when mirrored. */
export const EDGE_SIGNED = [1];

type Seg = { x1: number; y1: number; x2: number; y2: number; len: number; ux: number; uy: number };

export function lineGraph(segments: Float32Array | number[], unitsPerFoot: number, outside?: OutsideMap | null, maxNeighbors = 24): LineGraph {
  const upf = unitsPerFoot;
  const inch = upf / 12;
  // All segments 1" and up, drawn-twice ones once.
  const segs: Seg[] = [];
  const seen = new Set<string>();
  for (let i = 0; i + 3 < segments.length; i += 4) {
    let [x1, y1, x2, y2] = [segments[i], segments[i + 1], segments[i + 2], segments[i + 3]];
    if (!Number.isFinite(x1 + y1 + x2 + y2)) continue;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < inch) continue;
    // Point it along +x (0..180°).
    if (x2 < x1 - 1e-9 || (Math.abs(x2 - x1) <= 1e-9 && y2 < y1)) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    const q = 0.25 * inch;
    const key = `${Math.round(x1 / q)},${Math.round(y1 / q)},${Math.round(x2 / q)},${Math.round(y2 / q)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    segs.push({ x1, y1, x2, y2, len, ux: (x2 - x1) / len, uy: (y2 - y1) / len });
  }
  // Grid of segments by 2' cells.
  const cell = 2 * upf;
  const grid = new Map<number, number[]>();
  const keyOf = (i: number, j: number) => i * 100003 + j;
  segs.forEach((s, k) => {
    const [i0, i1] = [Math.floor(Math.min(s.x1, s.x2) / cell), Math.floor(Math.max(s.x1, s.x2) / cell)];
    const [j0, j1] = [Math.floor(Math.min(s.y1, s.y2) / cell), Math.floor(Math.max(s.y1, s.y2) / cell)];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const g = grid.get(keyOf(i, j));
      if (g) g.push(k);
      else grid.set(keyOf(i, j), [k]);
    }
  });
  const near = (s: Seg, pad: number, mark: Int32Array, stamp: number) => {
    const out: number[] = [];
    const [i0, i1] = [Math.floor((Math.min(s.x1, s.x2) - pad) / cell), Math.floor((Math.max(s.x1, s.x2) + pad) / cell)];
    const [j0, j1] = [Math.floor((Math.min(s.y1, s.y2) - pad) / cell), Math.floor((Math.max(s.y1, s.y2) + pad) / cell)];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of grid.get(keyOf(i, j)) ?? []) if (mark[k] !== stamp) (mark[k] = stamp), out.push(k);
    return out;
  };
  // Nodes: lines 6" and up.
  const nodeOf = new Int32Array(segs.length).fill(-1);
  const nodes: number[] = [];
  segs.forEach((s, k) => {
    if (s.len >= 6 * inch) (nodeOf[k] = nodes.length), nodes.push(k);
  });
  const n = nodes.length;
  const lines = new Float32Array(4 * n);
  const x = new Float32Array(n * NODE_F);
  const mark = new Int32Array(segs.length).fill(-1);
  const src: number[] = [];
  const dst: number[] = [];
  const e: number[] = [];
  const yardAt = (px: number, py: number) => {
    if (!outside) return 0;
    const i = Math.floor((px - outside.x0) / outside.cell), j = Math.floor((py - outside.y0) / outside.cell);
    return i >= 0 && j >= 0 && i < outside.W && j < outside.H && outside.out[j * outside.W + i] ? 1 : 0;
  };
  for (let a = 0; a < n; a++) {
    const s = segs[nodes[a]];
    lines.set([s.x1, s.y1, s.x2, s.y2], 4 * a);
    const f = x.subarray(a * NODE_F, (a + 1) * NODE_F);
    const nx = -s.uy, ny = s.ux; // side 1 = +n
    const lenFt = s.len / upf;
    const ang = Math.atan2(s.uy, s.ux);
    f[0] = Math.log(lenFt);
    f[1] = Math.sin(2 * ang);
    f[2] = Math.cos(2 * ang);
    f[3] = Math.min(Math.abs(s.ux), Math.abs(s.uy)) < 0.02 ? 1 : 0;
    const P = 6, H = 6 + 2 * PROFILE_BINS, E = H + 2 * HATCH_BINS, Y = E + 4;
    let touch0 = 0, touch1 = 0, cross = 0, endsMine = 0;
    const cand: { k: number; d: number }[] = [];
    for (const k of near(s, 14 * inch, mark, a)) {
      if (k === nodes[a]) continue;
      const t = segs[k];
      const sin = s.ux * t.uy - s.uy * t.ux; // relative angle
      const o1 = (t.x1 - s.x1) * nx + (t.y1 - s.y1) * ny, o2 = (t.x2 - s.x1) * nx + (t.y2 - s.y1) * ny;
      const a1 = (t.x1 - s.x1) * s.ux + (t.y1 - s.y1) * s.uy, a2 = (t.x2 - s.x1) * s.ux + (t.y2 - s.y1) * s.uy;
      if (Math.abs(sin) < 0.02) {
        // Parallel: how far off, and how much of this line it runs alongside.
        const o = (o1 + o2) / 2;
        const ov = Math.min(Math.max(a1, a2), s.len) - Math.max(Math.min(a1, a2), 0);
        if (ov > 0 && Math.abs(o) >= 0.25 * inch && Math.abs(o) < 14 * inch) {
          const b = Math.min(PROFILE_BINS - 1, Math.floor((Math.abs(o) / inch - 0.25) * 2));
          const idx = P + (o > 0 ? PROFILE_BINS : 0) + b;
          f[idx] = Math.min(2, f[idx] + ov / s.len);
        }
      } else if (Math.abs(sin) > 0.34 && Math.abs(sin) < 0.97 && t.len <= 14 * inch) {
        // A slanted short stroke (hatching): which side, how far out its middle is.
        const mid = (a1 + a2) / 2, o = (o1 + o2) / 2;
        // (Its end may touch this line: one side of it all the same, within ½".)
        if (mid >= 0 && mid <= s.len && Math.min(o1 * Math.sign(o), o2 * Math.sign(o)) >= -0.5 * inch && Math.abs(o) < 10 * inch) {
          const b = Math.min(HATCH_BINS - 1, Math.floor(Math.abs(o) / inch));
          f[H + (o > 0 ? HATCH_BINS : 0) + b] += 1 / Math.max(1, lenFt);
        }
      } else if (Math.abs(sin) >= 0.97) {
        // Square across: ending on this line (a wall end, a jamb, a wall coming in) — or crossing it.
        const onLine = (o: number, al: number) => Math.abs(o) <= 0.75 * inch && al >= -inch && al <= s.len + inch;
        if (onLine(o1, a1) || onLine(o2, a2)) {
          const other = onLine(o1, a1) ? o2 : o1;
          if (other > 0) touch1++;
          else touch0++;
        } else if (Math.sign(o1) !== Math.sign(o2) && Math.min(a1, a2) >= 0 && Math.max(a1, a2) <= s.len) cross++;
      }
      // Its ends on another line's ends (corners).
      if (t.len >= 6 * inch) {
        for (const [px, py] of [[s.x1, s.y1], [s.x2, s.y2]]) if (Math.hypot(px - t.x1, py - t.y1) < inch || Math.hypot(px - t.x2, py - t.y2) < inch) endsMine++;
        // Neighbors for the links: lines 6" and up within 14".
        const d = segDist(s, t);
        if (d <= 14 * inch) cand.push({ k, d });
      }
    }
    f[4] = Math.log1p(endsMine);
    f[5] = Math.log1p(cross / Math.max(1, lenFt));
    f[E] = Math.log1p(touch0 / Math.max(1, lenFt));
    f[E + 1] = Math.log1p(touch1 / Math.max(1, lenFt));
    f[E + 2] = Math.log1p(touch0 + touch1);
    f[E + 3] = lenFt > 40 ? 1 : 0;
    for (let h = 0; h < 2 * HATCH_BINS; h++) f[H + h] = Math.log1p(f[H + h]);
    // The yard each side, a few points along.
    if (outside)
      YARD_D.forEach((d, di) => {
        let y0 = 0, y1 = 0;
        for (const t of [0.25, 0.5, 0.75]) {
          const [px, py] = [s.x1 + s.ux * s.len * t, s.y1 + s.uy * s.len * t];
          y0 += yardAt(px - nx * d * inch, py - ny * d * inch);
          y1 += yardAt(px + nx * d * inch, py + ny * d * inch);
        }
        f[Y + di] = y0 / 3;
        f[Y + YARD_D.length + di] = y1 / 3;
      });
    // Links, nearest first.
    cand.sort((p, q) => p.d - q.d);
    for (const { k, d } of cand.slice(0, maxNeighbors)) {
      const t = segs[k];
      const sin = s.ux * t.uy - s.uy * t.ux;
      const mo = ((t.x1 + t.x2) / 2 - s.x1) * nx + ((t.y1 + t.y2) / 2 - s.y1) * ny;
      const a1 = (t.x1 - s.x1) * s.ux + (t.y1 - s.y1) * s.uy, a2 = (t.x2 - s.x1) * s.ux + (t.y2 - s.y1) * s.uy;
      const ov = Math.max(0, Math.min(Math.max(a1, a2), s.len) - Math.max(Math.min(a1, a2), 0));
      src.push(nodeOf[k]);
      dst.push(a);
      e.push(Math.abs(sin), Math.max(-2, Math.min(2, mo / upf)), ov / Math.max(inch, t.len), ov / s.len, d / upf, Math.log(t.len / s.len));
    }
  }
  return { lines, n, x, src: Int32Array.from(src), dst: Int32Array.from(dst), e: Float32Array.from(e) };
}

function segDist(a: Seg, b: Seg) {
  const p = (px: number, py: number, s: Seg) => {
    const t = Math.max(0, Math.min(s.len, (px - s.x1) * s.ux + (py - s.y1) * s.uy));
    return Math.hypot(px - s.x1 - s.ux * t, py - s.y1 - s.uy * t);
  };
  // (Crossing lines: 0.)
  const d1 = (b.x1 - a.x1) * -a.uy + (b.y1 - a.y1) * a.ux, d2 = (b.x2 - a.x1) * -a.uy + (b.y2 - a.y1) * a.ux;
  const d3 = (a.x1 - b.x1) * -b.uy + (a.y1 - b.y1) * b.ux, d4 = (a.x2 - b.x1) * -b.uy + (a.y2 - b.y1) * b.ux;
  if (Math.sign(d1) !== Math.sign(d2) && Math.sign(d3) !== Math.sign(d4)) return 0;
  return Math.min(p(b.x1, b.y1, a), p(b.x2, b.y2, a), p(a.x1, a.y1, b), p(a.x2, a.y2, b));
}
