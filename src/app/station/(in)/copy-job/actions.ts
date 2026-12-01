"use server";

import { systemDb } from "@/lib/db";
import { getStationUser, stationLog } from "@/lib/station-auth";
import { copyJobAcross } from "@/lib/job-copy-across";
import { PURPOSE_NEEDED, readPurpose } from "@/lib/station-access";

export type CopyState = { error?: string; done?: string } | undefined;

/** The Station owner copies one builder's job into another builder's company (job-copy-across.ts). */
export async function copyJobToBuilder(_prev: CopyState, fd: FormData): Promise<CopyState> {
  const me = await getStationUser();
  if (!me || me.role !== "OWNER") return { error: "Only the Station's owner can copy jobs between builders." };
  const [fromCompanyId, projectId] = String(fd.get("job") ?? "").split(":");
  const toCompanyId = String(fd.get("to") ?? "");
  if (!fromCompanyId || !projectId) return { error: "Select a job to copy." };
  if (!toCompanyId) return { error: "Select the builder to copy it to." };
  const why = readPurpose(fd);
  if (!why) return { error: PURPOSE_NEEDED };
  if (fromCompanyId === toCompanyId) return { error: "This job already belongs to that builder. Select a different builder." };
  const [from, to, job] = await Promise.all([
    systemDb.company.findUnique({ where: { id: fromCompanyId }, select: { name: true } }),
    systemDb.company.findUnique({ where: { id: toCompanyId }, select: { name: true } }),
    systemDb.project.findFirst({ where: { id: projectId, companyId: fromCompanyId }, select: { number: true, name: true } }),
  ]);
  if (!from || !to || !job) return { error: "The job or builder no longer exists. Reload the page." };
  try {
    const made = await copyJobAcross({
      fromCompanyId,
      projectId,
      toCompanyId,
      contract: fd.get("contract") === "on",
      changeOrders: fd.get("changeOrders") === "on",
    });
    // On both builders' pages: the one whose job was opened, and the one it went to.
    await stationLog(me.id, "data.access", `${me.name} opened ${from.name}'s job #${job.number} ${job.name} to copy it to ${to.name} — why: ${why}`, fromCompanyId);
    await stationLog(me.id, "job.copied", `Copied ${from.name}'s #${job.number} ${job.name} to ${to.name} as #${made.number} — why: ${why}`, toCompanyId);
    return { done: `Copied to ${to.name} as #${made.number} ${made.name}.` };
  } catch (err) {
    console.error("Copy a job to another builder:", err);
    return { error: err instanceof Error ? err.message : "The job could not be copied." };
  }
}
