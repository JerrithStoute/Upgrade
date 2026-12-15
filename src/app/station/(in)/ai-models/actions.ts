"use server";

import { revalidatePath } from "next/cache";
import { systemDb } from "@/lib/db";
import { getStationUser, stationLog } from "@/lib/station-auth";
import { writeSharedUpload } from "@/lib/uploads";
import { aiFileKey, aiModelsFile, aiVersion, saveAiModelsFile, versionName, type AiPart } from "@/lib/ai-read/models";

export type AiModelsState = { error?: string; done?: string } | undefined;

const MAX_MODEL_BYTES = 200 * 1024 * 1024;

async function stationOwner() {
  const me = await getStationUser();
  return me && me.role === "OWNER" ? me : null;
}

/** A model file the reader can use: an ONNX model taking "img" and giving "cls" (as trained in ai-test). */
async function checkModel(bytes: Uint8Array, label: string) {
  const ort = await import("onnxruntime-node");
  let session: Awaited<ReturnType<typeof ort.InferenceSession.create>> | null = null;
  try {
    session = await ort.InferenceSession.create(bytes);
  } catch {
    throw new Error(`The ${label} file isn't a model the reader can open (.onnx).`);
  }
  try {
    if (!session.inputNames.includes("img") || !session.outputNames.includes("cls"))
      throw new Error(`The ${label} model doesn't take "img" and give "cls". Export it the way ai-test does.`);
  } finally {
    await session.release().catch(() => {});
  }
}

/** Uploads a new set (any of rooms, walls, lines — the rest stay as they are) and puts it in use. */
export async function uploadAiModels(_prev: AiModelsState, fd: FormData): Promise<AiModelsState> {
  const me = await stationOwner();
  if (!me) return { error: "Only the Station's owner can change the AI models." };
  const current = await aiModelsFile(true);
  const files: Partial<Record<AiPart, File>> = {};
  for (const part of ["rooms", "walls", "lines"] as const) {
    const f = fd.get(part);
    if (f instanceof File && f.size > 0) files[part] = f;
  }
  if (!Object.keys(files).length) return { error: "Choose at least one file." };
  if (!current && (!files.rooms || !files.walls)) return { error: "The first set needs both a rooms and a walls model." };
  const next = { rooms: current?.rooms ?? "", walls: current?.walls ?? "", ...(current?.lines ? { lines: current.lines } : {}) } as {
    rooms: string;
    walls: string;
    lines?: string;
  };
  try {
    for (const [part, file] of Object.entries(files) as [AiPart, File][]) {
      const label = part === "lines" ? "lines" : part;
      if (file.size > MAX_MODEL_BYTES) return { error: `The ${label} file is over 200 MB.` };
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (part === "lines") {
        try {
          JSON.parse(Buffer.from(bytes).toString("utf8"));
        } catch {
          return { error: "The lines file isn't valid JSON." };
        }
      } else await checkModel(bytes, label);
      const version = aiVersion(file.name, bytes);
      await writeSharedUpload(aiFileKey(part, version), Buffer.from(bytes), part === "lines" ? "application/json" : "application/octet-stream");
      next[part] = version;
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : "The files could not be saved." };
  }
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  await systemDb.aiModelSet.create({ data: { rooms: next.rooms, walls: next.walls, lines: next.lines ?? null, note, byId: me.id } });
  // (Written last: in use once its files are all there.)
  await saveAiModelsFile({ ...next, ...(current?.off ? { off: true } : {}) });
  const names = `rooms ${versionName(next.rooms)}, walls ${versionName(next.walls)}${next.lines ? `, lines ${versionName(next.lines)}` : ""}`;
  await stationLog(me.id, "ai.models", `${me.name} put AI models in use: ${names}${note ? ` (${note})` : ""}`);
  revalidatePath("/station/ai-models");
  return { done: current?.off ? "Uploaded. The AI is off; turn it on to use them." : "Uploaded and in use. New sheets are read with them." };
}

/** Turns the AI on or off for every builder (the models stay). */
export async function setAiOn(fd: FormData) {
  const me = await stationOwner();
  if (!me) return;
  const current = await aiModelsFile(true);
  if (!current) return;
  const on = fd.get("on") === "1";
  await saveAiModelsFile({ rooms: current.rooms, walls: current.walls, ...(current.lines ? { lines: current.lines } : {}), ...(on ? {} : { off: true }) });
  await stationLog(me.id, "ai.models", `${me.name} turned the plan-reading AI ${on ? "on" : "off"}`);
  revalidatePath("/station/ai-models");
}

/** Puts an earlier set back in use. */
export async function useAiSet(fd: FormData) {
  const me = await stationOwner();
  if (!me) return;
  const set = await systemDb.aiModelSet.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!set) return;
  const current = await aiModelsFile(true);
  await saveAiModelsFile({ rooms: set.rooms, walls: set.walls, ...(set.lines ? { lines: set.lines } : {}), ...(current?.off ? { off: true } : {}) });
  await systemDb.aiModelSet.update({ where: { id: set.id }, data: { usedAt: new Date() } });
  await stationLog(me.id, "ai.models", `${me.name} switched the AI back to rooms ${versionName(set.rooms)}, walls ${versionName(set.walls)}`);
  revalidatePath("/station/ai-models");
}
