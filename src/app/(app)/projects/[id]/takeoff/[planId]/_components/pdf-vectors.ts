import type { PDFPageProxy } from "pdfjs-dist";

type PdfJs = typeof import("pdfjs-dist");
type Matrix = [number, number, number, number, number, number];

import { drawnDoors } from "@/lib/room-detect/sheet-kind";
import { cutAtTicks, joinLines, oneSlash, traceLines, traceSwings, trimInFill, alignFaces, linesInFill, markFill, type FillMask } from "@/lib/picture-lines";

// pdf.js path commands inside a constructPath operation (not exported by the library).
const DrawOPS = { moveTo: 0, lineTo: 1, curveTo: 2, quadraticCurveTo: 3, closePath: 4 } as const;

const MIN_SEGMENT = 2.5; // page units; skips hatching specks and tiny text strokes
const MAX_SEGMENTS = 300_000;

function mul(m: Matrix, n: Matrix): Matrix {
  // m × n: apply n first, then m.
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/**
 * The straight line segments a PDF page draws, in page units (the same space the
 * takeoff stores points in). Returned as [x1, y1, x2, y2, ...]. Curves contribute
 * their end points only (as zero-length segments). Scanned plans have none.
 * `arcs`, when given, collects the radius of every quarter circle drawn (door swings —
 * a clue to the sheet's scale). `fills`, when given, collects every filled shape with its color
 * (a plan that fills its walls solid marks them that way). `swings`, when given, collects every quarter
 * circle as a door swing: its hinge (the circle's center), radius and two ends. `images`, when given, collects the box
 * of every picture drawn on the page.
 */
export async function extractSegments(pdfjs: PdfJs, page: PDFPageProxy, arcs?: number[], fills?: FillShape[], swings?: DoorSwing[], images?: number[][]): Promise<Float32Array> {
  const { OPS } = pdfjs;
  const list = await page.getOperatorList();
  const vt = page.getViewport({ scale: 1 }).transform as Matrix;
  const out: number[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  let color = "#000000";
  const colors: string[] = [];
  const fillOps = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  // Filled triangles, held back: some programs fill a solid wall as a string of triangles, and the seams between
  // them (an edge two triangles share) cross the wall from corner to corner — no line anyone drew.
  const tris = new Map<string, number[]>();
  // Short pieces, specks too (under MIN_SEGMENT, left out of `out`): a door swing drawn as tiny strokes, each its own path.
  const shortPieces: number[] = [];

  for (let i = 0; i < list.fnArray.length && out.length < MAX_SEGMENTS * 4; i++) {
    const fn = list.fnArray[i];
    const args = list.argsArray[i] as unknown[];
    if (fn === OPS.save) {
      stack.push(ctm);
      colors.push(color);
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? ctm;
      color = colors.pop() ?? color;
    } else if (fn === OPS.setFillRGBColor) color = typeof args?.[0] === "string" ? (args[0] as string) : color;
    else if (fn === OPS.transform) ctm = mul(ctm, args as unknown as Matrix);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      const m = args?.[0] as Matrix | null;
      if (Array.isArray(m) || (m && typeof m === "object" && "length" in m)) ctm = mul(ctm, Array.from(m as ArrayLike<number>) as Matrix);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    // (Where pictures sit on the page, as boxes [x0, y0, x1, y1] — a plan whose drawing is a picture, 240 Wren.)
    else if (images && (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject)) {
      const m = mul(vt, ctm);
      const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]], ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
      images.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    }
    else if (fn === OPS.constructPath) {
      const paintOp = args?.[0] as number;
      if (paintOp === OPS.endPath) continue; // clipping paths aren't drawn
      const data = (args?.[1] as unknown[] | undefined)?.[0] as ArrayLike<number> | undefined;
      if (!data || typeof (data as { length?: number }).length !== "number") continue;
      const m = mul(vt, ctm);
      const tx = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      let cur: [number, number] | null = null;
      let start: [number, number] | null = null;
      // This piece of the path so far: where its lines start in `out`, its corners, and whether it's all lines.
      let subAt = out.length;
      let subPts: [number, number][] = [];
      let subLines = true;
      const filled = fillOps.has(paintOp);
      const endSub = () => {
        // A filled triangle: its three sides go to `tris` instead (the same triangle twice counts once).
        // (Corners in order, the closing one back at the start dropped — closed both ways, it can show up twice.)
        const pts = subPts.filter((q, k) => k === 0 || q[0] !== subPts[k - 1][0] || q[1] !== subPts[k - 1][1]);
        while (pts.length > 1 && pts[pts.length - 1][0] === pts[0][0] && pts[pts.length - 1][1] === pts[0][1]) pts.pop();
        const n = (out.length - subAt) / 4;
        if (filled && subLines && pts.length === 3 && n >= 3 && n <= 5) {
          const lines = out.splice(subAt, n * 4);
          const sides: number[] = [];
          for (let k = 0; k < lines.length; k += 4) if (lines[k] !== lines[k + 2] || lines[k + 1] !== lines[k + 3]) sides.push(...lines.slice(k, k + 4));
          const key = pts.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).sort().join(" ");
          if (sides.length === 12) tris.set(key, sides);
          else out.push(...lines); // (not three plain sides after all: as it was)
        }
        subAt = out.length;
        subPts = [];
        subLines = true;
      };
      // A filled shape's outline, ring by ring (curves by their ends).
      const filling = fills && fillOps.has(paintOp);
      const rings: number[][] = [];
      const at = (q: [number, number], fresh = false) => {
        if (!filling) return;
        if (fresh || !rings.length) rings.push([]);
        rings[rings.length - 1].push(q[0], q[1]);
      };
      const seg = (a: [number, number], b: [number, number]) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len >= MIN_SEGMENT || len === 0) out.push(a[0], a[1], b[0], b[1]);
        if (swings && len > 0 && len < 24) shortPieces.push(a[0], a[1], b[0], b[1]);
      };
      // (A door swing some programs draw as a run of short straight pieces, not a curve: each run of
      // lines in the path, looked at for one when it ends.)
      let run: [number, number][] = [];
      const endRun = () => {
        if (swings && run.length >= 6) swings.push(...polylineArcs(run));
        run = [];
      };
      for (let j = 0; j < data.length;) {
        const op = data[j++];
        if (op === DrawOPS.moveTo) {
          endRun();
          endSub();
          cur = start = tx(data[j++], data[j++]);
          subPts.push(cur);
          run.push(cur);
          at(cur, true);
        } else if (op === DrawOPS.lineTo) {
          const p = tx(data[j++], data[j++]);
          if (cur) seg(cur, p);
          subPts.push(p);
          if (!run.length && cur) run.push(cur);
          run.push(p);
          cur = p;
          at(p);
        } else if (op === DrawOPS.curveTo) {
          endRun();
          subLines = false;
          const c1 = tx(data[j++], data[j++]);
          const c2 = tx(data[j++], data[j++]);
          const p = tx(data[j++], data[j++]);
          if (cur) out.push(cur[0], cur[1], cur[0], cur[1], p[0], p[1], p[0], p[1]);
          if (cur && arcs) {
            const r = quarterCircleRadius(cur, c1, c2, p);
            if (r) arcs.push(r);
          }
          // (A door drawn open part way — 45°, say — swings a shorter arc from the same hinge.)
          if (cur && swings) {
            const q = circleArc(cur, c1, c2, p, 25, 100);
            if (q) swings.push({ x: q.cx, y: q.cy, r: q.r, a: cur, b: p });
          }
          cur = p;
          at(p);
        } else if (op === DrawOPS.quadraticCurveTo) {
          endRun();
          subLines = false;
          j += 2;
          const p = tx(data[j++], data[j++]);
          if (cur) out.push(p[0], p[1], p[0], p[1]);
          cur = p;
          at(p);
        } else if (op === DrawOPS.closePath) {
          endRun();
          if (cur && start) {
            seg(cur, start);
            subPts.push(start);
          }
          cur = start;
          endSub();
        } else {
          subLines = false;
          break; // unknown operator: stop reading this path
        }
      }
      endRun();
      endSub();
      if (filling) {
        const kept = rings.filter((r) => r.length >= 6);
        if (kept.length) fills.push({ color, rings: kept });
      }
    }
  }
  // The triangles' sides that no other triangle shares: the outline of what they fill. (A side shared twice over is
  // a seam inside; an odd count, kept.)
  if (tris.size) {
    const sides = new Map<string, { n: number; s: number[] }>();
    for (const t of tris.values())
      for (let k = 0; k < t.length; k += 4) {
        const a = `${t[k].toFixed(2)},${t[k + 1].toFixed(2)}`, b = `${t[k + 2].toFixed(2)},${t[k + 3].toFixed(2)}`;
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        const e = sides.get(key);
        if (e) e.n++;
        else sides.set(key, { n: 1, s: t.slice(k, k + 4) });
      }
    for (const e of sides.values()) if (e.n % 2 === 1 && out.length < MAX_SEGMENTS * 4) out.push(...e.s);
  }
  // Door swings drawn as tiny straight pieces each its own path (2026-11-25, Goines: none read, so no doors at all):
  // the pieces chained end to end, read like a path's run.
  // (Door-sized: over 12 units — a 2' door at ⅛" = 1' is 18 — not a symbol's little circle; the scale isn't known here.)
  const doorSized = (w: DoorSwing) => w.r > 12;
  // Only on a sheet whose doors aren't read otherwise (none with its door drawn), and only when it finds a few (3+):
  // a sheet with some doors read and the rest not runs rooms together through the rest (Find area leaves an opening
  // with no swing open once a sheet has swings — 2026-11-25, O'Quinn: 2 found, 5 rooms joined).
  // (OFF for now — lab only: on the answer key it shrank rooms builders kept, Goines and Winnie among them. 2026-11-25.)
  if (swings && (globalThis as { __chainArcs?: boolean }).__chainArcs && drawnDoors(out, swings.filter(doorSized)) === 0) {
    // (From the short pieces, specks and all: Harrison's swings are 2.4-unit strokes. 2026-11-30.)
    const more = chainedArcs((globalThis as { __chainOut?: boolean }).__chainOut ? out : shortPieces);
    if (drawnDoors(out, more.filter(doorSized)) >= 3) swings.push(...more);
  }
  return new Float32Array(out);
}

/**
 * Arcs drawn as short straight pieces that aren't one path (each piece its own): pieces under 24 units chained
 * where exactly two meet end to end, each chain read by `polylineArcs`.
 */
export function chainedArcs(out: ArrayLike<number>): DoorSwing[] {
  const key = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const pieces: number[] = [];
  const ends = new Map<string, number[]>();
  for (let i = 0; i + 3 < out.length; i += 4) {
    const L = Math.hypot(out[i + 2] - out[i], out[i + 3] - out[i + 1]);
    if (!(L > 0) || L >= 24) continue;
    const k = pieces.length / 4;
    pieces.push(out[i], out[i + 1], out[i + 2], out[i + 3]);
    for (const e of [0, 1]) {
      const kk = key(out[i + 2 * e], out[i + 2 * e + 1]);
      const list = ends.get(kk);
      if (list) list.push(k, e);
      else ends.set(kk, [k, e]);
    }
  }
  const used = new Uint8Array(pieces.length / 4);
  const arcsOut: DoorSwing[] = [];
  for (let k0 = 0; k0 < used.length; k0++) {
    if (used[k0]) continue;
    used[k0] = 1;
    const chain: [number, number][] = [
      [pieces[4 * k0], pieces[4 * k0 + 1]],
      [pieces[4 * k0 + 2], pieces[4 * k0 + 3]],
    ];
    for (const fwd of [true, false])
      for (;;) {
        const tip = fwd ? chain[chain.length - 1] : chain[0];
        const list = ends.get(key(tip[0], tip[1]));
        // (Exactly two pieces meet here — one the chain's own: a fork or a corner of more isn't an arc.)
        if (!list || list.length !== 4) break;
        const at = used[list[0]] ? 2 : 0;
        if (used[list[at]]) break;
        const [k, e] = [list[at], list[at + 1]];
        used[k] = 1;
        const far: [number, number] = [pieces[4 * k + 2 * (1 - e)], pieces[4 * k + 2 * (1 - e) + 1]];
        if (fwd) chain.push(far);
        else chain.unshift(far);
      }
    if (chain.length >= 6) arcsOut.push(...polylineArcs(chain));
  }
  // (The strokes at each end — touching the jamb, the door's slab — meet more than one other, so the chain stops a
  // stroke or two short: each end squared up to the nearest 45° within 15°, as the door's drawn. Harrison, 2026-11-30.)
  if (!(globalThis as { __noArcSnap?: boolean }).__noArcSnap)
    for (const w of arcsOut)
      for (const k of ["a", "b"] as const) {
        const e = w[k], a = Math.atan2(e[1] - w.y, e[0] - w.x), q = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
        if (Math.abs(a - q) <= (15 * Math.PI) / 180) w[k] = [w.x + w.r * Math.cos(q), w.y + w.r * Math.sin(q)];
      }
  return arcsOut;
}

/** A filled shape on the page: its color ("#rrggbb") and outline rings ([x, y, x, y, …], page units). */
export type FillShape = { color: string; rings: number[][] };

/**
 * The radius of a curve that's a quarter circle (a door swing), or null. Its center is where the
 * lines square to the curve at each end cross; both ends must be the same distance from it, a
 * quarter turn apart.
 */
export function quarterCircleRadius(p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number]): number | null {
  return quarterCircle(p0, c1, c2, p3)?.r ?? null;
}

/** A door swing on the page: the hinge (x, y), the door's width (r) and the swing's two ends (page units). */
export type DoorSwing = { x: number; y: number; r: number; a: [number, number]; b: [number, number] };

/** A curve that's a quarter circle: its center and radius, or null (see quarterCircleRadius). */
export function quarterCircle(p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number]) {
  return circleArc(p0, c1, c2, p3, 80, 100);
}

/** A curve that's a piece of a circle turning `minTurn`–`maxTurn` degrees: its center and radius, or null. */
export function circleArc(p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number], minTurn: number, maxTurn: number): { cx: number; cy: number; r: number } | null {
  const n0 = [-(c1[1] - p0[1]), c1[0] - p0[0]];
  const n3 = [-(p3[1] - c2[1]), p3[0] - c2[0]];
  const det = -n0[0] * n3[1] + n0[1] * n3[0];
  if (Math.abs(det) < 1e-9) return null;
  const dx = p3[0] - p0[0];
  const dy = p3[1] - p0[1];
  const s = (-dx * n3[1] + dy * n3[0]) / det;
  const cx = p0[0] + n0[0] * s;
  const cy = p0[1] + n0[1] * s;
  const r0 = Math.hypot(p0[0] - cx, p0[1] - cy);
  const r3 = Math.hypot(p3[0] - cx, p3[1] - cy);
  if (!(r0 > 3) || Math.abs(r0 - r3) > 0.05 * r0) return null;
  const a = [p0[0] - cx, p0[1] - cy];
  const b = [p3[0] - cx, p3[1] - cy];
  const turn = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) * (180 / Math.PI);
  return turn > minTurn && turn < maxTurn ? { cx, cy, r: r0 } : null;
}

/**
 * Door swings drawn as a run of short straight pieces (a polyline, not a curve): stretches of `pts` where
 * the pieces are alike in length and each turns the same way by a little (1°–25°), on one circle, turning
 * 25°–100° in all. Each: its center (the hinge), radius and two ends — as `circleArc` gives for a curve.
 */
export function polylineArcs(pts: [number, number][]): DoorSwing[] {
  const out: DoorSwing[] = [];
  const DEG = Math.PI / 180;
  const len = (i: number) => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  const turn = (i: number) => {
    const [ax, ay] = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
    const [bx, by] = [pts[i + 2][0] - pts[i + 1][0], pts[i + 2][1] - pts[i + 1][1]];
    return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  };
  let i = 0;
  while (i + 2 < pts.length) {
    const first = len(i);
    const sign = Math.sign(turn(i));
    let j = i;
    // (Pieces i…j: each like the first in length, each turning the same way a little.)
    while (j + 2 < pts.length) {
      const t = turn(j);
      const l = len(j + 1);
      if (!(first > 0) || Math.sign(t) !== sign || Math.abs(t) < 1 * DEG || Math.abs(t) > 25 * DEG || l < 0.6 * first || l > 1.6 * first) break;
      j++;
    }
    const n = j - i + 1;
    if (n >= 5) {
      const [a, m, b] = [pts[i], pts[i + Math.round(n / 2)], pts[j + 1]];
      const c = circleThrough(a, m, b);
      if (c) {
        let fits = true;
        for (let k = i; k <= j + 1 && fits; k++) fits = Math.abs(Math.hypot(pts[k][0] - c.cx, pts[k][1] - c.cy) - c.r) <= 0.04 * c.r;
        // (How far it swings: the turns between its pieces, and half a piece's at each end.)
        let turned = 0;
        for (let k = i; k < j; k++) turned += Math.abs(turn(k));
        const swept = (turned * n) / (n - 1) / DEG;
        if (fits && swept > 25 && swept < 100) out.push({ x: c.cx, y: c.cy, r: c.r, a, b });
      }
    }
    i = Math.max(i + 1, j);
  }
  return out;
}

/** The circle through three points, or null when they're in a line. */
function circleThrough(a: [number, number], b: [number, number], c: [number, number]) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const sa = a[0] * a[0] + a[1] * a[1];
  const sb = b[0] * b[0] + b[1] * b[1];
  const sc = c[0] * c[0] + c[1] * c[1];
  const cx = (sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / d;
  const cy = (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / d;
  return { cx, cy, r: Math.hypot(a[0] - cx, a[1] - cy) };
}

/** All of a PDF page's own text, as one string (scanned plans, and most CAD plans, have none). */
export async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  return content.items.map((i) => ("str" in i ? i.str : "")).join(" ");
}

/** A box around some of the plan's own text, in page units: [left, top, right, bottom]. */
export type TextBox = [number, number, number, number];

/**
 * Where a PDF page has text (dimensions, room names, notes), as boxes in page units — so the
 * print's labels can stay off it. Scanned plans have none.
 */
export async function extractTextBoxes(pdfjs: PdfJs, page: PDFPageProxy): Promise<TextBox[]> {
  return (await extractTextItems(pdfjs, page)).map((t) => t.box);
}

/** A PDF page's text, each piece with its box (as in `extractTextBoxes`). */
export async function extractTextItems(pdfjs: PdfJs, page: PDFPageProxy): Promise<{ str: string; box: TextBox }[]> {
  const vt = page.getViewport({ scale: 1 }).transform as Matrix;
  const content = await page.getTextContent();
  const out: { str: string; box: TextBox }[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim() || !(item.width > 0)) continue;
    const t = pdfjs.Util.transform(vt, item.transform) as Matrix;
    const along = Math.hypot(t[0], t[1]);
    const tall = Math.hypot(t[2], t[3]);
    if (!(along > 0) || !(tall > 0)) continue;
    const ux = t[0] / along;
    const uy = t[1] / along;
    // "Up" from the baseline (the text's own vertical, whichever way it's turned).
    const vx = t[2] / tall;
    const vy = t[3] / tall;
    const [x, y] = [t[4], t[5]];
    const w = item.width;
    const corners: [number, number][] = [
      [x - vx * tall * 0.25, y - vy * tall * 0.25], // below the baseline (descenders)
      [x + ux * w - vx * tall * 0.25, y + uy * w - vy * tall * 0.25],
      [x + ux * w + vx * tall, y + uy * w + vy * tall],
      [x + vx * tall, y + vy * tall],
    ];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    out.push({ str: item.str.trim(), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  return out;
}

/**
 * A sheet whose drawing is a picture (240 Wren, 2026-12-07): pictures cover most of the page and few lines are drawn
 * — the text, the sheet's frame. A plan drawn in lines with a logo or a photo on it isn't one.
 */
export function isPicturePage(width: number, height: number, images: number[][], segmentCount: number): boolean {
  let cover = 0;
  for (const b of images) cover += Math.max(0, Math.min(b[2], width) - Math.max(b[0], 0)) * Math.max(0, Math.min(b[3], height) - Math.max(b[1], 0));
  return cover >= 0.8 * width * height && segmentCount < PICTURE_MAX_SEGMENTS;
}
const PICTURE_MAX_SEGMENTS = 8_000;

export type MakeCanvas = (w: number, h: number) => { canvas: unknown; ctx: CanvasRenderingContext2D };

/**
 * `wallsOnly`: only the lines drawn thick — a picture sheet's walls; the hairlines (doors, windows, a garage door's
 * dashes, dimensions) left out, so a room squares up to its walls, not a door drawn shut (2026-12-07, 240 Wren: the
 * garage, closet, bath and bedroom each stopped at one).
 *
 * `fillOut`: given (sized to the page, a cell per unit), gets where the drawing is filled gray — a wall's poché.
 * `allOut`: given, gets every line traced, hairlines too (joined, not cut) — the stairs are read from them.
 *
 * The straight lines of a picture sheet's drawing, traced from the page drawn sharp (3 pixels a page unit — at ¼" = 1',
 * about 4½ a real inch), a tile at a time, the tiles overlapping so a line along a seam is whole in one of them.
 */
/** `seg` without the sheet's border frame: lines running 85% of the page's width or height (a picture's frame is traced as
 * thick as a wall, and Find walls took it for one — the yard along both its faces. 245 Balsam, 2026-12-07.) */
function withoutBorder(seg: number[], pageW: number, pageH: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + 3 < seg.length; i += 4) {
    if (Math.abs(seg[i + 2] - seg[i]) >= 0.85 * pageW || Math.abs(seg[i + 3] - seg[i + 1]) >= 0.85 * pageH) continue;
    out.push(seg[i], seg[i + 1], seg[i + 2], seg[i + 3]);
  }
  return out;
}
/** `seg` without its slanted lines (neither level nor plumb) shorter than `min` page units. */
function withoutShortSlants(seg: number[], min: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + 3 < seg.length; i += 4) {
    const dx = Math.abs(seg[i + 2] - seg[i]), dy = Math.abs(seg[i + 3] - seg[i + 1]);
    if (dx > 0.5 && dy > 0.5 && Math.hypot(dx, dy) < min) continue;
    out.push(seg[i], seg[i + 1], seg[i + 2], seg[i + 3]);
  }
  return out;
}

export async function pictureLines(page: PDFPageProxy, makeCanvas: MakeCanvas, swings?: DoorSwing[], wallsOnly = false, scale = 3, allOut?: number[], fillOut?: FillMask): Promise<Float32Array> {
  const vp = page.getViewport({ scale });
  const [Wt, Ht] = [Math.ceil(vp.width), Math.ceil(vp.height)];
  // (Overlap enough for a door: its whole swing in the tile its hinge is in.)
  const TILE = 2048, PAD = 220;
  // (Hairlines — dimensions and their extension lines among them — apart from the rest: only they're cut at ticks.
  // A wall's face often has a dimension's tick on it, and stays whole.)
  const segs: number[] = [], hairlines: number[] = [];
  // (The page drawn once, the tiles read from it: drawn tile by tile, the whole picture was decoded again for each —
  // 12 s of 15 on 240 Wren, 2026-12-07.)
  const { ctx } = makeCanvas(Wt, Ht);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, Wt, Ht);
  await page.render({ canvasContext: ctx, viewport: vp } as never).promise;
  for (let ty = 0; ty < Ht; ty += TILE)
    for (let tx = 0; tx < Wt; tx += TILE) {
      // (A breath between tiles: traced in the browser, the page keeps answering.)
      await new Promise((done) => setTimeout(done, 0));
      const [x0, y0] = [Math.max(0, tx - PAD), Math.max(0, ty - PAD)];
      const [w, h] = [Math.min(Wt, tx + TILE + PAD) - x0, Math.min(Ht, ty + TILE + PAD) - y0];
      const rgba = ctx.getImageData(x0, y0, w, h).data;
      const gray = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) gray[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
      // (Each stroke kept by the one tile whose own part — the overlap shared out — its middle falls in.)
      const keep: [number, number, number, number] = [tx - x0, ty - y0, tx - x0 + TILE, ty - y0 + TILE];
      const at = { scale, ox: x0 / scale, oy: y0 / scale };
      const thin: number[] = [];
      const raw: number[] = [];
      const traced0 = traceLines(gray, w, h, { ...at, thin: raw });
      // (Faces cut where they run on through a wall's gray fill, so they meet at the corners — 245 Balsam.)
      const trimmed = trimInFill(gray, w, h, traced0, raw, at);
      const traced = trimmed.seg;
      for (const v of trimmed.thin) thin.push(v); // (one by one: a dense scan's lines are too many to spread into push)
      // (The lines between a wall's layers — stud wall, brick — are black ink inside its gray fill: the fill read as
      // one stroke hides them. Traced again with the fill taken out, the ink alone; kept where they're inside a fill.)
      if (wallsOnly) {
        const ink = gray.map((v) => (v > 60 && v < 200 ? 255 : v));
        const inkThin: number[] = [];
        const inkLines = traceLines(ink, w, h, { ...at, thin: inkThin });
        const inside = linesInFill(gray, w, h, inkLines, inkLines.map(() => 1).slice(0, inkLines.length / 4), at);
        for (const k of inside) {
          traced.push(inkLines[k * 4], inkLines[k * 4 + 1], inkLines[k * 4 + 2], inkLines[k * 4 + 3]);
          thin.push(1);
        }
      }
      const layers = linesInFill(gray, w, h, traced, thin, at);
      for (let i = 0; i < traced.length; i += 4) {
        const [mx, my] = [((traced[i] + traced[i + 2]) / 2) * scale - x0, ((traced[i + 1] + traced[i + 3]) / 2) * scale - y0];
        // (A hairline inside a wall's fill — between a stud wall and its brick — goes with the walls.)
        if (mx >= keep[0] && mx < keep[2] && my >= keep[1] && my < keep[3]) (thin[i / 4] && !layers.has(i / 4) ? hairlines : segs).push(traced[i], traced[i + 1], traced[i + 2], traced[i + 3]);
      }
      if (swings) swings.push(...traceSwings(gray, w, h, traced, { ...at, keep }));
      if (fillOut) markFill(gray, w, h, at, keep, fillOut);
    }
  const joined = oneSlash(joinLines(segs));
  // (Ticks are slanted strokes of either kind; the cutting is of the hairlines.)
  const thinJoined = oneSlash(joinLines(hairlines));
  if (allOut) for (const list of [joined, thinJoined]) for (const v of list) allOut.push(v); // (one by one: a dense scan overflows push(...))
  // (Walls only: no short slanted strokes — a dimension's slash, the hatching inside a wall's gray fill, both drawn as
  // thick as a wall. 245 Balsam, 2026-12-07: 7,000 of them; Find walls took slashes for exterior walls. A real
  // angled wall runs longer — 36 page units, 2' at ¼" = 1'.)
  // (And each wall face's pieces lined up, so a wall reads one thickness all along it — 245 Balsam.)
  if (wallsOnly) return new Float32Array(joinLines(alignFaces(withoutShortSlants(withoutBorder(joined, Wt / scale, Ht / scale), 36))));
  return new Float32Array([...joined, ...cutAtTicks(thinJoined, [...joined, ...thinJoined])]);
}
