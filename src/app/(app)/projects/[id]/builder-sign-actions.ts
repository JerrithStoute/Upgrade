"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";

/**
 * The builder's signature on a proposal or change order: the company's line, signed by an admin after the
 * client has approved it (online or on paper). It only fills in the line — nothing is sent, approved or locked.
 */
type Result = { ok: true } | { ok: false; error: string };
export type BuilderSignTarget = { projectId: string } & ({ estimateId: string } | { changeOrderId: string });

async function load(t: BuilderSignTarget) {
  if ("estimateId" in t) {
    const e = await db.estimate.findFirst({ where: { id: t.estimateId, projectId: t.projectId }, select: { id: true, status: true, version: true, builderSignedAt: true } });
    return e ? { status: e.status, signed: !!e.builderSignedAt, label: `the proposal (version ${e.version})` } : null;
  }
  const co = await db.changeOrder.findFirst({ where: { id: t.changeOrderId, projectId: t.projectId }, select: { id: true, status: true, number: true, builderSignedAt: true } });
  return co ? { status: co.status, signed: !!co.builderSignedAt, label: `Change Order #${co.number}` } : null;
}

function refresh(t: BuilderSignTarget) {
  if ("estimateId" in t) {
    revalidatePath(`/projects/${t.projectId}/estimate/${t.estimateId}/proposal`);
    revalidatePath(`/projects/${t.projectId}/estimate`);
  } else {
    revalidatePath(`/projects/${t.projectId}/change-orders/${t.changeOrderId}/print`);
    revalidatePath(`/projects/${t.projectId}/change-orders/${t.changeOrderId}`);
  }
}

async function save(t: BuilderSignTarget, data: { builderSignedBy: string | null; builderSignedAt: Date | null; builderSignerId: string | null }) {
  if ("estimateId" in t) await db.estimate.update({ where: { id: t.estimateId }, data });
  else await db.changeOrder.update({ where: { id: t.changeOrderId }, data });
}

export async function signAsBuilder(t: BuilderSignTarget, typed: string): Promise<Result> {
  const user = await requireAdmin();
  const name = typed.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Type your name to sign." };
  const doc = await load(t);
  if (!doc) return { ok: false, error: "This document no longer exists." };
  if (doc.status !== "APPROVED") return { ok: false, error: "You can sign once the client has approved it." };
  if (doc.signed) return { ok: false, error: "This is already signed for the company." };
  await save(t, { builderSignedBy: name, builderSignedAt: new Date(), builderSignerId: user.id });
  await logActivity({ projectId: t.projectId, userId: user.id, type: "document.builder_signed", description: `${user.name} signed ${doc.label} for the company` });
  refresh(t);
  return { ok: true };
}

export async function removeBuilderSignature(t: BuilderSignTarget): Promise<Result> {
  const user = await requireAdmin();
  const doc = await load(t);
  if (!doc) return { ok: false, error: "This document no longer exists." };
  await save(t, { builderSignedBy: null, builderSignedAt: null, builderSignerId: null });
  await logActivity({ projectId: t.projectId, userId: user.id, type: "document.builder_unsigned", description: `${user.name} removed the company's signature from ${doc.label}` });
  refresh(t);
  return { ok: true };
}
