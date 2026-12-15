import type { RoomAiMap } from "./index";

/**
 * Where the house is on the sheet (plan units): the box around the AI's biggest cluster of rooms — a sheet's other
 * drawings (a site plan, details) are left out when they're well apart from it.
 */
export function houseBox(map: RoomAiMap): { x0: number; y0: number; x1: number; y1: number } | null {
  // Room pixels counted in 4-foot cells; the cells joined to the fullest one (gaps of a cell or two bridged).
  const cell = Math.max(1, Math.round(48 * map.S * (map.unitsPerFoot / 12)));
  const cw = Math.ceil(map.W / cell), ch = Math.ceil(map.H / cell);
  const n = new Uint32Array(cw * ch);
  for (let y = 0; y < map.H; y++)
    for (let x = 0; x < map.W; x++) {
      const c = map.cls[y * map.W + x];
      if (c === 1 || c === 2) n[Math.floor(y / cell) * cw + Math.floor(x / cell)]++;
    }
  const full = cell * cell * 0.25;
  let best = -1;
  for (let i = 0; i < n.length; i++) if (n[i] >= full && (best < 0 || n[i] > n[best])) best = i;
  if (best < 0) return null;
  const seen = new Uint8Array(cw * ch);
  const stack = [best];
  seen[best] = 1;
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  while (stack.length) {
    const i = stack.pop()!;
    const gx = i % cw, gy = (i - gx) / cw;
    gx0 = Math.min(gx0, gx);
    gy0 = Math.min(gy0, gy);
    gx1 = Math.max(gx1, gx);
    gy1 = Math.max(gy1, gy);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = gx + dx, y = gy + dy;
        if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
        const j = y * cw + x;
        if (!seen[j] && n[j] >= full) {
          seen[j] = 1;
          stack.push(j);
        }
      }
  }
  const px = (g: number) => (g * cell) / map.S;
  return { x0: map.ox + px(gx0), y0: map.oy + px(gy0), x1: map.ox + px(gx1 + 1), y1: map.oy + px(gy1 + 1) };
}

/**
 * Where the wall AI reads (plan units → its picture): around the house the room reading shows, 6 ft more each way, at
 * the wall AI's detail. Null: no house found, or a whole sheet of rooms (not a house) — no walls read.
 */
export function wallArea(rooms: RoomAiMap, pageW: number, pageH: number, unitsPerFoot: number, pxPerInch: number) {
  const box = houseBox(rooms);
  if (!box) return null;
  const m = 6 * unitsPerFoot;
  const S = pxPerInch / (unitsPerFoot / 12);
  const ox = Math.max(0, box.x0 - m), oy = Math.max(0, box.y0 - m);
  const x1 = Math.min(pageW, box.x1 + m), y1 = Math.min(pageH, box.y1 + m);
  const W = Math.ceil((x1 - ox) * S), H = Math.ceil((y1 - oy) * S);
  if (W * H > 40_000_000) return null;
  return { S, ox, oy, W, H };
}
