import { PDF_UNITS_PER_INCH, PRESET_SCALES } from "./takeoff";

/**
 * A sheet's recommended scale — a suggestion only: it's marked "Recommended" in the scale list
 * and the contractor picks it (or not). Nothing is set by itself. When it isn't clear, there's
 * no recommendation at all — a wrong one is worse than none.
 *
 * Three clues, read off the PDF:
 * 1. The scale note, when the PDF has it as real text ("SCALE: 1/4" = 1'-0"").
 * 2. Door swings: each is a quarter circle whose radius is the door's width, and doors come in
 *    a few widths (24" to 36"). At the right scale they land on those widths; at the wrong one
 *    they mostly don't. (Most CAD plans draw their lettering as lines, so the note can't be read.)
 * 3. The written dimensions: a "12'-7"" centred on a line between its ticks or extension lines is that line's real
 *    length, so the dimensions together say the scale (`scaleFromDimensions`). Unlike a note, they can't be wrong
 *    about a page printed smaller (a 1/4" plan on letter paper — 110 Temporary Lane, 2026-12-04).
 * When two speak and disagree, there's no recommendation; nor when the dimensions say no standard scale at all
 * (the page was printed smaller or bigger: it's calibrated off a dimension).
 */

export type ScaleClues = {
  /** Radii of the quarter-circle arcs drawn on the sheet, in page units. */
  arcRadii: number[];
  /** The sheet's text, if the PDF has any. */
  text: string;
  /** The scale the written dimensions say, page units per foot (`scaleFromDimensions`), when they say one. */
  dimensionsUpf?: number | null;
};

export type ScaleRecommendation = { label: string; paperInchesPerFoot: number; why: string };

/** The scales floor plans are drawn at — door swings are only looked for at these. */
const PLAN_SCALES = PRESET_SCALES.filter((s) => s.label.endsWith(`= 1'-0"`) && s.paperInchesPerFoot <= 1 / 2);

/** Door leaf widths, inches. */
const DOOR_WIDTHS = [24, 28, 30, 32, 34, 36];
const DOOR_TOLERANCE = 0.75;
/** Fewer door swings than this landing on real widths isn't enough to go on (an elevation's arches can fake a few). */
const MIN_DOORS = 6;
/** Arcs this size (real inches, at a given scale) could be doors; smaller are lettering, bigger aren't doors. */
const DOOR_RANGE: [number, number] = [18, 48];

const upfOf = (paperInchesPerFoot: number) => paperInchesPerFoot * PDF_UNITS_PER_INCH;

/** "3/16" = 1'-0"" style notes in the sheet's text → the preset each one names. */
export function scalesInText(text: string) {
  const found: number[] = [];
  const t = text.replace(/[”″]/g, '"').replace(/[’′]/g, "'");
  // 3/16" = 1'-0"  ·  1/4"=1'  ·  1-1/2" = 1'-0"  ·  1" = 1'-0"
  for (const m of t.matchAll(/(\d+)(?:\s*-\s*(\d+)\s*\/\s*(\d+)|\s*\/\s*(\d+))?\s*("|''|in\.?)\s*=\s*1\s*('|ft\.?|'-0"?)/gi)) {
    const whole = Number(m[1]);
    const value = m[2] ? whole + Number(m[2]) / Number(m[3]) : m[4] ? whole / Number(m[4]) : whole;
    const preset = PRESET_SCALES.find((s) => Math.abs(s.paperInchesPerFoot - value) < 1e-9);
    if (preset) found.push(preset.paperInchesPerFoot);
  }
  // A stacked fraction: the 1 over the 4 with no slash in the text ("SC: 1 4 " = 1'-0"").
  for (const m of t.matchAll(/(?<![\d/-])(\d)\s+(\d{1,2})\s*("|'')\s*=\s*1\s*('|ft\.?|'-0"?)/gi)) {
    const value = Number(m[1]) / Number(m[2]);
    const preset = Number(m[1]) < Number(m[2]) ? PRESET_SCALES.find((s) => Math.abs(s.paperInchesPerFoot - value) < 1e-9) : undefined;
    if (preset) found.push(preset.paperInchesPerFoot);
  }
  // 1" = 20'
  for (const m of t.matchAll(/1\s*("|in\.?)\s*=\s*(\d+)\s*('|ft\.?)(?!\s*-\s*[1-9])/gi)) {
    const feet = Number(m[2]);
    if (feet <= 1) continue;
    const preset = PRESET_SCALES.find((s) => Math.abs(s.paperInchesPerFoot - 1 / feet) < 1e-9);
    if (preset) found.push(preset.paperInchesPerFoot);
  }
  return found;
}

/** How well the door swings fit a scale: doors landing on a real width, squared, over the door-sized arcs. */
function doorFit(radii: number[], paperInchesPerFoot: number) {
  const upf = upfOf(paperInchesPerFoot);
  let doors = 0;
  let fits = 0;
  for (const r of radii) {
    const inches = (r / upf) * 12;
    if (inches < DOOR_RANGE[0] || inches > DOOR_RANGE[1]) continue;
    doors++;
    if (DOOR_WIDTHS.some((w) => Math.abs(inches - w) <= DOOR_TOLERANCE)) fits++;
  }
  return { fits, doors, score: doors ? (fits * fits) / doors : 0 };
}

function byDoors(radii: number[]): { paperInchesPerFoot: number; fits: number } | null {
  const ranked = PLAN_SCALES.map((s) => ({ s, ...doorFit(radii, s.paperInchesPerFoot) })).sort((a, b) => b.score - a.score);
  const [best, next] = ranked;
  // Clear only: enough doors land on real widths, most of the door-sized arcs do, and no other scale comes close.
  if (!best || best.fits < MIN_DOORS || best.fits < best.doors * 0.6 || (next && best.score < next.score * 2.5)) return null;
  return { paperInchesPerFoot: best.s.paperInchesPerFoot, fits: best.fits };
}

function byText(text: string): number | null {
  const found = scalesInText(text);
  if (!found.length) return null;
  const counts = new Map<number, number>();
  for (const f of found) counts.set(f, (counts.get(f) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // Several drawings at different scales on one sheet (a plan and its details): only when one is most of them.
  if (ranked.length > 1 && ranked[0][1] < ranked[1][1] * 2) return null;
  return ranked[0][0];
}

const labelOf = (paperInchesPerFoot: number) => PRESET_SCALES.find((s) => s.paperInchesPerFoot === paperInchesPerFoot)!.label;

export function recommendScale(clues: ScaleClues): ScaleRecommendation | null {
  const fromText = byText(clues.text);
  const fromDoors = byDoors(clues.arcRadii);
  if (fromText !== null && fromDoors !== null && fromText !== fromDoors.paperInchesPerFoot) return null;
  if (clues.dimensionsUpf) {
    // The dimensions measure the page as it is: no standard scale fits (printed smaller), or another one than the
    // note or the doors say → no recommendation.
    const fit = PRESET_SCALES.find((s) => Math.abs(upfOf(s.paperInchesPerFoot) / clues.dimensionsUpf! - 1) <= 0.03);
    if (!fit) return null;
    if ((fromText !== null && fromText !== fit.paperInchesPerFoot) || (fromDoors && fromDoors.paperInchesPerFoot !== fit.paperInchesPerFoot)) return null;
    if (fromText === null && !fromDoors) return { label: fit.label, paperInchesPerFoot: fit.paperInchesPerFoot, why: "The sheet's written dimensions match it." };
  }
  if (fromText !== null) {
    const label = labelOf(fromText);
    return { label, paperInchesPerFoot: fromText, why: `The sheet says ${label}${fromDoors ? ", and its door swings match" : ""}.` };
  }
  if (fromDoors) {
    const label = labelOf(fromDoors.paperInchesPerFoot);
    return { label, paperInchesPerFoot: fromDoors.paperInchesPerFoot, why: `At this scale, ${fromDoors.fits} door swings match standard door widths (24" to 36").` };
  }
  return null;
}

/** A written dimension's length in feet ("12'-7"", "39'-3 1/8"", "14'") — 4' or more; null for anything else. */
export function feetOf(str: string): number | null {
  const t = str.replace(/[”″]/g, '"').replace(/[’′]/g, "'").replace(/\s+/g, " ").trim();
  const m = t.match(/^(\d{1,3})\s*'\s*(?:-?\s*(\d{1,2})(?:\s+(\d)\/(\d{1,2}))?\s*"?)?$/);
  if (!m) return null;
  const ft = Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0) + (m[3] ? Number(m[3]) / Number(m[4]) / 12 : 0);
  return ft >= 4 ? ft : null;
}

type Box = [number, number, number, number];

/**
 * The scale a sheet's written dimensions say (page units per foot), or null. Each dimension is read off the line it's
 * written along: the line's stretch between the marks that end it (ticks, arrowheads, or extension lines that stop
 * just past it — not other dimensions' extension lines running on through), with the text in its middle. Four or
 * more agreeing within 3%, and they're 40% or more of what was read. Tried on every marked sheet 2026-12-04: 29
 * agreed with the scale set, none disagreed but 110 Temporary Lane (a 1/4" plan printed on letter paper).
 */
export function scaleFromDimensions(texts: { str: string; box: Box }[], segs: Float32Array | number[]): number | null {
  const dims = texts.map((t) => ({ t, ft: feetOf(t.str) })).filter((d) => d.ft !== null).slice(0, 600);
  if (dims.length < 4) return null;
  // The lines filed once: straight ones by where they run (rows, ¼ unit), the rest by the band they cross (8 units).
  const B = 8;
  const index = (horiz: boolean) => {
    const rows = new Map<number, [number, number][]>();
    const cross = new Map<number, number[]>();
    for (let i = 0; i + 3 < segs.length; i += 4) {
      const [u0, u1, v0, v1] = horiz ? [segs[i], segs[i + 2], segs[i + 1], segs[i + 3]] : [segs[i + 1], segs[i + 3], segs[i], segs[i + 2]];
      if (Math.abs(v0 - v1) <= 0.2) {
        const k = Math.round(v0 * 4);
        const row = rows.get(k) ?? [];
        row.push([Math.min(u0, u1), Math.max(u0, u1)]);
        rows.set(k, row);
      } else if (Math.abs(v1 - v0) >= 0.3) {
        for (let b = Math.floor(Math.min(v0, v1) / B); b <= Math.floor(Math.max(v0, v1) / B); b++) {
          const list = cross.get(b) ?? [];
          list.push(i);
          cross.set(b, list);
        }
      }
    }
    for (const row of rows.values()) row.sort((a, b) => a[0] - b[0]);
    return { rows, cross };
  };
  const along = { h: null as ReturnType<typeof index> | null, v: null as ReturnType<typeof index> | null };
  const votes: { upf: number; ft: number }[] = [];
  for (const { t, ft } of dims) {
    const [x0, y0, x1, y1] = t.box;
    const w = x1 - x0, h = y1 - y0;
    const horiz = w >= h;
    const { rows, cross } = horiz ? (along.h ??= index(true)) : (along.v ??= index(false));
    const tall = horiz ? h : w, half = (horiz ? w : h) / 2;
    const c = horiz ? (x0 + x1) / 2 : (y0 + y1) / 2, mid = horiz ? (y0 + y1) / 2 : (x0 + x1) / 2;
    let best: number | null = null;
    // Lines along the text, through it or within about 1.5 text heights of it.
    for (let k = Math.round((mid - 1.6 * tall) * 4); k <= Math.round((mid + 1.6 * tall) * 4); k++) {
      const pieces = rows.get(k);
      if (!pieces) continue;
      const v = k / 4;
      // Pieces that touch, or leave a gap about as wide as the text (a line broken for its label), are one line.
      const runs: [number, number][] = [];
      for (const p of pieces) {
        const last = runs[runs.length - 1];
        if (last && p[0] <= last[1] + 2.4 * half + 3) last[1] = Math.max(last[1], p[1]);
        else runs.push([p[0], p[1]]);
      }
      for (const [a, b] of runs) {
        // (A dimension line is longer than its text — not the box drawn around the text.)
        if (b - a < 3 * half || c < a - 1 || c > b + 1) continue;
        const cuts = [a, b];
        const b0 = Math.floor((v - 0.3) / B), b1 = Math.floor((v + 0.3) / B);
        for (const i of b0 === b1 ? (cross.get(b0) ?? []) : [...new Set([...(cross.get(b0) ?? []), ...(cross.get(b1) ?? [])])]) {
          const [u0, u1, v0, v1] = horiz ? [segs[i], segs[i + 2], segs[i + 1], segs[i + 3]] : [segs[i + 1], segs[i + 3], segs[i], segs[i + 2]];
          if (Math.min(v0, v1) > v + 0.3 || Math.max(v0, v1) < v - 0.3) continue;
          // Only what ends this dimension: a tick, an arrowhead's stroke, or an extension line that stops just past
          // the line — not other dimensions' extension lines running on through it.
          if (Math.min(Math.abs(v0 - v), Math.abs(v1 - v)) > 2.5 * tall) continue;
          const u = u0 + ((u1 - u0) * (v - v0)) / (v1 - v0);
          if (Math.abs(u - c) <= half + 1.5) continue; // the box drawn around the text
          if (u > a - 0.5 && u < b + 0.5) cuts.push(u);
        }
        const lo = Math.max(...cuts.filter((u) => u < c - 0.3 * half));
        const hi = Math.min(...cuts.filter((u) => u > c + 0.3 * half));
        if (!isFinite(lo) || !isFinite(hi) || hi - lo < 1.2 * half) continue;
        // The text sits in the middle of its stretch.
        if (Math.abs((lo + hi) / 2 - c) > 0.15 * (hi - lo) + 1.5) continue;
        best = (hi - lo) / ft!;
      }
    }
    if (best) votes.push({ upf: best, ft: ft! });
  }
  if (votes.length < 4) return null;
  let top = { upf: 0, n: 0 };
  for (const v of votes) {
    const n = votes.filter((x) => Math.abs(x.upf / v.upf - 1) <= 0.03).length;
    if (n > top.n) top = { upf: v.upf, n };
  }
  if (top.n < 4 || top.n < 0.4 * votes.length) return null;
  const near = votes.filter((x) => Math.abs(x.upf / top.upf - 1) <= 0.03);
  // At least three different lengths: one dimension repeated on a section isn't a scale (104 Rustic Lane, 2026-12-04).
  if (new Set(near.map((x) => Math.round(x.ft * 48))).size < 3) return null;
  return near.reduce((a, b) => a + b.upf, 0) / near.length;
}
