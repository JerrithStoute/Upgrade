/**
 * `npm run ai:setup` (this computer): puts the plan-reading AI's models in the uploads folder's ai/ (never sent to
 * GitHub — see src/lib/ai-read/models.ts), where the server reads sheets with them. Online they're uploaded from the
 * Station (AI models) instead. Restart not needed: the server looks again within a minute.
 *   npm run ai:setup [-- rooms.onnx walls.onnx lines.json]
 * Defaults: Plan Lab's installed compressed models (test-plans/_lab/ai-test).
 */
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const lab = path.join(process.cwd(), "test-plans", "_lab", "ai-test");
const files = {
  rooms: process.argv[2] ?? path.join(lab, "rooms_v18_int8b.onnx"),
  walls: process.argv[3] ?? path.join(lab, "walls_v13_int8b.onnx"),
  lines: process.argv[4] ?? path.join(lab, "lines.json"),
};
for (const f of [files.rooms, files.walls]) {
  if (!existsSync(f)) {
    console.error(`No ${f} (compress one with test-plans/_lab/ai-test/rooms_q.py or walls_q.py).`);
    process.exit(1);
  }
}
const configured = process.env.UPLOAD_DIR || "./uploads";
const out = path.join(path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured), "ai");
// (The same naming as src/lib/ai-read/models.ts aiVersion.)
const version = (f: string, bytes: Buffer) =>
  `${path.basename(f).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60) || "model"}-${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}`;
const models: Record<string, string> = {};
for (const [part, f] of Object.entries(files)) {
  if (!existsSync(f)) continue;
  const bytes = readFileSync(f);
  const v = version(f, bytes);
  mkdirSync(path.join(out, part), { recursive: true });
  writeFileSync(path.join(out, part, `${v}.${part === "lines" ? "json" : "onnx"}`), bytes);
  models[part] = v;
}
// (Written last: the AI is on once every file it names is there.)
writeFileSync(path.join(out, "models.json"), JSON.stringify(models, null, 2));
console.log(`Plan-reading AI: ${Object.entries(models).map(([k, v]) => `${k} ${v}`).join(", ")} in ${out}.`);
