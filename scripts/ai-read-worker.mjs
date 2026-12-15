// The plan-reading AI's models, run off the app's own thread (src/lib/ai-read/reader.ts starts this): a piece of a
// sheet takes the processor about a second, and the app keeps answering meanwhile. Plain JavaScript, loaded as it is
// (not bundled with the app), so it finds onnxruntime-node in node_modules.
// Memory: no arena (it held ~3.5 GB and crashed Render, 2026-12-14); the memory pattern stays on (the pieces are all
// one size: ~10% faster, same memory, same answers).
import { parentPort, workerData } from "node:worker_threads";
import * as ort from "onnxruntime-node";

const threads = workerData?.threads ?? 2;
const sessions = new Map();

parentPort.on("message", async (m) => {
  try {
    if (m.type === "load") {
      sessions.set(m.key, await ort.InferenceSession.create(m.bytes, { intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: "all", enableCpuMemArena: false, enableMemPattern: true, executionMode: "sequential" }));
      parentPort.postMessage({ id: m.id });
    } else if (m.type === "drop") {
      await sessions.get(m.key)?.release?.();
      sessions.delete(m.key);
    } else if (m.type === "run") {
      const s = sessions.get(m.key);
      if (!s) throw new Error(`model ${m.key} not loaded`);
      const r = await s.run({ img: new ort.Tensor("float32", m.piece, [1, 1, m.h, m.w]) });
      const cls = new Uint8Array(r.cls.data);
      parentPort.postMessage({ id: m.id, cls }, [cls.buffer]);
    }
  } catch (err) {
    parentPort.postMessage({ id: m.id, error: err instanceof Error ? err.message : String(err) });
  }
});
