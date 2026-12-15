/**
 * The line-reading AI, run on the processor in plain TypeScript (no graphics card, no extra library): the
 * small graph network trained by test-plans/_lab/lines/train_lines.py, its weights exported to JSON by
 * export_lines.py. Same math as the Python: encode each line, a few rounds of passing messages along the
 * links (mean + max), then a guess per line.
 */
import { lineGraph, type LineGraph, type OutsideMap } from "./features";

type Lin = { w: Float32Array; b: Float32Array; i: number; o: number };
export type LineModelJson = { h: number; layers: number; nf: number; ef: number; ncls: number; fact?: number; mu: number[]; sd: number[]; p: Record<string, { shape: number[]; data: number[] }> };

/** 0 not a wall face, 1 Int 2x4, 2 Int 2x6+, 3 Ext 2x4, 4 Ext 2x6+. */
export type LineReading = { graph: LineGraph; cls: Uint8Array; prob: Float32Array /* n × 5 */ };

export class LineModel {
  private lin(name: string): Lin {
    const w = this.j.p[`${name}.weight`], b = this.j.p[`${name}.bias`];
    return { w: Float32Array.from(w.data), b: Float32Array.from(b.data), o: w.shape[0], i: w.shape[1] };
  }
  private vec(name: string) {
    return Float32Array.from(this.j.p[name].data);
  }
  constructor(private j: LineModelJson) {}

  /** y (n × o) = x (n × i) · Wᵀ + b, optionally ReLU. */
  private static apply(x: Float32Array, n: number, L: Lin, relu = false) {
    const y = new Float32Array(n * L.o);
    for (let r = 0; r < n; r++) {
      const xr = r * L.i;
      for (let c = 0; c < L.o; c++) {
        let s = L.b[c];
        const wr = c * L.i;
        for (let k = 0; k < L.i; k++) s += x[xr + k] * L.w[wr + k];
        y[r * L.o + c] = relu && s < 0 ? 0 : s;
      }
    }
    return y;
  }

  read(segments: Float32Array | number[], unitsPerFoot: number, outside?: OutsideMap | null): LineReading {
    const g = lineGraph(segments, unitsPerFoot, outside);
    const { n } = g;
    const j = this.j, H = j.h, NF = j.nf;
    const x = new Float32Array(n * NF);
    for (let r = 0; r < n; r++) for (let c = 0; c < NF; c++) x[r * NF + c] = (g.x[r * NF + c] - j.mu[c]) / j.sd[c];
    const h = LineModel.apply(LineModel.apply(x, n, this.lin("enc.0"), true), n, this.lin("enc.2"));
    const m = g.src.length;
    const deg = new Float32Array(n);
    for (let k = 0; k < m; k++) deg[g.dst[k]]++;
    for (let l = 0; l < j.layers; l++) {
      const hh = LineModel.apply(h, n, this.lin(`msg_h.${l}`));
      const he = LineModel.apply(g.e, m, this.lin(`msg_e.${l}`));
      const mean = new Float32Array(n * H), mx = new Float32Array(n * H);
      for (let k = 0; k < m; k++) {
        const s = g.src[k] * H, d = g.dst[k] * H, ek = k * H;
        for (let c = 0; c < H; c++) {
          const v = Math.max(0, hh[s + c] + he[ek + c]);
          mean[d + c] += v;
          if (v > mx[d + c]) mx[d + c] = v;
        }
      }
      const cat = new Float32Array(n * 3 * H);
      for (let r = 0; r < n; r++) {
        const dg = Math.max(1, deg[r]);
        for (let c = 0; c < H; c++) {
          cat[r * 3 * H + c] = h[r * H + c];
          cat[r * 3 * H + H + c] = mean[r * H + c] / dg;
          cat[r * 3 * H + 2 * H + c] = mx[r * H + c];
        }
      }
      const u = LineModel.apply(LineModel.apply(cat, n, this.lin(`upd.${l}.0`), true), n, this.lin(`upd.${l}.2`));
      const gam = this.vec(`norm.${l}.weight`), bet = this.vec(`norm.${l}.bias`);
      for (let r = 0; r < n; r++) {
        let mu = 0;
        for (let c = 0; c < H; c++) mu += h[r * H + c] += u[r * H + c];
        mu /= H;
        let v = 0;
        for (let c = 0; c < H; c++) v += (h[r * H + c] - mu) ** 2;
        const inv = 1 / Math.sqrt(v / H + 1e-5);
        for (let c = 0; c < H; c++) h[r * H + c] = (h[r * H + c] - mu) * inv * gam[c] + bet[c];
      }
    }
    const raw = LineModel.apply(LineModel.apply(h, n, this.lin("head.0"), true), n, this.lin("head.2"));
    const C = j.ncls, cls = new Uint8Array(n), prob = new Float32Array(n * C);
    let logits = raw;
    if (j.fact) {
      // Face? / outside? / 2x6+? read separately, combined into the 5 answers (log-probs).
      logits = new Float32Array(n * C);
      const ls = (a: number, b: number) => { const m = Math.max(a, b); return m + Math.log(Math.exp(a - m) + Math.exp(b - m)); };
      for (let r = 0; r < n; r++) {
        const o = raw.subarray(6 * r, 6 * r + 6);
        const f = ls(o[0], o[1]), k = ls(o[2], o[3]), z = ls(o[4], o[5]);
        const face = o[1] - f, kin = [o[2] - k, o[3] - k], sz = [o[4] - z, o[5] - z];
        logits[r * C] = o[0] - f;
        for (let e = 0; e < 2; e++) for (let t = 0; t < 2; t++) logits[r * C + 1 + 2 * e + t] = face + kin[e] + sz[t];
      }
    }
    for (let r = 0; r < n; r++) {
      let mxv = -Infinity, best = 0;
      for (let c = 0; c < C; c++) if (logits[r * C + c] > mxv) (mxv = logits[r * C + c]), (best = c);
      let s = 0;
      for (let c = 0; c < C; c++) s += prob[r * C + c] = Math.exp(logits[r * C + c] - mxv);
      for (let c = 0; c < C; c++) prob[r * C + c] /= s;
      cls[r] = best;
    }
    return { graph: g, cls, prob };
  }
}
