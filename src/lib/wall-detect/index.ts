/**
 * Wall finder: click one wall on a plan and find the walls connected to it.
 *
 * Works on the line work of a CAD-made PDF (the same lines Snap uses), in page
 * units. A wall on a plan is two parallel lines its thickness apart. From the line
 * you click it finds that partner (the wall's thickness), then every other pair of
 * parallel lines the same thickness apart. Then:
 *  - a band of the same thickness filled with hatching is brick veneer, not a wall — unless the
 *    plan fills its walls' stud space with hatching too: then the band with layered faces
 *    (drywall, sheathing) is the wall, and the one with a bare outside face is the brick;
 *  - each wall is exterior or interior: an exterior wall has a skin along one side —
 *    brick, or siding/sheathing lines running close alongside — an interior wall is
 *    the same on both sides. Only walls of the kind you clicked are kept;
 *  - door openings are bridged: across the gap between two pieces of one straight
 *    wall, including the short stubs (returns) drawn where a door meets a wall;
 *    wider openings (garage doors, big windows) when the opening is drawn in the wall.
 * It returns their center lines, each wall on its own (corner to corner) — ready to
 * save as a Walls takeoff, a measurement per wall.
 *
 * It knows nothing about the app (no database, no screens): plain numbers in, plain
 * numbers out, so it can be tested and improved on its own. Scanned plans have no
 * line work — nothing to find.
 */

/** Which rules the wall finder runs: saved with each Find walls click (WallFindLog). Change it with them. */
export const WALL_DETECT_VERSION = "2026-12-08b";

export type Pt = [number, number];
export type WallKind = "exterior" | "interior";
/** An outside wall along the house's outline: the yard along one face for at least this share of it. */
const YARD_SHARE = 0.5;

export type WallFindOptions = {
  /** The sheet's scale: page units per real foot. */
  unitsPerFoot: number;
  /** How close (page units) a click must be to a line. */
  clickRadius: number;
  /** Thinnest and thickest wall to look for (the stud space between its faces), in inches (default 2–14). */
  minThicknessIn?: number;
  maxThicknessIn?: number;
  /** How far a wall's thickness may differ from the clicked one's, in inches (default 1/2 — a 2x4 and a 2x6 never mix). */
  toleranceIn?: number;
  /** Widest door opening to bridge between two pieces of a straight wall, in feet (default 7 — double doors). */
  maxDoorFt?: number;
  /** Widest opening drawn in the wall (garage door, window wall) to bridge, in feet (default 20). */
  maxOpeningFt?: number;
  /**
   * What's outside the house on this sheet (room-detect's `houseOutsideMap`), when it's been worked out:
   * a wall drawn plain (no siding or brick lines) with the yard or a porch along one face is an outside
   * wall — a porch's or patio's back wall. Without it such a wall reads as inside.
   */
  outside?: { x0: number; y0: number; cell: number; W: number; H: number; out: Uint8Array };
  /** An outside wall clicked: bring every outside wall this size along the house's outline too, joined or not (default on; needs `outside`). */
  outline?: boolean;
  /** The sheet's door swings (hinge, radius, the two ends of the arc): a door hung on a slant means a wall there. */
  doors?: { x: number; y: number; r: number; a?: Pt; b?: Pt }[];
  /** The sheet's filled shapes (color, rings as [x, y, …]): a plan that fills its outside and inside walls in different shades says which is which. */
  fills?: { color: string; rings: number[][] }[];
  /**
   * A picture sheet's gray (pdf-vectors' `pictureLines` fill map): is (x, y) inside a wall's poché? Its stud walls and
   * their brick or stone are gray bands alike, no hatching — a band filled along its middle is read as a hatched one
   * (a plan that hatches its walls and its brick alike), so the wall is told from its veneer by the yard side, as
   * there. 245 Balsam, 2026-12-07.
   */
  filled?: (x: number, y: number) => boolean;
  /**
   * A picture sheet (its lines traced from the picture): a little thing standing on its own in the yard — a post, a
   * symbol's box — has the yard along both faces, as a wall would where the outside map got into the house. Under 3'
   * it doesn't make the map doubted there (on 245 Balsam, a symbol by the garage threw out the yard along every wall
   * near it).
   */
  picture?: boolean;
  /**
   * The kind the takeoff asks for — its name says "Ext" or "Int" (`kindFromName`). The clicked wall is taken as that
   * kind whatever it looks like (the user, 2026-12-06: the takeoff already says which); the rest is read as before.
   */
  kind?: WallKind;
  /**
   * An inside wall clicked: every inside wall this thickness on the sheet, not just the ones joined to it (a 2x6
   * plumbing wall is rarely joined to the next). Only with the plan-reading AI (src/lib/ai-read), which then keeps
   * the ones it reads as this size — on its own this brings in shelves, counters and dimension lines too.
   */
  everyInside?: boolean;
  /**
   * The wall's size as the local wall AI reads it at the click (room-ai/walls.ts), when it's sure. Looking across
   * the wall, the gap between the line bunches that's this size is the wall — not just the first gap out (a 2x4
   * with siding drawn reads 11" that way; a closet's gap beside a 2x6 reads as the wall). The lines still give the
   * faces. No gap that size: as without it.
   */
  wantStud?: "2x4" | "2x6";
  /**
   * The local wall AI's reading of the sheet (room-ai/walls.ts): 0 = no wall, 1 = 2x4, 2 = 2x6, per pixel. A gap in a
   * straight wall (a window wall, a wide window in a hatched wall) that the AI reads as wall all across is bridged.
   */
  aiMap?: { ox: number; oy: number; S: number; W: number; H: number; cls: Uint8Array };
  /**
   * The line-reading AI's guess for the sheet's lines (line-ai/model.ts): x1, y1, x2, y2 per line, and per line 0 =
   * not a wall face, 1–4 = a wall face (Int 2x4, Int 2x6+, Ext 2x4, Ext 2x6+). Looking across the wall at the click,
   * only the faces count (siding, sheathing, a counter's edge drawn in the wall don't).
   */
  lineAi?: { lines: Float32Array; cls: Uint8Array };
};

/** The line AI's guess for a line: its class, or -1 when it didn't read it (shorter than 6"). */
const lineAiCache = new WeakMap<object, Map<string, number>>();
function lineAiOf(ai: { lines: Float32Array; cls: Uint8Array }, inch: number) {
  let m = lineAiCache.get(ai);
  if (!m) {
    m = new Map();
    const q = 0.25 * inch;
    for (let i = 0; i < ai.cls.length; i++) {
      const [x1, y1, x2, y2] = [ai.lines[4 * i], ai.lines[4 * i + 1], ai.lines[4 * i + 2], ai.lines[4 * i + 3]];
      m.set(`${Math.round(x1 / q)},${Math.round(y1 / q)},${Math.round(x2 / q)},${Math.round(y2 / q)}`, ai.cls[i]);
      m.set(`${Math.round(x2 / q)},${Math.round(y2 / q)},${Math.round(x1 / q)},${Math.round(y1 / q)}`, ai.cls[i]);
    }
    lineAiCache.set(ai, m);
  }
  const map = m;
  const q = 0.25 * inch;
  return (l: { x1: number; y1: number; x2: number; y2: number }) => map.get(`${Math.round(l.x1 / q)},${Math.round(l.y1 / q)},${Math.round(l.x2 / q)},${Math.round(l.y2 / q)}`) ?? -1;
}

/** "Ext 2x6 Wall" → exterior, "Interior Walls" → interior; a name that says neither (or both) → undefined. */
export function kindFromName(name: string): WallKind | undefined {
  const ext = /\b(ext|exterior|outside)\b/i.test(name);
  const int = /\b(int|interior|inside)\b/i.test(name);
  return ext === int ? undefined : ext ? "exterior" : "interior";
}

export type WallFindResult =
  | {
      ok: true;
      thicknessIn: number;
      kind: WallKind;
      runs: Pt[][];
      lengthFt: number;
      openings: number;
      /** Little walls of another size swept in with an outside wall (a porch's stub drawn fatter): each goes on its own size's takeoff. */
      others?: { runs: Pt[][]; thicknessIn: number }[];
    }
  | { ok: false; reason: "no-line" | "no-wall" | "no-scale" };

type Line = { x1: number; y1: number; x2: number; y2: number; ang: number; ux: number; uy: number; nx: number; ny: number; rho: number; s0: number; s1: number };
/** A straight stretch of wall center line: along direction u, at offset rho along n, from s0 to s1. */
type Piece = { bucket: number; ang: number; ux: number; uy: number; nx: number; ny: number; rho: number; s0: number; s1: number; open: number; openings?: number[]; spans?: [number, number][] };

const DEG = Math.PI / 180;
/** A band thinner than this (inches) beside a wall-wide gap is a veneer (stone drawn as an outline), not a wall — real walls are drawn 2¾" and up (Stoute's thinnest). */
const VENEER_MAX = 2.5;
const PARALLEL = 1.5 * DEG;
/** Dots per foot between a wall's faces on a plan that stipples its walls (Kelly North has ~70; a curve's ends are a stray few). */
const STIPPLE_PER_FOOT = 10;

function toLine(x1: number, y1: number, x2: number, y2: number): Line | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return null;
  let ang = Math.atan2(dy, dx);
  if (ang < 0) ang += Math.PI;
  // Keep near-horizontal lines together (179.8° is 0.2° the other way).
  if (ang >= Math.PI - 0.5 * DEG) ang -= Math.PI;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy;
  const ny = ux;
  const a = x1 * ux + y1 * uy;
  const b = x2 * ux + y2 * uy;
  return { x1, y1, x2, y2, ang, ux, uy, nx, ny, rho: x1 * nx + y1 * ny, s0: Math.min(a, b), s1: Math.max(a, b) };
}

function distToSeg(px: number, py: number, l: { x1: number; y1: number; x2: number; y2: number }) {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const t = Math.max(0, Math.min(1, ((px - l.x1) * dx + (py - l.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (l.x1 + t * dx), py - (l.y1 + t * dy));
}

const bucketOf = (ang: number) => (Math.round(ang / DEG) + 180) % 180;
const near = (a: number, b: number) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b)) <= 1;

/**
 * The dashes of dashed lines: four or more short pieces (a foot or less) in a row on one line, alike in length and
 * spacing (to 1½" and 1"), 1"–8" apart — a beam, header or soffit drawn overhead, however long its dashes. Never a
 * wall's face. (220 Sycamore Court, 2026-12-06: a beam's 7" dashes 4" apart, each drawn as an outline — the porch and
 * carport beams read as walls, closing both porches into the house.)
 */
function evenDashes(lines: Line[], inch: number): Set<Line> {
  const out = new Set<Line>();
  if ((globalThis as { __noEvenDash?: boolean }).__noEvenDash) return out;
  const byDir = new Map<number, Line[]>();
  for (const l of lines) {
    const len = l.s1 - l.s0;
    if (len > 12 * inch || len < 0.5 * inch) continue;
    const k = bucketOf(l.ang);
    const list = byDir.get(k);
    if (list) list.push(l);
    else byDir.set(k, [l]);
  }
  for (const list of byDir.values()) {
    list.sort((a, b) => a.rho - b.rho);
    for (let i = 0; i < list.length; ) {
      let j = i + 1;
      // (Within ¼" of the first: a dash's two outlined sides are apart, not one row strung through the lines between.)
      while (j < list.length && list[j].rho - list[i].rho <= 0.3 * inch) j++;
      const row = list.slice(i, j).sort((a, b) => a.s0 - b.s0);
      i = j;
      let chain: Line[] = [];
      let gap = NaN;
      const close = () => {
        if (chain.length >= 4) for (const l of chain) out.add(l);
      };
      for (const l of row) {
        const prev = chain[chain.length - 1];
        const g = prev ? l.s0 - prev.s1 : NaN;
        const fits = prev && g >= 0.75 * inch && g <= 8 * inch && Math.abs(l.s1 - l.s0 - (prev.s1 - prev.s0)) <= 1.5 * inch && (chain.length < 2 || Math.abs(g - gap) <= inch);
        if (fits) {
          chain.push(l);
          gap = g;
        } else {
          close();
          chain = [l];
          gap = NaN;
        }
      }
      close();
    }
  }
  return out;
}

/** Lines grouped by direction (1° buckets), each group sorted by offset — for fast partner lookups. */
function index(lines: Line[]) {
  const buckets = new Map<number, Line[]>();
  for (const l of lines) {
    const k = bucketOf(l.ang);
    const list = buckets.get(k);
    if (list) list.push(l);
    else buckets.set(k, [l]);
  }
  for (const list of buckets.values()) list.sort((a, b) => a.rho - b.rho);
  return buckets;
}

/** Lines parallel to direction `ang` whose offset is between lo and hi. */
function* parallelIn(buckets: Map<number, Line[]>, ang: number, lo: number, hi: number) {
  const k = bucketOf(ang);
  for (const kk of [k - 1, k, k + 1]) {
    const list = buckets.get((kk + 180) % 180);
    if (!list) continue;
    // Binary search the first line at offset ≥ lo.
    let i = 0;
    let j = list.length;
    while (i < j) {
      const m = (i + j) >> 1;
      if (list[m].rho < lo) i = m + 1;
      else j = m;
    }
    for (; i < list.length && list[i].rho <= hi; i++) if (Math.abs(list[i].ang - ang) <= PARALLEL) yield list[i];
  }
}

const overlapOf = (a: { s0: number; s1: number }, b: { s0: number; s1: number }) => Math.min(a.s1, b.s1) - Math.max(a.s0, b.s0);

/** The wall center line a pair of parallel lines makes (where they overlap). */
function pieceOf(a: Line, b: Line): Piece {
  const s0 = Math.max(a.s0, b.s0);
  const s1 = Math.min(a.s1, b.s1);
  return { bucket: bucketOf(a.ang), ang: a.ang, ux: a.ux, uy: a.uy, nx: a.nx, ny: a.ny, rho: (a.rho + b.rho) / 2, s0, s1, open: s1 - s0 };
}

const at = (p: Piece, s: number): Pt => [p.ux * s + p.nx * p.rho, p.uy * s + p.ny * p.rho];
const segOf = (p: Piece) => {
  const [x1, y1] = at(p, p.s0);
  const [x2, y2] = at(p, p.s1);
  return { x1, y1, x2, y2 };
};
const lengthOf = (p: Piece) => p.s1 - p.s0;
const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v[v.length >> 1];
};

/** Short strokes by where they are (1 ft cells) — hatching, door stubs, window lines. */
function grid(lines: Line[], cell: number) {
  const cells = new Map<string, Line[]>();
  for (const l of lines) {
    const k = `${Math.floor((l.x1 + l.x2) / 2 / cell)},${Math.floor((l.y1 + l.y2) / 2 / cell)}`;
    const list = cells.get(k);
    if (list) list.push(l);
    else cells.set(k, [l]);
  }
  return (x0: number, y0: number, x1: number, y1: number) => {
    const out: Line[] = [];
    for (let i = Math.floor(Math.min(x0, x1) / cell) - 1; i <= Math.floor(Math.max(x0, x1) / cell) + 1; i++)
      for (let j = Math.floor(Math.min(y0, y1) / cell) - 1; j <= Math.floor(Math.max(y0, y1) / cell) + 1; j++) out.push(...(cells.get(`${i},${j}`) ?? []));
    return out;
  };
}

/**
 * Finds the wall at `click` and the walls connected to it (same thickness, same kind).
 * `segments` is the page's line work as [x1, y1, x2, y2, …] in page units.
 * An outside wall carries on past a piece of another size (a 2x6 stretch in a 2x4 house's outside wall):
 * that piece is stepped over and the outside wall followed on at the clicked size beyond it. The piece
 * itself stays out — it's its own size, taken off with its own click — unless it's a little one (under 3', a porch's
 * stub drawn fatter): that comes in with the outside wall.
 */
// ── Decks and porches drawn with a stippled floor (scattered short marks): the yard, for telling outside walls. ──
type OutMap = { x0: number; y0: number; cell: number; W: number; H: number; out: Uint8Array };
const dsegD = (x: number, y: number, a: number, b: number, c: number, d: number) => {
  const dx = c - a, dy = d - b, l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / l));
  return Math.hypot(a + t * dx - x, b + t * dy - y);
};
function deckStats(segments: ArrayLike<number>, upf: number) {
  const lo = 0.08 * upf, hi = 0.3 * upf, B = 8;
  const n = segments.length / 4;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) { const [a, b, c, d] = [segments[4 * i], segments[4 * i + 1], segments[4 * i + 2], segments[4 * i + 3]]; x0 = Math.min(x0, a, c); y0 = Math.min(y0, b, d); x1 = Math.max(x1, a, c); y1 = Math.max(y1, b, d); }
  const GW = Math.ceil((x1 - x0) / B) + 1, GH = Math.ceil((y1 - y0) / B) + 1;
  const grid = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [segments[4 * i], segments[4 * i + 1], segments[4 * i + 2], segments[4 * i + 3]];
    if ((c - x0) - (a - x0) === 0 && d === b) continue; // dots: no say
    const [i0, i1, j0, j1] = [Math.floor((Math.min(a, c) - x0) / B), Math.floor((Math.max(a, c) - x0) / B), Math.floor((Math.min(b, d) - y0) / B), Math.floor((Math.max(b, d) - y0) / B)];
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue;
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const key = j * GW + k; let v = grid.get(key); if (!v) grid.set(key, (v = [])); v.push(i); }
  }
  const strokes: { x: number; y: number; ang: number }[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [segments[4 * i], segments[4 * i + 1], segments[4 * i + 2], segments[4 * i + 3]];
    const L = Math.hypot(c - a, d - b);
    if (L < lo || L > hi) continue;
    const [mx, my] = [(a + c) / 2, (b + d) / 2];
    const r = 3;
    let alone = true;
    const [gi, gj] = [Math.floor((mx - x0) / B), Math.floor((my - y0) / B)];
    for (let j = gj - 1; j <= gj + 1 && alone; j++) for (let k = gi - 1; k <= gi + 1 && alone; k++)
      for (const o of grid.get(j * GW + k) ?? []) if (o !== i && dsegD(mx, my, segments[4 * o], segments[4 * o + 1], segments[4 * o + 2], segments[4 * o + 3]) <= r + L / 2) { alone = false; break; }
    if (alone) strokes.push({ x: mx, y: my, ang: Math.atan2(d - b, c - a) });
  }
  return strokes;
}
/** Cells (3' square) of evenly scattered lone short strokes at every angle: a deck's or porch's texture. */
function deckGrid(segments: ArrayLike<number>, upf: number, minN = 8, maxR = 0.6) {
  const strokes = deckStats(segments, upf);
  const C = 3 * upf;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of strokes) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); }
  if (!strokes.length) return null;
  const W = Math.ceil((x1 - x0) / C) + 1, H = Math.ceil((y1 - y0) / C) + 1;
  const cnt = new Float32Array(W * H), cx = new Float32Array(W * H), cy = new Float32Array(W * H);
  for (const s of strokes) { const k = Math.floor((s.y - y0) / C) * W + Math.floor((s.x - x0) / C); cnt[k]++; cx[k] += Math.cos(2 * s.ang); cy[k] += Math.sin(2 * s.ang); }
  // Dense across a 9' square around (rooms carry a stray mark or two — text, a dash), and in most of its cells: even.
  const deck = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let sum = 0, full = 0, cells = 0;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { if (a < 0 || b < 0 || a >= W || b >= H) continue; cells++; sum += cnt[b * W + a]; if (cnt[b * W + a] >= 2) full++; }
    if (cnt[j * W + i] >= 2 && sum / 9 >= minN && full >= 6) deck[j * W + i] = 1;
  }
  return { strokes, x0, y0, C, W, H, deck, cnt, R: cx.map((v, k) => (cnt[k] ? Math.hypot(v, cy[k]) / cnt[k] : 0)) };
}

/**
 * The outside map with decks and porches added (their stippled floor read by deckGrid): from the stippled cells out,
 * as far as 9' but never across a line a foot long or more (the house's wall, a rail, a door's glass) — to the house's
 * outside face. Only stippled areas that touch the yard already (a garage floor drawn stippled is inside).
 */
function withDecks(segments: ArrayLike<number>, upf: number, map: OutMap, minN = 2.5): OutMap {
  const g = deckGrid(segments, upf, minN);
  if (!g || !g.deck.some(Boolean)) return map;
  const { x0, y0, cell, W, H } = map;
  const block = new Uint8Array(W * H);
  const mark = (x: number, y: number) => { const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell); if (i >= 0 && j >= 0 && i < W && j < H) block[j * W + i] = 1; };
  for (let k = 0; k + 3 < segments.length; k += 4) {
    const [a, b, c, d] = [segments[k], segments[k + 1], segments[k + 2], segments[k + 3]];
    const L = Math.hypot(c - a, d - b);
    if (L < upf) continue;
    const n = Math.ceil(L / (cell / 2));
    for (let t = 0; t <= n; t++) mark(a + ((c - a) * t) / n, b + ((d - b) * t) / n);
  }
  // Seeds: map cells inside a stippled 3' cell, not on a line.
  const dist = new Int32Array(W * H).fill(-1);
  let ring: number[] = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (map.out[k] || block[k]) continue;
    const [x, y] = [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell];
    const gi = Math.floor((x - g.x0) / g.C), gj = Math.floor((y - g.y0) / g.C);
    if (gi >= 0 && gj >= 0 && gi < g.W && gj < g.H && g.deck[gj * g.W + gi]) { dist[k] = 0; ring.push(k); }
  }
  // Out from the stipple as far as 9', but only 1½' past the last of it (a door swing's short pieces don't stop it — a
  // room past the front door isn't the porch).
  const reach = Math.ceil((9 * upf) / cell), fuelMax = Math.ceil((1.5 * upf) / cell);
  const fuel = new Int16Array(W * H).fill(-1);
  // (The stipple: the deck's 3' cells and, next to them, cells marked as densely — its edges.)
  const tex = g.deck.slice();
  for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
    const k = j * g.W + i;
    if (g.deck[k] || g.cnt[k] < 2) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => i + a >= 0 && j + b >= 0 && i + a < g.W && j + b < g.H && g.deck[(j + b) * g.W + i + a])) tex[k] = 1;
  }
  const marked = (k: number) => { const [x, y] = [x0 + ((k % W) + 0.5) * cell, y0 + (Math.floor(k / W) + 0.5) * cell]; const gi = Math.floor((x - g.x0) / g.C), gj = Math.floor((y - g.y0) / g.C); return gi >= 0 && gj >= 0 && gi < g.W && gj < g.H && tex[gj * g.W + gi] === 1; };
  for (const k of ring) fuel[k] = fuelMax;
  for (let d = 1; d <= reach && ring.length; d++) {
    const next: number[] = [];
    for (const k of ring) {
      const i = k % W;
      for (const m of [i > 0 ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W]) {
        if (m < 0 || m >= W * H || map.out[m] || block[m]) continue;
        const f = marked(m) ? fuelMax : fuel[k] - 1;
        if (f < 0 || f <= fuel[m]) continue;
        if (dist[m] < 0) dist[m] = d;
        fuel[m] = f;
        next.push(m);
      }
    }
    ring = next;
  }
  // Each deck (its cells joined): only one that touches the yard — or a deck that does, across a line (a covered deck
  // beside an open one, a beam between).
  const out = map.out.slice();
  const comp = new Int32Array(W * H).fill(-1);
  const comps: number[][] = [];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (dist[s0] < 0 || comp[s0] >= 0) continue;
    const id = comps.length, cells = [s0]; comp[s0] = id;
    for (let q = 0; q < cells.length; q++) {
      const k = cells[q], i = k % W;
      for (const m of [i > 0 ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W]) if (m >= 0 && m < W * H && dist[m] >= 0 && comp[m] < 0) { comp[m] = id; cells.push(m); }
    }
    comps.push(cells);
  }
  const across = (cells: number[], ok: (m: number) => boolean) => cells.some((k) => {
    const [i, j] = [k % W, Math.floor(k / W)];
    for (let d = 1; d <= 3; d++) for (const [di, dj] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < W && jj < H && ok(jj * W + ii)) return true; }
    return false;
  });
  // (A deck's own dots all over it: a room's corner taken in with the 3' cell beside it has none.)
  const dots = new Int32Array(comps.length);
  for (const st of g.strokes) { const i = Math.floor((st.x - x0) / cell), j = Math.floor((st.y - y0) / cell); if (i >= 0 && j >= 0 && i < W && j < H && comp[j * W + i] >= 0) dots[comp[j * W + i]]++; }
  const sf = (cell / upf) ** 2;
  const textured = (id: number) => dots[id] >= 3 && dots[id] / (comps[id].length * sf) >= 0.12;
  const took = new Set<number>();
  for (let changed = true; changed; ) {
    changed = false;
    comps.forEach((cells, id) => {
      if (took.has(id) || !textured(id) || !across(cells, (m) => !!map.out[m] || (comp[m] >= 0 && comp[m] !== id && took.has(comp[m])))) return;
      took.add(id); changed = true;
      for (const k of cells) out[k] = 1;
    });
  }
  return { ...map, out };
}

const deckMaps = new WeakMap<object, OutMap>();
const deckRaw = new WeakMap<object, OutMap>();
export function findWalls(segments: Float32Array | number[], click: Pt, opts: WallFindOptions): WallFindResult {
  // (A deck or porch drawn walled in — rails, posts, a beam — reads as part of the house to the outside map: its
  // stippled floor says it's outside. 1172 N Redfish, 2026-12-08: a raised house with decks on three sides took a click a wall.)
  if (opts.outside) {
    let m = deckMaps.get(opts.outside);
    if (!m) {
      deckMaps.set(opts.outside, (m = withDecks(segments, opts.unitsPerFoot, opts.outside)));
      if (m !== opts.outside) deckRaw.set(m, opts.outside);
    }
    opts = { ...opts, outside: m };
  }
  const r = sameShade(inLinesOnly(segments, findWallsOut(segments, click, opts), click, opts), click, opts);
  return opts.outside && deckRaw.has(opts.outside) ? offDecks(r, opts.outside, deckRaw.get(opts.outside)!, opts.unitsPerFoot) : r;
}

/** On a deck sheet: an outside wall's line run on past the house as a rail — outside on both faces — is cut off. */
function offDecks(r: WallFindResult, map: OutMap, raw: OutMap, upf: number): WallFindResult {
  if (!r.ok || r.kind !== "exterior") return r;
  const outIn = (m: OutMap, x: number, y: number) => {
    const i = Math.floor((x - m.x0) / m.cell), j = Math.floor((y - m.y0) / m.cell);
    return i >= 0 && j >= 0 && i < m.W && j < m.H && !!m.out[j * m.W + i];
  };
  const isOut = (x: number, y: number) => outIn(map, x, y);
  // (A deck the reader found, not just the yard — a garage reads outside along both faces of its walls.)
  const isDeck = (x: number, y: number) => outIn(map, x, y) && !outIn(raw, x, y);
  const step = upf / 2, off = [1, 1.5].map((f) => f * upf);
  let cut = 0;
  const runs: Pt[][] = [];
  for (const run of r.runs) {
    let cur: Pt[] = [run[0]];
    for (let k = 1; k < run.length; k++) {
      const [ax, ay] = run[k - 1], [bx, by] = run[k], L = Math.hypot(bx - ax, by - ay);
      if (L < 3 * upf) { cur.push(run[k]); continue; }
      const ux = (bx - ax) / L, uy = (by - ay) / L, n = Math.max(1, Math.round(L / step));
      const bad: boolean[] = [];
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) * (L / n), x = ax + ux * t, y = ay + uy * t;
        bad.push(off.every((d) => isOut(x - uy * d, y + ux * d)) && off.every((d) => isOut(x + uy * d, y - ux * d)) && off.some((d) => isDeck(x - uy * d, y + ux * d) || isDeck(x + uy * d, y - ux * d)));
      }
      // Only a whole end, 2' or more, goes: a gap in the middle is a door or a window.
      // (Mostly — 60% — rail-like from the end in: the deck reader stops a foot or two short of a rail.)
      let a = 0, b = n;
      for (let i = 1, c = 0; i <= n; i++) if (bad[i - 1] && ++c >= 0.6 * i) a = i;
      for (let i = 1, c = 0; i <= n - a; i++) if (bad[n - i] && ++c >= 0.6 * i) b = n - i;
      // (Only at a run's loose end: where it turns a corner into the next wall, it's the house's.)
      if (a * (L / n) < 2 * upf || k > 1) a = 0;
      if ((n - b) * (L / n) < 2 * upf || k < run.length - 1) b = n;
      if (a >= b) { cut += L; if (cur.length > 1) runs.push(cur); cur = [run[k]]; continue; }
      const pa: Pt = [ax + ux * a * (L / n), ay + uy * a * (L / n)], pb: Pt = [ax + ux * b * (L / n), ay + uy * b * (L / n)];
      cut += L - (b - a) * (L / n);
      if (a > 0) { if (cur.length > 1) runs.push(cur); cur = [pa]; }
      cur.push(pb);
      if (b < n) { runs.push(cur); cur = [run[k]]; }
    }
    if (cur.length > 1) runs.push(cur);
  }
  if (!cut) return r;
  return { ...r, runs, lengthFt: r.lengthFt - cut / upf };
}

/**
 * A plan that fills its walls in more than one shade — dark outside walls, light inside ones (Reed, 2026-11-29): the
 * walls found are the ones filled the clicked wall's shade. (A plan filling every wall one shade, or none, is as before.)
 */
function sameShade(r: WallFindResult, click: Pt, opts: WallFindOptions): WallFindResult {
  // (Only when it read the wall as inside: an outside wall it found is followed around the house as before — a porch's
  // wall can be another shade. Swoop, 2026-11-29.)
  if ((globalThis as { __noShade?: boolean }).__noShade || !r.ok || r.kind === "exterior" || !opts.fills?.length || r.runs.length < 2) return r;
  const upf = opts.unitsPerFoot;
  const shapes = opts.fills
    .filter((f) => {
      const v = parseInt(f.color.slice(1, 7), 16);
      return Number.isFinite(v) && ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255) < 3 * 240;
    })
    .map((f) => {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const ring of f.rings)
        for (let i = 0; i < ring.length; i += 2) [x0, y0, x1, y1] = [Math.min(x0, ring[i]), Math.min(y0, ring[i + 1]), Math.max(x1, ring[i]), Math.max(y1, ring[i + 1])];
      return { color: f.color, rings: f.rings, box: [x0, y0, x1, y1] };
    });
  const shadeAt = (x: number, y: number) => {
    for (const f of shapes) {
      if (x < f.box[0] || x > f.box[2] || y < f.box[1] || y > f.box[3]) continue;
      let inside = false;
      for (const ring of f.rings)
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
      if (inside) return f.color;
    }
    return null;
  };
  // Each run's shade every inch along it.
  const inch = upf / 12;
  const walk = r.runs.map((run) => {
    const out: { p: Pt; c: string | null; corner: boolean }[] = [];
    for (let k = 1; k < run.length; k++) {
      const [a, b] = [run[k - 1], run[k]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / inch));
      for (let t = k === 1 ? 0 : 1; t <= n; t++) {
        const p: Pt = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
        out.push({ p, c: shadeAt(p[0], p[1]), corner: t === 0 || t === n });
      }
    }
    return out;
  });
  const seen = new Set(walk.flat().map((q) => q.c).filter((c): c is string => !!c));
  if (seen.size < 2) return r;
  // The clicked wall's shade: the most of it within a foot and a half of the click.
  const tally = new Map<string, number>();
  for (const ws of walk) for (const q of ws) if (q.c && Math.hypot(q.p[0] - click[0], q.p[1] - click[1]) <= 1.5 * upf) tally.set(q.c, (tally.get(q.c) ?? 0) + 1);
  const mine = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!mine) return r;
  // (Outside walls the darkest shade, inside ones any lighter: a plan can shade some inside walls a third way — the
  // cross-hatched plumbing walls. Harrison, 2026-11-30: 10' of them cut off an inside-wall click.)
  const lumOf = (c: string) => { const v = parseInt(c.slice(1, 7), 16); return ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255); };
  const darkest = [...seen].sort((a, b) => lumOf(a) - lumOf(b))[0];
  const same = (c: string | null) => c === mine || (!(globalThis as { __shadeExact?: boolean }).__shadeExact && !!c && mine !== darkest && c !== darkest);
  // Each run cut to the stretches of that shade (unfilled bits between two of them — an opening — kept).
  const keep: Pt[][] = [];
  for (const ws of walk) {
    const ok = ws.map((q) => same(q.c));
    for (let i = 0; i < ws.length; i++) {
      if (ws[i].c !== null) continue;
      let a = i - 1, b = i + 1;
      while (a >= 0 && ws[a].c === null) a--;
      while (b < ws.length && ws[b].c === null) b++;
      ok[i] = a >= 0 && b < ws.length && same(ws[a].c) && same(ws[b].c);
    }
    // (A stub of another shade, 4' or less, where the run ends past the clicked shade — a post at the end of an inside
    // wall, filled dark: the wall's own end. Harrison, 2026-11-30: the kitchen/living posts.)
    if (!(globalThis as { __noShadeStub?: boolean }).__noShadeStub && mine !== darkest && ok.some(Boolean)) {
      const lenOf = (i: number, j: number) => Math.hypot(ws[j].p[0] - ws[i].p[0], ws[j].p[1] - ws[i].p[1]);
      let i0 = 0;
      while (i0 < ws.length && !ok[i0]) i0++;
      if (i0 > 0 && i0 < ws.length && lenOf(0, i0) <= 4 * upf) for (let i = 0; i < i0; i++) ok[i] = true;
      let i1 = ws.length - 1;
      while (i1 >= 0 && !ok[i1]) i1--;
      if (i1 < ws.length - 1 && i1 >= 0 && lenOf(i1, ws.length - 1) <= 4 * upf) for (let i = i1 + 1; i < ws.length; i++) ok[i] = true;
    }
    let cur: Pt[] = [];
    const flush = () => {
      if (cur.length >= 2 && Math.hypot(cur[cur.length - 1][0] - cur[0][0], cur[cur.length - 1][1] - cur[0][1]) >= 6 * inch) keep.push(cur);
      cur = [];
    };
    for (let i = 0; i < ws.length; i++) {
      if (!ok[i]) {
        flush();
        continue;
      }
      if (!cur.length || ws[i].corner || i === ws.length - 1 || !ok[i + 1]) cur.push(ws[i].p);
    }
    flush();
  }
  if (!keep.length) return r;
  const lum = (c: string) => { const v = parseInt(c.slice(1, 7), 16); return ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255); };
  // (The darkest shade is the outside walls'.)
  const kind: WallKind = [...seen].every((c) => c === mine || lum(c) > lum(mine)) ? "exterior" : r.kind;
  const lengthFt = keep.reduce((n, run) => n + run.slice(1).reduce((m, q, k) => m + Math.hypot(q[0] - run[k][0], q[1] - run[k][1]), 0), 0) / upf;
  return { ...r, kind, runs: keep, lengthFt };
}

/**
 * An outside wall clicked: the walls that came with it, looked out from both sides — straight out and on a slant, from a
 * few spots along it. Each real outside wall sees out past the rest one way at least; a wall inside the house (hatched
 * like the outside walls — 2026-11-25, Giarratano's kitchen/stair wall) runs into them every way it looks: it's left out.
 */
// (A wall changing size along its length split at the change — held back 2026-11-25: on some plans it drops real
// walls. Giarratano's 2x4–2x6–2x4 bath wall needs it.)
const SPLIT_SIZES = !!(globalThis as { __splitSizes?: boolean }).__splitSizes;

function inLinesOnly(segments: Float32Array | number[], r: WallFindResult, click: Pt, opts: WallFindOptions): WallFindResult {
  if ((globalThis as { __noInLines?: boolean }).__noInLines || !r.ok || r.kind !== "exterior" || r.runs.length < 4) return r;
  const upf = opts.unitsPerFoot;
  const inch = upf / 12;
  const segsOf = (run: Pt[]) => run.slice(1).map((q, k) => [run[k], q] as [Pt, Pt]);
  const all = r.runs.map(segsOf);
  const hits = (p: Pt, dx: number, dy: number, skip: number) => {
    for (let i = 0; i < all.length; i++) {
      if (i === skip) continue;
      for (const [a, b] of all[i]) {
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den;
        const u = ((a[0] - p[0]) * dy - (a[1] - p[1]) * dx) / den;
        if (t > 0.5 * upf && u >= 0 && u <= 1) return true;
      }
    }
    return false;
  };
  const seg = (a: Pt, b: Pt) => ({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
  const lenOf = (run: Pt[]) => segsOf(run).reduce((n, [a, b]) => n + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  const clickedRun = r.runs.findIndex((run) => segsOf(run).some(([a, b]) => distToSeg(click[0], click[1], seg(a, b)) <= 2 * upf));
  // Inside: no look out past the rest, either side, from anywhere along it.
  const inside = r.runs.map((run, i) => {
    if (i === clickedRun || lenOf(run) < 6 * upf) return false;
    for (const [a, b] of segsOf(run)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(len > 0)) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      for (const f of [0.2, 0.5, 0.8]) {
        const p: Pt = [a[0] + ux * len * f, a[1] + uy * len * f];
        for (const side of [-1, 1])
          for (const tilt of [0, 30, -30, 60, -60]) {
            const t = (tilt * Math.PI) / 180, nx = -uy * side, ny = ux * side;
            if (!hits(p, nx * Math.cos(t) - ny * Math.sin(t), nx * Math.sin(t) + ny * Math.cos(t), i)) return false;
          }
      }
    }
    return true;
  });
  if (!inside.some(Boolean)) return r;
  // …but a porch's walls, closed in by the porch's open front bridged across: one meeting a wide stretch with nothing
  // drawn (4'+ — wider than a door — starting within a foot of where it meets it) is kept, and so is one joined to a
  // kept one.
  const lines = linesOf(segments, upf);
  const near = grid(lines, upf);
  // (A wall there: its two faces, one each side of the center line — a step's or a threshold's single line isn't one.)
  const drawnAt = (q: Pt, ux: number, uy: number) => {
    const sides = new Set<number>();
    for (const l of near(q[0] - 8 * inch, q[1] - 8 * inch, q[0] + 8 * inch, q[1] + 8 * inch)) {
      if (Math.abs(l.ux * uy - l.uy * ux) >= 0.05 || l.s1 - l.s0 < 6 * inch || distToSeg(q[0], q[1], l) > (r.thicknessIn / 2 + 1) * inch) continue;
      const off = (l.x1 - q[0]) * -uy + (l.y1 - q[1]) * ux;
      if (Math.abs(off) >= 0.25 * r.thicknessIn * inch) sides.add(Math.sign(off));
    }
    return sides.size === 2;
  };
  const join = (r.thicknessIn + 3) * inch;
  const openNear = (e: Pt, run: Pt[]) =>
    segsOf(run).some(([a, b]) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(L > 0) || distToSeg(e[0], e[1], seg(a, b)) > join) return false;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      const s0 = (e[0] - a[0]) * ux + (e[1] - a[1]) * uy;
      for (const dir of [-1, 1]) {
        let run2 = 0, best = 0;
        for (let d = 0; d <= upf + 5 * upf; d += 3 * inch) {
          const s = s0 + dir * d;
          if (s < 0 || s > L) break;
          if (!drawnAt([a[0] + ux * s, a[1] + uy * s], ux, uy)) {
            run2 += 3 * inch;
            best = Math.max(best, run2);
          } else if (d > upf) break;
          else run2 = 0;
        }
        if (best >= 4 * upf) return true;
      }
      return false;
    });
  const ends = (run: Pt[]) => [run[0], run[run.length - 1]];
  // (…or where the wall it meets — a short one, 8' at most — ends, a wide open stretch carrying on in line from there: a
  // porch's front stubs, then
  // its opening — 2026-11-25, Page 3.)
  const openAfter = (e: Pt, run: Pt[]) => {
    if (lenOf(run) > 8 * upf || !segsOf(run).some(([a, b]) => distToSeg(e[0], e[1], seg(a, b)) <= join)) return false;
    const [p0, p1] = [run[0], run[run.length - 1]];
    const far = Math.hypot(p0[0] - e[0], p0[1] - e[1]) > Math.hypot(p1[0] - e[0], p1[1] - e[1]) ? [p0, run[1]] : [p1, run[run.length - 2]];
    const L = Math.hypot(far[0][0] - far[1][0], far[0][1] - far[1][1]);
    if (!(L > 0)) return false;
    const ux = (far[0][0] - far[1][0]) / L, uy = (far[0][1] - far[1][1]) / L;
    let open = 0;
    for (let d = 3 * inch; d <= 5 * upf; d += 3 * inch) {
      if (drawnAt([far[0][0] + ux * d, far[0][1] + uy * d], ux, uy)) break;
      open += 3 * inch;
    }
    return open >= 4 * upf;
  };
  const keepIn = inside.map((ins, i) => ins && ends(r.runs[i]).some((e) => r.runs.some((o, k) => k !== i && !inside[k] && (openNear(e, o) || openAfter(e, o)))));
  for (let grew = true; grew; ) {
    grew = false;
    inside.forEach((ins, i) => {
      if (!ins || keepIn[i]) return;
      if (ends(r.runs[i]).some((e) => r.runs.some((o, k) => k !== i && keepIn[k] && segsOf(o).some(([a, b]) => distToSeg(e[0], e[1], seg(a, b)) <= join)))) {
        keepIn[i] = true;
        grew = true;
      }
    });
  }
  const keep = r.runs.filter((_, i) => !inside[i] || keepIn[i]);
  if (keep.length === r.runs.length) return r;
  return { ...r, runs: keep, lengthFt: keep.reduce((n, run) => n + lenOf(run), 0) / upf };
}

function findWallsOut(segments: Float32Array | number[], click: Pt, opts: WallFindOptions): WallFindResult {
  const first = plainBy(segments, click, opts, findWallsAt(segments, click, opts));
  if (!first.ok || first.kind !== "exterior") return first;
  const upf = opts.unitsPerFoot;
  const inch = upf / 12;
  const tolIn = opts.toleranceIn ?? 0.5;
  const join = (first.thicknessIn + 3) * inch;
  const lines = linesOf(segments, upf);
  const buckets = bucketsOf(segments, upf);
  const T = first.thicknessIn * inch;
  // Straight across line l at q: an open gap a wall's thickness wide right by it (the stud space) that `want`s its width.
  const gapBy = (l: Line, q: Pt, want: (g: number) => boolean) => {
    const s = q[0] * l.ux + q[1] * l.uy;
    const offs: number[] = [];
    for (const m of parallelIn(buckets, l.ang, l.rho - 16 * inch, l.rho + 16 * inch)) if (m.s1 - m.s0 >= 6 * inch && m.s0 <= s && m.s1 >= s) offs.push(m.rho - l.rho);
    offs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < offs.length; k++) {
      const g = offs[k + 1] - offs[k];
      if (g >= 2 * inch && g <= 14 * inch && Math.min(Math.abs(offs[k]), Math.abs(offs[k + 1])) <= 3 * inch && want(g)) return true;
    }
    return false;
  };
  const otherSize = (g: number) => Math.abs(g - T) > tolIn * inch;
  const sameSize = (g: number) => Math.abs(g - T) <= tolIn * inch;
  const segAt = (r: Pt[]) => ({ x1: r[0][0], y1: r[0][1], x2: r[r.length - 1][0], y2: r[r.length - 1][1] });
  const nearRuns = (p: Pt, rs: Pt[][], d = join) => rs.some((r) => distToSeg(p[0], p[1], segAt(r)) <= d);
  // Run ends nothing else of `all` meets: where the chain stopped. (Each with the way it was heading.)
  const endsOf = (rs: Pt[][], all: Pt[][]) => {
    const out: { p: Pt; u: Pt }[] = [];
    for (const r of rs) {
      const [a, b] = [r[0], r[r.length - 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(len > 0)) continue;
      const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (const [p, dir] of [[b, 1], [a, -1]] as const)
        if (!all.some((o) => o !== r && distToSeg(p[0], p[1], segAt(o)) <= join)) out.push({ p, u: [u[0] * dir, u[1] * dir] });
    }
    return out;
  };
  // Spots to click just past an end: on the drawn lines there, 9" on from it (a face running on, or turning the corner).
  const probesAt = (e: { p: Pt; u: Pt }, want: (g: number) => boolean) => {
    const out: { q: Pt; d: number }[] = [];
    const ahead: Pt = [e.p[0] + e.u[0] * 9 * inch, e.p[1] + e.u[1] * 9 * inch];
    for (const l of lines) {
      if (l.s1 - l.s0 < upf || distToSeg(e.p[0], e.p[1], l) > join) continue;
      const s = e.p[0] * l.ux + e.p[1] * l.uy;
      const along = Math.abs(l.ux * e.u[0] + l.uy * e.u[1]);
      // Running on the way it was heading: past the end. Across it (a corner): either way.
      const ts = along > 0.7 ? [s + Math.sign(l.ux * e.u[0] + l.uy * e.u[1]) * 9 * inch] : along < 0.3 ? [s - 9 * inch, s + 9 * inch] : [];
      for (const t of ts) {
        if (t < l.s0 || t > l.s1) continue;
        const q: Pt = [l.ux * t + l.nx * l.rho, l.uy * t + l.ny * l.rho];
        if (!gapBy(l, q, want) || out.some((o) => Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) < 2 * inch)) continue;
        out.push({ q, d: Math.hypot(q[0] - ahead[0], q[1] - ahead[1]) });
      }
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 4).map((o) => o.q);
  };
  // (A few looks at most: a click stays quick.)
  let looks = 6;
  const look = (q: Pt) => (looks-- > 0 ? findWallsAt(segments, q, { ...opts, clickRadius: 0.5 * inch, lineAi: undefined }) : null);
  const runs = [...first.runs];
  let openings = first.openings;
  const over: Pt[][] = [];
  const others: { runs: Pt[][]; thicknessIn: number }[] = [];
  const queue = endsOf(runs, runs);
  for (let steps = 0; queue.length && steps < 8;) {
    const e = queue.shift()!;
    if (nearRuns(e.p, over)) continue;
    // The outside piece of another size past the end.
    let piece: Pt[][] | null = null;
    let pieceT = 0;
    for (const q of probesAt(e, otherSize)) {
      const r = look(q);
      if (r?.ok && r.kind === "exterior" && Math.abs(r.thicknessIn - first.thicknessIn) > tolIn && nearRuns(e.p, r.runs, 1.5 * join)) {
        piece = r.runs;
        pieceT = r.thicknessIn;
        break;
      }
    }
    if (!piece) continue;
    steps++;
    over.push(...piece);
    // A little one — a porch's stub drawn fatter, under 3' in all — comes in with the outside wall (the user: sweep
    // the odd-size little walls in too); a longer stretch of another size stays its own click.
    const pieceLen = piece.reduce((n, r) => n + Math.hypot(r[r.length - 1][0] - r[0][0], r[r.length - 1][1] - r[0][1]), 0);
    if (pieceLen <= 3 * upf) {
      const little = piece.filter((r) => !runs.includes(r)).map((r) => r.map((q) => [q[0], q[1]] as Pt));
      // Its ends and the outside wall's meet in clean corners (each reaches the other's center line).
      const reach = (r: Pt[], o: Pt[]) => {
        const [a, b] = [r[0], r[r.length - 1]], [c, d] = [o[0], o[o.length - 1]];
        const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
        if (Math.abs(den) < 1e-9 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - c[0], d[1] - c[1])) return;
        const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
        const x: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        for (const k of [0, r.length - 1]) if (Math.hypot(r[k][0] - x[0], r[k][1] - x[1]) <= join && distToSeg(x[0], x[1], segAt(o)) <= join) r[k] = x;
      };
      for (const l of little)
        for (const o of runs) {
          reach(l, o);
          reach(o, l);
        }
      others.push({ runs: little, thicknessIn: pieceT });
    }
    // Past its other end(s): the clicked size again — the outside wall carrying on.
    for (const f of endsOf(piece, piece)) {
      if (Math.hypot(f.p[0] - e.p[0], f.p[1] - e.p[1]) <= 2 * join || nearRuns(f.p, runs)) continue;
      for (const q of probesAt(f, sameSize)) {
        const r = look(q);
        if (!r?.ok || r.kind !== "exterior" || Math.abs(r.thicknessIn - first.thicknessIn) > tolIn || !nearRuns(f.p, r.runs, 1.5 * join)) continue;
        const fresh = r.runs.filter((run) => {
          const m: Pt = [(run[0][0] + run[run.length - 1][0]) / 2, (run[0][1] + run[run.length - 1][1]) / 2];
          return !nearRuns(m, runs, (first.thicknessIn / 2 + 1) * inch);
        });
        runs.push(...fresh);
        if (fresh.length) openings += r.openings;
        queue.push(...endsOf(fresh, runs));
        break;
      }
    }
  }
  if (runs.length === first.runs.length && !others.length) return first;
  const lengthFt = runs.reduce((sum, r) => sum + Math.hypot(r[r.length - 1][0] - r[0][0], r[r.length - 1][1] - r[0][1]), 0) / upf;
  return { ...first, runs, lengthFt, openings, ...(others.length ? { others } : {}) };
}

/**
 * Clicked where walls meet (a corner, a T) — or on something in the wall — the wall can read wrong there (hatching
 * running two ways, a stub's end): nothing, or a scrap under 3'. Then read it a foot or two along, where it's plain
 * wall, the way a click in a window does: the wall through the spot clicked, the nearest (the longest, a tie).
 * (2026-11-25, Goines: clicks at Ts came back a 1' piece of 11" exterior.)
 */
function plainBy(segments: Float32Array | number[], click: Pt, opts: WallFindOptions, first: WallFindResult): WallFindResult {
  if (first.ok && first.lengthFt >= 3) return first;
  const upf = opts.unitsPerFoot;
  if (!(upf > 0)) return first;
  const inch = upf / 12;
  // The walls' directions here: the long lines within 2'.
  const angs: number[] = [];
  for (const l of linesOf(segments, upf))
    if (l.s1 - l.s0 >= 2 * upf && distToSeg(click[0], click[1], l) <= 2 * upf && !angs.some((a) => Math.abs(Math.sin(a - l.ang)) < 0.05)) angs.push(l.ang);
  if (!angs.length) return first;
  const thru = (r: Extract<WallFindResult, { ok: true }>) => {
    let d = Infinity;
    for (const run of r.runs) for (let k = 0; k + 1 < run.length; k++) d = Math.min(d, distToSeg(click[0], click[1], { x1: run[k][0], y1: run[k][1], x2: run[k + 1][0], y2: run[k + 1][1] }));
    return d <= (r.thicknessIn / 2 + 1) * inch ? d : Infinity;
  };
  let best: Extract<WallFindResult, { ok: true }> | null = null;
  let bestD = Infinity;
  for (const step of [12, 24])
    for (const a of angs.slice(0, 3))
      for (const dir of [-1, 1]) {
        const q: Pt = [click[0] + dir * Math.cos(a) * step * inch, click[1] + dir * Math.sin(a) * step * inch];
        const r = findWallsAt(segments, q, opts);
        if (!r.ok || r.lengthFt < 3) continue;
        const d = thru(r);
        if (d < bestD - 0.5 * inch || (d < bestD + 0.5 * inch && best && r.lengthFt > best.lengthFt)) {
          best = r;
          bestD = Math.min(d, bestD);
        }
      }
  return best ?? first;
}

/** The page's lines by direction (for partner lookups), once per page and scale. */
const bucketsCache = new WeakMap<object, Map<number, Map<number, Line[]>>>();
function bucketsOf(segments: Float32Array | number[], upf: number) {
  let byScale = bucketsCache.get(segments);
  if (!byScale) bucketsCache.set(segments, (byScale = new Map()));
  let b = byScale.get(upf);
  if (!b) byScale.set(upf, (b = index(linesOf(segments, upf))));
  return b;
}

/** The page's lines (a stroke at least an inch long), once per page and scale. */
const linesCache = new WeakMap<object, Map<number, Line[]>>();
function linesOf(segments: Float32Array | number[], upf: number) {
  let byScale = linesCache.get(segments);
  if (!byScale) linesCache.set(segments, (byScale = new Map()));
  let lines = byScale.get(upf);
  if (!lines) {
    lines = [];
    for (let i = 0; i + 3 < segments.length; i += 4) {
      const l = toLine(segments[i], segments[i + 1], segments[i + 2], segments[i + 3]);
      if (l && l.s1 - l.s0 >= upf / 12) lines.push(l);
    }
    byScale.set(upf, lines);
  }
  return lines;
}

type Sorted = { walls: Piece[]; kinds: WallKind[]; layers: number[]; wrappedWall: boolean[]; stoneWall: boolean[]; yard: number[] };
/** Where lines a foot long and more are drawn, on a 2" grid (per page and scale): what a look out from a wall runs into. */
type Inked = { x0: number; y0: number; cell: number; W: number; H: number; ink: Uint8Array };
const inkCache = new WeakMap<object, Map<number, Inked>>();
function inkOf(segments: Float32Array | number[], upf: number): Inked {
  let byScale = inkCache.get(segments);
  if (!byScale) inkCache.set(segments, (byScale = new Map()));
  const known = byScale.get(upf);
  if (known) return known;
  const long = linesOf(segments, upf).filter((l) => l.s1 - l.s0 >= upf);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of long) {
    x0 = Math.min(x0, l.x1, l.x2);
    y0 = Math.min(y0, l.y1, l.y2);
    x1 = Math.max(x1, l.x1, l.x2);
    y1 = Math.max(y1, l.y1, l.y2);
  }
  const cell = upf / 6;
  const W = long.length ? Math.ceil((x1 - x0) / cell) + 1 : 0;
  const H = long.length ? Math.ceil((y1 - y0) / cell) + 1 : 0;
  const ink = new Uint8Array(W * H);
  for (const l of long) {
    const n = Math.ceil((l.s1 - l.s0) / (cell / 2));
    for (let k = 0; k <= n; k++) ink[Math.floor((l.y1 + ((l.y2 - l.y1) * k) / n - y0) / cell) * W + Math.floor((l.x1 + ((l.x2 - l.x1) * k) / n - x0) / cell)] = 1;
  }
  const inked = { x0, y0, cell, W, H, ink };
  byScale.set(upf, inked);
  return inked;
}

/** An outside map on a grid 4 cells a side (any of its cells outside → outside), once per map. */
const coarseCache = new WeakMap<object, { W: number; H: number; out: Uint8Array }>();
function coarseOf(map: { W: number; H: number; out: Uint8Array }) {
  const known = coarseCache.get(map.out);
  if (known) return known;
  const [W, H] = [Math.ceil(map.W / 4), Math.ceil(map.H / 4)];
  const out = new Uint8Array(W * H);
  for (let j = 0; j < map.H; j++) for (let i = 0; i < map.W; i++) if (map.out[j * map.W + i]) out[(j >> 2) * W + (i >> 2)] = 1;
  const g = { W, H, out };
  coarseCache.set(map.out, g);
  return g;
}

const memoCache = new WeakMap<object, Map<number, Map<string, { merged: Piece[]; sorted: Map<boolean, Sorted> }>>>();
function memoOf(segments: Float32Array | number[], upf: number) {
  let byScale = memoCache.get(segments);
  if (!byScale) memoCache.set(segments, (byScale = new Map()));
  let m = byScale.get(upf);
  if (!m) byScale.set(upf, (m = new Map()));
  return m;
}
const clonePieces = (ps: Piece[]) => ps.map((p) => ({ ...p, openings: p.openings && [...p.openings], spans: p.spans && p.spans.map((x) => [...x] as [number, number]) }));
const cloneSorted = (s: Sorted): Sorted => ({ walls: clonePieces(s.walls), kinds: [...s.kinds], layers: [...s.layers], wrappedWall: [...s.wrappedWall], stoneWall: [...s.stoneWall], yard: [...s.yard] });

function findWallsAt(segments: Float32Array | number[], click: Pt, opts: WallFindOptions): WallFindResult {
  const upf = opts.unitsPerFoot;
  if (!(upf > 0)) return { ok: false, reason: "no-scale" };
  const inch = upf / 12;
  const tMin = (opts.minThicknessIn ?? 2) * inch;
  const tMax = (opts.maxThicknessIn ?? 14) * inch;
  const faceOf = opts.lineAi ? lineAiOf(opts.lineAi, inch) : null;
  const tol = (opts.toleranceIn ?? 0.5) * inch;
  const maxDoor = (opts.maxDoorFt ?? 7) * upf;
  const maxOpening = (opts.maxOpeningFt ?? 20) * upf;

  // Specks (text curves, dots) can't be anything we need; short strokes can be door stubs.
  const lines = linesOf(segments, upf);
  const buckets = bucketsOf(segments, upf);
  const strokesNear = grid(lines, upf);
  // Dots (a line no longer than a point — how a plan draws a stipple): some plans fill their walls with them.
  const dotLines: Line[] = [];
  for (let i = 0; i + 3 < segments.length; i += 4)
    if (segments[i] === segments[i + 2] && segments[i + 1] === segments[i + 3]) dotLines.push({ x1: segments[i], y1: segments[i + 1], x2: segments[i], y2: segments[i + 1] } as Line);
  const dotsNear = grid(dotLines, upf);
  /** Dots between a piece's faces, per foot along it, foot by foot (from s0 to s1). */
  const dotFeet = (p: Piece, half: number) => {
    const n = Math.max(1, Math.round(lengthOf(p) / upf));
    const feet = new Array<number>(n).fill(0);
    const a = at(p, p.s0);
    const b = at(p, p.s1);
    const seen = new Set<string>();
    for (const d of dotsNear(a[0], a[1], b[0], b[1])) {
      const o = d.x1 * p.nx + d.y1 * p.ny - p.rho;
      const s = d.x1 * p.ux + d.y1 * p.uy;
      if (Math.abs(o) >= half - 0.2 * inch || s < p.s0 || s > p.s1) continue;
      // (A dot drawn twice over is one.)
      const k = `${Math.round(d.x1 * 10)},${Math.round(d.y1 * 10)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      feet[Math.min(n - 1, Math.floor(((s - p.s0) / lengthOf(p)) * n))]++;
    }
    return feet;
  };
  /** The dots between a piece's faces sit in a regular pattern (a stipple — not a curve's ends, text drawn in curves): most are the same distance from their nearest neighbor. */
  const evenDots = (p: Piece, half: number) => {
    const a = at(p, p.s0);
    const b = at(p, p.s1);
    const pts = new Map<string, [number, number]>();
    for (const d of dotsNear(a[0], a[1], b[0], b[1])) {
      const o = d.x1 * p.nx + d.y1 * p.ny - p.rho;
      const s = d.x1 * p.ux + d.y1 * p.uy;
      if (Math.abs(o) < half - 0.2 * inch && s >= p.s0 && s <= p.s1) pts.set(`${Math.round(d.x1 * 10)},${Math.round(d.y1 * 10)}`, [d.x1, d.y1]);
    }
    const list = [...pts.values()].slice(0, 400);
    if (list.length < 20) return false;
    const nn = list.map(([x, y]) => Math.min(...list.map(([u, v]) => (u === x && v === y ? Infinity : Math.hypot(u - x, v - y)))));
    const m = median(nn);
    return m > 0 && nn.filter((d) => Math.abs(d - m) <= 0.15 * m).length >= 0.7 * nn.length;
  };
  /** Most of a piece's length is stippled between its faces. */
  const stippledAlong = (p: Piece, half: number) => {
    const feet = dotFeet(p, half);
    return feet.filter((c) => c >= STIPPLE_PER_FOOT).length * 2 >= feet.length;
  };

  // Hatching: short slanted strokes from face to face across a band — brick (or stone) veneer.
  const hatched = (p: Piece, half: number) => {
    const len = lengthOf(p);
    if (opts.filled) {
      // (Its middle line, an inch at a time: gray along most of it.)
      let n = 0, f = 0;
      for (let t = p.s0; t <= p.s1; t += inch, n++) {
        const [x, y] = at(p, t);
        if (opts.filled(x, y)) f++;
      }
      if (n && f >= 0.7 * n) return true;
    }
    const a = at(p, p.s0);
    const b = at(p, p.s1);
    // Where along it (to the inch): a stroke drawn twice over (plans often double their lines) is one stroke.
    const seen = new Set<number>();
    const rungs = new Set<number>();
    for (const l of strokesNear(a[0], a[1], b[0], b[1])) {
      // Hatching runs on a slant; square-across strokes are wall ends, jambs, joints — unless they're a ladder (below).
      const slant = Math.abs(Math.sin(l.ang - p.ang));
      if (slant > Math.sin(85 * DEG) && l.s1 - l.s0 <= 2 * half + 1.5 * inch) {
        const o1 = l.x1 * p.nx + l.y1 * p.ny - p.rho;
        const o2 = l.x2 * p.nx + l.y2 * p.ny - p.rho;
        const s = ((l.x1 + l.x2) / 2) * p.ux + ((l.y1 + l.y2) / 2) * p.uy;
        if (Math.abs(Math.abs(o1) - half) <= 0.75 * inch && Math.abs(Math.abs(o2) - half) <= 0.75 * inch && Math.sign(o1) !== Math.sign(o2) && s >= p.s0 && s <= p.s1) rungs.add(Math.round(s / inch));
        continue;
      }
      if (slant < Math.sin(20 * DEG) || slant > Math.sin(75 * DEG) || l.s1 - l.s0 > 6 * half) continue;
      const o1 = l.x1 * p.nx + l.y1 * p.ny - p.rho;
      const o2 = l.x2 * p.nx + l.y2 * p.ny - p.rho;
      const onFace = (o: number) => Math.abs(Math.abs(o) - half) <= 0.75 * inch;
      const s = ((l.x1 + l.x2) / 2) * p.ux + ((l.y1 + l.y2) / 2) * p.uy;
      if (onFace(o1) && onFace(o2) && Math.sign(o1) !== Math.sign(o2) && s >= p.s0 && s <= p.s1) seen.add(Math.round(s / inch));
    }
    const n = seen.size;
    // Brick hatching is a stroke every few inches; a dimension tick or two across a wall is not.
    if (n >= 4 && n >= len / upf) return true;
    // Brick drawn as a ladder: square-across strokes from face to face, evenly spaced, a foot apart at most — a wall's
    // ends and jambs come where they come. (220 Sycamore Court, 2026-12-06: its brick, every 4", outside each outside wall.)
    if ((globalThis as { __noLadder?: boolean }).__noLadder || rungs.size < 4 || rungs.size < len / upf) return false;
    const spots = [...rungs].sort((x, y) => x - y);
    const gaps = spots.slice(1).map((v, i) => v - spots[i]).filter((g) => g > 1);
    if (gaps.length < 3) return false;
    const mid = [...gaps].sort((x, y) => x - y)[gaps.length >> 1];
    return mid <= 12 && gaps.filter((g) => Math.abs(g - mid) <= 1).length >= 0.8 * gaps.length;
  };

  // Hatching: a row of short strokes alike, side by side — brick, or (on some plans) the stud space itself.
  const inHatchRow = (l: Line) => {
    const len = l.s1 - l.s0;
    if (len > 2 * upf) return false;
    const [mx, my] = [(l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2];
    let like = 0;
    for (const m of strokesNear(mx, my, mx, my))
      if (m !== l && near(bucketOf(m.ang), bucketOf(l.ang)) && Math.abs(m.s1 - m.s0 - len) < 0.5 * inch && Math.abs(m.rho - l.rho) >= 0.3 * inch && ++like >= 3) return true;
    return false;
  };

  // 1a. On a plan that hatches its walls' stud space, the hatching shows where the wall is, whatever line
  // the click lands on (a stroke, a window's line, a jamb — you click the hatched band you see). Each
  // hatch stroke near the click runs face to face across its band; the nearest band with layered faces
  // on both sides (drywall, sheathing) is the wall. Brick's outside face is a bare line, so a plan that
  // only hatches its brick never gets here.
  const R = 4 * upf;
  const nearby = strokesNear(click[0] - R, click[1] - R, click[0] + R, click[1] + R)
    .map((l) => ({ l, d: distToSeg(click[0], click[1], l) }))
    .filter((x) => x.d <= R)
    .sort((x, y) => x.d - y.d);
  // The walls' directions here: the long lines around the click.
  const dirs: number[] = [];
  for (const [k, list] of buckets) {
    let len = 0;
    for (const l of list) if (l.s1 - l.s0 >= 2 * upf && distToSeg(click[0], click[1], l) <= R) len += l.s1 - l.s0;
    if (len >= 4 * upf && !dirs.some((a) => near(bucketOf(a), k))) dirs.push(list[0].ang);
  }
  // The face through a point, in direction ang (a long line that way passing within a hair of it).
  const faceAt = (ang: number, x: number, y: number) => {
    const f = toLine(0, 0, Math.cos(ang), Math.sin(ang))!;
    const rho = x * f.nx + y * f.ny;
    const s = x * f.ux + y * f.uy;
    for (const m of parallelIn(buckets, f.ang, rho - 0.3 * inch, rho + 0.3 * inch)) if (m.s1 - m.s0 >= upf && m.s0 <= s + 0.3 * inch && m.s1 >= s - 0.3 * inch) return { f, rho, s };
    return null;
  };
  // Lines bunched at a face, going out from it (a line drawn twice over counted once): its layers.
  const layersOut = (ang: number, rho: number, s: number, dir: number) => {
    const offs = new Set<number>();
    const [lo, hi] = dir > 0 ? [rho - 0.2 * inch, rho + 3 * inch] : [rho - 3 * inch, rho + 0.2 * inch];
    for (const m of parallelIn(buckets, ang, lo, hi)) if (m.s1 - m.s0 >= 6 * inch && m.s0 <= s && m.s1 >= s) offs.add(Math.round(((m.rho - rho) * dir) / (0.1 * inch)));
    const o = [...offs].sort((a, b) => a - b);
    let n = o.length ? 1 : 0;
    for (let k = 1; k < o.length && o[k] - o[k - 1] <= 11; k++) n++;
    return n;
  };
  // (A band the click is inside beats a nearer one it isn't: past a window's end, the wall's own hatching.)
  let band: { t: number; ang: number } | null = null;
  let inside = false;
  let looked = 0;
  for (const { l } of nearby) {
    if (inside || !dirs.length || looked > 300 || !inHatchRow(l)) continue;
    looked++;
    for (const ang of dirs) {
      // Hatching runs on a slant; square-across strokes are wall ends, jambs, joints.
      const slant = Math.abs(Math.sin(l.ang - ang));
      if (slant < Math.sin(20 * DEG) || slant > Math.sin(75 * DEG)) continue;
      const a = faceAt(ang, l.x1, l.y1);
      const b = faceAt(ang, l.x2, l.y2);
      if (!a || !b) continue;
      const t = Math.abs(b.rho - a.rho);
      if (t < tMin || t > tMax) continue;
      const [lo, hi] = a.rho < b.rho ? [a.rho, b.rho] : [b.rho, a.rho];
      const s = (a.s + b.s) / 2;
      if (Math.min(layersOut(a.f.ang, lo, s, -1), layersOut(a.f.ang, hi, s, 1)) < 2) continue;
      const c = click[0] * a.f.nx + click[1] * a.f.ny;
      const isIn = c >= lo - 0.5 * inch && c <= hi + 0.5 * inch;
      if (!band || isIn) band = { t, ang: a.f.ang };
      if (isIn) {
        inside = true;
        break;
      }
    }
  }

  // 1b. Otherwise, the line clicked, and the wall's thickness there. Look straight across the wall where you
  // clicked: its lines come in bunches (each face's layers — drywall, sheathing, siding), and
  // the wall is the open gap between two bunches, the stud space. Whichever of its lines you
  // click — the siding, the drywall, the brick — it's the same gap. A hatched gap is brick.
  let clicked: Line | null = null;
  let best = opts.clickRadius;
  // (A hatch stroke is the wall's fill, not one of its lines: a face line in reach beats it. 2026-11-25, Goines.)
  let hatchHit = false;
  for (const l of lines) {
    if (l.s1 - l.s0 < 6 * inch) continue;
    const d = distToSeg(click[0], click[1], l);
    if (d > opts.clickRadius) continue;
    const isHatch = l.s1 - l.s0 <= upf && inHatchRow(l);
    if (clicked && hatchHit !== isHatch ? !isHatch : d <= best) {
      best = d;
      clicked = l;
      hatchHit = isHatch;
    }
  }
  if (!clicked && !band) return { ok: false, reason: "no-line" };
  let pick: { t: number; from: number; brick: boolean } | null | undefined = null;
  let poche = false;
  let bareBands = false;
  const wallAng = band ? band.ang : clicked!.ang;
  if (band) {
    pick = { t: band.t, from: 0, brick: true };
    poche = true;
  } else if (clicked) {
    // Across the clicked line at `cs` (how far along it): the wall's thickness there.
    const pickAt = (cs: number, near = 0, ai = !!opts.wantStud, facesOnly = !!faceOf): { pick: { t: number; from: number; brick: boolean; thinPassed?: number } | null | undefined; poche: boolean; inOpening: boolean; bare: boolean } | null => {
      const across: number[] = [];
      for (const l of parallelIn(buckets, clicked.ang, clicked.rho - 2 * tMax, clicked.rho + 2 * tMax))
        if (l.s1 - l.s0 >= 6 * inch && l.s0 <= cs + inch && l.s1 >= cs - inch && (!facesOnly || l === clicked || faceOf!(l) !== 0)) across.push(l.rho - clicked.rho);
      across.sort((a, b) => a - b);
      const bunches: [number, number][] = [];
      // How many lines each bunch has (a line drawn twice over is one): a face's layers.
      const bunchLayers: Set<number>[] = [];
      for (const o of across) {
        const c = bunches[bunches.length - 1];
        if (c && o - c[1] <= 1.1 * inch) {
          c[1] = o;
          bunchLayers[bunchLayers.length - 1].add(Math.round(o / (0.1 * inch)));
        } else {
          bunches.push([o, o]);
          bunchLayers.push(new Set([Math.round(o / (0.1 * inch))]));
        }
      }
      // Walk out from the bunch you clicked, each way, to the first gap a wall's thickness wide.
      // Brick on the way means you clicked the veneer: the wall is the one behind it.
      // (Looking along past a window: the bunch nearest the clicked line's own, its face running on.)
      const mineAt = bunches.findIndex((c) => c[0] <= near && c[1] >= -near);
      // Clicked past the end of the line (it's the nearest, but doesn't reach across here): no wall.
      if (mineAt < 0) return null;
      const probe = (lo: number, hi: number): Piece => ({
        bucket: bucketOf(clicked.ang),
        ang: clicked.ang,
        ux: clicked.ux,
        uy: clicked.uy,
        nx: clicked.nx,
        ny: clicked.ny,
        rho: clicked.rho + (lo + hi) / 2,
        s0: Math.max(clicked.s0, cs - 2 * upf),
        s1: Math.min(clicked.s1, cs + 2 * upf),
        open: 0,
      });
      // The gap between bunch k and the next one out (null: none).
      const gapAt = (k: number, dir: number) => {
        if (k + dir < 0 || k + dir >= bunches.length) return null;
        const [lo, hi] = dir > 0 ? [bunches[k][1], bunches[k + 1][0]] : [bunches[k - 1][1], bunches[k][0]];
        // Its faces' layers: the fewer of the two (brick's outside face is a single line).
        const layers = Math.min(bunchLayers[k].size, bunchLayers[k + dir].size);
        return { lo, hi, t: hi - lo, from: dir > 0 ? lo : -hi, layers };
      };
      // Hatched gaps passed on the way out (brick — or, on plans that hatch their walls, the wall).
      const hatchedGaps: { t: number; from: number; lo: number; layers: number }[] = [];
      const wanted = (t: number) => (opts.wantStud === "2x6" ? t >= 4.5 * inch && t < 6.5 * inch : t >= 2.75 * inch && t < 4.5 * inch);
      const sides = [-1, 1].map((dir) => {
        let brick = false;
        let thinPassed = 0;
        for (let k = mineAt; gapAt(k, dir); k += dir) {
          const { lo, hi, t, from, layers } = gapAt(k, dir)!;
          if (from > tMax) break;
          if (t < tMin || t > tMax) {
            if (t < tMin) thinPassed++;
            continue;
          }
          // The AI's size given: walk past gaps that aren't it (siding's, a closet's) to the one that is.
          if (ai && !wanted(t) && !hatched(probe(lo, hi), t / 2)) continue;
          if (hatched(probe(lo, hi), t / 2)) {
            brick = true;
            // (Each band once — found from either side of the click.)
            if (!hatchedGaps.some((g) => Math.abs(g.lo - lo) < 0.1 * inch)) hatchedGaps.push({ t, from, lo, layers });
            continue;
          }
          // A thin band (under 2½") with a wall-wide gap right past it: stone (or another veneer) drawn
          // as an outline off the wall's face — the wall is the gap behind it, like brick.
          const next = gapAt(k + dir, dir);
          if (t < VENEER_MAX * inch && next && next.t >= VENEER_MAX * inch && next.t <= tMax) {
            brick = true;
            continue;
          }
          return { t, from, brick, thinPassed };
        }
        return null;
      });
      // A thin band one way (under 2½") and a wall-wide gap the other: the thin one is a veneer (stone
      // drawn as an outline off the face you clicked) — the wall is the other way.
      const thin = (sd: (typeof sides)[number]) => !!sd && sd.t < VENEER_MAX * inch;
      if (sides.some(thin) && sides.some((sd) => sd && !thin(sd))) for (const [i, sd] of sides.entries()) if (thin(sd)) sides[i] = null;
      // Gaps both ways: the wall is the narrower (the other is a closet, a chase, a room's edge).
      // The AI's size given and no gap that size either way: as without it.
      if (ai && !sides.some((sd) => sd && wanted(sd.t))) return pickAt(cs, near, false, facesOnly);
      let pick: { t: number; from: number; brick: boolean; thinPassed?: number } | null | undefined = sides.find((sd) => sd?.brick) ?? sides.filter((sd) => sd).sort((a, b) => a!.t - b!.t)[0];
      let poche = false;
      let bare = false;
      // A hatched band with layered faces (drywall, sheathing — brick's outside face is a bare line): this
      // plan hatches its walls' stud space, and that band is the wall (an open gap past it is a closet or a
      // room's edge). With no open gap anywhere, a single hatched band clicked on is the wall too.
      const layeredGaps = hatchedGaps.filter((g) => g.layers >= 2).sort((a, b) => b.layers - a.layers);
      if (layeredGaps.length && (layeredGaps.length === 1 || layeredGaps[0].layers > layeredGaps[1].layers)) {
        pick = { t: layeredGaps[0].t, from: layeredGaps[0].from, brick: true };
        poche = true;
      } else if (!pick && hatchedGaps.length === 1 && hatchedGaps[0].from < inch) {
        // (…when it's the band clicked — one further off is something else's, past a window or door clicked.)
        pick = { t: hatchedGaps[0].t, from: hatchedGaps[0].from, brick: true };
        poche = true;
        // Its faces bare lines (no drywall, sheathing drawn): this plan draws its walls as hatched bands
        // with nothing more, so a hatched band is a wall, not brick — there's no telling the two apart.
        bare = hatchedGaps[0].layers < 2;
      } else if (hatchedGaps.length >= 2) {
        // (Over an open gap either way too: a garage's workbench line off the wall's face, a room's edge — 2026-11-25 Goines.)
        // Two or more hatched bands side by side (a plan that hatches its walls and its brick alike): the wall is
        // the one the wall AI reads as its size here; without it, the one on the house side (away from the yard).
        const sized = opts.wantStud ? hatchedGaps.filter((g) => wanted(g.t)) : [];
        let g = sized.length === 1 ? sized[0] : null;
        const om = opts.outside;
        if (!g && om) {
          const yard = (o: number) => {
            const [x, y] = [clicked.ux * cs + clicked.nx * (clicked.rho + o), clicked.uy * cs + clicked.ny * (clicked.rho + o)];
            const i = Math.floor((x - om.x0) / om.cell), j = Math.floor((y - om.y0) / om.cell);
            return i >= 0 && j >= 0 && i < om.W && j < om.H && om.out[j * om.W + i] ? 1 : 0;
          };
          let score = hatchedGaps.map((h) => [-1, 1].reduce((n, d) => n + [8, 14].reduce((m, r) => m + yard(h.lo + h.t / 2 + d * (h.t / 2 + r * inch)), 0), 0));
          // (A tie — brick 5" thick reads the same at 8" and 14" off as the wall behind it: just off the faces, the
          // brick's outside face is the yard, the wall's are the brick and the room. 2026-11-24, Goines.)
          if (score.filter((x) => x === Math.min(...score)).length > 1) {
            const near = hatchedGaps.map((h) => [-1, 1].reduce((n, d) => n + yard(h.lo + h.t / 2 + d * (h.t / 2 + 2 * inch)), 0));
            score = score.map((x, i) => 10 * x + near[i]);
          }
          const lo = Math.min(...score);
          if (Math.max(...score) > lo && score.filter((x) => x === lo).length === 1) g = hatchedGaps[score.indexOf(lo)];
        }
        if (g) {
          pick = { t: g.t, from: g.from, brick: true };
          poche = true;
          bare = g.layers < 2;
        }
      }
      // Reached past two or more thin gaps with no brick on the way: the click is on a window or door
      // drawn in the wall (sash lines, a frame), and the gap found is something else's (the window's
      // label box, a header line) — not the wall.
      const inOpening = !poche && !!pick && !pick.brick && (pick.thinPassed ?? 0) >= 2;
      return { pick, poche, inOpening, bare };
    };
    const cs = click[0] * clicked.ux + click[1] * clicked.uy;
    // With the line AI: the gap between the faces it reads is the wall's thickness; how the plan draws its walls
    // (layers, hatching) is still read from all the lines.
    let here = pickAt(cs, 0, !!opts.wantStud, false);
    if (faceOf) {
      const f = pickAt(cs);
      if (f?.pick && (!here?.pick || Math.abs(f.pick.t - here.pick.t) > 0.25 * inch)) here = { ...(here ?? { poche: false, inOpening: false, bare: false }), pick: f.pick, inOpening: f.inOpening };
    }
    if (!here) return { ok: false, reason: "no-wall" };
    // In a window: the wall it's in, a little along the line where it's plain wall.
    if (here.inOpening)
      for (let k = 1; k <= 8; k++) {
        const there = [cs - k * upf, cs + k * upf].map((t) => pickAt(t, 1.5 * inch)).find((r) => r?.pick && !r.inOpening);
        if (there) {
          here = there;
          break;
        }
      }
    pick = here.pick;
    poche = here.poche;
    bareBands = here.bare;
  }
  const thickness = pick ? pick.t : Infinity;
  if (!(thickness < Infinity)) return { ok: false, reason: "no-wall" };
  const half = thickness / 2;
  const join = thickness + 3 * inch;

  // On a plan that hatches its walls, the hatch strokes themselves (slanted to the walls, in rows of
  // the same length) can pair up like tiny walls when they're long (a 2x6's or wider): not lines to pair.
  const hatchStroke = (l: Line) => Math.abs(Math.sin(2 * (l.ang - wallAng))) >= Math.sin(40 * DEG) && inHatchRow(l);
  const pairable = poche ? lines.filter((l) => !hatchStroke(l)) : lines;
  // The walls this size on the page are the same whichever one is clicked: worked out once (per size, and
  // how this plan draws its walls), then reused — a click past a piece of another size looks again.
  const memo = memoOf(segments, upf);
  const memoKey = `${thickness}|${poche}|${bareBands}|${poche ? bucketOf(wallAng) : ""}|${opts.outside ? 1 : 0}|${opts.aiMap ? 1 : 0}|${faceOf ? 1 : 0}`;
  const hit = memo.get(memoKey);

  // 2. Every pair of parallel lines that thickness apart with nothing between them (a stud
  // space is open — siding to drywall across a thinner wall isn't one): the walls like this
  // one (and veneer).
  const pieces: Piece[] = [];
  if (!hit) for (const a of pairable) {
    for (const b of parallelIn(buckets, a.ang, a.rho + thickness - tol, a.rho + thickness + tol)) {
      if (b === a || overlapOf(a, b) < inch) continue;
      const p = pieceOf(a, b);
      // How much of it is open between the two lines. (Where something's drawn between —
      // a door or window in the opening — it can still be wall, if it's open elsewhere.)
      const between: [number, number][] = [];
      for (const c of parallelIn(buckets, a.ang, a.rho + 0.4 * inch, b.rho - 0.4 * inch)) if (c.s1 - c.s0 >= 6 * inch && overlapOf(c, p) > 0) between.push([c.s0, c.s1]);
      between.sort((x, y) => x[0] - y[0]);
      let end = p.s0;
      for (const [c0, c1] of between) {
        const lo = Math.max(c0, end);
        const hi = Math.min(c1, p.s1);
        if (hi > lo) p.open -= hi - lo;
        end = Math.max(end, hi);
      }
      pieces.push(p);
    }
  }

  // 3. Pieces of the same straight wall join up where they overlap or touch. Plans often draw
  // a wall with several lines (siding, sheathing, studs, drywall), so one wall gives a few
  // center lines a fraction of an inch apart — and two real walls can't be closer than a
  // wall's thickness: center lines nearer than that are the same wall.
  const sameWall = Math.max(tol, thickness * 0.6);
  // Where a piece is drawn: end to end, less the openings it was joined across.
  const coverOf = (x: Piece) => {
    let c: [number, number][] = [[x.s0, x.s1]];
    for (const [a, b] of x.spans ?? []) c = c.flatMap(([u, v]) => (b <= u || a >= v ? [[u, v] as [number, number]] : [...(a > u ? [[u, a] as [number, number]] : []), ...(b < v ? [[b, v] as [number, number]] : [])]));
    return c;
  };
  const absorb = (w: Piece, p: Piece) => {
    // Joined across an opening (not just touching): a door or window there (where, along it).
    const gap = gapOf(w, p);
    w.openings = [...(w.openings ?? []), ...(p.openings ?? []), ...(gap > inch ? [(Math.min(w.s1, p.s1) + Math.max(w.s0, p.s0)) / 2] : [])];
    // (What's left undrawn between them: pieces join in any order — one can fill what was a gap between two others.)
    const cover = [...coverOf(w), ...coverOf(p)].sort((a, b) => a[0] - b[0]);
    const spans: [number, number][] = [];
    let end = Math.min(w.s0, p.s0);
    for (const [a, b] of cover) {
      if (a - end > inch) spans.push([end, a]);
      end = Math.max(end, b);
    }
    w.spans = spans;
    w.open = Math.min(w.open + p.open, Math.max(w.s1, p.s1) - Math.min(w.s0, p.s0));
    const lw = lengthOf(w);
    const lp = lengthOf(p);
    w.rho = (w.rho * lw + p.rho * lp) / (lw + lp || 1);
    w.s0 = Math.min(w.s0, p.s0);
    w.s1 = Math.max(w.s1, p.s1);
  };
  const inLine = (w: Piece, p: Piece) => near(w.bucket, p.bucket) && Math.abs(w.rho - p.rho) <= sameWall;
  const gapOf = (w: Piece, p: Piece) => Math.max(p.s0 - w.s1, w.s0 - p.s1);
  const merge = (list: Piece[], ok: (w: Piece, p: Piece) => boolean) => {
    list.sort((p, q) => p.bucket - q.bucket || p.rho - q.rho || p.s0 - q.s0);
    const out: Piece[] = [];
    for (const p of list) {
      const same = out.find((w) => inLine(w, p) && ok(w, p));
      if (same) absorb(same, p);
      else out.push({ ...p });
    }
    // Joining can make two that now touch: once more until nothing changes.
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < out.length && !changed; i++)
        for (let j = i + 1; j < out.length && !changed; j++)
          if (inLine(out[i], out[j]) && ok(out[i], out[j])) {
            absorb(out[i], out[j]);
            out.splice(j, 1);
            changed = true;
          }
    }
    return out;
  };
  // How much of [from, to] along direction `ang` is drawn by lines at offsets lo..hi (at least minLen long).
  const drawn = (ang: number, lo: number, hi: number, from: number, to: number, minLen = 0) => {
    const spans: [number, number][] = [];
    for (const l of parallelIn(buckets, ang, lo, hi)) {
      if (l.s1 - l.s0 < minLen) continue;
      const a = Math.max(l.s0, from);
      const b = Math.min(l.s1, to);
      if (b > a) spans.push([a, b]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let end = from;
    for (const [a, b] of spans) {
      if (b <= end) continue;
      covered += b - Math.max(a, end);
      end = b;
    }
    return covered / (to - from || 1);
  };
  // A wall's faces are solid lines. A dashed one (upper cabinets, a beam or soffit overhead)
  // isn't a wall face: short dashes, a couple every foot, and little drawn solid.
  const dashed = (p: Piece) =>
    [-1, 1].some((side) => {
      const rho = p.rho + side * half;
      let dashes = 0;
      for (const l of parallelIn(buckets, p.ang, rho - tol, rho + tol)) if (l.s1 - l.s0 < 6 * inch && overlapOf(l, p) > 0) dashes++;
      return dashes >= 4 && dashes >= (2 * lengthOf(p)) / upf && drawn(p.ang, rho - tol, rho + tol, p.s0, p.s1, 6 * inch) < 0.5;
    });
  // A face's layers here: the lines bunched at it (within an inch past it, a line drawn twice over
  // counted once). Brick's outside face is a single line; a framed wall's carry drywall, sheathing.
  // (From the nearest line that side — the face — out, while they come within an inch of each other:
  // the center line of a merged piece can sit a little off its faces.)
  const faceLayers = (p: Piece, s: number, side: number) => {
    const [lo, hi] = side > 0 ? [p.rho + 0.3 * half, p.rho + half + 3 * inch] : [p.rho - half - 3 * inch, p.rho - 0.3 * half];
    const offs = new Set<number>();
    for (const l of parallelIn(buckets, p.ang, lo, hi)) if (l.s1 - l.s0 >= 6 * inch && l.s0 <= s && l.s1 >= s) offs.add(Math.round(((l.rho - p.rho) * side) / (0.1 * inch)));
    const out = [...offs].sort((a, b) => a - b);
    let n = out.length ? 1 : 0;
    for (let k = 1; k < out.length && out[k] - out[k - 1] <= 11; k++) n++;
    return n;
  };
  /** Layered on both faces along a good part of it: a hatched wall, not brick, whose outside face is a bare line all along (only on plans that hatch their walls). */
  const framed = (p: Piece) => {
    const n = Math.max(1, Math.min(20, Math.round(lengthOf(p) / upf)));
    let yes = 0;
    let said = 0;
    for (let k = 0; k < n; k++) {
      const s = p.s0 + (lengthOf(p) * (k + 0.5)) / n;
      const a = faceLayers(p, s, -1);
      const b = faceLayers(p, s, 1);
      if (!a || !b) continue;
      said++;
      if (Math.min(a, b) >= 2) yes++;
    }
    return said > 0 && yes * 4 >= said;
  };
  // Brick's back face to the drywall across a 2x4 with brick is 5½" — a 2x6's thickness — with the
  // sheathing line between all along. Such a pair (lines between, one face the back of a hatched brick band)
  // is the 2x4's layers, not a 2x6: dropped before pairs join, so an open pair just off it (a window's own
  // lines) can't vouch for it.
  const hatchSeen = new Map<string, boolean>();
  const brickBacked = (p: Piece) =>
    [-1, 1].some((side) => {
      const face = p.rho + side * half;
      // A hatched band against this face, outside it (brick's back face is this one) or inside it (the
      // brick is in the pair: its outside face to the sheathing).
      return [-1, 1].some((dir) => {
        // The band's other face: the nearest line that way. (The brick's outside line may be drawn in short
        // pieces between its hatch strokes — any piece of it alongside will do.)
        let w = Infinity;
        const [lo, hi] = [face + dir * 1.5 * inch, face + dir * 6 * inch];
        for (const c of parallelIn(buckets, p.ang, Math.min(lo, hi), Math.max(lo, hi))) if (overlapOf(c, p) > 0) w = Math.min(w, Math.abs(c.rho - face));
        if (!(w < Infinity)) return false;
        const key = `${Math.round((face + (dir * w) / 2) / (0.1 * inch))}:${Math.round(w / (0.1 * inch))}:${Math.round(p.s0 / inch)}:${Math.round(p.s1 / inch)}:${p.bucket}`;
        let h = hatchSeen.get(key);
        if (h === undefined) hatchSeen.set(key, (h = hatched({ ...p, rho: face + (dir * w) / 2 }, w / 2)));
        return h;
      });
    });
  const merged = hit
    ? clonePieces(hit.merged)
    : merge(
        // (A short one can't carry a wall on its own — only checked from a foot up.)
        pieces.filter((p) => p.open >= Math.min(upf, lengthOf(p) / 2) || lengthOf(p) < upf || !brickBacked(p)),
        (w, p) => gapOf(w, p) <= inch,
      );
  const cached = hit ?? { merged: clonePieces(merged), sorted: new Map() };
  if (!hit) memo.set(memoKey, cached);
  // A plan that stipples its walls: the band clicked is dotted. Then only dotted bands are walls — two lines
  // a wall's thickness apart with nothing between are a brick ladder, a dimension's lines, a beam overhead.
  const stipple = merged.some((p) => distToSeg(click[0], click[1], segOf(p)) <= half + opts.clickRadius && stippledAlong(p, half) && evenDots(p, half));
  // There, a wall's faces break where another wall meets it (a T); the dots carry on across the joint: one wall.
  const dottedGap = (w: Piece, p: Piece) => {
    const gap = gapOf(w, p);
    if (gap > 2 * thickness) return false;
    const [from, to] = w.s1 <= p.s0 ? [w.s1, p.s0] : [p.s1, w.s0];
    const span = { ...w, rho: (w.rho + p.rho) / 2, s0: from, s1: to };
    const n = dotFeet(span, half).reduce((a, b) => a + b, 0);
    return n >= Math.max(3, (STIPPLE_PER_FOOT * gap) / upf);
  };
  let walls: Piece[] = [];
  let kinds: WallKind[] = [];
  let layers: number[] = [];
  // Stone outlines along a wall: on both faces (wrapped — a stone porch wall), or one face.
  let wrappedWall: boolean[] = [];
  let stoneWall: boolean[] = [];
  // How much of each wall has the yard along one face (and the house along the other), from the outside map.
  let yard: number[] = [];
  const sorted = cached.sorted.get(stipple);
  if (sorted) ({ walls, kinds, layers, wrappedWall, stoneWall, yard } = cloneSorted(sorted));
  else {
    const solid = stipple ? merge(merged, (w, p) => gapOf(w, p) <= inch || dottedGap(w, p)) : merged;
    const veneer: Piece[] = [];
    for (const p of solid) {
      if (stipple && !stippledAlong(p, half)) continue;
      // Lines run between its faces all along: it's not a wall this thick (two faces of a
      // thinner wall's layers).
      if (p.open < Math.min(upf, lengthOf(p) / 2)) continue;
      if (lengthOf(p) >= upf && hatched(p, half) && !(poche && (bareBands || framed(p)))) veneer.push(p);
      else if (!dashed(p)) walls.push(p);
    }

    // 4. Door openings. A door is drawn as a gap in a wall, often with a short stub (return) on
    // either side. Stubs count only when they come off another wall; then pieces of one straight
    // wall join across a door-wide gap — or a wider one when the opening is drawn in the wall
    // (a garage door's or window's lines running between the two ends).
    // A wall's end at a door is drawn closed: a line straight across from face to face (the
    // jamb). Dashed lines (upper cabinets, things overhead) and counter edges aren't.
    const capped = (p: Piece, s: number) => {
      const [x, y] = at(p, s);
      return strokesNear(x, y, x, y).some((l) => {
        if (Math.abs(Math.sin(l.ang - p.ang)) < Math.sin(75 * DEG)) return false;
        const along = ((l.x1 + l.x2) / 2) * p.ux + ((l.y1 + l.y2) / 2) * p.uy;
        if (Math.abs(along - s) > 1.5 * inch) return false;
        const o1 = l.x1 * p.nx + l.y1 * p.ny - p.rho;
        const o2 = l.x2 * p.nx + l.y2 * p.ny - p.rho;
        return Math.min(o1, o2) <= -half + 0.75 * inch && Math.max(o1, o2) >= half - 0.75 * inch;
      });
    };
    const long = walls.filter((w) => lengthOf(w) >= upf);
    // (`slant`: a wall it meets at 45° counts too — a door jamb's stub on a 45° wall.)
    const offWall = (p: Piece, s: number, slant = false) => {
      const [x, y] = at(p, s);
      return long.some((w) => w !== p && Math.abs(Math.sin(w.ang - p.ang)) > Math.sin((slant ? 40 : 45) * DEG) && distToSeg(x, y, segOf(w)) <= half + 2 * inch);
    };
    // …or off any wall's face: a 2x4 stub can come off a 2x6 wall, or meet a wall right at its corner.
    // (At least a wall's thickness long — shorter is just where two walls' lines cross.)
    const offFace = (p: Piece, s: number) => {
      if (offWall(p, s, true)) return true;
      if (lengthOf(p) < thickness) return false;
      const [x, y] = at(p, s);
      // Lines square across this wall, passing this end (found by direction, not where their middle is).
      const across = toLine(x, y, x + p.nx, y + p.ny)!;
      const reach = half + inch;
      for (const l of parallelIn(buckets, across.ang, across.rho - reach, across.rho + reach)) if (l.s1 - l.s0 >= upf && distToSeg(x, y, l) <= reach) return true;
      return false;
    };
    // A stub comes off a wall at one end and is closed at the other.
    walls = walls.filter((p) => lengthOf(p) >= upf || (offFace(p, p.s0) && capped(p, p.s1)) || (offFace(p, p.s1) && capped(p, p.s0)));
    // Drawn in the wall. On a plan that hatches its walls (drawn layer by layer): lines inside it (a
    // window's glass, a door's panel), or along both its faces — not one line running on from one face
    // alone (a porch or slab edge lined up with the wall).
    const drawnAcross = (w: Piece, p: Piece) => {
      const rho = (w.rho + p.rho) / 2;
      const [from, to] = [Math.min(w.s1, p.s1), Math.max(w.s0, p.s0)];
      if (!poche) return drawn(w.ang, rho - half - inch, rho + half + inch, from, to) >= 0.8;
      const inside = half - 0.25 * inch;
      if (inside > 0 && drawn(w.ang, rho - inside, rho + inside, from, to) >= 0.8) return true;
      return drawn(w.ang, rho - half - inch, rho - inside, from, to) >= 0.8 && drawn(w.ang, rho + inside, rho + half + inch, from, to) >= 0.8;
    };
    // Across the gap, a wall of another size: two faces running across it all the way, farther apart (or closer) than
    // this wall's — a 2x6 stretch in a 2x4 wall (a plumbing wall's middle). Not an opening: the two aren't one wall.
    // (2026-11-25, Giarratano: a hall bath wall 2x4–2x6–2x4 came as one 2x4 wall.)
    const otherSizeAcross = (w: Piece, p: Piece) => {
      const rho = (w.rho + p.rho) / 2;
      const [from, to] = [Math.min(w.s1, p.s1), Math.max(w.s0, p.s0)];
      // (Not on a plan that hatches its walls: there, brick's and a window's lines run beside the faces.)
      if (poche || to - from < upf) return false;
      // (Each face drawn across 80% of the gap or more, in however many pieces.)
      const faces: number[] = [];
      for (const l of parallelIn(buckets, w.ang, rho - half - 3 * inch, rho + half + 3 * inch))
        if (l.s1 - l.s0 >= 6 * inch && !faces.some((f) => Math.abs(f - l.rho) < 0.3 * inch) && drawn(w.ang, l.rho - 0.2 * inch, l.rho + 0.2 * inch, from, to) >= 0.8) faces.push(l.rho);
      // (One face flush with this wall's, the other out past this wall's other face by ¾"-3": a wider wall carrying on
      // from it. Lines inside the wall, or on its faces — a window's — aren't one.)
      const [lo, hi] = [rho - half, rho + half];
      const near = (f: number, v: number) => Math.abs(f - v) <= 0.3 * inch;
      // (And nothing inside this wall's width across it — a window's glass, its frame: a window, not a wider wall.)
      if (drawn(w.ang, lo + 0.4 * inch, hi - 0.4 * inch, from, to) > 0.3) return false;
      return (faces.some((f) => near(f, lo)) && faces.some((f) => f > hi + 0.75 * inch && f <= hi + 3 * inch)) || (faces.some((f) => near(f, hi)) && faces.some((f) => f < lo - 0.75 * inch && f >= lo - 3 * inch));
    };
    // The wall AI reads wall all across the gap (its window wall, its wide window): one wall.
    const am = opts.aiMap;
    const aiAcross = (w: Piece, p: Piece) => {
      // (Only on a plan that hatches its walls: elsewhere a window's drawn across its wall, and the rules above see it.)
      if (!am || !poche) return false;
      // (Only a 2x4 or 2x6 — the sizes the AI reads — and only where it reads this size: a wall of another size
      // crossing the gap isn't this one.)
      const want = thickness >= 2.75 * inch && thickness < 4.5 * inch ? 1 : thickness >= 4.5 * inch && thickness < 6.5 * inch ? 2 : 0;
      if (!want) return false;
      const rho = (w.rho + p.rho) / 2;
      const [from, to] = [Math.min(w.s1, p.s1), Math.max(w.s0, p.s0)];
      let n = 0, yes = 0;
      for (let s = from + 0.25 * upf; s < to; s += 0.25 * upf) {
        n++;
        // wall within 2" of the center line, either side
        let hit = false;
        for (const o of [0, -2 * inch, 2 * inch]) {
          const x = w.ux * s + w.nx * (rho + o), y = w.uy * s + w.ny * (rho + o);
          const i = Math.round((x - am.ox) * am.S), j = Math.round((y - am.oy) * am.S);
          if (i >= 0 && j >= 0 && i < am.W && j < am.H && am.cls[j * am.W + i] === want) hit = true;
        }
        if (hit) yes++;
      }
      return n > 0 && yes >= 0.9 * n;
    };
    walls = merge(walls, (w, p) => {
      const gap = gapOf(w, p);
      if (gap <= inch) return true;
      if (SPLIT_SIZES && gap <= maxOpening && otherSizeAcross(w, p)) return false;
      if (gap <= maxOpening && (drawnAcross(w, p) || aiAcross(w, p))) return true;
      // A door: the wall closed at the opening (on at least one side), and both sides free ends —
      // a wall that runs into another wall there is a hallway's side, not a door's.
      const [a, b] = w.s1 <= p.s0 ? [w, p] : [p, w];
      // …but a door swing hung right in the gap — hinged at one end, shut at the other, its shut end on the wall's
      // line — is a door, whatever runs into the wall at its jambs (a hall's sides at an outside door: 2026-12-03,
      // Option 1). The user's rule: a door drawn in an opening is measured through.
      if (gap <= maxDoor && !(globalThis as { __noSwingGap?: boolean }).__noSwingGap) {
        const rhoW = (w.rho + p.rho) / 2;
        const lo = a.s1 - half - 4 * inch, hi = b.s0 + half + 4 * inch;
        // (On the wall's line, within the gap — the gap can run on to a hall wall's center, past the jamb.)
        const inGap = (q: Pt) => Math.abs(q[0] * w.nx + q[1] * w.ny - rhoW) <= half + inch && q[0] * w.ux + q[1] * w.uy >= lo && q[0] * w.ux + q[1] * w.uy <= hi;
        // (Shut along the wall, open square to it — a door hung in a straight wall; one hung on a slant is step 8's.)
        const sinTo = (e: Pt, d: { x: number; y: number }) => {
          const L = Math.hypot(e[0] - d.x, e[1] - d.y) || 1;
          return Math.abs(((e[0] - d.x) * w.uy - (e[1] - d.y) * w.ux) / L);
        };
        const swung = (opts.doors ?? []).some(
          (d) =>
            d.a && d.b && d.r >= 0.6 * gap && d.r <= gap + 4 * inch && inGap([d.x, d.y]) &&
            ([[d.a, d.b], [d.b, d.a]] as [Pt, Pt][]).some(([e, o]) => inGap(e) && Math.hypot(e[0] - d.x, e[1] - d.y) >= 0.9 * d.r && sinTo(e, d) < Math.sin(10 * DEG) && sinTo(o, d) > Math.sin(60 * DEG)),
        );
        if (swung) return true;
        // A pocket or sliding door: its panel (two lines close together, between the wall's faces, 1½–4½' long) in the
        // wall at the gap's end and sliding out into the gap — not across all of it (that's a window's glass).
        // (2026-12-03, Option 1: the kitchen's double pocket doors.)
        const inBand = [...parallelIn(buckets, w.ang, rhoW - half + 0.3 * inch, rhoW + half - 0.3 * inch)].filter((l) => l.s1 - l.s0 >= 1.5 * upf && l.s1 - l.s0 <= 4.5 * upf);
        const panelAt = (out: (l: Line) => boolean) =>
          inBand.some((l) => out(l) && inBand.some((m) => m !== l && out(m) && Math.abs(m.rho - l.rho) >= 0.3 * inch && Math.abs(m.rho - l.rho) <= 2.5 * inch && Math.abs(m.s0 - l.s0) <= 2 * inch && Math.abs(m.s1 - l.s1) <= 2 * inch));
        const fromA = (l: Line) => l.s0 <= a.s1 - 3 * inch && l.s1 >= a.s1 + 3 * inch && l.s1 <= b.s0 - 3 * inch;
        const fromB = (l: Line) => l.s1 >= b.s0 + 3 * inch && l.s0 <= b.s0 - 3 * inch && l.s0 >= a.s1 + 3 * inch;
        if (!(globalThis as { __noPocket?: boolean }).__noPocket && (panelAt(fromA) || panelAt(fromB))) return true;
      }
      // …unless another wall runs right alongside the whole gap (its center within about two walls'
      // thickness): that's the back of a niche or recess (a stone column's C), not a doorway. (A step
      // or stoop line outside a door isn't a wall, so doors stay doors.)
      const rho = (w.rho + p.rho) / 2;
      const backed = walls.some(
        (q) =>
          q !== w &&
          q !== p &&
          near(q.bucket, w.bucket) &&
          Math.abs(q.rho - rho) > sameWall &&
          Math.abs(q.rho - rho) <= 2 * thickness + 4 * inch &&
          Math.min(q.s1, b.s0) - Math.max(q.s0, a.s1) >= 0.8 * gap,
      );
      // …and neither side is a column or pier: a small closed box standing on its own (a short piece
      // tied into no wall, closed at both ends, with a matching short piece alongside) isn't the side of
      // a doorway.
      // (Its own sides don't tie it in — only a longer wall does.)
      const tied = (q: Piece, s: number) => {
        const [x, y] = at(q, s);
        return long.some((w) => w !== q && lengthOf(w) > 3.5 * upf && Math.abs(Math.sin(w.ang - q.ang)) > Math.sin(45 * DEG) && distToSeg(x, y, segOf(w)) <= half + 2 * inch);
      };
      const pier = (q: Piece) =>
        lengthOf(q) <= 3.5 * upf &&
        !tied(q, q.s0) &&
        !tied(q, q.s1) &&
        capped(q, q.s0) &&
        capped(q, q.s1) &&
        walls.some((r) => r !== q && near(r.bucket, q.bucket) && Math.abs(r.rho - q.rho) >= thickness * 1.5 && Math.abs(r.rho - q.rho) <= 3 * upf && lengthOf(r) <= 3.5 * upf && overlapOf(r, q) >= 0.6 * Math.max(lengthOf(q), lengthOf(r)));
      return gap <= maxDoor && !backed && !pier(a) && !pier(b) && (capped(a, a.s1) || capped(b, b.s0)) && !offWall(a, a.s1) && !offWall(b, b.s0);
    });

    // Bits still under a foot are cabinet edges, fixtures and the like — not walls you'd frame.
    walls = walls.filter((w) => lengthOf(w) >= upf);
    // Something drawn tight against a wall (a tub, a counter) pairs up with the wall's own face
    // line or one of its layers. Two walls can't share a face: the shorter one tight alongside a
    // longer wall goes.
    walls = walls.filter(
      (w) =>
        !walls.some(
          (v) => v !== w && lengthOf(v) > lengthOf(w) && near(v.bucket, w.bucket) && Math.abs(v.rho - w.rho) <= 1.6 * thickness + tol && overlapOf(v, w) >= lengthOf(w) / 2,
        ),
    );

    // 5. Exterior or interior: look across the wall every foot. Lines bunched at each face
    // (gaps under ~1") are that face's layers; an interior wall's two faces match, an exterior
    // wall carries more on its outside (siding, sheathing). Brick veneer alongside settles it.
    // One straight line can be exterior for a stretch and interior past a corner, so a wall
    // is split where it changes.
    /** brick: seen alongside here (not just more lines on one face) — sure evidence of an outside wall. */
    /** faces: this wall's two outer faces here (offsets from its center line); outer: which of them carries the extra layers (an outside wall read from its lines). */
    type Look = { kind: WallKind; layers: number; brick?: boolean; wrapped?: boolean; stone?: boolean; faces?: [number, number]; outer?: -1 | 1 };
    // Brick drawn right alongside, whatever its width (its band needn't match the wall's): slanted
    // hatch strokes just outside one face, within a foot or so of here. Brick is outside.
    // A row of them, all parallel and spaced along — a dimension tick or a door line here and there isn't.
    // (Not on a plan that hatches its walls: there the hatching of a wall nearby looks just like it, and
    // its brick is a band of its own — in `veneer`.)
    // On a plan that draws every wall (and its brick) as a bare hatched band: another hatched band right against
    // one face — sharing its line — is the brick. (Inside walls there stand alone.)
    const bandBeside = (w: Piece, s: number) => {
      if (!poche || !bareBands) return false;
      for (const side of [-1, 1]) {
        const face = w.rho + side * half;
        const [lo, hi] = side > 0 ? [face + 1 * inch, face + 9 * inch] : [face - 9 * inch, face - 1 * inch];
        let f: number | null = null;
        for (const l of parallelIn(buckets, w.ang, lo, hi)) if (l.s1 - l.s0 >= 6 * inch && l.s0 <= s + inch && l.s1 >= s - inch && (f === null || Math.abs(l.rho - face) < Math.abs(f - face))) f = l.rho;
        if (f === null) continue;
        const d = Math.abs(f - face);
        if (hatched({ ...w, rho: (face + f) / 2, s0: s - upf, s1: s + upf, open: 0 }, d / 2)) return true;
      }
      return false;
    };
    const brickBeside = (w: Piece, s: number) => {
      if (poche) return false;
      const [x, y] = at(w, s);
      const found: { ang: number; along: number; side: number }[] = [];
      for (const l of strokesNear(x, y, x, y)) {
        const slant = Math.abs(Math.sin(l.ang - w.ang));
        if (slant < Math.sin(20 * DEG) || slant > Math.sin(75 * DEG) || l.s1 - l.s0 > 14 * inch) continue;
        const along = ((l.x1 + l.x2) / 2) * w.ux + ((l.y1 + l.y2) / 2) * w.uy;
        if (Math.abs(along - s) > 0.75 * upf) continue;
        const o1 = l.x1 * w.nx + l.y1 * w.ny - w.rho;
        const o2 = l.x2 * w.nx + l.y2 * w.ny - w.rho;
        // Both ends out past the same face, the stroke within a brick's reach of it.
        if (Math.sign(o1) !== Math.sign(o2) || Math.min(Math.abs(o1), Math.abs(o2)) < half - 0.5 * inch || Math.max(Math.abs(o1), Math.abs(o2)) > half + 14 * inch) continue;
        found.push({ ang: l.ang, along, side: Math.sign(o1) });
      }
      return found.some((f) => {
        const row = found.filter((g) => g.side === f.side && Math.abs(Math.sin(g.ang - f.ang)) < Math.sin(3 * DEG));
        return new Set(row.map((g) => Math.round(g.along / inch))).size >= 4;
      });
    };
    // On a plan that stipples its walls, outside is where nothing's in the way: look out from each face, straight
    // and on a slant both ways (a porch the house wraps around is open on its far side). On a grid of 3" cells, a
    // wall (dotted cells) or a window (its glass: lines a window wide, from wall to wall — a porch's beam lines
    // run from the house to a post, a dimension's past the house) stops the look. Out 100' with nothing in the way: open air.
    let grid3: { wall: Uint8Array; cols: number; rows: number; x0: number; y0: number; cell: number } | null = null;
    const wallCells = () => {
      if (grid3) return grid3;
      const cell = 3 * inch;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 3 < segments.length; i += 4) {
        x0 = Math.min(x0, segments[i], segments[i + 2]);
        x1 = Math.max(x1, segments[i], segments[i + 2]);
        y0 = Math.min(y0, segments[i + 1], segments[i + 3]);
        y1 = Math.max(y1, segments[i + 1], segments[i + 3]);
      }
      const cols = Math.ceil((x1 - x0) / cell) + 1;
      const rows = Math.ceil((y1 - y0) / cell) + 1;
      const idx = (x: number, y: number) => Math.floor((y - y0) / cell) * cols + Math.floor((x - x0) / cell);
      // Dotted cells (3 dots or more, a dot drawn twice over once — a curve's ends are a stray one or two).
      const dotsIn = new Uint16Array(cols * rows);
      const seen = new Set<string>();
      for (const d of dotLines) {
        const k = `${Math.round(d.x1 * 10)},${Math.round(d.y1 * 10)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        dotsIn[idx(d.x1, d.y1)]++;
      }
      const wall = new Uint8Array(cols * rows);
      for (let i = 0; i < wall.length; i++) if (dotsIn[i] >= 3) wall[i] = 1;
      const dottedNear = (x: number, y: number) => {
        const r = Math.ceil((6 * inch) / cell);
        const [cx, cy] = [Math.floor((x - x0) / cell), Math.floor((y - y0) / cell)];
        for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) if (i >= 0 && j >= 0 && i < cols && j < rows && dotsIn[j * cols + i] >= 3) return true;
        return false;
      };
      for (const l of lines) {
        const len = l.s1 - l.s0;
        if (len < 1.5 * upf || len > 20 * upf || !dottedNear(l.x1, l.y1) || !dottedNear(l.x2, l.y2)) continue;
        const n = Math.ceil(len / (cell / 2));
        for (let k = 0; k <= n; k++) wall[idx(l.x1 + ((l.x2 - l.x1) * k) / n, l.y1 + ((l.y2 - l.y1) * k) / n)] = 1;
      }
      grid3 = { wall, cols, rows, x0, y0, cell };
      return grid3;
    };
    const SLANTS = [0, 30, -30, 60, -60, 75, -75].map((a) => a * DEG);
    /** Open air off one face of a wall here. */
    const airOff = (w: Piece, s: number, side: number) => {
      const g = wallCells();
      const o = w.rho + side * (half + 8 * inch);
      const [sx, sy] = [w.ux * s + w.nx * o, w.uy * s + w.ny * o];
      return SLANTS.some((a) => {
        // Out from the face (n·side), turned a.
        const [ox, oy] = [w.nx * side, w.ny * side];
        const [dx, dy] = [ox * Math.cos(a) - w.ux * Math.sin(a), oy * Math.cos(a) - w.uy * Math.sin(a)];
        for (let t = 0; t <= 100 * upf; t += g.cell / 2) {
          const [i, j] = [Math.floor((sx + dx * t - g.x0) / g.cell), Math.floor((sy + dy * t - g.y0) / g.cell)];
          if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) return true;
          if (g.wall[j * g.cols + i]) return false;
        }
        return true;
      });
    };
    const lookOut = (w: Piece, s: number): Look => ({ kind: airOff(w, s, -1) || airOff(w, s, 1) ? "exterior" : "interior", layers: 2 });
    const lookAcross = (w: Piece, s: number): Look | null => {
      if (stipple) return lookOut(w, s);
      const offs: number[] = [];
      for (const l of parallelIn(buckets, w.ang, w.rho - half - 8 * inch, w.rho + half + 8 * inch)) if (l.s0 <= s && l.s1 >= s) offs.push(l.rho - w.rho);
      offs.sort((a, b) => a - b);
      const clusters: [number, number][] = [];
      for (const o of offs) {
        const c = clusters[clusters.length - 1];
        if (c && o - c[1] <= 1.1 * inch) c[1] = o;
        else clusters.push([o, o]);
      }
      const li = clusters.findLastIndex((c) => c[1] < 0);
      const ri = clusters.findIndex((c) => c[0] > 0);
      const left = clusters[li];
      const right = clusters[ri];
      // No wall here (a door, a window, a corner): no say.
      if (!left || !right || right[0] - left[1] < thickness - tol) return null;
      const count = ([lo, hi]: [number, number]) => offs.filter((o) => o >= lo && o <= hi).length;
      const layers = Math.min(count(left), count(right));
      // Stone (or another veneer) drawn as an outline 1½–2½" off BOTH faces (a stone-wrapped porch wall):
      // outside. Off one face only it could be a counter or cabinet edge drawn alongside — no say.
      const outline = (c: [number, number] | undefined, face: number) => !!c && Math.abs(face - (c[0] + c[1]) / 2) >= 1.5 * inch && Math.abs(face - (c[0] + c[1]) / 2) < VENEER_MAX * inch;
      const outsideLeft = outline(clusters[li - 1], left[0]) && clusters[li - 1]![1] < left[0];
      const outsideRight = outline(clusters[ri + 1], right[1]) && clusters[ri + 1]![0] > right[1];
      const wrapped = outsideLeft && outsideRight;
      const stone = outsideLeft || outsideRight;
      // …or off one face that also carries more layers than the other (sheathing under the stone, drywall
      // alone inside): outside, even when the extra layer is too thin for the faces to differ by much.
      // Outside past the stone is open; a tub or counter drawn tight to an inside wall looks the same
      // up close, but the rest of it (its far edge, 9" to 3 ft on, boxed back to the wall) is right there. (Nearer is a stoop's edge
      // or the stone's own outer edge — outside things.)
      const layered = (c: [number, number]) => c[1] - c[0] >= 0.3 * inch;
      const openPast = (from: number, dir: number) => {
        const [lo, hi] = dir > 0 ? [from + 0.75 * upf, from + 3 * upf] : [from - 3 * upf, from - 0.75 * upf];
        // …boxed back to the wall at a corner (its side comes back to this face). A dimension line out
        // there runs free.
        const off = (x: number, y: number) => x * w.nx + y * w.ny - w.rho;
        // (On a plan that hatches its walls, at both ends: a door drawn standing open against the wall
        // meets it only at the hinge.)
        const boxed = (l: Line) =>
          [
            [l.x1, l.y1],
            [l.x2, l.y2],
          ][poche ? "every" : "some"](([x, y]) =>
            strokesNear(x, y, x, y).some((m) => {
              if (Math.abs(Math.sin(m.ang - w.ang)) < Math.sin(75 * DEG) || distToSeg(x, y, m) > 1.5 * inch) return false;
              // (On a plan that hatches its walls, back to an outline drawn just off the face too — a hearth's.)
              const off2 = poche ? 0.75 * upf : 2 * inch;
              const reaches = (o: number) => o >= left[0] - off2 && o <= right[1] + off2;
              return reaches(off(m.x1, m.y1)) || reaches(off(m.x2, m.y2));
            }),
          );
        for (const l of parallelIn(buckets, w.ang, w.rho + lo, w.rho + hi)) if (l.s1 - l.s0 >= upf && l.s0 <= s && l.s1 >= s && boxed(l)) return false;
        return true;
      };
      const stoneOut =
        (outsideLeft && layered(left) && !layered(right) && openPast(clusters[li - 1]![0], -1)) ||
        (outsideRight && layered(right) && !layered(left) && openPast(clusters[ri + 1]![1], 1));
      if (wrapped || stoneOut || veneer.some((v) => near(v.bucket, w.bucket) && Math.abs(v.rho - w.rho) <= half + 8 * inch + thickness && v.s0 <= s && v.s1 >= s) || brickBeside(w, s) || bandBeside(w, s))
        return { kind: "exterior", layers, brick: true, wrapped, stone, faces: [left[0], right[1]] };
      // More layers on one face (siding, sheathing) is the outside — when it's open past them (past the
      // stone, if any). A tub or vanity drawn tight to an inside wall adds lines too, but its far edge is right there.
      const extra = left[1] - left[0] - (right[1] - right[0]);
      // On a plan that hatches its walls, the faces are drawn layer by layer: one more line on a face
      // (sheathing outside, drywall alone inside) is the outside, even a thin one.
      const distinct = ([lo, hi]: [number, number]) => new Set(offs.filter((o) => o >= lo && o <= hi).map((o) => Math.round(o / (0.1 * inch)))).size;
      const moreLines = poche && distinct(left) !== distinct(right) && Math.abs(extra) >= 0.25 * inch && Math.sign(distinct(left) - distinct(right)) === Math.sign(extra);
      const faces: [number, number] = [left[0], right[1]];
      if (Math.abs(extra) < 0.75 * inch && !moreLines) return { kind: "interior", layers, stone, faces };
      const open = extra > 0 ? openPast(outsideLeft ? clusters[li - 1]![0] : left[0], -1) : openPast(outsideRight ? clusters[ri + 1]![1] : right[1], 1);
      return open ? { kind: "exterior", layers, stone, faces, outer: extra > 0 ? -1 : 1 } : { kind: "interior", layers, stone, faces };
    };
    // A window drawn in the wall: its glass, a line down the wall's middle (off both faces), 18" to 8' long, the wall
    // closed across at both its ends (the jambs). Windows are only in outside walls — the user, 2026-11-26: a porch's
    // back wall, drawn plain both sides, is outside when there's a window in it (Jordan Williams).
    // (Not a stair's side: its treads run off the wall's face, one after another — a rail or stringer down the middle.)
    const treads = (w: Piece, g: Line) => {
      const [ax, ay] = at(w, g.s0);
      const [bx, by] = at(w, g.s1);
      const at2: number[] = [];
      for (const m of strokesNear(ax - 4 * upf, ay - 4 * upf, bx + 4 * upf, by + 4 * upf)) {
        if (Math.abs(Math.sin(m.ang - w.ang)) < Math.sin(80 * DEG) || m.s1 - m.s0 < 2 * upf) continue;
        const along = ((m.x1 + m.x2) / 2) * w.ux + ((m.y1 + m.y2) / 2) * w.uy;
        if (along < g.s0 || along > g.s1) continue;
        const o = [m.x1 * w.nx + m.y1 * w.ny - w.rho, m.x2 * w.nx + m.y2 * w.ny - w.rho];
        if (o.some((v) => Math.abs(Math.abs(v) - half) <= 1.5 * inch)) at2.push(along);
      }
      // (A tread's width apart, 8–14", four in a row — a pair of doors standing open isn't.)
      at2.sort((p, q) => p - q);
      let run = 1;
      for (let k = 1; k < at2.length; k++) {
        const d = at2[k] - at2[k - 1];
        if (d < 2 * inch) continue;
        run = d >= 8 * inch && d <= 14 * inch ? run + 1 : 1;
        if (run >= 4) return true;
      }
      return false;
    };
    const glassAt = (w: Piece, s: number) =>
      parallelIn(buckets, w.ang, w.rho - half + 0.75 * inch, w.rho + half - 0.75 * inch).some(
        (l) => l.s0 <= s && l.s1 >= s && l.s1 - l.s0 >= 1.5 * upf && l.s1 - l.s0 <= 8 * upf && capped(w, l.s0) && capped(w, l.s1) && !treads(w, l),
      );
    const sections: Piece[] = [];
    const looked = walls.map((w) => {
      const n = Math.max(1, Math.min(400, Math.round(lengthOf(w) / upf)));
      const step = lengthOf(w) / n;
      // (On a plan that hatches its walls, across a window or door it joined over: no say — a window's own lines read
      // like a thin inside wall, and by a corner nothing past it outvotes them.)
      const inGap = (s: number) => poche && (w.spans ?? []).some(([a, b]) => s > a && s < b);
      return { n, step, looks: Array.from({ length: n }, (_, k) => (inGap(w.s0 + step * (k + 0.5)) ? null : lookAcross(w, w.s0 + step * (k + 0.5)))) };
    });
    // A wall drawn plain both sides (a porch's or patio's back wall — the siding or brick drawn only
    // where it's open to the yard) with outside the house along one face and the house along the other:
    // outside. (Outside along both is something standing in the yard or on the porch — a beam, a planter.)
    const map = opts.outside;
    // (A sheet with decks found: the rules below marked for one apply only there.)
    const decked = !!map && deckRaw.has(map);
    const yardLooks = looked.map((l) => new Uint8Array(l.n));
    const deckEdge = looked.map((l) => new Uint8Array(l.n));
    // Feet read outside only because the yard or a porch runs along one face (set below): at the very end of an
    // inside wall, that's a porch's short wall carrying on from it — its own outside stretch, not smoothed away.
    const porchLooks = looked.map((l) => new Uint8Array(l.n));
    // End feet read outside by their own lines with the porch or yard out past a dimension line (see below): only for
    // splitting off a porch's stub and keeping a short one — not the wall's yard share (that brings whole walls in).
    const stubLooks = looked.map((l) => new Uint8Array(l.n));
    // A short wall with the house along both faces — no yard within 2' either side, anywhere along it (2026-12-03,
    // Option 1: a closet's 2' side wall beside a cabinet, the cabinet's double line read as siding).
    const houseBoth = looked.map(() => false);
    if (map) {
      // Where the map's wrong — it got into the house through a wall it couldn't read, or a garage door
      // it couldn't close — it shows the yard along the inside face of a wall sided outside, or along both
      // faces of a wall. It's not trusted for 30' around there (along the ground it calls outside).
      const cellAt = (w: Piece, s: number, o: number) => {
        const [x, y] = [w.ux * s + w.nx * (w.rho + o), w.uy * s + w.ny * (w.rho + o)];
        const i = Math.floor((x - map.x0) / map.cell);
        const j = Math.floor((y - map.y0) / map.cell);
        return i >= 0 && j >= 0 && i < map.W && j < map.H && map.out[j * map.W + i] ? j * map.W + i : -1;
      };
      // (A wall crossed between the face and the yard: the yard isn't this wall's.)
      // (On a deck sheet, a line pair joined to nothing at either end — a dimension string drawn double — isn't a wall
      // in the way.)
      const loose = walls.map((v, vi) => decked && [at(v, v.s0), at(v, v.s1)].every((e) => !walls.some((u, ui) => ui !== vi && lengthOf(u) >= 3 * upf && distToSeg(e[0], e[1], segOf(u)) <= half + 3 * inch)));
      const wallBetween = (ax: number, ay: number, bx: number, by: number, self: Piece) =>
        walls.some((v, vi) => {
          if (v === self || loose[vi]) return false;
          const g = segOf(v);
          const d1 = (g.x2 - g.x1) * (ay - g.y1) - (g.y2 - g.y1) * (ax - g.x1), d2 = (g.x2 - g.x1) * (by - g.y1) - (g.y2 - g.y1) * (bx - g.x1);
          const d3 = (bx - ax) * (g.y1 - ay) - (by - ay) * (g.x1 - ax), d4 = (bx - ax) * (g.y2 - ay) - (by - ay) * (g.x2 - ax);
          return d1 * d2 < 0 && d3 * d4 < 0;
        });
      const yardCells = (w: Piece, s: number, face: number, side: number) => {
        const near = [6, 12, 18].map((d) => cellAt(w, s, face + side * d * inch)).filter((k) => k >= 0);
        if (near.length >= 2 || !decked) return near;
        // Out to 6': a dimension line drawn along the house (its strip read closed in), a deck's edge — the yard past
        // it is this wall's; another wall between isn't. 1172 N Redfish, 2026-12-08.
        for (let d = 21; d <= 72; d += 3) {
          const k = cellAt(w, s, face + side * d * inch);
          if (k < 0) continue;
          const k2 = cellAt(w, s, face + side * (d + 3) * inch);
          if (k2 < 0) return near;
          const b: Pt = [w.ux * s + w.nx * (w.rho + face + side * d * inch), w.uy * s + w.ny * (w.rho + face + side * d * inch)];
          const from: Pt = [w.ux * s + w.nx * (w.rho + face), w.uy * s + w.ny * (w.rho + face)];
          return wallBetween(from[0], from[1], b[0], b[1], w) ? near : [k, k2];
        }
        return near;
      };
      // …and for a porch, on out to 4' (the map rounds off a porch's inside corner) — but only as far as
      // the first line in the way: past a closet's back wall is the house's outside wall, then the yard.
      const farYard = (w: Piece, s: number, face: number, side: number) => {
        if (cellAt(w, s, face + side * 36.5 * inch) < 0 && cellAt(w, s, face + side * 47.5 * inch) < 0) return [];
        const g = inkOf(segments, upf);
        const out: number[] = [];
        for (let d = 3.5; d <= 48; d += 1) {
          const o = w.rho + face + side * d * inch;
          const [x, y] = [w.ux * s + w.nx * o, w.uy * s + w.ny * o];
          const [i, j] = [Math.floor((x - g.x0) / g.cell), Math.floor((y - g.y0) / g.cell)];
          if (i >= 0 && j >= 0 && i < g.W && j < g.H && g.ink[j * g.W + i]) break;
          if (d === 24.5 || d === 36.5 || d === 47.5) {
            const k = cellAt(w, s, face + side * d * inch);
            if (k >= 0) out.push(k);
          }
        }
        return out;
      };
      if (!(globalThis as { __noHouseBoth?: boolean }).__noHouseBoth)
        walls.forEach((w, wi) => {
          const { n, step, looks } = looked[wi];
          if (n > 3 || !looks.some((l) => l?.faces)) return;
          houseBoth[wi] = looks.every((l, k) => {
            if (!l?.faces) return true;
            if (l.brick || l.stone || l.wrapped) return false;
            const s = w.s0 + step * (k + 0.5);
            return [6, 12, 18, 24].every((d) => cellAt(w, s, l.faces![0] - d * inch) < 0 && cellAt(w, s, l.faces![1] + d * inch) < 0);
          });
        });
      const wrong: number[] = [];
      const raw = (deckRaw.get(map) as typeof map | undefined) ?? map;
      const rawCells = (w: Piece, s: number, face: number, side: number) => [6, 12, 18].map((d) => {
        const [x, y] = [w.ux * s + w.nx * (w.rho + face + side * d * inch), w.uy * s + w.ny * (w.rho + face + side * d * inch)];
        const i = Math.floor((x - raw.x0) / raw.cell), j = Math.floor((y - raw.y0) / raw.cell);
        return i >= 0 && j >= 0 && i < raw.W && j < raw.H && raw.out[j * raw.W + i] ? j * raw.W + i : -1;
      }).filter((k) => k >= 0);
      // Per piece: looks across it, with the yard (the map as read, before decks) along both faces, along one.
      const looksOf = walls.map(() => 0), bothOf = walls.map(() => 0), oneOf = walls.map(() => 0), wrongOf: number[][] = [];
      const porch: { look: Look[]; k: number; cells: number[]; wi: number }[] = [];
      const oneSide: { wi: number; k: number; cells: number[] }[] = [];
      walls.forEach((w, wi) => {
        const { step, looks } = looked[wi];
        looks.forEach((l, k) => {
          if (!l?.faces) return;
          const s = w.s0 + step * (k + 0.5);
          let left = yardCells(w, s, l.faces[0], -1);
          let right = yardCells(w, s, l.faces[1], 1);
          // (…and the house 2'–3' in from the other face: a dimension line's pair out past the house has the yard there too.)
          const houseIn = (face: number, side: number) => !decked || [24, 36].every((d) => cellAt(w, s, face + side * d * inch) < 0);
          if (left.length >= 2 && !right.length && houseIn(l.faces[1], 1)) oneSide.push({ wi, k, cells: left });
          else if (right.length >= 2 && !left.length && houseIn(l.faces[0], -1)) oneSide.push({ wi, k, cells: right });
          // (The map is doubted by the yard it read itself, not a deck's floor added after.)
          const rl = raw === map ? left : rawCells(w, s, l.faces[0], -1), rr = raw === map ? right : rawCells(w, s, l.faces[1], 1);
          looksOf[wi]++;
          if ((rl.length >= 2) !== (rr.length >= 2)) oneOf[wi]++;
          // (The yard along both faces only with the decks counted: a deck's edge or rail, not the house.)
          if (raw !== map && left.length >= 2 && right.length >= 2 && !(rl.length >= 2 && rr.length >= 2)) deckEdge[wi][k] = 1;
          if (rl.length >= 2 && rr.length >= 2) { bothOf[wi]++; (wrongOf[wi] ??= []).push(...rl, ...rr); }
          // (Not the yard along only the face read as inside: that's the look misread — a garage door's lines beside
          // its beam taken for siding facing in — not the map. Doubting the map for 30' around there threw out the
          // yard along the outside wall next to it, and the whole house came back inside walls. Tatanka, 2026-12-05;
          // all logged clicks: 2,898 more feet on the right takeoff, 971 fewer on the wrong one. A map that got into the
          // house shows the yard along both faces, above.)
          else if (l.kind === "exterior" && l.outer) {
            // (Outside wall read outside: nothing to add.)
          } else if (l.kind === "interior") {
            const yard = (near: number[], face: number, side: number) => [...near, ...farYard(w, s, face, side)];
            if (!right.length && (left.length >= 2 || (left = yard(left, l.faces[0], -1)).length >= 2)) porch.push({ look: looks as Look[], k, cells: left, wi });
            else if (!left.length && (right.length >= 2 || (right = yard(right, l.faces[1], 1)).length >= 2)) porch.push({ look: looks as Look[], k, cells: right, wi });
          }
        });
      });
      // Which pieces with the yard along both faces say the map got into the house: not one standing out in the yard
      // (a rail, a dimension's pair, a post — the yard along both faces most of its length), nor a line running right
      // through the house and out the other side (a raised house's beam line drawn across the plan; walls meet walls,
      // they don't cross them). 1172 N Redfish, 2026-12-08: such lines doubted the map over the whole house.
      const crossesThrough = (wi: number) => {
        const w = walls[wi];
        return walls.some((v, vi) => {
          if (vi === wi || Math.abs(w.ux * v.uy - w.uy * v.ux) < Math.sin(60 * DEG) || lengthOf(v) < 4 * upf) return false;
          // Where w's line meets v's: both run on at least 2' each side of it.
          const pa = at(w, w.s0);
          const t = (v.rho - (pa[0] * v.nx + pa[1] * v.ny)) / (w.ux * v.nx + w.uy * v.ny);
          const sw = w.s0 + t, x: Pt = [pa[0] + w.ux * t, pa[1] + w.uy * t];
          const sv = x[0] * v.ux + x[1] * v.uy;
          return sw - w.s0 >= 2 * upf && w.s1 - sw >= 2 * upf && sv - v.s0 >= 2 * upf && v.s1 - sv >= 2 * upf;
        });
      };
      walls.forEach((w, wi) => {
        if (!bothOf[wi]) return;
        // (Joined to another wall 3' or longer at an end: part of the house's walls, not standing on its own.)
        const ends = [at(w, w.s0), at(w, w.s1)];
        const joined = walls.some((v, vi) => vi !== wi && lengthOf(v) >= 3 * upf && ends.some((e) => distToSeg(e[0], e[1], segOf(v)) <= half + 3 * inch));
        const alone = bothOf[wi] >= 0.6 * looksOf[wi] && !joined;
        // (The yard along one face nearly all its length, along both only here and there: the house's outside, or a
        // dimension line's, read a foot or two wrong — not a room the map got into.)
        const mostlyOne = bothOf[wi] < 0.4 * (bothOf[wi] + oneOf[wi]);
        // (Under 3': a post, a symbol's box — standing out on a deck or in the yard.)
        if (!decked) { if (!(opts.picture && lengthOf(w) < 3 * upf)) wrong.push(...wrongOf[wi]); return; }
        if (lengthOf(w) < 3 * upf || alone || mostlyOne || crossesThrough(wi)) return;
        wrong.push(...wrongOf[wi]);
      });
      if (porch.length || oneSide.length) {
        // (On a coarser grid, 4 cells a side: quick.)
        const g = coarseOf(map);
        const coarse = (k: number) => Math.floor(Math.floor(k / map.W) / 4) * g.W + Math.floor((k % map.W) / 4);
        const doubt = new Uint8Array(g.W * g.H);
        let ring = wrong.map(coarse).filter((k) => !doubt[k] && (doubt[k] = 1));
        for (let d = 0; d < (30 * upf) / (4 * map.cell) && ring.length; d++) {
          const next: number[] = [];
          for (const k of ring) {
            const i = k % g.W;
            for (const m of [i > 0 ? k - 1 : -1, i < g.W - 1 ? k + 1 : -1, k - g.W, k + g.W])
              if (m >= 0 && m < doubt.length && !doubt[m] && g.out[m]) {
                doubt[m] = 1;
                next.push(m);
              }
          }
          ring = next;
        }
        for (const p of porch)
          if (p.cells.every((c) => !doubt[coarse(c)])) {
            p.look[p.k] = { ...p.look[p.k]!, kind: "exterior" };
            porchLooks[p.wi][p.k] = 1;
          }
        for (const o of oneSide) if (o.cells.every((c) => !doubt[coarse(c)])) yardLooks[o.wi][o.k] = 1;
      }
      // A short outside wall at the very end of a line — a porch's stub where the house steps back — read outside
      // by its own lines: the map rounds off the porch's inside corner there, so look farther, out to 4', past a
      // dimension line or two but never through another wall. The porch on one side only: the yard along it.
      const crosses = (ax: number, ay: number, bx: number, by: number, self: Piece) =>
        walls.some((v) => {
          if (v === self) return false;
          const g = segOf(v);
          const d1 = (g.x2 - g.x1) * (ay - g.y1) - (g.y2 - g.y1) * (ax - g.x1), d2 = (g.x2 - g.x1) * (by - g.y1) - (g.y2 - g.y1) * (bx - g.x1);
          const d3 = (bx - ax) * (g.y1 - ay) - (by - ay) * (g.x1 - ax), d4 = (bx - ax) * (g.y2 - ay) - (by - ay) * (g.x2 - ax);
          return d1 * d2 < 0 && d3 * d4 < 0;
        });
      const lookOut = (w: Piece, s: number, face: number, side: number) => {
        const a = [w.ux * s + w.nx * (w.rho + face), w.uy * s + w.ny * (w.rho + face)];
        for (let d = 3; d <= 48; d += 1.5) {
          if (cellAt(w, s, face + side * d * inch) < 0) continue;
          const o = w.rho + face + side * d * inch;
          return !crosses(a[0], a[1], w.ux * s + w.nx * o, w.uy * s + w.ny * o, w);
        }
        return false;
      };
      walls.forEach((w, wi) => {
        const { n, step, looks } = looked[wi];
        for (const k of new Set(n <= 3 ? [...Array(n).keys()] : [0, 1, 2, n - 3, n - 2, n - 1])) {
          const l = looks[k];
          if (!l?.faces || l.kind !== "exterior" || yardLooks[wi][k] || porchLooks[wi][k]) continue;
          const s = w.s0 + step * (k + 0.5);
          if (lookOut(w, s, l.faces[0], -1) !== lookOut(w, s, l.faces[1], 1)) stubLooks[wi][k] = 1;
        }
      });
    }
    walls.forEach((w, wi) => {
      const { n, step, looks } = looked[wi];
      const seen = looks.flatMap((l) => (l ? [l.layers] : []));
      // All opening (two door stubs and the doors between): nothing to look across, but a wall.
      const drawnWith = seen.length ? median(seen) : w.openings?.length ? Infinity : 0;
      let says = looks.map((l) => l?.kind ?? null);
      const glass = looks.map((_, k) => glassAt(w, w.s0 + step * (k + 0.5)));
      says = says.map((k, i) => (glass[i] ? "exterior" : k));
      says = says.map((k, i) => (deckEdge[wi][i] && !glass[i] ? "interior" : k));
      if (houseBoth[wi] && !glass.some(Boolean)) says = says.map((k) => (k ? "interior" : k));
      // A short wall (a bump-out's side) with brick along it is outside — too short to out-vote one look the other way.
      if (poche && n <= 3 && looks.some((l) => l?.brick)) says = says.map(() => "exterior");
      // A wall of windows in a brick house: brick at both ends (the corners) and, between, only the
      // windows — their glass is two lines like a thin inside wall, read a foot here and there between
      // feet with no say. An inside wall reads inside foot after foot. All outside.
      const brickNear = (from: number, to: number) => looks.slice(from, to).some((l) => l?.brick);
      let insideRun = 0;
      for (let k = 0, run = 0; k < n; k++) insideRun = Math.max(insideRun, (run = looks[k]?.kind === "interior" ? run + 1 : 0));
      if (n >= 4 && brickNear(0, 2) && brickNear(n - 2, n) && insideRun < 3 && looks.slice(2, n - 2).every((l) => !l || l.kind === "interior" || l.brick)) says = says.map(() => "exterior");
      // Smooth: each foot goes with most of the 5 around it.
      says = says.map((_, k) => {
        let ext = 0;
        let int = 0;
        for (let m = Math.max(0, k - 2); m <= Math.min(n - 1, k + 2); m++) {
          if (says[m] === "exterior") ext++;
          else if (says[m] === "interior") int++;
        }
        return ext > int ? "exterior" : int > ext ? "interior" : says[k];
      });
      // (A window's feet stay outside.)
      says = says.map((k, i) => (glass[i] ? "exterior" : k));
      // Feet with no say go with the nearest that has one.
      const said = says.map((k, i) => (k ? i : -1)).filter((i) => i >= 0);
      const kindAt = (k: number): WallKind => {
        if (!said.length) return "interior";
        let bestI = said[0];
        // A tie goes outside: feet with no say are mostly windows, and windows are in outside walls.
        for (const i of said) if (Math.abs(i - k) < Math.abs(bestI - k) || (Math.abs(i - k) === Math.abs(bestI - k) && says[i] === "exterior")) bestI = i;
        return says[bestI]!;
      };
      // Stretches of one kind; a stretch under 2 ft goes with the one before it.
      const runs: { from: number; to: number; kind: WallKind }[] = [];
      for (let k = 0; k < n; k++) {
        const kd = kindAt(k);
        const last = runs[runs.length - 1];
        if (last && last.kind === kd) last.to = k + 1;
        else runs.push({ from: k, to: k + 1, kind: kd });
      }
      // (An end stretch read that way just one foot — the rest no say — beside brick is the corner's foot too: the wall crossing there.)
      const brickIn = (r: (typeof runs)[number]) => looks.slice(r.from, r.to).some((l) => l?.brick);
      const readAs = (r: (typeof runs)[number]) => looks.slice(r.from, r.to).filter((l) => l?.kind === r.kind).length;
      for (let r = runs.length - 1; r > 0; r--)
        if ((runs[r].to - runs[r].from < 2 || (r === runs.length - 1 && readAs(runs[r]) < 2 && brickIn(runs[r - 1]))) && runs.length > 1) {
          runs[r - 1].to = runs[r].to;
          runs.splice(r, 1);
        }
      // …and a short first one goes with the one after it (a corner's foot at the start isn't a stretch
      // of its own — left alone, it makes the next stretch look like a window between two of its kind).
      if (runs.length > 1 && (runs[0].to - runs[0].from < 2 || (readAs(runs[0]) < 2 && brickIn(runs[1])))) {
        runs[1].from = runs[0].from;
        runs.shift();
      }
      // An inside-looking stretch between two outside ones is a window or an opening in an outside
      // wall (no brick or siding across a window). An outside-looking one between two inside ones
      // is a stray only when it's shorter than both and no brick was seen along it — otherwise the
      // wall changes there: a bump-out's outside wall running on as the inside wall between two rooms.
      const span = (r: (typeof runs)[number]) => r.to - r.from;
      const joinAlike = () => {
        for (let r = runs.length - 1; r > 0; r--)
          if (runs[r].kind === runs[r - 1].kind) {
            runs[r - 1].to = runs[r].to;
            runs.splice(r, 1);
          }
      };
      // Strays first (so they can't make the stretch beside them look like a window)…
      for (let r = 1; r < runs.length - 1; r++)
        if (runs[r].kind === "exterior" && runs[r - 1].kind === "interior" && runs[r + 1].kind === "interior" && !brickIn(runs[r]) && span(runs[r]) < span(runs[r - 1]) && span(runs[r]) < span(runs[r + 1]))
          runs[r].kind = "interior";
      joinAlike();
      // …then windows.
      // (On a plan that hatches its walls, a stretch read as inside foot after foot is an inside wall —
      // unless brick runs on both sides of it: then it's a window in a brick wall.)
      const readInside = (r: (typeof runs)[number]) => looks.slice(r.from, r.to).filter((l) => l?.kind === "interior").length;
      // (Not when walls meet the line at both ends of the inside stretch — a bump-out's sides: then it's the inside
      // wall between the bump-out and the room behind it, not a window.)
      const meets = (sv: number) => {
        const [x, y] = at(w, sv);
        // (Within 2': the stretch's ends are read a foot at a time, and feet with no say go to the nearer.)
        return walls.some((v) => v !== w && Math.abs(w.ux * v.uy - w.uy * v.ux) > Math.sin(60 * DEG) && distToSeg(x, y, segOf(v)) <= half + 2 * upf);
      };
      const boxedIn = (r: (typeof runs)[number]) => meets(w.s0 + step * r.from) && meets(w.s0 + step * r.to);
      for (let r = 1; r < runs.length - 1; r++)
        if (
          runs[r].kind === "interior" &&
          runs[r - 1].kind === "exterior" &&
          runs[r + 1].kind === "exterior" &&
          span(runs[r]) <= 10 &&
          // (Walls meeting it at both ends — a bump-out's sides — unless it's between two windows: a shower or closet
          // against the outside wall between them. 2026-11-26, Jordan Williams master bath.)
          (!boxedIn(runs[r]) || (glass.slice(runs[r - 1].from, runs[r - 1].to).some(Boolean) && glass.slice(runs[r + 1].from, runs[r + 1].to).some(Boolean))) &&
          !(poche && readInside(runs[r]) >= 3 && !(brickIn(runs[r - 1]) && brickIn(runs[r + 1])))
        )
          runs[r].kind = "exterior";
      for (let r = runs.length - 1; r > 0; r--)
        if (runs[r].kind === runs[r - 1].kind) {
          runs[r - 1].to = runs[r].to;
          runs.splice(r, 1);
        }
      // A porch's short outside wall carrying on in line from an inside wall (the house steps back for the porch):
      // the end feet, up to 3, with the porch along one face — their own outside stretch. (The inside wall stops
      // at the outside wall there, cut at it below.)
      if (n >= 4) {
        let t = 0;
        const porchy = (k: number) => !!porchLooks[wi][k] || !!stubLooks[wi][k] || (!!yardLooks[wi][k] && looks[k]?.kind === "exterior");
        while (t < 3 && porchy(n - 1 - t)) t++;
        const last = runs[runs.length - 1];
        if (t && last.kind === "interior" && last.to - last.from > t) {
          last.to = n - t;
          runs.push({ from: n - t, to: n, kind: "exterior" });
        }
        let h = 0;
        while (h < 3 && porchy(h)) h++;
        const first = runs[0];
        if (h && first.kind === "interior" && first.to - first.from > h) {
          first.from = h;
          runs.unshift({ from: 0, to: h, kind: "exterior" });
        }
      }
      // Split where the kind changes — at the wall that crosses there, if there's one close by.
      let from = w.s0;
      runs.forEach((r, k) => {
        let to = k === runs.length - 1 ? w.s1 : w.s0 + step * r.to;
        if (k < runs.length - 1) {
          let snap = Infinity;
          for (const v of walls) {
            if (v === w) continue;
            const cross = w.ux * v.uy - w.uy * v.ux;
            if (Math.abs(cross) < Math.sin(45 * DEG)) continue;
            const pa = at(w, w.s0);
            const t = (v.rho - (pa[0] * v.nx + pa[1] * v.ny)) / (w.ux * v.nx + w.uy * v.ny);
            const x = at(w, w.s0 + t);
            if (distToSeg(x[0], x[1], segOf(v)) > join) continue;
            const sx = w.s0 + t;
            if (Math.abs(sx - to) <= 2 * upf && Math.abs(sx - to) < Math.abs(snap - to)) snap = sx;
          }
          if (snap < Infinity) to = snap;
        }
        if (to - from > 0) {
          sections.push({ ...w, s0: from, s1: to });
          kinds.push(r.kind);
          layers.push(drawnWith);
          const said = looks.slice(r.from, r.to).filter((l): l is Look => !!l);
          wrappedWall.push(said.length > 0 && said.filter((l) => l.wrapped).length * 2 >= said.length);
          stoneWall.push(said.length > 0 && said.filter((l) => l.stone).length * 2 >= said.length);
          // (A stretch under 2' — a porch's stub — counts its looks out past a dimension line too.)
          const short = to - from < 2 * upf;
          yard.push(r.to > r.from ? Array.from({ length: r.to - r.from }, (_, k) => yardLooks[wi][r.from + k] || (short && stubLooks[wi][r.from + k]) ? 1 : 0).reduce((n: number, v) => n + v, 0) / (r.to - r.from) : 0);
        }
        from = to;
      });
    });
    walls = sections;
    // A step in the house's outline: an outside wall ends, a short wall (3' at most) steps over, and the next outside
    // wall starts off the other way — a Z. That short wall is outside, too, even drawn as an inside wall's tail (where
    // the house steps back for a porch: 2026-12-03, Option 1's front porch corners).
    if (!(globalThis as { __noZStep?: boolean }).__noZStep) {
      const endsOf = (v: Piece) => [at(v, v.s0), at(v, v.s1)];
      const square = (v: Piece, w: Piece) => Math.abs(Math.sin(v.ang - w.ang)) > Math.sin(60 * DEG);
      for (let i = 0; i < walls.length; i++) {
        if (kinds[i] !== "interior") continue;
        const w = walls[i];
        for (const end of [w.s1, w.s0]) {
          const dir = end === w.s1 ? -1 : 1;
          const E = at(w, end);
          // The outside wall ending right at this end: which way it runs off (across this wall).
          let side2 = 0;
          let len2 = 0;
          for (let j = 0; j < walls.length && !side2; j++) {
            const v = walls[j];
            if (kinds[j] !== "exterior" || !square(v, w)) continue;
            const [p, q] = endsOf(v);
            for (const [e, o] of [[p, q], [q, p]])
              if (Math.hypot(e[0] - E[0], e[1] - E[1]) <= join) {
                side2 = Math.sign((o[0] - e[0]) * w.nx + (o[1] - e[1]) * w.ny);
                len2 = lengthOf(v);
              }
          }
          if (!side2) continue;
          // Within 3' back along this wall, another outside wall ending on it, running off the other way.
          let cut = NaN;
          for (let k = 0; k < walls.length && isNaN(cut); k++) {
            const v = walls[k];
            // (Both of them real lengths of outside wall, 6' or more: the house's outline, not a stray piece read outside.)
            if (kinds[k] !== "exterior" || lengthOf(v) < 6 * upf || len2 < 6 * upf || !square(v, w)) continue;
            const [p, q] = endsOf(v);
            for (const [e, o] of [[p, q], [q, p]]) {
              const t = (e[0] * w.ux + e[1] * w.uy - end) * dir;
              if (Math.abs(e[0] * w.nx + e[1] * w.ny - w.rho) > join || t < 0.5 * upf || t > 3 * upf) continue;
              if (Math.sign((o[0] - e[0]) * w.nx + (o[1] - e[1]) * w.ny) === -side2) cut = end + dir * t;
            }
          }
          if (isNaN(cut)) continue;
          // (The whole wall, or its tail split off.)
          if (Math.abs(cut - (dir > 0 ? w.s1 : w.s0)) <= join) {
            kinds[i] = "exterior";
            yard[i] = 1;
          } else {
            const tail: Piece = { ...w, s0: Math.min(end, cut), s1: Math.max(end, cut) };
            if (dir > 0) w.s0 = cut;
            else w.s1 = cut;
            walls.push(tail);
            kinds.push("exterior");
            layers.push(layers[i]);
            wrappedWall.push(false);
            stoneWall.push(false);
            yard.push(1);
          }
          break;
        }
      }
    }
    cached.sorted.set(stipple, cloneSorted({ walls, kinds, layers, wrappedWall, stoneWall, yard }));
  }

  // 6. Follow the walls that meet at corners and T's, starting from the clicked one; keep the
  // ones the same kind as it.
  const segs = walls.map(segOf);
  const touches = (i: number, j: number) => {
    const a = segs[i];
    const b = segs[j];
    return distToSeg(a.x1, a.y1, b) <= join || distToSeg(a.x2, a.y2, b) <= join || distToSeg(b.x1, b.y1, a) <= join || distToSeg(b.x2, b.y2, a) <= join;
  };
  let start = -1;
  let startD = Infinity;
  segs.forEach((s, i) => {
    const d = distToSeg(click[0], click[1], s);
    if (d < startD) {
      startD = d;
      start = i;
    }
  });
  if (start < 0) return { ok: false, reason: "no-wall" };
  // The outside walls go around the house one to the next; inside walls can hang off them.
  // Walls are drawn alike: a counter or cabinet edge has fewer lines at a face than the wall
  // you clicked (its drywall, sheathing…).
  // The takeoff's name says which kind: the clicked wall is that kind.
  if (opts.kind && !(globalThis as { __noNameKind?: boolean }).__noNameKind) kinds[start] = opts.kind;
  const kind = kinds[start];
  const enough = Math.min(2, layers[start]);
  // (Not a short wall with the yard or a porch along one face — a porch's stub wall is too short to show its layers.)
  for (let i = 0; i < walls.length; i++) if (i !== start && layers[i] < enough && !(kinds[i] === "exterior" && yard[i] >= YARD_SHARE)) kinds[i] = kind === "exterior" ? "interior" : "exterior";
  // A short wall on a 45° slant joined at both ends to walls of the clicked kind is that kind too: looking across a
  // slanted wall reads its layers poorly (a closet's 45° corner read as outside, a bay's 45° side as inside). The user,
  // 2026-11-23: a 45° wall is a wall like any other.
  {
    const endsOf = (i: number) => [[segs[i].x1, segs[i].y1], [segs[i].x2, segs[i].y2]] as Pt[];
    for (let j = 0; j < walls.length; j++) {
      if (kinds[j] === kind || lengthOf(walls[j]) > 8 * upf) continue;
      const slantTo = (i: number) => { const a = Math.abs(Math.sin(walls[i].ang - walls[j].ang)); return a > Math.sin(35 * DEG) && a < Math.sin(55 * DEG); };
      const joined = endsOf(j).every((e) => walls.some((v, i) => i !== j && kinds[i] === kind && slantTo(i) && distToSeg(e[0], e[1], segs[i]) <= join));
      if (joined) kinds[j] = kind;
    }
  }
  const onDeckSheet = !!opts.outside && deckRaw.has(opts.outside);
  const found = new Set([start]);
  if (opts.everyInside && kind === "interior") walls.forEach((_, i) => kinds[i] === "interior" && found.add(i));
  const queue = [start];
  // An outside wall clicked: every other outside wall this size along the house's outline comes too — the yard
  // along one face for most of it — even where the walls don't join up (a gap, a piece of another size between).
  // (Only this building's: a sheet often draws the house twice — the floor plan and the electrical plan.)
  // The building: every wall this size joined to the clicked one through others — corner to corner, or across a
  // gap of a few feet (a door, a piece of another size) — never across the yard to another drawing.
  let house: { has: (w: Piece) => boolean } | null = null;
  if (kind === "exterior" && opts.outside && opts.outline !== false) {
    const jump = 4 * upf;
    const near = (i: number, j: number) => {
      const a = segs[i];
      const b = segs[j];
      // (Side by side — a dimension line 4' off the wall, a rail — isn't a gap in the wall: only in line, or touching.)
      const [wi, wj] = [walls[i], walls[j]];
      if (onDeckSheet && Math.abs(wi.ux * wj.uy - wi.uy * wj.ux) < Math.sin(10 * DEG) && Math.abs(wi.rho * (wi.nx * wj.nx + wi.ny * wj.ny >= 0 ? 1 : -1) - wj.rho) > join) {
        if (!(distToSeg(a.x1, a.y1, b) <= join || distToSeg(a.x2, a.y2, b) <= join || distToSeg(b.x1, b.y1, a) <= join || distToSeg(b.x2, b.y2, a) <= join)) return false;
      }
      return distToSeg(a.x1, a.y1, b) <= jump || distToSeg(a.x2, a.y2, b) <= jump || distToSeg(b.x1, b.y1, a) <= jump || distToSeg(b.x2, b.y2, a) <= jump;
    };
    const inHouse = new Set([start]);
    const todo = [start];
    while (todo.length) {
      const i = todo.pop()!;
      for (let j = 0; j < walls.length; j++) if (!inHouse.has(j) && near(i, j)) (inHouse.add(j), todo.push(j));
    }
    const set = new Set([...inHouse].map((i) => walls[i]));
    house = { has: (w) => set.has(w) };
  }
  if (house)
    walls.forEach((w, j) => {
      if (j !== start && kinds[j] === "exterior" && yard[j] >= YARD_SHARE && w.s1 - w.s0 >= 2 * upf && house.has(w)) {
        found.add(j);
        queue.push(j);
      }
    });
  while (queue.length) {
    const i = queue.pop()!;
    for (let j = 0; j < walls.length; j++) {
      // A stone-wrapped wall clicked (a stone porch wall): its returns carry the stone on their outer face only — they go with it.
      if (!found.has(j) && wrappedWall[start] && stoneWall[j] && touches(i, j)) kinds[j] = kind;
      // (On a plan that stipples its walls, outside walls are known for sure: follow every wall to them — a short
      // jog between two outside walls can read as inside.)
      if (found.has(j) || (kind === "exterior" && kinds[j] !== kind && !stipple) || !touches(i, j)) continue;
      // (On a deck sheet, a line run straight through an outside wall — a stair's, a counter's carried out past the
      // house — isn't one of its walls.)
      if (kind === "exterior" && onDeckSheet && Math.abs(walls[i].ux * walls[j].uy - walls[i].uy * walls[j].ux) > Math.sin(30 * DEG)) {
        const a = segs[j], b = walls[i];
        const o1 = a.x1 * b.nx + a.y1 * b.ny - b.rho, o2 = a.x2 * b.nx + a.y2 * b.ny - b.rho;
        if (Math.sign(o1) !== Math.sign(o2) && Math.min(Math.abs(o1), Math.abs(o2)) > half + upf) continue;
      }
      found.add(j);
      queue.push(j);
    }
  }
  const mine = Array.from(found)
    .filter((i) => kinds[i] === kind)
    .map((i) => walls[i]);
  const others = Array.from(found)
    .filter((i) => kinds[i] !== kind)
    .map((i) => walls[i]);

  // 7. Center lines stop short of corners (half a wall); reach them to where the walls meet —
  // another wall of this kind at its center line, a wall of the other kind at its face.
  for (const a of mine)
    for (const b of [...mine, ...others]) {
      if (a === b) continue;
      const cross = a.ux * b.uy - a.uy * b.ux;
      if (Math.abs(cross) < Math.sin(10 * DEG)) continue; // (near) parallel: no corner
      // Which side of b is a on? Its face on that side.
      const mid = at(a, (a.s0 + a.s1) / 2);
      const side = Math.sign(mid[0] * b.nx + mid[1] * b.ny - b.rho) || 1;
      const rho = mine.includes(b) ? b.rho : b.rho + side * half;
      // Where a's center line crosses that line of b.
      const pa = at(a, a.s0);
      const t = (rho - (pa[0] * b.nx + pa[1] * b.ny)) / (a.ux * b.nx + a.uy * b.ny);
      const x: Pt = [pa[0] + a.ux * t, pa[1] + a.uy * t];
      // Only a real meeting: the crossing is near the end of a and on (or near) b.
      if (distToSeg(x[0], x[1], segOf(b)) > join) continue;
      const sx = x[0] * a.ux + x[1] * a.uy;
      if (Math.abs(sx - a.s0) <= join * 1.5) a.s0 = sx;
      else if (Math.abs(sx - a.s1) <= join * 1.5) a.s1 = sx;
    }

  // 8. Each wall on its own, corner to corner — so each can be changed by itself later.
  const runs = mine.map((w) => [at(w, w.s0), at(w, w.s1)]).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0);
  // A door hung on a slant (a pantry's or closet's corner door, a bath's 45° door): there's a wall there — the door's
  // line, from the hinge along its shut position, run on both ways to the walls it meets (the short bits of 45° wall
  // into the jambs too). The user, 2026-11-23: "since there is a door there, there must be a wall there".
  for (const d of opts.doors ?? []) {
    if (!d.a || !d.b || d.r < 1.5 * upf || d.r > 4 * upf) continue;
    // Near the walls found (a door off in another part of the plan isn't this click's).
    if (![...mine].some((v) => distToSeg(d.x, d.y, segOf(v)) <= 3 * upf)) continue;
    // Which end is shut: the open one has the door's slab drawn along it (a line from the hinge), the shut one nothing.
    // Shut on the slant — 35–55° to the walls around — the door's hung in a slanted wall. (A door in a straight wall
    // drawn open at 45° has its slab on the slant and its shut end along the wall.)
    const near3 = [...mine, ...others].filter((v) => distToSeg(d.x, d.y, segOf(v)) <= 3 * upf);
    if (!near3.length) continue;
    const slabOn = (e: Pt) => {
      const L = Math.hypot(e[0] - d.x, e[1] - d.y), u: Pt = [(e[0] - d.x) / L, (e[1] - d.y) / L];
      const [mx, my] = [(d.x + e[0]) / 2, (d.y + e[1]) / 2];
      return strokesNear(mx - inch, my - inch, mx + inch, my + inch).some((l) => {
        const ll = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
        return ll >= 0.3 * L && Math.abs((l.x2 - l.x1) * u[1] - (l.y2 - l.y1) * u[0]) / ll < Math.sin(5 * DEG) && distToSeg(mx, my, l) <= 2.5 * inch;
      });
    };
    const sa = slabOn(d.a as Pt), sb = slabOn(d.b as Pt);
    if (sa === sb) continue;
    const e = (sa ? d.b : d.a) as Pt;
    const L = Math.hypot(e[0] - d.x, e[1] - d.y);
    if (!(L > 0)) continue;
    const u: Pt = [(e[0] - d.x) / L, (e[1] - d.y) / L];
    const angTo = (v: Piece) => Math.abs(Math.asin(Math.min(1, Math.abs(v.ux * u[1] - v.uy * u[0])))) / DEG;
    // (Other 45° walls nearby run along it — they're fine.)
    if (!near3.every((v) => (angTo(v) >= 35 && angTo(v) <= 55) || angTo(v) < 10) || !near3.some((v) => angTo(v) >= 35 && angTo(v) <= 55)) continue;
    // The short bit of 45° wall leading into the door (the user, 2026-11-23): a face of the wall drawn on the slant
    // just past either end of the doorway (the hinge sits on a face: the faces are on its line and a wall's thickness
    // off it) — a door in a straight wall has none.
    const bit = strokesNear(d.x - 2 * upf, d.y - 2 * upf, d.x + 2 * upf, d.y + 2 * upf).some((l) => {
      const lx = l.x2 - l.x1, ly = l.y2 - l.y1, ll = Math.hypot(lx, ly);
      if (ll < inch || ll > 2 * upf || Math.abs(lx * u[1] - ly * u[0]) / ll > Math.sin(6 * DEG)) return false;
      const o = Math.abs(((l.x1 + l.x2) / 2 - d.x) * -u[1] + ((l.y1 + l.y2) / 2 - d.y) * u[0]);
      const t1 = (l.x1 - d.x) * u[0] + (l.y1 - d.y) * u[1], t2 = (l.x2 - d.x) * u[0] + (l.y2 - d.y) * u[1];
      const past = Math.max(t1, t2) <= 0.5 * inch ? -Math.max(t1, t2) : Math.min(t1, t2) >= L - 0.5 * inch ? Math.min(t1, t2) - L : -1;
      return past >= -0.5 * inch && past <= 12 * inch && [0, half, 2 * half].some((f) => Math.abs(o - f) <= 1.25 * inch);
    });
    if (!bit) continue;
    // From each end of the doorway (the hinge, the shut leaf's tip), on along the line to the first wall across it.
    const reach = (S: Pt, dir: Pt): Pt | null => {
      for (let t = 0; t <= 2 * upf; t += 0.5 * inch) {
        const X: Pt = [S[0] + dir[0] * t, S[1] + dir[1] * t];
        // (Walls here still stop short of their corners — half a wall: reached a little past their ends.)
        const v = walls.find((w) => Math.abs(w.ux * dir[1] - w.uy * dir[0]) > Math.sin(30 * DEG) && distToSeg(X[0], X[1], segOf({ ...w, s0: w.s0 - half - 2 * inch, s1: w.s1 + half + 2 * inch })) <= half + inch);
        if (!v) continue;
        // To its center line.
        let best = X, bd = Infinity;
        for (let k = t; k <= t + 3 * half + 2 * inch; k += 0.25 * inch) {
          const Y: Pt = [S[0] + dir[0] * k, S[1] + dir[1] * k];
          const dd = distToSeg(Y[0], Y[1], segOf(v));
          if (dd < bd) { bd = dd; best = Y; }
        }
        return best;
      }
      return null;
    };
    const A0 = reach([d.x, d.y], [-u[0], -u[1]]), B0 = reach(e, u);
    // (One side only — the wall past the far jamb not read as one: from the jamb, the door's own end.)
    const pick = A0 || B0 ? { run: [A0 ?? ([d.x, d.y] as Pt), B0 ?? e] as [Pt, Pt] } : null;
    if (!pick) continue;
    const [A, B] = pick.run;
    const m: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (runs.some((r) => r.some((q, k) => k + 1 < r.length && distToSeg(m[0], m[1], { x1: q[0], y1: q[1], x2: r[k + 1][0], y2: r[k + 1][1] }) <= half + inch))) continue;
    runs.push([A, B]);
  }
  // A corner cut at 45° (a pantry's or closet's door wall): two of these walls end at an open corner, square to
  // each other, and between their ends only the door's jambs are drawn — short lines on the slant, a wall's
  // thickness apart. The slanted wall runs end to end between them (Plan Lab 2026-11-21: never found before).
  // Inside walls only (outside, brick's hatch strokes on the slant look like jambs).
  if (kind === "interior") {
    const near = (x: number, y: number) => [...mine, ...others].filter((v) => distToSeg(x, y, segOf(v)) <= half + join);
    const free = (w: Piece, s: number) => { const [x, y] = at(w, s); return near(x, y).every((v) => v === w); };
    const ends: { w: Piece; p: Pt; dir: Pt }[] = [];
    for (const w of mine) {
      if (free(w, w.s0)) ends.push({ w, p: at(w, w.s0), dir: [-w.ux, -w.uy] });
      if (free(w, w.s1)) ends.push({ w, p: at(w, w.s1), dir: [w.ux, w.uy] });
    }
    // The door's jambs: at each end of the slant, the wall's two faces drawn short (under a foot) along it — a pair
    // of lines a wall's thickness apart. (A door leaf or a stair's edge on the slant is one long line, not a pair.)
    const jambsAt = (P: Pt, Q: Pt, end: Pt) => {
      const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]), ux = (Q[0] - P[0]) / L, uy = (Q[1] - P[1]) / L, nx = -uy, ny = ux;
      const sides = new Set<number>();
      let slants = 0;
      for (const l of strokesNear(end[0], end[1], end[0], end[1])) {
        const lx = l.x2 - l.x1, ly = l.y2 - l.y1, ll = Math.hypot(lx, ly);
        if (ll < 0.5 * inch || ll > 12 * inch || Math.abs(lx * uy - ly * ux) / ll > Math.sin(8 * DEG)) continue;
        const o = ((l.x1 + l.x2) / 2 - P[0]) * nx + ((l.y1 + l.y2) / 2 - P[1]) * ny;
        if (Math.abs(Math.abs(o) - half) > 1.25 * inch) continue;
        const t = ((l.x1 + l.x2) / 2 - end[0]) * ux + ((l.y1 + l.y2) / 2 - end[1]) * uy;
        if (Math.abs(t) > 12 * inch) continue;
        sides.add(Math.sign(o));
        slants++;
      }
      // (Many of them: hatching, not a door's two jambs.)
      return slants > 4 ? 0 : sides.size;
    };
    /**
     * Both ends with a jamb on the slant, a pair (both faces) at one of them at least — or the wall's two faces drawn
     * along the slant most of the way (a 45° wall with no door: its ends cut on the angle, so it's never paired up as a
     * wall). (The user, 2026-11-23: these corners should never be missed. A door hung on the slant: see above.)
     */
    const faceCover = (P: Pt, Q: Pt) => {
      const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]), ux = (Q[0] - P[0]) / L, uy = (Q[1] - P[1]) / L, nx = -uy, ny = ux;
      const cov = { [-1]: [] as [number, number][], [1]: [] as [number, number][] } as Record<number, [number, number][]>;
      const [mx, my] = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], R = L / 2 + upf;
      for (const l of strokesNear(mx - R, my - R, mx + R, my + R)) {
        const lx = l.x2 - l.x1, ly = l.y2 - l.y1, ll = Math.hypot(lx, ly);
        if (ll < inch || Math.abs(lx * uy - ly * ux) / ll > Math.sin(5 * DEG)) continue;
        const o = ((l.x1 + l.x2) / 2 - P[0]) * nx + ((l.y1 + l.y2) / 2 - P[1]) * ny;
        if (Math.abs(Math.abs(o) - half) > 1.25 * inch) continue;
        const t1 = (l.x1 - P[0]) * ux + (l.y1 - P[1]) * uy, t2 = (l.x2 - P[0]) * ux + (l.y2 - P[1]) * uy;
        const a = Math.max(0, Math.min(t1, t2)), b = Math.min(L, Math.max(t1, t2));
        if (b > a) cov[Math.sign(o)].push([a, b]);
      }
      const len = (xs: [number, number][]) => { xs.sort((p, q) => p[0] - q[0]); let n = 0, e = -Infinity; for (const [a, b] of xs) { if (b > e) { n += b - Math.max(a, e); e = b; } } return n; };
      return Math.min(len(cov[-1]), len(cov[1])) / L;
    };
    const jambs = (P: Pt, Q: Pt) => {
      const a = jambsAt(P, Q, P), b = jambsAt(P, Q, Q);
      if (a >= 1 && b >= 1 && Math.max(a, b) === 2) return 1e9;
      return faceCover(P, Q) >= 0.5 ? 1e9 : 0;
    };
    const used = new Set<number>();
    for (let i = 0; i < ends.length; i++)
      for (let j = i + 1; j < ends.length; j++) {
        if (used.has(i) || used.has(j)) continue;
        const A = ends[i], B = ends[j];
        if (A.w === B.w || Math.abs(A.w.ux * B.w.uy - A.w.uy * B.w.ux) < Math.sin(80 * DEG)) continue;
        const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], L = Math.hypot(dx, dy);
        if (L < 1.5 * upf || L > 7 * upf) continue;
        // On the slant (35–55° to both), and going on from each wall's end (not back along it).
        const slant = (w: Piece) => Math.abs(Math.asin(Math.min(1, Math.abs(w.ux * dy - w.uy * dx) / L))) / DEG;
        if (slant(A.w) < 35 || slant(A.w) > 55 || slant(B.w) < 35 || slant(B.w) > 55) continue;
        if ((dx * A.dir[0] + dy * A.dir[1]) / L < 0.5 || (-dx * B.dir[0] - dy * B.dir[1]) / L < 0.5) continue;
        if (jambs(A.p, B.p) < 2 * inch) continue;
        runs.push([A.p, B.p]);
        used.add(i);
        used.add(j);
      }
    // …or found on one side only (the other is a short return, or another click's wall): from the free end, on at 45°
    // either way, to the first wall it reaches — with the jambs drawn at both ends of it.
    ends.forEach((A, i) => {
      if (used.has(i)) return;
      let best: Pt | null = null, bestT = Infinity;
      for (const turn of [45, -45]) {
        const c = Math.cos(turn * DEG), sn = Math.sin(turn * DEG);
        const d: Pt = [A.dir[0] * c - A.dir[1] * sn, A.dir[0] * sn + A.dir[1] * c];
        for (let t = 1.5 * upf; t <= 7 * upf && t < bestT; t += inch) {
          const B: Pt = [A.p[0] + d[0] * t, A.p[1] + d[1] * t];
          const hit = walls.some((v) => v !== A.w && Math.abs(v.ux * d[1] - v.uy * d[0]) > Math.sin(30 * DEG) && distToSeg(B[0], B[1], segOf(v)) <= half + 1 * inch);
          if (!hit) continue;
          if (jambs(A.p, B) >= 4 * inch) { best = B; bestT = t; }
          break;
        }
      }
      if (best) runs.push([A.p, best]);
    });
  }
  const lengthFt = runs.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0) / upf;
  const openings = mine.reduce((n, w) => n + (w.openings ?? []).filter((s) => s >= w.s0 && s <= w.s1).length, 0);
  return { ok: true, thicknessIn: Math.round((thickness / inch) * 8) / 8, kind, runs, lengthFt, openings };
}

// The line helpers, shared with the room finder (room-detect).
export { DEG, bucketOf, distToSeg, evenDashes, grid, index as indexLines, near, overlapOf, parallelIn, toLine, type Line };
