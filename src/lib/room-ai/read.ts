/**
 * Reads a sheet picture with the room AI, in overlapping pieces (a whole big sheet at once is more memory than a
 * browser gives a page). Pieces of 1024 px with 192 px of plan around each agree with a whole-sheet read on
 * 99%+ of pixels (Plan Lab, 2026-11-16).
 */
import { ROOM_AI_PX_PER_INCH, type RoomAiMap } from "./index";

/** Runs the model on one piece: gray 0–255 (h×w, both multiples of 32) → one class per pixel. */
export type RunPiece = (gray: Float32Array, w: number, h: number) => Promise<Uint8Array>;

const T = 1024, M = 192;

/** Classes for a whole gray picture (W×H, 0–255). `whole`: up to this many pixels are read in one go. */
export async function readPicture(gray: Uint8Array, W: number, H: number, run: RunPiece, whole = 0, share?: [number, number]): Promise<Uint8Array> {
  const out = new Uint8Array(W * H);
  if (W * H <= whole && !share) {
    // In one go (a normal sheet on a graphics card): a quarter of the work of overlapping pieces.
    const w = Math.ceil(W / 32) * 32, h = Math.ceil(H / 32) * 32;
    const all = new Float32Array(w * h).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) all[y * w + x] = gray[y * W + x];
    const cls = await run(all, w, h);
    for (let y = 0; y < H; y++) out.set(cls.subarray(y * w, y * w + W), y * W);
    return out;
  }
  const side = T + 2 * M;
  const piece = new Float32Array(side * side);
  // (`share` [k, n]: several readers split one picture — this one reads every nth piece with line work, from the
  // kth; the rest of its answer is left 0.)
  const [sk, sn] = share ?? [0, 1];
  let inked = 0;
  for (let y = 0; y < H; y += T)
    for (let x = 0; x < W; x += T) {
      // Blank paper (no line work in this piece): no rooms, nothing to read.
      let ink = false;
      for (let j = y; j < Math.min(H, y + T) && !ink; j++)
        for (let i = x; i < Math.min(W, x + T); i++) if (gray[j * W + i] < 128) { ink = true; break; }
      if (!ink || inked++ % sn !== sk) continue;
      piece.fill(255);
      for (let j = 0; j < side; j++) {
        const sy = y - M + j;
        if (sy < 0 || sy >= H) continue;
        for (let i = 0; i < side; i++) {
          const sx = x - M + i;
          if (sx >= 0 && sx < W) piece[j * side + i] = gray[sy * W + sx];
        }
      }
      const cls = await run(piece, side, side);
      const h = Math.min(T, H - y), w = Math.min(T, W - x);
      for (let j = 0; j < h; j++) out.set(cls.subarray((M + j) * side + M, (M + j) * side + M + w), (y + j) * W + x);
    }
  return out;
}

/** The picture size and plan→pixel scale for a page (`w`×`h` plan units) at this sheet scale. */
export function pictureFor(w: number, h: number, unitsPerFoot: number) {
  // Plan units per inch → pixels: the AI was taught at a fixed detail per real inch.
  let S = ROOM_AI_PX_PER_INCH / (unitsPerFoot / 12);
  // (A huge sheet at a small scale: capped, a little less detail rather than running out of memory.)
  const MAX = 6000;
  S = Math.min(S, MAX / w, MAX / h);
  return { S, W: Math.ceil(w * S), H: Math.ceil(h * S) };
}

export function toMap(cls: Uint8Array, W: number, H: number, S: number, unitsPerFoot: number): RoomAiMap {
  return { cls, W, H, S, ox: 0, oy: 0, unitsPerFoot };
}
