import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { feetOf, recommendScale, scaleFromDimensions, scalesInText } from "./scale-recommend";
import { quarterCircleRadius } from "../app/(app)/projects/[id]/takeoff/[planId]/_components/pdf-vectors";

/** Door swings of these widths (inches), drawn at paper inches per foot → radii in page units. */
const doors = (ipf: number, widths: number[]) => widths.map((w) => (w / 12) * ipf * 72);
const many = (n: number, xs: number[]) => Array.from({ length: n }, () => xs).flat();
/** Lettering: lots of little curves, at every scale. */
const lettering = many(100, [3.5, 4, 4.5]);

describe("recommended scale", () => {
  it("reads a scale note in the sheet's text — however it's written", () => {
    assert.deepEqual(scalesInText(`MAIN FLOOR  SCALE: 3/16" = 1'-0"`), [3 / 16]);
    assert.deepEqual(scalesInText(`1/4"=1'`), [1 / 4]);
    assert.deepEqual(scalesInText(`1-1/2" = 1'-0"`), [1.5]);
    assert.deepEqual(scalesInText(`SITE PLAN 1" = 20'`), [1 / 20]);
    // Billot's elevations: the 1 over the 4, no slash in the text.
    assert.deepEqual(scalesInText(`FRONT ELEVATION  SC:   1  4 " = 1'-0"`), [1 / 4]);
    assert.deepEqual(scalesInText(`12'-6" x 14'-0" BEDROOM`), []);
  });

  it("goes by the door swings when there's no note: they land on real door widths at one scale", () => {
    // Bryant: 24", 28" and 32" doors drawn at 3/16".
    const r = recommendScale({ arcRadii: [...lettering, ...many(8, doors(3 / 16, [24, 28, 32]))], text: "" });
    assert.equal(r?.label, `3/16" = 1'-0"`);
    assert.match(r!.why, /24 door swings/);
    // Stoute: 24", 32" and 28" at 1/4".
    assert.equal(recommendScale({ arcRadii: [...lettering, ...many(5, doors(1 / 4, [24, 32, 28]))], text: "" })?.label, `1/4" = 1'-0"`);
  });

  it("recommends nothing unless it's clear", () => {
    assert.equal(recommendScale({ arcRadii: lettering, text: "" }), null, "no doors, no note");
    assert.equal(recommendScale({ arcRadii: doors(3 / 16, [24, 32, 36, 28]), text: "" }), null, "only a few doors (an elevation's arches can fake that many)");
    assert.equal(recommendScale({ arcRadii: [], text: `PLAN 1/4" = 1'-0"  DETAIL 1/2" = 1'-0"` }), null, "two drawings at two scales");
    assert.equal(
      recommendScale({ arcRadii: many(8, doors(3 / 16, [24, 28, 32])), text: `SCALE: 1/4" = 1'-0"` }),
      null,
      "the note and the doors disagree",
    );
  });

  it("says why, and agrees when both clues do", () => {
    const r = recommendScale({ arcRadii: many(8, doors(1 / 4, [24, 30, 36])), text: `SCALE 1/4" = 1'-0"` });
    assert.equal(r?.label, `1/4" = 1'-0"`);
    assert.equal(r?.why, `The sheet says 1/4" = 1'-0", and its door swings match.`);
  });
});

describe("door swing radius", () => {
  it("finds a quarter circle's radius from the curve, and skips anything else", () => {
    // A quarter circle of radius 30 around (100, 100), from (130, 100) to (100, 130): control points at k·r.
    const k = 0.5523 * 30;
    assert.ok(Math.abs(quarterCircleRadius([130, 100], [130, 100 + k], [100 + k, 130], [100, 130])! - 30) < 0.01);
    // A half circle's worth of turn, or a wobbly S-curve: not a door swing.
    assert.equal(quarterCircleRadius([0, 0], [10, 20], [20, -20], [30, 0]), null);
  });
});

describe("scale from the written dimensions", () => {
  it("reads feet-and-inches dimensions", () => {
    assert.equal(feetOf(`12'-7"`), 12 + 7 / 12);
    assert.equal(feetOf(`39'-3 1/8"`), 39 + (3 + 1 / 8) / 12);
    assert.equal(feetOf(`14'`), 14);
    assert.equal(feetOf(`2'-6"`), null); // too short to go on
    assert.equal(feetOf(`3068`), null);
    assert.equal(feetOf(`BEDROOM 2`), null);
  });

  // A chain of dimensions along one line, each between ticks, its text above the middle — at `upf` units per foot.
  const chain = (upf: number, feet: number[]) => {
    const segs: number[] = [];
    const texts: { str: string; box: [number, number, number, number] }[] = [];
    let x = 100;
    const y = 500;
    segs.push(x, y, x + feet.reduce((a, b) => a + b, 0) * upf, y); // the dimension line
    for (const f of [0, ...feet]) {
      x += f * upf;
      segs.push(x - 2, y + 2, x + 2, y - 2); // a tick
      segs.push(x, y + 6, x, y - 30); // an extension line (it runs on up to the wall)
    }
    x = 100;
    for (const f of feet) {
      const mid = x + (f * upf) / 2;
      texts.push({ str: `${f}'`, box: [mid - 6, y - 7, mid + 6, y - 1] });
      x += f * upf;
    }
    return { segs: new Float32Array(segs), texts };
  };

  it("measures each dimension between its ticks: a chain on one line", () => {
    const { segs, texts } = chain(18, [12, 14, 8, 10, 6]);
    assert.ok(Math.abs(scaleFromDimensions(texts, segs)! - 18) < 0.05);
  });

  it("one dimension repeated (ceiling heights on sections) isn't a scale", () => {
    const { segs, texts } = chain(16, [9, 9, 9, 9, 9]);
    assert.equal(scaleFromDimensions(texts, segs), null);
  });

  it("a 1/4\" plan printed on letter paper: the dimensions say the page as it is", () => {
    const { segs, texts } = chain(5.5, [12, 14, 8, 10, 6]);
    assert.ok(Math.abs(scaleFromDimensions(texts, segs)! - 5.5) < 0.05);
  });

  it("too few dimensions: nothing", () => {
    const { segs, texts } = chain(18, [12, 14]);
    assert.equal(scaleFromDimensions(texts, segs), null);
  });

  it("no recommendation when the dimensions fit no standard scale (110 Temporary Lane), or another one", () => {
    const note = `FLOOR PLAN  SCALE: 1/4" = 1'-0"`;
    assert.equal(recommendScale({ arcRadii: [], text: note })?.label, `1/4" = 1'-0"`);
    assert.equal(recommendScale({ arcRadii: [], text: note, dimensionsUpf: 5.49 }), null);
    assert.equal(recommendScale({ arcRadii: [], text: note, dimensionsUpf: 13.5 }), null);
    assert.equal(recommendScale({ arcRadii: [], text: note, dimensionsUpf: 18.1 })?.label, `1/4" = 1'-0"`);
  });

  it("the dimensions alone are enough", () => {
    const r = recommendScale({ arcRadii: [], text: "", dimensionsUpf: 13.45 });
    assert.equal(r?.label, `3/16" = 1'-0"`);
    assert.match(r!.why, /dimensions/);
  });
});
