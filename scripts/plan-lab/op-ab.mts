// @ts-nocheck
/**
 * Plan lab: old vs new Find openings on every opening the user has drawn (any sheet). For each: clicks at 5 spots along
 * it (best answer kept), right = both ends within 2"; and 2 clicks on the wall 2' past its ends — anything found there
 * that isn't one of the user's openings is a made-up opening. OLD = module path (default opening-detect/_oldop.ts).
 *   npx tsx scripts/plan-lab/op-ab.mts
 */
import "dotenv/config";
import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractSegments } from "../../src/app/(app)/projects/[id]/takeoff/[planId]/_components/pdf-vectors";
const { findOpening: NEW } = await import(process.env.NEW ?? "../../src/lib/opening-detect/index.ts");
const { findOpening: OLD } = await import(process.env.OLD ?? "../../src/lib/opening-detect/_oldop.ts");
const db = new PrismaClient({ datasources: { db: { url: process.env.SYSTEM_DATABASE_URL ?? process.env.DATABASE_URL } } });
const ms = await db.takeoffMeasurement.findMany({ where: { condition: { type: "OPENING" }, ...(process.env.SHEET ? { sheetId: process.env.SHEET } : {}) }, select: { sheetId: true, points: true } });
const bySheet = new Map();
for (const m of ms) { const p = JSON.parse(m.points).map((q) => [q.x ?? q[0], q.y ?? q[1]]); if (p.length < 2) continue; if (!bySheet.has(m.sheetId)) bySheet.set(m.sheetId, []); bySheet.get(m.sheetId).push(p.slice(0, 2)); }
const sheets = await db.takeoffSheet.findMany({ where: { id: { in: [...bySheet.keys()] }, unitsPerFoot: { not: null } }, select: { id: true, pageNumber: true, unitsPerFoot: true, plan: { select: { name: true, file: { select: { storagePath: true } } } } } });
await db.$disconnect();
const T = { old: { ok: 0, fake: 0 }, new: { ok: 0, fake: 0 } }; let n = 0, w = 0;
const better = [], worse = [], fakeNew = [], fakeGone = [];
for (const s of sheets.filter((_, i) => i % Number(process.env.SHARDS ?? 1) === Number(process.env.SHARD ?? 0))) {
  let page; try { page = await (await pdfjs.getDocument({ data: new Uint8Array(readFileSync("uploads/" + s.plan.file.storagePath)), verbosity: 0 }).promise).getPage(s.pageNumber); } catch { continue; }
  const fills = [], doors = []; const segs = await extractSegments(pdfjs, page, undefined, fills, doors);
  const upf = s.unitsPerFoot, inch = upf / 12, o = { unitsPerFoot: upf, swings: doors };
  const U = bySheet.get(s.id);
  const offOf = (r, a, b) => Math.min(Math.max(Math.hypot(r.a[0] - a[0], r.a[1] - a[1]), Math.hypot(r.b[0] - b[0], r.b[1] - b[1])), Math.max(Math.hypot(r.a[0] - b[0], r.a[1] - b[1]), Math.hypot(r.b[0] - a[0], r.b[1] - a[1]))) / inch;
  const isUser = (r) => U.some(([a, b]) => offOf(r, a, b) <= 3);
  for (const [a, b] of U) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 6 * inch)) continue;
    n++;
    const res = {};
    for (const [k, f] of [["old", OLD], ["new", NEW]]) {
      let best = 999;
      for (const t of [0.5, 0.3, 0.7, 0.2, 0.8]) { const r = f(segs, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], o); if (r) best = Math.min(best, offOf(r, a, b)); }
      res[k] = best;
      if (best <= 2) T[k].ok++;
      // On the wall past each end.
      const [ux, uy] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (const [p, d] of [[a, -1], [b, 1]]) {
        const q = [p[0] + ux * d * 24 * inch, p[1] + uy * d * 24 * inch];
        const r = f(segs, q, o);
        if (r && !isUser(r)) { T[k].fake++; if (k === "new") fakeNew.push(`${s.plan.name} p${s.pageNumber} at ${q.map(Math.round)} ${r.widthIn.toFixed(0)}"`); }
      }
    }
    const tag = `${s.plan.name} p${s.pageNumber} [${a.map(Math.round)}]-[${b.map(Math.round)}] old ${res.old === 999 ? "none" : res.old.toFixed(1)} new ${res.new === 999 ? "none" : res.new.toFixed(1)}`;
    if (process.env.MISSES && res.new > 2) console.log("MISS", tag);
    if (res.old > 2 && res.new <= 2) better.push(tag);
    if (res.old <= 2 && res.new > 2) worse.push(tag);
  }
}
console.log(`openings ${n}: right old ${T.old.ok}, new ${T.new.ok}; made-up on walls old ${T.old.fake}, new ${T.new.fake}`);
console.log("BETTER", better.length); for (const x of better) console.log("  " + x);
console.log("WORSE", worse.length); for (const x of worse) console.log("  " + x);
console.log("MADE-UP (new)", fakeNew.length); for (const x of fakeNew.slice(0, 60)) console.log("  " + x);
