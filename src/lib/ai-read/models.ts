import "server-only";
import { createHash } from "crypto";
import { readUpload, writeSharedUpload } from "@/lib/uploads";

/**
 * The plan-reading AI's files, in file storage under `ai/` (the same place as uploads — on this computer the uploads
 * folder, online cloud storage; never in git: they're big, and they change with each training round). Uploaded on the
 * Station (AI models); `npm run ai:setup` puts them there on this computer.
 *   ai/models.json             {"rooms": "rooms_v18-3fa2c1d0", "walls": …, "lines": …, "off": false} — the set in use;
 *                              written last, so the AI is on only once every file it names is there
 *   ai/rooms/<version>.onnx    the taught models, compressed for the processor (ai-test/rooms_q.py, walls_q.py)
 *   ai/walls/<version>.onnx
 *   ai/lines/<version>.json    the line-reading AI (small; it runs in the browser)
 * Each version is the file's name and a fingerprint of its bytes, and every one stays: switching back is a new models.json.
 * Off with AI_READ=off, "off" in models.json, or while there's no models.json: Find area and Find walls work as they
 * always have.
 */
export type AiModels = { rooms: string; walls: string; lines?: string };
export type AiModelsFile = AiModels & { off?: boolean };
export type AiPart = "rooms" | "walls" | "lines";

const EXT: Record<AiPart, string> = { rooms: "onnx", walls: "onnx", lines: "json" };
/** Where a version of a part is kept. */
export const aiFileKey = (part: AiPart, version: string) => `ai/${part}/${version}.${EXT[part]}`;
const MODELS_KEY = "ai/models.json";

/** A file's version: its name (no extension, letters/digits/_-) and the first 8 of its fingerprint. */
export function aiVersion(fileName: string, bytes: Uint8Array) {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60) || "model";
  return `${base}-${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}`;
}
/** A version's name as shown (without the fingerprint). */
export const versionName = (v: string) => v.replace(/-[0-9a-f]{8}$/, "");

let cached: { at: number; file: AiModelsFile | null } | null = null;

/** models.json as it is (null: none yet). Looked at again every minute — or now, `fresh` (the Station's page). */
export async function aiModelsFile(fresh = false): Promise<AiModelsFile | null> {
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.file;
  let file: AiModelsFile | null = null;
  try {
    const m = JSON.parse((await readUpload(MODELS_KEY)).toString("utf8")) as Partial<AiModelsFile>;
    if (m.rooms && m.walls) file = { rooms: String(m.rooms), walls: String(m.walls), ...(m.lines ? { lines: String(m.lines) } : {}), ...(m.off ? { off: true } : {}) };
  } catch {
    /* no models.json: off */
  }
  cached = { at: Date.now(), file };
  return file;
}

/** The models in use and their versions (null: the AI is off). */
export async function aiModels(): Promise<AiModels | null> {
  if (process.env.AI_READ === "off") return null;
  const f = await aiModelsFile();
  if (!f || f.off) return null;
  return { rooms: f.rooms, walls: f.walls, ...(f.lines ? { lines: f.lines } : {}) };
}

/** Puts a set in use (its files already stored), or turns the AI on or off. */
export async function saveAiModelsFile(file: AiModelsFile) {
  await writeSharedUpload(MODELS_KEY, Buffer.from(JSON.stringify(file, null, 2)), "application/json");
  cached = null;
}

/** What a reading is stamped with: re-read when either model changes. */
export const modelsKey = (m: AiModels) => `rooms ${m.rooms} · walls ${m.walls}`;
