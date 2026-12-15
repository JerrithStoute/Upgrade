/**
 * Makes an AI room outline neat — what the contractor would have traced, not what the pixels say:
 * - a room name or note inside the room never punches a hole or a notch in it (holes filled, small notches closed);
 * - each edge runs the way the plan's walls run (squared to them), on a drawn wall face when there's one alongside —
 *   across a door opening too: the face lines on both sides of the opening line up, and the edge takes them;
 * - corners are where two edges meet, square where the walls are.
 * Falls back to the plain outline when the neat one would change the room too much.
 */
import type { Pt } from "@/lib/wall-detect";

type Line = { x1: number; y1: number; x2: number; y2: number; len: number; ang: number };

/** The mask with its holes filled (anything not reachable from the border outside it). */
export function fillHoles(m: Uint8Array, W: number, H: number): Uint8Array {
  const seen = new Uint8Array(W * H);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!m[i] && !seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    push(y * W);
    push(y * W + W - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W, y = (i - x) / W;
    if (x > 0) push(i - 1);
    if (x + 1 < W) push(i + 1);
    if (y > 0) push(i - W);
    if (y + 1 < H) push(i + W);
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = seen[i] ? 0 : 1;
  return out;
}

/** Grows (`grow`) or shrinks a mask by a round `r` pixels (a distance check against the nearest edge pixel). */
function morph(m: Uint8Array, W: number, H: number, r: number, grow: boolean): Uint8Array {
  // Two-pass distance (chamfer 3-4) to the nearest pixel of the other kind.
  const INF = 1e9;
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = (grow ? m[i] : !m[i]) ? 0 : INF;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) {
        v = Math.min(v, d[i - W] + 3);
        if (x > 0) v = Math.min(v, d[i - W - 1] + 4);
        if (x + 1 < W) v = Math.min(v, d[i - W + 1] + 4);
      }
      d[i] = v;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (x + 1 < W) v = Math.min(v, d[i + 1] + 3);
      if (y + 1 < H) {
        v = Math.min(v, d[i + W] + 3);
        if (x + 1 < W) v = Math.min(v, d[i + W + 1] + 4);
        if (x > 0) v = Math.min(v, d[i + W - 1] + 4);
      }
      d[i] = v;
    }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = grow ? (d[i] <= 3 * r ? 1 : 0) : d[i] > 3 * r ? 1 : 0;
  return out;
}

/** Holes filled and notches narrower than about 2·r pixels closed (grown, then shrunk back). */
export function closeMask(m: Uint8Array, W: number, H: number, r: number): Uint8Array {
  return fillHoles(morph(morph(fillHoles(m, W, H), W, H, r, true), W, H, r, false), W, H);
}

const angOf = (dx: number, dy: number) => {
  let a = Math.atan2(dy, dx);
  if (a < 0) a += Math.PI;
  if (a >= Math.PI) a -= Math.PI;
  return a;
};
const angDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
};

/** The plan's drawn lines near the outline (a few feet around it), as lines with their direction. */
function linesNear(segments: Float32Array | number[], P: Pt[], pad: number, minLen: number): Line[] {
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const out: Line[] = [];
  for (let i = 0; i + 3 < segments.length; i += 4) {
    const a = segments[i], b = segments[i + 1], c = segments[i + 2], d = segments[i + 3];
    if (Math.max(a, c) < x0 || Math.min(a, c) > x1 || Math.max(b, d) < y0 || Math.min(b, d) > y1) continue;
    const len = Math.hypot(c - a, d - b);
    if (len < minLen) continue;
    out.push({ x1: a, y1: b, x2: c, y2: d, len, ang: angOf(c - a, d - b) });
  }
  return out;
}

/** The directions the walls around the room run (the longest drawn lines'), as angles in [0, π). */
function wallDirections(lines: Line[]): number[] {
  // Length-weighted angle histogram in 1° bins; the strongest bin, then any other at least a fifth as strong.
  const bins = new Float32Array(180);
  for (const l of lines) bins[Math.floor((l.ang * 180) / Math.PI) % 180] += l.len;
  const smooth = (i: number) => bins[(i + 179) % 180] + bins[i] + bins[(i + 1) % 180];
  const dirs: number[] = [];
  const peaks = [...Array(180).keys()].sort((a, b) => smooth(b) - smooth(a));
  const top = smooth(peaks[0]);
  for (const p of peaks) {
    if (smooth(p) < top * 0.2) break;
    if (dirs.every((d) => angDiff(d, (p * Math.PI) / 180) > (8 * Math.PI) / 180)) {
      // the exact direction: the length-weighted average of the lines within 1½° of the peak
      const c = ((p + 0.5) * Math.PI) / 180;
      let sx = 0, sy = 0;
      for (const l of lines)
        if (angDiff(l.ang, c) < (1.5 * Math.PI) / 180) {
          sx += Math.cos(2 * l.ang) * l.len;
          sy += Math.sin(2 * l.ang) * l.len;
        }
      let d = Math.atan2(sy, sx) / 2;
      if (d < 0) d += Math.PI;
      dirs.push(sx || sy ? d : c);
    }
    if (dirs.length >= 4) break;
  }
  if (!dirs.length) dirs.push(0, Math.PI / 2);
  return dirs;
}

type Edge = { ang: number; ux: number; uy: number; nx: number; ny: number; rho: number; s0: number; s1: number; face?: boolean };

const edgeOf = (a: Pt, b: Pt, ang: number): Edge => {
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let s0 = a[0] * ux + a[1] * uy, s1 = b[0] * ux + b[1] * uy;
  if (s0 > s1) [s0, s1] = [s1, s0];
  return { ang, ux, uy, nx, ny, rho: mid[0] * nx + mid[1] * ny, s0, s1 };
};

/**
 * The drawn wall face this edge belongs on: of the lines parallel to it within `reach`, grouped by where they sit
 * across it, the group running along the most of it (face lines on both sides of a door count together). Null when
 * nothing runs along at least a third of it.
 */
function faceFor(e: Edge, lines: Line[], reach: number, inch: number, inward = 0): number | null {
  const groups = new Map<number, { rho: number; along: number; w: number }>();
  const len = e.s1 - e.s0;
  for (const l of lines) {
    if (angDiff(l.ang, e.ang) > (2 * Math.PI) / 180) continue;
    const r1 = l.x1 * e.nx + l.y1 * e.ny, r2 = l.x2 * e.nx + l.y2 * e.ny;
    const rho = (r1 + r2) / 2;
    if (Math.abs(rho - e.rho) > reach) continue;
    let a = l.x1 * e.ux + l.y1 * e.uy, b = l.x2 * e.ux + l.y2 * e.uy;
    if (a > b) [a, b] = [b, a];
    const along = Math.min(b, e.s1) - Math.max(a, e.s0);
    if (along <= 0) continue;
    const k = Math.round(rho / (0.75 * inch));
    const g = groups.get(k) ?? { rho: 0, along: 0, w: 0 };
    g.rho += rho * along;
    g.w += along;
    g.along += along;
    groups.set(k, g);
  }
  // neighbouring bins are the same line drawn twice
  let best: number | null = null, bestScore = -Infinity;
  for (const [k, g] of groups) {
    const near = [groups.get(k - 1), g, groups.get(k + 1)].filter(Boolean) as { rho: number; along: number; w: number }[];
    const along = Math.min(len, near.reduce((s, q) => s + q.along, 0));
    const rho = g.rho / g.w;
    // the room's own side of the wall, not the far side: the face furthest into the room (`inward`: which way across
    // the edge the room is), else the nearest
    const score = inward ? (rho - e.rho) * inward : -Math.abs(rho - e.rho);
    if (along >= len / 3 && score > bestScore) {
      bestScore = score;
      best = rho;
    }
  }
  return best;
}

/** Whether (x, y) is inside the ring. */
function inRing(P: Pt[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
}

/** Where two edge lines cross (null when they're parallel). */
function meet(a: Edge, b: Edge): Pt | null {
  const det = a.nx * b.ny - a.ny * b.nx;
  if (Math.abs(det) < 1e-6) return null;
  return [(a.rho * b.ny - b.rho * a.ny) / det, (a.nx * b.rho - b.nx * a.rho) / det];
}

function polyArea(P: Pt[]) {
  let a = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]);
  return Math.abs(a / 2);
}

/** Douglas–Peucker on a closed ring. */
export function simplifyRing(P: Pt[], tol: number): Pt[] {
  if (P.length < 4) return P;
  const keep = new Uint8Array(P.length);
  let far = 0, fd = -1;
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[0][0], P[i][1] - P[0][1]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  keep[0] = keep[far] = 1;
  const n = P.length;
  const rec = (a: number, b: number) => {
    const A = P[a % n], B = P[b % n];
    const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
    let bi = -1, bd = tol;
    for (let k = a + 1; k < b; k++) {
      const p = P[k % n];
      const d = Math.abs((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / L;
      if (d > bd) {
        bd = d;
        bi = k;
      }
    }
    if (bi < 0) return;
    keep[bi % n] = 1;
    rec(a, bi);
    rec(bi, b);
  };
  rec(0, far);
  rec(far, n);
  return P.filter((_, i) => keep[i]);
}

/** How much of the last outline neatened ran along drawn walls (0–1): a room the AI ran out through an opening, or
 * across open floor, has edges with no wall under them. */
export let lastOnWall = 0;
/** Whether the last outline neatened came out neat (false: it couldn't be squared up without changing the room). */
export let lastNeat = false;

/**
 * The neat version of a traced room outline (plan units). `segments`: the sheet's drawn lines; `unitsPerFoot`:
 * its scale. `prefer`: an outline whose edges are already exact (Find area's, when the AI cut it back) — an edge
 * along one of them takes it first. Returns the outline unchanged when it can't be made neat without changing the room.
 */
export function neatenOutline(P: Pt[], segments: Float32Array | number[], unitsPerFoot: number, prefer?: Pt[]): Pt[] {
  lastNeat = false;
  const inch = unitsPerFoot / 12;
  const rough = simplifyRing(P, 2.5 * inch);
  if (rough.length < 3) return P;
  const lines = linesNear(segments, rough, 4 * unitsPerFoot, 6 * inch);
  const dirs = wallDirections(lines.length ? lines : rough.map((p, i) => { const q = rough[(i + 1) % rough.length]; return { x1: p[0], y1: p[1], x2: q[0], y2: q[1], len: Math.hypot(q[0] - p[0], q[1] - p[1]), ang: angOf(q[0] - p[0], q[1] - p[1]) }; }));
  const preferLines: Line[] = (prefer ?? []).map((p, i) => {
    const q = prefer![(i + 1) % prefer!.length];
    return { x1: p[0], y1: p[1], x2: q[0], y2: q[1], len: Math.hypot(q[0] - p[0], q[1] - p[1]), ang: angOf(q[0] - p[0], q[1] - p[1]) };
  });
  let onWall = 0, total = 0, askew = false;
  // 1. Each edge squared to the nearest wall direction (within 15°), then onto a drawn face alongside it.
  let edges: Edge[] = [];
  for (let i = 0; i < rough.length; i++) {
    const a = rough[i], b = rough[(i + 1) % rough.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
    const raw = angOf(b[0] - a[0], b[1] - a[1]);
    let ang = raw, bd = (15 * Math.PI) / 180;
    for (const d of dirs) {
      const dd = angDiff(raw, d);
      if (dd < bd) {
        bd = dd;
        ang = d;
      }
    }
    // (An edge that runs no way the walls do: a short one — under 2½' — is the AI rounding a corner, kept; a longer
    // one is a blob's side, out in the yard: not neat.)
    if (ang === raw && dirs.every((d) => angDiff(raw, d) > 1e-6) && Math.hypot(b[0] - a[0], b[1] - a[1]) >= 2.5 * unitsPerFoot) askew = true;
    const e = edgeOf(a, b, ang);
    // (Which way the room is across this edge: a step off its middle that's inside the outline.)
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const inward = inRing(rough, mid[0] + e.nx * inch, mid[1] + e.ny * inch) ? 1 : inRing(rough, mid[0] - e.nx * inch, mid[1] - e.ny * inch) ? -1 : 0;
    const own = prefer ? faceFor(e, preferLines, 3 * inch, inch) : null;
    const face = own ?? faceFor(e, lines, 6 * inch, inch, inward);
    if (face !== null) e.rho = face;
    e.face = face !== null;
    onWall += face !== null ? e.s1 - e.s0 : 0;
    total += e.s1 - e.s0;
    edges.push(e);
  }
  // 2. Neighbours on the same line become one edge; slivers (under 4") between two edges going the same way go.
  for (let pass = 0; pass < 3; pass++) {
    const merged: Edge[] = [];
    for (const e of edges) {
      const last = merged[merged.length - 1];
      if (last && angDiff(last.ang, e.ang) < 1e-3 && Math.abs(last.rho - e.rho) < 1.5 * inch) {
        last.s0 = Math.min(last.s0, e.s0);
        last.s1 = Math.max(last.s1, e.s1);
        continue;
      }
      merged.push({ ...e });
    }
    if (merged.length > 2) {
      const f = merged[0], l = merged[merged.length - 1];
      if (angDiff(f.ang, l.ang) < 1e-3 && Math.abs(f.rho - l.rho) < 1.5 * inch) merged.pop();
    }
    edges = merged.filter((e, i) => {
      const prev = merged[(i + merged.length - 1) % merged.length], next = merged[(i + 1) % merged.length];
      return !(e.s1 - e.s0 < 4 * inch && angDiff(prev.ang, next.ang) < 1e-3 && Math.abs(prev.rho - next.rho) < 3 * inch);
    });
  }
  // 2b. Corners the AI rounds off: a short edge (under 18") — or a few in a row, under 2' in all — on no drawn wall
  // face, at a slant to the edges either side, which meet at an angle: dropped, so those two meet in a square
  // corner. (A real angled wall, a 45° pantry, has its face drawn and stays.)
  {
    const slanted = (a: Edge, b: Edge) => angDiff(a.ang, b.ang) >= (25 * Math.PI) / 180;
    const cand = (e: Edge) => !e.face && e.s1 - e.s0 < 18 * inch;
    for (let pass = 0; pass < 6 && edges.length > 3; pass++) {
      const n = edges.length;
      let dropped = false;
      for (let i = 0; i < n && !dropped; i++) {
        if (!cand(edges[i])) continue;
        let j = i, total = 0;
        while (cand(edges[j % n]) && j - i < n - 2) total += edges[j % n].s1 - edges[j++ % n].s0;
        const P = edges[(i + n - 1) % n], R = edges[j % n];
        const run = edges.slice(i, j).concat(j > n ? edges.slice(0, j - n) : []);
        if (cand(P) || total >= 24 * inch || !slanted(P, R) || !run.some((e) => slanted(e, P) && slanted(e, R))) continue;
        const drop = new Set(Array.from({ length: j - i }, (_, k) => (i + k) % n));
        edges = edges.filter((_, k) => !drop.has(k));
        dropped = true;
      }
      if (!dropped) break;
    }
  }
  lastOnWall = total ? onWall / total : 0;
  if (edges.length < 3) return P;
  // 3. Corners where each edge meets the next; two parallel edges in a row get a short square step between them.
  const out: Pt[] = [];
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i], b = edges[(i + 1) % edges.length];
    const x = meet(a, b);
    if (x) {
      out.push(x);
      continue;
    }
    // parallel (a step): end of a, then across to b
    const s = (a.s1 + b.s0) / 2;
    out.push([a.ux * s + a.nx * a.rho, a.uy * s + a.ny * a.rho], [b.ux * s + b.nx * b.rho, b.uy * s + b.ny * b.rho]);
  }
  // 4. Still the same room? (area within 12%, every corner near the rough outline)
  const A0 = polyArea(rough), A1 = polyArea(out);
  if (!(A1 > 0.88 * A0 && A1 < 1.12 * A0)) return rough;
  const far = (p: Pt) => {
    let d = Infinity;
    for (let i = 0; i < rough.length; i++) {
      const a = rough[i], b = rough[(i + 1) % rough.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
    return d;
  };
  if (out.some((p) => far(p) > 12 * inch)) return rough;
  lastNeat = !askew;
  return out;
}
