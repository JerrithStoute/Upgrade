"use server";

import { friendly } from "@/lib/friendly-action";
import { translateMessage } from "@/lib/translate";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { str, strOrNull } from "@/lib/utils";
import { addComment, noteChange, saveSelectionFiles } from "@/lib/selection-activity";
import { deleteUpload } from "@/lib/uploads";
import { applyDecline, finalizeIfApproved } from "@/lib/change-orders-server";
import { syncSelectionChangeOrder } from "@/lib/billing-flow";
import { fileSeen, requiredFiles } from "@/lib/file-views";
import { headers } from "next/headers";
import { clientApprovesProposal, clientDeclinesProposal } from "@/lib/estimate-decide";
import { addSignature } from "@/lib/client-sign";
import { joinNames } from "@/lib/client-people";
import { emailChangeOrderAnswered, emailMessageFromClient, emailProposalAnswered, emailSelectionChosen } from "@/lib/notify-client";
import { createWarranty, emailWarrantyReported, emailWarrantyToTeam, photosFrom, saveWarrantyPhotos } from "@/lib/warranty-server";
import { warrantyNo } from "@/lib/warranty";

function revalidatePortal(projectId: string) {
  revalidatePath("/portal", "layout");
  revalidatePath(`/projects/${projectId}`, "layout");
}

/** Load a selection and verify the client owns its project. */
async function ownedSelection(clientId: string, id: string) {
  const selection = await db.selection.findFirst({
    where: { id, project: { clientId } },
    include: { options: true, project: { select: { id: true, name: true } } },
  });
  if (!selection) throw new Error("Selection not found");
  return selection;
}

// ---------------------------------------------------------------------------
// Selections
// ---------------------------------------------------------------------------

/** Client view (a team member looking): the client's buttons do nothing — and say so. */
const PREVIEW = { ok: false as const, error: "This is Client view. Only your client can do this." };
async function stopIfPreview(user: { preview: boolean }) {
  if (!user.preview) return;
  let back = "/portal";
  try {
    const ref = new URL((await headers()).get("referer") ?? "");
    if (ref.pathname.startsWith("/portal")) back = ref.pathname + ref.search;
  } catch {
    /* no referer */
  }
  redirect(back);
}

export const chooseOption = friendly(async function chooseOption(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const selectionId = str(formData, "selectionId");
  const optionId = str(formData, "optionId");
  const selection = await ownedSelection(user.clientId, selectionId);
  if (!["PENDING", "CHOSEN"].includes(selection.status)) throw new Error("This selection can no longer be changed");
  const option = selection.options.find((o) => o.id === optionId);
  if (!option) throw new Error("Choice not found");
  // Same rule as the selections page: everything on it opened first.
  const required = await requiredFiles(selection.id, option.id, user.id);
  const seen = await fileSeen(
    required.map((f) => f.id),
    { id: user.id, forClient: true },
  );
  const missing = required.filter((f) => !seen.has(f.id));
  if (missing.length) throw new Error(`Please open ${missing.map((f) => `"${f.name}"`).join(", ")} on your Selections page before choosing this one.`);

  await db.selection.update({
    where: { id: selection.id },
    data: { chosenOptionId: option.id, status: "CHOSEN", chosenAt: new Date() },
  });
  await logActivity({
    projectId: selection.projectId,
    userId: user.id,
    type: "selection.chosen",
    description: `Client chose "${option.name}" for ${selection.title}`,
  });
  await syncSelectionChangeOrder(selection.id, user);
  await emailSelectionChosen(selection.id);
  revalidatePortal(selection.projectId);
  redirect(`/portal/selections/${selection.id}`);
});

export const approveSelection = friendly(async function approveSelection(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const selectionId = str(formData, "selectionId");
  const selection = await ownedSelection(user.clientId, selectionId);
  if (selection.status !== "CHOSEN" || !selection.chosenOptionId) throw new Error("Select a choice before approving");
  const option = selection.options.find((o) => o.id === selection.chosenOptionId);

  await db.selection.update({
    where: { id: selection.id },
    data: { status: "APPROVED", approvedAt: new Date() },
  });
  await logActivity({
    projectId: selection.projectId,
    userId: user.id,
    type: "selection.approved",
    description: `Client approved "${option?.name ?? "selection"}" for ${selection.title}`,
  });
  revalidatePortal(selection.projectId);
  redirect(`/portal/selections/${selection.id}`);
});

// --- The selections cards (choose, comment, files) -------------------------------

type Result = { ok: true } | { ok: false; error: string };

/** The client's choice: a choice's id, "DECLINED" ("I do not want this selection"). Not once it's approved / ordered. */
/** The client's choice (a choice's id), "DECLINED", or null to clear it. */
export async function clientMakeChoice(selectionId: string, choice: string | null): Promise<Result> {
  const user = await requireClient();
  if (user.preview) return PREVIEW;
  const sel = await ownedSelection(user.clientId, selectionId);
  if (!["PENDING", "CHOSEN", "DECLINED"].includes(sel.status)) return { ok: false, error: "This selection is final. Ask your builder to change it." };
  if (choice === null) {
    await db.selection.update({ where: { id: sel.id }, data: { chosenOptionId: null, status: "PENDING", chosenAt: null } });
    await noteChange(sel.id, user, "Cleared the choice");
  } else if (choice === "DECLINED") {
    await db.selection.update({ where: { id: sel.id }, data: { chosenOptionId: null, status: "DECLINED", chosenAt: new Date() } });
    await noteChange(sel.id, user, "Chose: I do not want this selection");
  } else {
    const opt = sel.options.find((o) => o.id === choice);
    if (!opt) return { ok: false, error: "Choice not found" };
    // Everything on it opened first — proof they saw it before choosing.
    const required = await requiredFiles(sel.id, opt.id, user.id);
    const seen = await fileSeen(
      required.map((f) => f.id),
      { id: user.id, forClient: true },
    );
    const missing = required.filter((f) => !seen.has(f.id));
    if (missing.length) return { ok: false, error: `Please open ${missing.map((f) => `"${f.name}"`).join(", ")} before choosing this one.` };
    await db.selection.update({ where: { id: sel.id }, data: { chosenOptionId: opt.id, status: "CHOSEN", chosenAt: new Date() } });
    await noteChange(sel.id, user, `Chose "${opt.name}"`);
  }
  await logActivity({ projectId: sel.projectId, userId: user.id, type: "selection.chosen", description: `Client made a choice for ${sel.title}` });
  await syncSelectionChangeOrder(sel.id, user);
  await emailSelectionChosen(sel.id);
  revalidatePortal(sel.projectId);
  return { ok: true };
}

export async function clientComment(selectionId: string, body: string): Promise<Result> {
  const user = await requireClient();
  if (user.preview) return PREVIEW;
  const text = body.trim().slice(0, 5000);
  if (!text) return { ok: false, error: "Enter a comment first" };
  const sel = await ownedSelection(user.clientId, selectionId);
  await addComment(sel.id, user, text, false);
  revalidatePortal(sel.projectId);
  return { ok: true };
}

export async function clientAddFiles(selectionId: string, fd: FormData): Promise<Result> {
  const user = await requireClient();
  if (user.preview) return PREVIEW;
  const sel = await ownedSelection(user.clientId, selectionId);
  try {
    const names = await saveSelectionFiles(
      sel.projectId,
      sel.id,
      fd.getAll("files").filter((f): f is File => f instanceof File),
      user.id,
    );
    if (names.length) await noteChange(sel.id, user, `Added ${names.length === 1 ? `file "${names[0]}"` : `${names.length} files`}`);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  revalidatePortal(sel.projectId);
  return { ok: true };
}

/** Clients can remove only files they added. */
export async function clientRemoveFile(fileId: string): Promise<Result> {
  const user = await requireClient();
  if (user.preview) return PREVIEW;
  const file = await db.fileAsset.findFirst({ where: { id: fileId, uploadedById: user.id, selectionId: { not: null }, project: { clientId: user.clientId } } });
  if (!file) return { ok: false, error: "You can only remove files you added" };
  await db.fileAsset.delete({ where: { id: file.id } });
  await deleteUpload(file.storagePath);
  if (file.originalStoragePath) await deleteUpload(file.originalStoragePath);
  if (file.selectionId) await noteChange(file.selectionId, user, `Removed file "${file.name}"`);
  revalidatePortal(file.projectId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Change orders
// ---------------------------------------------------------------------------

async function ownedPendingChangeOrder(clientId: string, id: string) {
  const co = await db.changeOrder.findFirst({ where: { id, project: { clientId } } });
  if (!co) throw new Error("Change order not found");
  if (co.status !== "PENDING_APPROVAL" || !co.clientApproval || co.clientApprovedAt) throw new Error("This change order is not awaiting your approval");
  return co;
}

export const approveChangeOrder = friendly(async function approveChangeOrder(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const id = str(formData, "id");
  const signature = str(formData, "signature");
  const note = strOrNull(formData, "note");
  if (!signature) throw new Error("Type your name to sign");
  if (formData.get("consent") !== "on") throw new Error("Check the box to agree to sign electronically");
  const co = await ownedPendingChangeOrder(user.clientId, id);

  // This person's signature. With several signers in the household, the client has approved once the last one signs;
  // the change order is approved once every team member listed on it has approved too.
  const signed = await addSignature({ changeOrderId: co.id }, user.clientId, user.id, signature);
  if (!signed.done) {
    await logActivity({
      projectId: co.projectId,
      userId: user.id,
      type: "change_order.signed",
      description: `${signed.me.name} signed change order #${co.number} "${co.title}" (signed ${signature}) — waiting on ${joinNames(signed.waiting.map((p) => p.name))}`,
    });
    revalidatePortal(co.projectId);
    redirect(`/portal/change-orders/${co.id}`);
  }
  const { count } = await db.changeOrder.updateMany({
    where: { id: co.id, clientApprovedAt: null },
    data: { clientApprovedAt: new Date(), decidedBy: signed.typedNames.slice(0, 300), decisionNote: note },
  });
  if (count) {
    await finalizeIfApproved(co.id, user);
    await logActivity({
      projectId: co.projectId,
      userId: user.id,
      type: "change_order.approved",
      description: `Client approved change order #${co.number} "${co.title}" (signed ${signed.typedNames})`,
    });
    await emailChangeOrderAnswered(co.id);
  }
  revalidatePortal(co.projectId);
  redirect(`/portal/change-orders/${co.id}`);
});

export const declineChangeOrder = friendly(async function declineChangeOrder(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const id = str(formData, "id");
  const note = strOrNull(formData, "note");
  const co = await ownedPendingChangeOrder(user.clientId, id);

  await db.changeOrder.update({
    where: { id: co.id },
    data: { status: "DECLINED", decidedAt: new Date(), decidedBy: user.name, decisionNote: note },
  });
  await applyDecline(co.id, user);
  await logActivity({
    projectId: co.projectId,
    userId: user.id,
    type: "change_order.declined",
    description: `Client declined change order #${co.number} "${co.title}"${note ? `: ${note}` : ""}`,
  });
  await emailChangeOrderAnswered(co.id);
  revalidatePortal(co.projectId);
  redirect(`/portal/change-orders/${co.id}`);
});

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

export const approveProposal = friendly(async function approveProposal(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const signature = str(formData, "signature");
  if (!signature) throw new Error("Type your name to sign");
  if (formData.get("consent") !== "on") throw new Error("Check the box to agree to sign electronically");
  const { est, done } = await clientApprovesProposal(user, str(formData, "id"), signature);
  if (done) await emailProposalAnswered(est.id);
  revalidatePortal(est.projectId);
  redirect(`/portal/proposals/${est.id}`);
});

export const declineProposal = friendly(async function declineProposal(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const est = await clientDeclinesProposal(user, str(formData, "id"), strOrNull(formData, "note"));
  await emailProposalAnswered(est.id);
  revalidatePortal(est.projectId);
  redirect(`/portal/proposals/${est.id}`);
});

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export const replyToThread = friendly(async function replyToThread(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const threadId = str(formData, "threadId");
  const body = str(formData, "body");
  if (!body) redirect(`/portal/messages?thread=${threadId}`);

  const thread = await db.messageThread.findFirst({
    where: { id: threadId, clientVisible: true, project: { clientId: user.clientId } },
  });
  if (!thread) throw new Error("Conversation not found");

  const msg = await db.message.create({ data: { threadId: thread.id, authorId: user.id, body } });
  await translateMessage(msg.id);
  await db.messageThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date() } });
  await logActivity({
    projectId: thread.projectId,
    userId: user.id,
    type: "message.sent",
    description: `Client replied in "${thread.subject}"`,
  });
  await emailMessageFromClient(thread.id, body, user.name, msg.id);
  revalidatePortal(thread.projectId!);
  redirect(`/portal/messages?project=${thread.projectId}&thread=${thread.id}`);
});

export const createThread = friendly(async function createThread(formData: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const projectId = str(formData, "projectId");
  const subject = str(formData, "subject");
  const body = str(formData, "body");
  if (!subject || !body) redirect(`/portal/messages?project=${projectId}`);

  const project = await db.project.findFirst({ where: { id: projectId, clientId: user.clientId }, select: { id: true } });
  if (!project) throw new Error("Project not found");

  const thread = await db.messageThread.create({
    data: {
      projectId: project.id,
      subject,
      clientVisible: true,
      messages: { create: { authorId: user.id, body } },
    },
    include: { messages: { select: { id: true } } },
  });
  const first = thread.messages[0]?.id;
  if (first) await translateMessage(first);
  await logActivity({
    projectId: project.id,
    userId: user.id,
    type: "message.created",
    description: `Client started conversation "${subject}"`,
  });
  await emailMessageFromClient(thread.id, body, user.name, first);
  revalidatePortal(project.id);
  redirect(`/portal/messages?project=${project.id}&thread=${thread.id}`);
});

// ---------------------------------------------------------------------------
// Warranty
// ---------------------------------------------------------------------------

/** The client reports something to fix: the job's manager (else the admins) hear. */
export const reportWarranty = friendly(async function reportWarranty(fd: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const project = await db.project.findFirst({ where: { id: str(fd, "projectId"), clientId: user.clientId }, select: { id: true } });
  if (!project) throw new Error("Project not found");
  const title = str(fd, "title").slice(0, 200);
  if (!title) throw new Error("Describe what needs to be fixed");
  const row = await createWarranty({
    projectId: project.id,
    title,
    description: strOrNull(fd, "description")?.slice(0, 4000) ?? null,
    location: strOrNull(fd, "location")?.slice(0, 120) ?? null,
    urgent: fd.get("urgent") === "on",
    fromClient: true,
    by: user,
    photos: photosFrom(fd),
  });
  await logActivity({ projectId: project.id, userId: user.id, type: "warranty.created", description: `Client reported warranty ${warrantyNo(row.number)}: ${title}` });
  await emailWarrantyReported(row.id, user.name);
  revalidatePortal(project.id);
  revalidatePath("/warranty");
  redirect(`/portal/warranty?project=${project.id}&open=${row.id}`);
});

/** A note or photo from the client on one of their open requests: the team hears. */
export const clientWarrantyNote = friendly(async function clientWarrantyNote(fd: FormData) {
  const user = await requireClient();
  await stopIfPreview(user);
  const w = await db.warrantyRequest.findFirst({ where: { id: str(fd, "id"), project: { clientId: user.clientId } } });
  if (!w) throw new Error("Request not found");
  const body = str(fd, "body").slice(0, 4000);
  const photos = photosFrom(fd);
  if (!body && !photos.length) throw new Error("Enter a note or add a photo");
  if (body) await db.warrantyNote.create({ data: { requestId: w.id, authorId: user.id, body } });
  const names = await saveWarrantyPhotos(w.id, w.projectId, photos, user.id);
  await emailWarrantyToTeam(w.id, {
    subject: `${user.name} added to warranty ${warrantyNo(w.number)}`,
    lines: [...(body ? [`${user.name} wrote:`, body.slice(0, 600)] : []), ...(names.length ? [`${names.length} photo${names.length === 1 ? "" : "s"} added.`] : [])],
  });
  revalidatePortal(w.projectId);
  revalidatePath("/warranty");
});
