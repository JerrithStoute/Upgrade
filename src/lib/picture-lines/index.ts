/**
 * Lines traced from a picture of a plan (2026-12-07, 240 Wren): some PDFs carry the drawing as a picture — every wall,
 * door and fixture flattened into an image — with only the text left as lines. Find area and Find walls read lines, so
 * on those sheets they saw nothing. This traces the picture's straight dark strokes back into lines, in page units,
 * for them to read like any other plan.
 *
 * Square ways and 45°s (2026-12-07: dimension ticks). A thin stroke comes back as one line down its middle — as it
 * was drawn; a thick solid one (a wall filled in) as its two edges.
 */

export type TraceOptions = {
  /** Picture pixels per page unit. */
  scale: number;
  /** Where the picture's top-left pixel sits on the page (page units). */
  ox: number;
  oy: number;
  /** Darker than this (0–255) is ink. */
  dark?: number;
  /** Shortest stroke kept (page units). */
  minLen?: number;
  /** Thickest stroke read as one drawn line (page units); thicker is a filled band, read as its two edges. */
  thinMax?: number;
  /** Only strokes whose middle (across them) falls in this part of the picture — its share of a picture traced in
   * overlapping tiles. [x0, y0, x1, y1] in pixels. */
  keep?: [number, number, number, number];
  /** When given, gets 1 for each line traced from a hairline stroke (2 pixels or less across) and 0 for the rest. */
  thin?: number[];
};

/** The ways strokes are read along: across, up and down, and the two 45°s (dimension ticks, angled walls). */
const WAYS: [number, number][] = [
  [1, 0],
  [0, 1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
];

/** Segments [x1, y1, x2, y2, …] in page units. */
export function traceLines(gray: Uint8Array, W: number, H: number, o: TraceOptions): number[] {
  const dark = o.dark ?? 160;
  const minPx = Math.max(3, Math.round((o.minLen ?? 3) * o.scale));
  const thinPx = (o.thinMax ?? 2.5) * o.scale;
  const keep = o.keep ?? [0, 0, W, H];
  const out: number[] = [];
  // One way at a time: `along` (u) runs the length of the strokes, `across` (n) steps over them, a pixel at a time.
  for (const [ux, uy] of WAYS) {
    const [nx, ny] = [-uy, ux];
    // (Slanted, only strokes longer than a thick line is wide: read slantwise, a 2-unit-thick wall face is a row of
    // slashes up to 5 units long. Dimension ticks run 8–14.)
    const minRun = ux && uy ? Math.max(minPx, Math.round(6 * o.scale)) : minPx;
    // (The picture's corners on the two axes: the span of along and across to step through.)
    const corners = [
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
    ];
    const A = corners.map(([x, y]) => x * ux + y * uy), C = corners.map(([x, y]) => x * nx + y * ny);
    const [aMin, aMax, cMin, cMax] = [Math.floor(Math.min(...A)), Math.ceil(Math.max(...A)), Math.floor(Math.min(...C)), Math.ceil(Math.max(...C))];
    const at = (a: number, c: number) => {
      const x = Math.floor(a * ux + c * nx + 0.5), y = Math.floor(a * uy + c * ny + 0.5);
      return x < 0 || y < 0 || x >= W || y >= H ? 255 : gray[y * W + x];
    };
    // Strokes still growing: runs from row to row (across), each a pixel row's dark stretch along.
    type Stroke = { c0: number; c1: number; sum0: number; sum1: number; n: number };
    let open: Stroke[] = [];
    const finish = (s: Stroke) => {
      const thick = s.c1 - s.c0 + 1;
      const [a0, a1] = [s.sum0 / s.n, s.sum1 / s.n];
      if (a1 - a0 < minRun) return;
      const put = (c: number) => {
        const [x1, y1, x2, y2] = [a0 * ux + c * nx, a0 * uy + c * ny, a1 * ux + c * nx, a1 * uy + c * ny];
        const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
        if (mx < keep[0] || mx >= keep[2] || my < keep[1] || my >= keep[3]) return;
        out.push(o.ox + x1 / o.scale, o.oy + y1 / o.scale, o.ox + x2 / o.scale, o.oy + y2 / o.scale);
        o.thin?.push(thick <= 2 ? 1 : 0);
      };
      if (thick <= thinPx) put((s.c0 + s.c1) / 2);
      else {
        put(s.c0 - 0.5);
        put(s.c1 + 0.5);
      }
    };
    for (let c = cMin; c <= cMax; c++) {
      // This row's dark runs (gaps of a pixel bridged).
      const runs: [number, number][] = [];
      let start = -1, last = -2;
      for (let a = aMin; a <= aMax; a++) {
        if (at(a, c) < dark) {
          if (start < 0 || a > last + 2) {
            if (start >= 0 && last - start + 1 >= minRun) runs.push([start, last + 1]);
            start = a;
          }
          last = a;
        }
      }
      if (start >= 0 && last - start + 1 >= minRun) runs.push([start, last + 1]);
      // Each run carries on a stroke from the row before that it covers nearly all of (or whose ends it shares to
      // 2 pixels); the rest start new ones. A run longer than the stroke it carries on gives it only its own stretch —
      // the rest is a line of its own: two rows of a wall's face running on through a window are the face, and the
      // window's line. (2026-12-07, 240 Wren: matched as a whole, the face came back as three lines.)
      const next: Stroke[] = [];
      const todo = runs.slice();
      while (todo.length) {
        const [a0, a1] = todo.pop()!;
        let best = -1, bestOver = 0;
        for (let k = 0; k < open.length; k++) {
          const s = open[k], [b0, b1] = [s.sum0 / s.n, s.sum1 / s.n];
          const over = Math.min(a1, b1) - Math.max(a0, b0);
          const same = Math.abs(b0 - a0) <= 2 && Math.abs(b1 - a1) <= 2;
          if ((same || over >= 0.8 * (b1 - b0)) && over > bestOver) [best, bestOver] = [k, over];
        }
        if (best < 0) {
          next.push({ c0: c, c1: c, sum0: a0, sum1: a1, n: 1 });
          continue;
        }
        const s = open[best];
        open.splice(best, 1);
        let [p0, p1] = [Math.max(a0, s.sum0 / s.n - 2), Math.min(a1, s.sum1 / s.n + 2)];
        // (What's left over each side, if a line's worth, goes back to be matched — or start its own.)
        if (p0 - a0 >= minRun) todo.push([a0, p0]);
        else p0 = a0;
        if (a1 - p1 >= minRun) todo.push([p1, a1]);
        else p1 = a1;
        s.c1 = c;
        s.sum0 += p0;
        s.sum1 += p1;
        s.n++;
        next.push(s);
      }
      for (const s of open) finish(s);
      open = next;
    }
    for (const s of open) finish(s);
  }
  return out;
}

/**
 * Pieces of one line traced in separate tiles, or broken by a speck, joined back: the same line (within `tol` across)
 * overlapping or touching (within `gap` along). The ways `traceLines` reads; anything else passes through.
 */
export function joinLines(seg: number[], tol = 0.3, gap = 0.75): number[] {
  const out: number[] = [];
  const lists: [number, number, number][][] = WAYS.map(() => []); // [across, from, to]
  for (let i = 0; i < seg.length; i += 4) {
    const [x1, y1, x2, y2] = [seg[i], seg[i + 1], seg[i + 2], seg[i + 3]];
    const L = Math.hypot(x2 - x1, y2 - y1) || 1;
    const w = WAYS.findIndex(([ux, uy]) => Math.abs(((x2 - x1) * uy - (y2 - y1) * ux) / L) < 0.01);
    if (w < 0) {
      out.push(x1, y1, x2, y2);
      continue;
    }
    const [ux, uy] = WAYS[w];
    const [a1, a2] = [x1 * ux + y1 * uy, x2 * ux + y2 * uy];
    lists[w].push([-x1 * uy + y1 * ux, Math.min(a1, a2), Math.max(a1, a2)]);
  }
  lists.forEach((list, w) => {
    const [ux, uy] = WAYS[w];
    // Lines sorted by across; a run of them within tol of the first is one line's pieces — taken in order along it,
    // each joining the piece before if they overlap or nearly touch. (2026-12-07: joining only forward from the first,
    // pieces further back along the line were dropped — wall faces lost all over 240 Wren.)
    list.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < list.length; ) {
      let j = i;
      while (j < list.length && list[j][0] - list[i][0] <= tol) j++;
      const group = list.slice(i, j).sort((p, q) => p[1] - q[1]);
      i = j;
      let [sum, n, a0, a1] = [group[0][0], 1, group[0][1], group[0][2]];
      const put = () => {
        const c = sum / n;
        out.push(a0 * ux - c * uy, a0 * uy + c * ux, a1 * ux - c * uy, a1 * uy + c * ux);
      };
      for (const [c, f, t] of group.slice(1)) {
        if (f > a1 + gap) {
          put();
          [sum, n, a0, a1] = [c, 1, f, t];
        } else {
          a1 = Math.max(a1, t);
          sum += c;
          n++;
        }
      }
      put();
    }
  });
  return out;
}

/** A door's swing: hinge (x, y), radius, the leaf's tip `a` and where the arc meets the wall `b` — as pdf-vectors reads them. */
export type TracedSwing = { x: number; y: number; r: number; a: [number, number]; b: [number, number] };

/**
 * Door swings in a picture: a straight leaf (from `lines`, page units) with a quarter circle drawn from its tip, around
 * its other end — the hinge — to the wall. Only a leaf whose hinge falls in `keep` (pixels), and leaves `minLen`–`maxLen`
 * long (page units).
 */
export function traceSwings(gray: Uint8Array, W: number, H: number, lines: number[], o: TraceOptions & { minLeaf?: number; maxLeaf?: number }): TracedSwing[] {
  // (Swings are drawn hairline-thin: light gray once drawn into pixels. Anything short of the paper's white counts.)
  const dark = o.dark ?? 235;
  const keep = o.keep ?? [0, 0, W, H];
  const [minLeaf, maxLeaf] = [o.minLeaf ?? 10, o.maxLeaf ?? 80];
  const px = (x: number, y: number): [number, number] => [(x - o.ox) * o.scale, (y - o.oy) * o.scale];
  // (Ink at a pixel or right beside it: a thin arc drawn a pixel off.)
  const inked = (x: number, y: number) => {
    const [X, Y] = [Math.round(x), Math.round(y)];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [u, v] = [X + i, Y + j];
        if (u >= 0 && v >= 0 && u < W && v < H && gray[v * W + u] < dark) return true;
      }
    return false;
  };
  const out: TracedSwing[] = [];
  for (let k = 0; k < lines.length; k += 4) {
    const L = Math.hypot(lines[k + 2] - lines[k], lines[k + 3] - lines[k + 1]);
    if (L < minLeaf || L > maxLeaf) continue;
    for (const [h, t] of [
      [0, 2],
      [2, 0],
    ]) {
      const [hx, hy] = px(lines[k + h], lines[k + h + 1]), [tx, ty] = px(lines[k + t], lines[k + t + 1]);
      if (hx < keep[0] || hx >= keep[2] || hy < keep[1] || hy >= keep[3]) continue;
      const r = Math.hypot(tx - hx, ty - hy), a0 = Math.atan2(ty - hy, tx - hx);
      for (const turn of [1, -1]) {
        // The arc, every few degrees from just off the tip to just short of the wall: inked nearly all the way.
        let hit = 0, n = 0;
        // (A few pixels either way along the radius: a leaf drawn as a thin box, its edges a little off the swing's.)
        const slack = Math.max(3, 0.06 * r);
        for (let d = 6; d <= 84; d += 3, n++) {
          const [cx, cy] = [Math.cos(a0 + turn * d * (Math.PI / 180)), Math.sin(a0 + turn * d * (Math.PI / 180))];
          for (let e = -slack; e <= slack; e += 1.5)
            if (inked(hx + (r + e) * cx, hy + (r + e) * cy)) {
              hit++;
              break;
            }
        }
        if (hit < 0.85 * n) continue;
        // (Not a solid shape — a column, a filled bit: halfway in along the swing's middle, the paper shows.)
        const mid = a0 + turn * (Math.PI / 4);
        if (inked(hx + 0.55 * r * Math.cos(mid), hy + 0.55 * r * Math.sin(mid))) continue;
        const b = a0 + turn * (Math.PI / 2);
        const pg = (x: number, y: number): [number, number] => [o.ox + x / o.scale, o.oy + y / o.scale];
        const [x, y] = pg(hx, hy);
        const sw = { x, y, r: r / o.scale, a: pg(tx, ty), b: pg(hx + r * Math.cos(b), hy + r * Math.sin(b)) };
        // (A thick leaf comes as its two edges: one swing.)
        if (!out.some((q) => Math.hypot(q.x - sw.x, q.y - sw.y) < 2 && Math.hypot(q.b[0] - sw.b[0], q.b[1] - sw.b[1]) < 3)) out.push(sw);
      }
    }
  }
  return out;
}

/**
 * Lines cut where a tick crosses them, as a drawing program draws a dimension: a dimension string traced from a
 * picture comes back one long line through all its ticks (and on past, as an extension line) — ends nowhere near a
 * tick, so Find area took it for a wall (240 Wren, 2026-12-07). Ticks: slanted strokes `minTick`–`maxTick` long, from
 * `tickSource`.
 */
export function cutAtTicks(seg: number[], tickSource: number[] = seg, minTick = 4.5, maxTick = 20, near = 1.5): number[] {
  const ticks: [number, number][] = [];
  const rest: number[] = [];
  for (let i = 0; i < tickSource.length; i += 4) {
    const [x1, y1, x2, y2] = [tickSource[i], tickSource[i + 1], tickSource[i + 2], tickSource[i + 3]];
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (Math.abs(x2 - x1) > 0.2 * L && Math.abs(y2 - y1) > 0.2 * L && L >= minTick && L <= maxTick) ticks.push([(x1 + x2) / 2, (y1 + y2) / 2]);
  }
  // (Ticks by grid cell, to find those along a line.)
  const CELL = 16, grid = new Map<string, [number, number][]>();
  for (const t of ticks) {
    const k = `${Math.floor(t[0] / CELL)},${Math.floor(t[1] / CELL)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(t);
  }
  for (let i = 0; i < seg.length; i += 4) {
    const [x1, y1, x2, y2] = [seg[i], seg[i + 1], seg[i + 2], seg[i + 3]];
    const L = Math.hypot(x2 - x1, y2 - y1);
    const square = Math.abs(x2 - x1) < 0.01 * L || Math.abs(y2 - y1) < 0.01 * L;
    if (!square || L < 2 * near) {
      rest.push(x1, y1, x2, y2);
      continue;
    }
    const [ux, uy] = [(x2 - x1) / L, (y2 - y1) / L];
    const at: number[] = [];
    for (let gx = Math.floor((Math.min(x1, x2) - near) / CELL); gx <= Math.floor((Math.max(x1, x2) + near) / CELL); gx++)
      for (let gy = Math.floor((Math.min(y1, y2) - near) / CELL); gy <= Math.floor((Math.max(y1, y2) + near) / CELL); gy++)
        for (const [tx, ty] of grid.get(`${gx},${gy}`) ?? []) {
          const s = (tx - x1) * ux + (ty - y1) * uy, d = Math.abs((tx - x1) * -uy + (ty - y1) * ux);
          if (d <= near && s > near && s < L - near) at.push(s);
        }
    at.sort((a, b) => a - b);
    let from = 0;
    for (const s of [...at, L]) {
      if (s - from >= 0.5) rest.push(x1 + ux * from, y1 + uy * from, x1 + ux * s, y1 + uy * s);
      from = s;
    }
  }
  return rest;
}

/**
 * One slanted line where a thick slash came back as two or three side by side (crossing lines break its rows up):
 * the longest kept, those beside it — within `beside` across, most of their length along it — dropped. Find area
 * reads a row of slashes alike as hatching, not a dimension's tick. Square lines pass through.
 */
export function oneSlash(seg: number[], beside = 1.5): number[] {
  const out: number[] = [];
  const slant: number[][] = [];
  for (let i = 0; i < seg.length; i += 4) {
    const l = seg.slice(i, i + 4);
    if (Math.abs(l[2] - l[0]) > 0.2 * Math.abs(l[3] - l[1]) && Math.abs(l[3] - l[1]) > 0.2 * Math.abs(l[2] - l[0])) slant.push(l);
    else out.push(...l);
  }
  const len = (l: number[]) => Math.hypot(l[2] - l[0], l[3] - l[1]);
  slant.sort((p, q) => len(q) - len(p));
  const kept: number[][] = [];
  for (const l of slant) {
    const L = len(l), [mx, my] = [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2];
    const dup = kept.some((k) => {
      const K = len(k), [ux, uy] = [(k[2] - k[0]) / K, (k[3] - k[1]) / K];
      if (Math.abs(((l[2] - l[0]) * uy - (l[3] - l[1]) * ux) / L) > 0.1 || Math.abs((mx - k[0]) * -uy + (my - k[1]) * ux) > beside) return false;
      const [a, b] = [(l[0] - k[0]) * ux + (l[1] - k[1]) * uy, (l[2] - k[0]) * ux + (l[3] - k[1]) * uy];
      return Math.min(Math.max(a, b), K) - Math.max(Math.min(a, b), 0) >= 0.6 * L;
    });
    if (!dup) kept.push(l);
  }
  for (const k of kept) out.push(...k);
  return out;
}

/**
 * A room outline on a picture sheet squared up (2026-12-07, 240 Wren — the user's fixes): a short slanted edge between
 * two square ones (a corner cut off at a jamb) made a corner, and a shallow bump along a straight side — the AI's own
 * edge across an opening, the garage door's — flattened, where no wall (`walls`: traced wall lines) runs along it.
 * A jog drawn as walls (a bath's 7" step) stays. `upf`: page units per foot.
 */
export function squareUp(outline: [number, number][], walls: ArrayLike<number>, upf: number): [number, number][] {
  const inch = upf / 12;
  let P = outline.map((p) => [p[0], p[1]] as [number, number]);
  const square = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 0.5 * inch || Math.abs(a[1] - b[1]) < 0.5 * inch;
  // How much of a to b has a wall line along it (within an inch).
  const walled = (a: [number, number], b: [number, number]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < inch) return 1;
    const [ux, uy] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const spans: [number, number][] = [];
    for (let i = 0; i < walls.length; i += 4) {
      const [x1, y1, x2, y2] = [walls[i], walls[i + 1], walls[i + 2], walls[i + 3]];
      const l = Math.hypot(x2 - x1, y2 - y1);
      if (l < inch || Math.abs(((x2 - x1) * uy - (y2 - y1) * ux) / l) > 0.05) continue;
      if (Math.abs((x1 - a[0]) * -uy + (y1 - a[1]) * ux) > inch) continue;
      const [s1, s2] = [(x1 - a[0]) * ux + (y1 - a[1]) * uy, (x2 - a[0]) * ux + (y2 - a[1]) * uy];
      const [f, t] = [Math.max(0, Math.min(s1, s2)), Math.min(L, Math.max(s1, s2))];
      if (t > f) spans.push([f, t]);
    }
    spans.sort((p, q) => p[0] - q[0]);
    let got = 0, at = 0;
    for (const [f, t] of spans) {
      if (t <= at) continue;
      got += t - Math.max(f, at);
      at = t;
    }
    return got / L;
  };
  // 1. Corners cut off: a slanted edge under 3 ft between two square edges at right angles → their corner.
  for (let k = 0; k < P.length && P.length > 4; k++) {
    const n = P.length, [a, b] = [P[k], P[(k + 1) % n]];
    if (square(a, b) || Math.hypot(b[0] - a[0], b[1] - a[1]) > 3 * upf) continue;
    const [p, q] = [P[(k - 1 + n) % n], P[(k + 2) % n]];
    if (!square(p, a) || !square(b, q)) continue;
    const pa = Math.abs(p[1] - a[1]) < 0.5 * inch, bq = Math.abs(b[1] - q[1]) < 0.5 * inch;
    if (pa === bq) {
      // (Between two parallel sides — a jog's step cut slantwise: a square step instead, its corner at a's end of
      // the step or b's — the one with a wall along it.)
      const ways: [number, number][][] = [
        [a, [b[0], a[1]], b],
        [a, [a[0], b[1]], b],
      ];
      const score = (c: [number, number][]) => walled(c[0], c[1]) + walled(c[1], c[2]);
      const best = score(ways[0]) >= score(ways[1]) ? ways[0] : ways[1];
      P.splice(k + 1, 0, best[1]);
      k++;
      continue;
    }
    // (p–a across, b–q up and down: the corner is a's y, b's x — or the other way round.)
    const corner: [number, number] = pa ? [b[0], a[1]] : [a[0], b[1]];
    // (Its two ends out, the corner in their place — the last edge's second end is the first corner.)
    if (k + 1 < n) P.splice(k, 2, corner);
    else P = [corner, ...P.slice(1, n - 1)];
    k--;
  }
  // 2. Shallow bumps: from a corner A along a side to a corner B on the same straight line (within an inch), the
  // corners between all within a foot of it and its edges not along walls → straight A to B.
  for (let changed = true; changed; ) {
    changed = false;
    const n = P.length;
    for (let i = 0; i < n && !changed; i++)
      for (let span = 2; span <= 6 && span < n - 2 && !changed; span++) {
        const [A, B] = [P[i], P[(i + span) % n]];
        const flat = Math.abs(A[1] - B[1]) < inch, upright = Math.abs(A[0] - B[0]) < inch;
        if ((!flat && !upright) || Math.hypot(B[0] - A[0], B[1] - A[1]) > 20 * upf) continue;
        const across: 0 | 1 = flat ? 1 : 0;
        const mid = Array.from({ length: span - 1 }, (_, j) => P[(i + 1 + j) % n]);
        if (!mid.every((m) => Math.abs(m[across] - A[across]) <= upf)) continue;
        const chain = [A, ...mid, B];
        if (chain.slice(1).some((m, j) => walled(chain[j], m) >= 0.5 && Math.abs(m[across] - A[across]) > inch)) continue;
        const keep = new Set(mid);
        P = P.filter((p) => !keep.has(p));
        changed = true;
      }
  }
  return P;
}

/**
 * Stairs on a picture sheet, as boxes (four corners, plan units) the floor stops at — the user's rule: stairs kept
 * out (240 Wren 2026-12-07). `seg`: every traced line, hairlines too. A flight is treads — lines alike in length
 * (2'–6', within 6") and direction, evenly spaced 8"–13" apart: five or more, or four with a stringer (a line along the
 * flight) at both ends of them (240 Wren: the rest of its treads lie under the "UP" and "8'-0"" text). Pieces a label
 * broke are joined first. Where both stringers run on past the treads (the stair's landing, its winders), the box
 * runs on with them to where the shorter one ends.
 */
export function findStairs(seg: ArrayLike<number>, upf: number): [number, number][][] {
  const inch = upf / 12;
  const all = joinLines(Array.from(seg), 0.3, 1.5 * upf);
  type L = { ang: number; ux: number; uy: number; rho: number; s0: number; s1: number };
  const ls: L[] = [];
  for (let i = 0; i + 3 < all.length; i += 4) {
    const dx = all[i + 2] - all[i], dy = all[i + 3] - all[i + 1], len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    let ux = dx / len, uy = dy / len;
    if (uy < -1e-9 || (Math.abs(uy) < 1e-9 && ux < 0)) (ux = -ux), (uy = -uy);
    const a = ux * all[i] + uy * all[i + 1], b = ux * all[i + 2] + uy * all[i + 3];
    ls.push({ ang: Math.round((Math.atan2(uy, ux) * 180) / Math.PI) % 180, ux, uy, rho: -uy * all[i] + ux * all[i + 1], s0: Math.min(a, b), s1: Math.max(a, b) });
  }
  const out: [number, number][][] = [];
  const byAng = new Map<number, L[]>();
  for (const l of ls) if (l.s1 - l.s0 >= 2 * upf && l.s1 - l.s0 <= 6 * upf) (byAng.get(l.ang) ?? byAng.set(l.ang, []).get(l.ang)!).push(l);
  for (const [ang, list] of byAng) {
    list.sort((a, b) => a.rho - b.rho);
    const used = new Set<L>();
    for (const first of list) {
      if (used.has(first)) continue;
      const run = [first];
      // (The next tread: of the lines 8"–13" on, the one most like this one — a dashed tread of the floor above,
      // drawn just beside each real one, passed over. 240 Wren.)
      for (;;) {
        const prev = run[run.length - 1], plen = prev.s1 - prev.s0;
        let best: L | null = null, bd = Infinity;
        for (const l of list) {
          const gap = l.rho - prev.rho;
          if (gap < 8 * inch || gap > 13 * inch || used.has(l)) continue;
          const len = l.s1 - l.s0, d = Math.abs(len - plen);
          if (d > 6 * inch || Math.min(prev.s1, l.s1) - Math.max(prev.s0, l.s0) < 0.8 * Math.min(len, plen)) continue;
          if (run.length > 1 && Math.abs(gap - (prev.rho - run[run.length - 2].rho)) > 1.5 * inch) continue;
          if (d < bd) (bd = d), (best = l);
        }
        if (!best) break;
        run.push(best);
      }
      if (run.length < 4) continue;
      const { ux, uy } = first, nx = -uy, ny = ux;
      const s0 = Math.min(...run.map((l) => l.s0)), s1 = Math.max(...run.map((l) => l.s1));
      let r0 = first.rho, r1 = run[run.length - 1].rho;
      // Stringers: lines square to the treads, along each end of them (within 3"), the length of the flight.
      const across = (ang + 90) % 180;
      const stringer = (s: number) =>
        ls.filter((l) => {
          if (Math.abs(l.ang - across) > 1 && Math.abs(l.ang - across) < 179) return false;
          // (In the treads' own frame: where it lies along them, and how far across it runs.)
          const x1 = l.ux * l.s0 - l.uy * l.rho, y1 = l.uy * l.s0 + l.ux * l.rho, x2 = l.ux * l.s1 - l.uy * l.rho, y2 = l.uy * l.s1 + l.ux * l.rho;
          const at = ux * (x1 + x2) / 2 + uy * (y1 + y2) / 2;
          const a = nx * x1 + ny * y1, b = nx * x2 + ny * y2;
          return Math.abs(at - s) <= 3 * inch && Math.min(a, b) <= r0 + 2 * inch && Math.max(a, b) >= r1 - 2 * inch;
        }).map((l) => {
          const x1 = l.ux * l.s0 - l.uy * l.rho, y1 = l.uy * l.s0 + l.ux * l.rho, x2 = l.ux * l.s1 - l.uy * l.rho, y2 = l.uy * l.s1 + l.ux * l.rho;
          const a = nx * x1 + ny * y1, b = nx * x2 + ny * y2;
          return [Math.min(a, b), Math.max(a, b)];
        });
      const st0 = stringer(s0), st1 = stringer(s1);
      if (run.length < 5 && !(st0.length && st1.length)) continue;
      if (st0.length && st1.length) {
        r0 = Math.max(Math.min(...st0.map((r) => r[0])), Math.min(...st1.map((r) => r[0])));
        r1 = Math.min(Math.max(...st0.map((r) => r[1])), Math.max(...st1.map((r) => r[1])));
        r0 = Math.min(r0, first.rho);
        r1 = Math.max(r1, run[run.length - 1].rho);
      }
      for (const l of run) used.add(l);
      const at = (s: number, r: number): [number, number] => [ux * s + nx * r, uy * s + ny * r];
      out.push([at(s0, r0), at(s1, r0), at(s1, r1), at(s0, r1)]);
    }
  }
  return out;
}

/**
 * Thick lines cut where they run through a wall's fill: solid dark on both sides (`dark` gray or less, 2 to 2·`side` pixels out).
 * A gray-filled wall's face is traced right across the corner into the wall it meets — 245 Balsam, 2026-12-07:
 * the faces crossed instead of meeting, and Find walls stopped at every corner. A face has white on one side; a
 * stroke's center line white on both. Pieces under `minLen` page units go. `thin[i]`: line i is a hairline (kept).
 */
export function trimInFill(gray: Uint8Array, W: number, H: number, seg: number[], thin: number[], o: { scale: number; ox: number; oy: number }, dark = 215, side = 3, minLen = 1.5): { seg: number[]; thin: number[] } {
  const out: number[] = [], outThin: number[] = [];
  const px = (x: number, y: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= W || yi >= H ? 255 : gray[yi * W + xi];
  };
  for (let i = 0; i + 3 < seg.length; i += 4) {
    const k = i / 4;
    const [x1, y1, x2, y2] = [(seg[i] - o.ox) * o.scale, (seg[i + 1] - o.oy) * o.scale, (seg[i + 2] - o.ox) * o.scale, (seg[i + 3] - o.oy) * o.scale];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (thin[k] || len < 1) {
      out.push(seg[i], seg[i + 1], seg[i + 2], seg[i + 3]);
      outThin.push(thin[k] ?? 0);
      continue;
    }
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len, nx = -uy, ny = ux;
    const n = Math.ceil(len);
    let start = -1;
    const flush = (end: number) => {
      if (start < 0) return;
      const a = start / n, b = end / n;
      if ((b - a) * len >= minLen * o.scale) {
        out.push(seg[i] + (seg[i + 2] - seg[i]) * a, seg[i + 1] + (seg[i + 3] - seg[i + 1]) * a, seg[i] + (seg[i + 2] - seg[i]) * b, seg[i + 1] + (seg[i + 3] - seg[i + 1]) * b);
        outThin.push(0);
      }
      start = -1;
    };
    for (let t = 0; t <= n; t++) {
      const x = x1 + ux * Math.min(t, len), y = y1 + uy * Math.min(t, len);
      // (Solid both sides, every pixel 2 to 2·side out: drawing beside a face — a range, a counter — has white in it.)
      let inFill = true;
      for (let d = 2; d <= 2 * side && inFill; d++) inFill = px(x + nx * d, y + ny * d) <= dark && px(x - nx * d, y - ny * d) <= dark;
      if (inFill) flush(t);
      else if (start < 0) start = t;
    }
    flush(n);
  }
  return { seg: out, thin: outThin };
}

/**
 * Pieces of one wall face lined up: traced from a picture, a face can come back up to ¾" off from piece to piece
 * (245 Balsam, 2026-12-07: the left outside wall read 6½" here, 5⅜" there — and Find walls, which follows one
 * thickness, went off down the inside walls that size). Square lines within `tol` across of each other, and within
 * `gap` along, take their length-weighted mean across. Only for the thick lines: two faces of a wall are inches
 * apart, never this close.
 */
export function alignFaces(seg: number[], tol = 1.2, gap = 108): number[] {
  const out: number[] = [];
  const lists: { c: number; f: number; t: number }[][] = [[], []]; // level, plumb
  for (let i = 0; i + 3 < seg.length; i += 4) {
    const [x1, y1, x2, y2] = [seg[i], seg[i + 1], seg[i + 2], seg[i + 3]];
    if (Math.abs(y2 - y1) < 1e-6) lists[0].push({ c: y1, f: Math.min(x1, x2), t: Math.max(x1, x2) });
    else if (Math.abs(x2 - x1) < 1e-6) lists[1].push({ c: x1, f: Math.min(y1, y2), t: Math.max(y1, y2) });
    else out.push(x1, y1, x2, y2);
  }
  lists.forEach((list, w) => {
    list.sort((p, q) => p.c - q.c);
    const done = new Set<number>();
    for (let i = 0; i < list.length; i++) {
      if (done.has(i)) continue;
      // (Grown from this piece: any not yet taken within tol across of one in the group and within gap along.)
      const group = [i];
      done.add(i);
      for (let g = 0; g < group.length; g++) {
        const a = list[group[g]];
        for (let j = i + 1; j < list.length && list[j].c - a.c <= tol; j++) {
          if (done.has(j) || Math.abs(list[j].c - a.c) > tol) continue;
          const b = list[j];
          if (b.f > a.t + gap || a.f > b.t + gap) continue;
          group.push(j);
          done.add(j);
        }
        for (let j = i - 1; j >= 0 && a.c - list[j].c <= tol; j--) {
          if (done.has(j)) continue;
          const b = list[j];
          if (b.f > a.t + gap || a.f > b.t + gap) continue;
          group.push(j);
          done.add(j);
        }
      }
      let sw = 0, sc = 0;
      for (const k of group) {
        const len = Math.max(0.5, list[k].t - list[k].f);
        sw += len;
        sc += len * list[k].c;
      }
      const c = sc / sw;
      for (const k of group) {
        const { f, t } = list[k];
        if (w === 0) out.push(f, c, t, c);
        else out.push(c, f, c, t);
      }
    }
  });
  return out;
}

/**
 * The hairlines that run inside a wall's fill (solid dark both sides, as `trimInFill` reads it, along `share` of
 * their length or more): the line between a wall's layers — stud wall and its brick or stone. 245 Balsam,
 * 2026-12-07: without them a brick wall read as one 8¼" wall and a stone one 10", beside 6½" siding walls; with
 * them each reads as a stud wall and its veneer, as on a vector plan. Indexes into `seg` (by line).
 */
export function linesInFill(gray: Uint8Array, W: number, H: number, seg: number[], thin: number[], o: { scale: number; ox: number; oy: number }, dark = 215, side = 3, share = 0.8): Set<number> {
  const out = new Set<number>();
  const px = (x: number, y: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= W || yi >= H ? 255 : gray[yi * W + xi];
  };
  for (let i = 0; i + 3 < seg.length; i += 4) {
    if (!thin[i / 4]) continue;
    const [x1, y1, x2, y2] = [(seg[i] - o.ox) * o.scale, (seg[i + 1] - o.oy) * o.scale, (seg[i + 2] - o.ox) * o.scale, (seg[i + 3] - o.oy) * o.scale];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 3 * o.scale) continue;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len, nx = -uy, ny = ux;
    let inside = 0, n = 0;
    for (let t = 0; t <= len; t += 1, n++) {
      const x = x1 + ux * t, y = y1 + uy * t;
      let ok = true;
      for (let d = 2; d <= 2 * side && ok; d++) ok = px(x + nx * d, y + ny * d) <= dark && px(x - nx * d, y - ny * d) <= dark;
      if (ok) inside++;
    }
    if (inside >= share * n) out.add(i / 4);
  }
  return out;
}

/** Where a picture sheet is filled (a wall's gray), one cell per page unit. */
export type FillMask = { W: number; H: number; mask: Uint8Array };

/**
 * Cells of `into` (one per page unit) filled in this tile: most of the cell's pixels gray — lighter than ink, darker
 * than paper (`lo`–`hi`). Only cells whose middle falls in `keep` (tile pixels).
 */
export function markFill(gray: Uint8Array, W: number, H: number, o: { scale: number; ox: number; oy: number }, keep: [number, number, number, number], into: FillMask, lo = 60, hi = 200): void {
  const s = o.scale;
  const cx0 = Math.max(0, Math.ceil(o.ox + keep[0] / s - 0.5)), cy0 = Math.max(0, Math.ceil(o.oy + keep[1] / s - 0.5));
  const cx1 = Math.min(into.W - 1, Math.floor(o.ox + Math.min(W, keep[2]) / s - 0.5)), cy1 = Math.min(into.H - 1, Math.floor(o.oy + Math.min(H, keep[3]) / s - 0.5));
  for (let cy = cy0; cy <= cy1; cy++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const px0 = Math.floor((cx - o.ox) * s), py0 = Math.floor((cy - o.oy) * s);
      let n = 0, all = 0;
      for (let y = py0; y < py0 + s && y < H; y++)
        for (let x = px0; x < px0 + s && x < W; x++) {
          if (x < 0 || y < 0) continue;
          all++;
          const v = gray[y * W + x];
          if (v > lo && v < hi) n++;
        }
      if (all && n * 2 > all) into.mask[cy * into.W + cx] = 1;
    }
}

const filledAt = (f: FillMask, x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y);
  return i >= 0 && j >= 0 && i < f.W && j < f.H && f.mask[j * f.W + i] === 1;
};

/**
 * A picture sheet's window glass: the hairlines across a window (left out of its walls-only lines), so Find walls
 * measures through the window as it does on a drawn plan, and the outside stays out. A level or plumb hairline 1½'–20'
 * long, open (not gray) along most of it, that runs into a wall's gray fill at both ends for 10" or more — a wall
 * carrying on past the jamb. (A dimension line ending at a wall runs into it only a wall's thickness.) Windows side by
 * side meet at a post: the fill there is short, and another window's glass carries on in line past it — the run
 * counts on to the far wall. `all`: every traced line (`pictureLines`' `allOut`). 245 Balsam, 2026-12-07.
 */
export function glassLines(all: ArrayLike<number>, fill: FillMask, upf: number): number[] {
  const MIN = (10 / 12) * upf;
  const f = (x: number, y: number) => filledAt(fill, x, y);
  // How far the fill runs on from (x, y) heading (dx, dy) — this line or up to 3 units either side of it: glass can
  // sit along the wall's dark outer edge, off its gray (245 Balsam's bath window, 2026-12-08).
  const SIDE = 3;
  const runIn = (x: number, y: number, dx: number, dy: number) => {
    let t = 1;
    for (; t <= MIN + 2; t++) {
      let any = false;
      for (let q = -SIDE; q <= SIDE && !any; q++) any = f(x + dx * t + dy * q, y + dy * t - dx * q);
      if (!any) break;
    }
    return t - 1;
  };
  type L = { x1: number; y1: number; x2: number; y2: number; L: number; ux: number; uy: number; i: number };
  const thin: L[] = [];
  for (let i = 0; i + 3 < all.length; i += 4) {
    const [x1, y1, x2, y2] = [all[i], all[i + 1], all[i + 2], all[i + 3]];
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L < 0.5 * upf || L > 20 * upf) continue;
    const [ux, uy] = [(x2 - x1) / L, (y2 - y1) / L];
    if (Math.min(Math.abs(ux), Math.abs(uy)) > 0.02) continue;
    thin.push({ x1, y1, x2, y2, L, ux, uy, i });
  }
  // From an end heading (dx, dy): a wall's fill running on, or a post's short fill and then more glass in line.
  const reach = (x: number, y: number, dx: number, dy: number, depth: number, chain: L[]): boolean => {
    for (let s = -2; s <= 3; s++) {
      const [px, py] = [x + dx * s, y + dy * s];
      const t = runIn(px, py, dx, dy);
      if (t >= MIN) return true;
      if (t < 2 || depth >= 6) continue;
      const rho = -dy * px + dx * py, at = dx * px + dy * py;
      for (const l of thin) {
        if (Math.abs(l.ux * dx + l.uy * dy) < 0.98 || Math.abs(-dy * l.x1 + dx * l.y1 - rho) > 1.2) continue;
        const [a, b] = [dx * l.x1 + dy * l.y1, dx * l.x2 + dy * l.y2];
        const near = Math.min(a, b);
        if (near < at + t - 2 || near > at + t + 4) continue;
        const [fx, fy] = a > b ? [l.x1, l.y1] : [l.x2, l.y2];
        chain.push(l);
        if (reach(fx, fy, dx, dy, depth + 1, chain)) return true;
        chain.pop();
      }
    }
    return false;
  };
  const out: number[] = [];
  const took = new Set<number>();
  for (const l of thin) {
    if (l.L < 1.5 * upf) continue;
    // Open along it — and that far either side too: a line hugging a wall's face isn't glass.
    let open = 0;
    for (let k = 1; k < 10; k++) {
      const [px, py] = [l.x1 + (l.ux * l.L * k) / 10, l.y1 + (l.uy * l.L * k) / 10];
      let any = false;
      for (let q = -SIDE; q <= SIDE && !any; q++) any = f(px - l.uy * q, py + l.ux * q);
      if (!any) open++;
    }
    if (open < 6) continue;
    const chain: L[] = [];
    if (reach(l.x2, l.y2, l.ux, l.uy, 0, chain) && reach(l.x1, l.y1, -l.ux, -l.uy, 0, chain))
      for (const c of [l, ...chain])
        if (!took.has(c.i)) {
          took.add(c.i);
          out.push(c.x1, c.y1, c.x2, c.y2);
        }
  }
  return out;
}

/**
 * A picture sheet's openings closed, for telling outside from in (not walls to measure): wherever a gray wall band
 * stops and starts again in line 2'–20' on (a door, a garage door, a slider), its two edges drawn across the gap.
 * Each side at least 1' of band, 3 or more cells deep there (a band, not a line). Level and plumb only.
 * 245 Balsam, 2026-12-07: the outside came in through the garage door and the patio's sliders.
 */
export function closingLines(fill: FillMask, upf: number): number[] {
  const { W, H } = fill;
  const F = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && fill.mask[y * W + x] === 1;
  const [minRun, minGap, maxGap] = [upf, 2 * upf, 20 * upf];
  const out: number[] = [];
  for (const horiz of [true, false]) {
    const [A, B] = horiz ? [H, W] : [W, H];
    const f = horiz ? (a: number, b: number) => F(b, a) : (a: number, b: number) => F(a, b);
    const deep = (a: number, b: number) => {
      let n = 0;
      for (let d = -4; d <= 4; d++) if (f(a + d, b)) n++;
      return n >= 3;
    };
    const gaps: { a: number; from: number; to: number }[] = [];
    for (let a = 0; a < A; a++) {
      let prev: [number, number] | null = null;
      for (let b = 0; b < B; ) {
        if (!f(a, b)) {
          b++;
          continue;
        }
        let e = b;
        while (e < B && f(a, e)) e++;
        const gap = prev ? b - prev[1] : 0;
        if (prev && gap >= minGap && gap <= maxGap && prev[1] - prev[0] >= minRun && e - b >= minRun && deep(a, prev[1] - 2) && deep(a, b + 1)) gaps.push({ a, from: prev[1], to: b });
        prev = [b, e];
        b = e;
      }
    }
    // A gap's rows, one after the next (ends within 3 cells): the band's two edges across it.
    gaps.sort((x, y) => x.from - y.from || x.a - y.a);
    const used = new Uint8Array(gaps.length);
    gaps.forEach((g, i) => {
      if (used[i]) return;
      used[i] = 1;
      let last = g;
      for (let j = i + 1; j < gaps.length && gaps[j].from - g.from <= 3; j++)
        if (!used[j] && gaps[j].a === last.a + 1 && Math.abs(gaps[j].to - g.to) <= 3) {
          used[j] = 1;
          last = gaps[j];
        }
      if (last.a - g.a < 2) return;
      const [from, to] = [Math.max(g.from, last.from), Math.min(g.to, last.to)];
      for (const a of [g.a, last.a + 1]) out.push(...(horiz ? [from, a, to, a] : [a, from, a, to]));
    });
  }
  return out;
}

/**
 * A click on a window's glass (picture sheets): the glass reads as a thin wall of its own. Moved along the glass, past
 * its end (and any more glass in line — mullions), half a foot into the wall beside it.
 */
export function offGlass(click: [number, number], glass: ArrayLike<number>, upf: number, fill?: FillMask): [number, number] {
  const reach = 0.75 * upf;
  let best: { x1: number; y1: number; ux: number; uy: number; d: number } | null = null;
  const segs: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let i = 0; i + 3 < glass.length; i += 4) segs.push({ x1: glass[i], y1: glass[i + 1], x2: glass[i + 2], y2: glass[i + 3] });
  for (const g of segs) {
    const L = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
    if (!(L > 0)) continue;
    const [ux, uy] = [(g.x2 - g.x1) / L, (g.y2 - g.y1) / L];
    const t = (click[0] - g.x1) * ux + (click[1] - g.y1) * uy;
    const d = Math.abs(-(click[0] - g.x1) * uy + (click[1] - g.y1) * ux);
    if (t >= -1 && t <= L + 1 && d <= reach && (!best || d < best.d)) best = { x1: g.x1, y1: g.y1, ux, uy, d };
  }
  if (!best) return click;
  const { x1, y1, ux, uy } = best;
  // Along this glass's line: every piece of glass in line with it (mullions between), as stretches.
  const along = (x: number, y: number) => (x - x1) * ux + (y - y1) * uy;
  const across = (x: number, y: number) => -(x - x1) * uy + (y - y1) * ux;
  const spans = segs
    .filter((g) => Math.abs(across(g.x1, g.y1)) <= reach && Math.abs(across(g.x2, g.y2)) <= reach)
    .map((g) => [Math.min(along(g.x1, g.y1), along(g.x2, g.y2)), Math.max(along(g.x1, g.y1), along(g.x2, g.y2))])
    .sort((a, b) => a[0] - b[0]);
  const t0 = along(click[0], click[1]);
  let lo = t0, hi = t0;
  for (let changed = true; changed; ) {
    changed = false;
    for (const [a, b] of spans) if (a <= hi + 0.75 * upf && b >= lo - 0.75 * upf && (a < lo || b > hi)) { lo = Math.min(lo, a); hi = Math.max(hi, b); changed = true; }
  }
  const dir = t0 - lo <= hi - t0 ? -1 : 1;
  let t = dir < 0 ? lo - 0.5 * upf : hi + 0.5 * upf;
  // Onto the wall's gray band, in its middle (the glass sits in the wall's middle when there's no fill map).
  const inLine = segs.filter((g) => Math.abs(across(g.x1, g.y1)) <= reach && Math.abs(across(g.x2, g.y2)) <= reach);
  let off = inLine.reduce((s, g) => s + (across(g.x1, g.y1) + across(g.x2, g.y2)) / 2, 0) / inLine.length;
  const pt = (a: number, o: number) => [x1 + ux * a - uy * o, y1 + uy * a + ux * o] as [number, number];
  if (fill) {
    const band = (a: number) => {
      const cells: number[] = [];
      for (let o = off - reach; o <= off + reach; o += 0.5) if (filledAt(fill, ...pt(a, o))) cells.push(o);
      return cells.length >= 3 ? cells : null;
    };
    for (let k = 0; k < 2 * upf; k++, t += dir * 0.5) {
      const b = band(t);
      if (!b) continue;
      // (The run of fill nearest the glass's line.)
      const near = b.reduce((m, o) => (Math.abs(o - off) < Math.abs(m - off) ? o : m), b[0]);
      let a0 = near, a1 = near;
      while (b.includes(a0 - 0.5)) a0 -= 0.5;
      while (b.includes(a1 + 0.5)) a1 += 0.5;
      off = (a0 + a1) / 2;
      t += dir * 0.25 * upf;
      break;
    }
  }
  return pt(t, off);
}
