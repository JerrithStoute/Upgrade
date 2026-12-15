import type { RoomAiMap } from "@/lib/room-ai";
import type { WallAiMap } from "@/lib/room-ai/walls";
import type { AiMapOut, AiReadOut } from "@/lib/ai-read/queue";
import { sheetAi } from "../../actions";

/**
 * The plan-reading AI's readings of each sheet, read on the server (src/lib/ai-read): usually read ahead from the
 * upload; asked for (read next) when a floor plan opens at a scale, and fetched once it's ready — asked again every
 * few seconds until then. The rooms come first (Find area), the walls after (Find walls). Until they're here both tools
 * work as they always have.
 */
export class RoomAi {
  /** The AI is on (the server has its models). Unknown until the first answer: off. */
  on = false;
  /** The line-reading AI's version, when there is one (its weights at /api/ai/lines?v=…). */
  lines: string | null = null;
  private maps = new WeakMap<Float32Array, RoomAiMap>();
  private wallMaps = new WeakMap<Float32Array, WallAiMap>();
  private asked = new WeakMap<Float32Array, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gone = false;

  /**
   * Reads this sheet (its line work `segments` as the key) at this scale, if it hasn't been. Resolves with the
   * server's first answer (whether the AI is on), not the reading.
   */
  read(projectId: string, sheetId: string, segments: Float32Array, unitsPerFoot: number): Promise<void> {
    if (this.asked.get(segments) === unitsPerFoot) return Promise.resolve();
    this.asked.set(segments, unitsPerFoot);
    const still = () => !this.gone && this.asked.get(segments) === unitsPerFoot;
    const started = Date.now();
    let first: (() => void) | null = null;
    const answered = new Promise<void>((done) => (first = done));
    const ask = async () => {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      let r: AiReadOut | null = null;
      try {
        r = await sheetAi(projectId, sheetId);
      } catch (err) {
        console.warn("Plan-reading AI:", err);
      }
      if (r) {
        this.on = r.on;
        this.lines = r.lines ?? null;
      }
      first?.();
      first = null;
      // (Read at a scale a hair off this one — a calibrated scale against the suggested one — is used as it is.)
      if (!r?.on || !still() || !r.unitsPerFoot || Math.abs(r.unitsPerFoot / unitsPerFoot - 1) > 0.02) return;
      if (r.rooms && this.maps.get(segments)?.unitsPerFoot !== unitsPerFoot) {
        const rooms = await unpack(r.rooms);
        if (!still()) return;
        this.maps.set(segments, { ...rooms, unitsPerFoot });
      }
      if (r.status === "done" && r.rooms) {
        const walls = r.walls ? await unpack(r.walls) : null;
        if (!still()) return;
        if (walls) this.wallMaps.set(segments, { ...walls, unitsPerFoot });
        return;
      }
      // Not ready yet: asked again in a few seconds, for up to 10 minutes (a busy server, a long line of sheets).
      if (r.status !== "failed" && Date.now() - started < 10 * 60_000) this.timer = setTimeout(() => void ask(), 4000);
    };
    void ask();
    return answered;
  }

  /** This sheet's room reading at this scale, once it's here. */
  map(segments: Float32Array, unitsPerFoot: number): RoomAiMap | undefined {
    const m = this.maps.get(segments);
    return m?.unitsPerFoot === unitsPerFoot ? m : undefined;
  }

  /** This sheet's wall reading at this scale, once it's here. */
  wallMap(segments: Float32Array, unitsPerFoot: number): WallAiMap | undefined {
    const m = this.wallMaps.get(segments);
    return m?.unitsPerFoot === unitsPerFoot ? m : undefined;
  }

  dispose() {
    this.gone = true;
    if (this.timer) clearTimeout(this.timer);
  }
}

/** A map as the server sends it (deflated, base64) → one class per pixel. */
async function unpack(m: AiMapOut) {
  const bytes = Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0));
  const cls = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  return { cls, W: m.W, H: m.H, S: m.S, ox: m.ox, oy: m.oy };
}
