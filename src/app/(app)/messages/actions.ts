"use server";

import { friendly } from "@/lib/friendly-action";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireEdit, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { logActivity } from "@/lib/activity";
import { str } from "@/lib/utils";
import { pushMessageToTeam } from "@/lib/notify-client";
import { translateMessage } from "@/lib/translate";
import { CLIENT_EMAIL_HOLD_MS, canOpen, markRead } from "@/lib/inbox";

/**
 * Job and Company conversations, from a job's Messages tab and the Messages page. `back` is the page
 * the form was on (it's only ever one of ours).
 */

function backTo(fd: FormData, fallback = "/messages") {
  const b = str(fd, "back");
  return b.startsWith("/messages") || b.startsWith("/projects/") ? b : fallback;
}
const withThread = (back: string, threadId: string) => {
  const u = new URL(back, "http://x");
  u.searchParams.delete("new");
  u.searchParams.set("thread", threadId);
  return `${u.pathname}${u.search}`;
};
function refresh(projectId: string | null) {
  revalidatePath("/messages");
  revalidatePath("/", "layout"); // the menu's unread count
  if (projectId) {
    revalidatePath(`/projects/${projectId}/messages`);
    revalidatePath(`/projects/${projectId}`);
  }
  revalidatePath("/portal");
}

/** The team picked for a conversation (always with whoever starts it), only real active team members. */
async function pickedPeople(fd: FormData, me: SessionUser | null) {
  const ids = [...new Set([...fd.getAll("member").map(String), ...(me ? [me.id] : [])])];
  const ok = await db.user.findMany({ where: { id: { in: ids }, role: { in: ["ADMIN", "STAFF"] }, active: true }, select: { id: true } });
  return ok.map((u) => u.id);
}

/** A team message the client can see: its email waits 2 minutes, so it can still be hidden. */
const holdEmail = (clientVisible: boolean) => (clientVisible ? { emailDueAt: new Date(Date.now() + CLIENT_EMAIL_HOLD_MS) } : {});

export const createThread = friendly(async function createThread(fd: FormData) {
  const user = await requireEdit("files");
  const projectId = str(fd, "projectId") || null;
  const project = projectId ? await getProject(projectId) : null;
  const clientVisible = !!project && str(fd, "kind") === "client";
  const subject = str(fd, "subject");
  const body = str(fd, "body");
  if (!subject || !body) throw new Error("Subject and message are required");
  const members = clientVisible ? [] : await pickedPeople(fd, user);
  const now = new Date();
  const thread = await db.messageThread.create({
    data: {
      projectId: project?.id ?? null,
      subject,
      clientVisible,
      lastMessageAt: now,
      messages: { create: { authorId: user.id, body, createdAt: now, ...holdEmail(clientVisible) } },
      members: { create: members.map((userId) => ({ userId })) },
    },
    include: { messages: { select: { id: true } } },
  });
  const first = thread.messages[0]?.id;
  if (first) await translateMessage(first);
  await markRead(user.id, thread.id, now);
  await logActivity({ projectId: project?.id ?? null, userId: user.id, type: "message.thread_created", description: `Started conversation "${subject}"` });
  await pushMessageToTeam(thread.id, body, user, first);
  refresh(project?.id ?? null);
  redirect(withThread(backTo(fd, project ? `/projects/${project.id}/messages` : "/messages"), thread.id));
});

export const replyToThread = friendly(async function replyToThread(fd: FormData) {
  const user = await requireEdit("files");
  const thread = await db.messageThread.findUnique({ where: { id: str(fd, "threadId") }, include: { members: { select: { userId: true } } } });
  if (!thread || !canOpen(user, thread)) throw new Error("Conversation not found");
  const back = backTo(fd);
  const body = str(fd, "body");
  if (!body) redirect(withThread(back, thread.id));
  const now = new Date();
  const msg = await db.message.create({ data: { threadId: thread.id, authorId: user.id, body, createdAt: now, ...holdEmail(thread.clientVisible) } });
  await translateMessage(msg.id);
  await db.messageThread.update({ where: { id: thread.id }, data: { lastMessageAt: now } });
  await markRead(user.id, thread.id, now);
  await logActivity({ projectId: thread.projectId, userId: user.id, type: "message.sent", description: `Replied in "${thread.subject}"` });
  await pushMessageToTeam(thread.id, body, user, msg.id);
  refresh(thread.projectId);
  redirect(withThread(back, thread.id));
});

/** Who's in a team conversation: whoever started it, or an admin. */
export const setThreadPeople = friendly(async function setThreadPeople(fd: FormData) {
  const user = await requireEdit("files");
  const thread = await db.messageThread.findUnique({
    where: { id: str(fd, "threadId") },
    include: { members: { select: { userId: true } }, messages: { orderBy: { createdAt: "asc" }, take: 1, select: { authorId: true } } },
  });
  if (!thread || thread.clientVisible || !canOpen(user, thread)) throw new Error("Conversation not found");
  const starter = thread.messages[0]?.authorId ?? null;
  if (user.role !== "ADMIN" && starter !== user.id) throw new Error("Only whoever started this conversation can change who's in it");
  // Whoever started it stays in it (an admin changing it isn't added unless picked).
  const ids = [...new Set([...(await pickedPeople(fd, null)), ...(starter ? [starter] : [])])];
  await db.$transaction([
    db.messageThreadMember.deleteMany({ where: { threadId: thread.id, userId: { notIn: ids } } }),
    ...ids.filter((id) => !thread.members.some((m) => m.userId === id)).map((userId) => db.messageThreadMember.create({ data: { threadId: thread.id, userId } })),
  ]);
  refresh(thread.projectId);
  redirect(withThread(backTo(fd), thread.id));
});

/** Take a team message back from the client (it's still there for the team), or show it again. */
export const setHiddenFromClient = friendly(async function setHiddenFromClient(fd: FormData) {
  const user = await requireEdit("files");
  const hide = str(fd, "hide") === "1";
  const m = await db.message.findUnique({
    where: { id: str(fd, "messageId") },
    select: { id: true, emailedAt: true, author: { select: { role: true } }, thread: { select: { id: true, subject: true, clientVisible: true, projectId: true, members: { select: { userId: true } } } } },
  });
  if (!m || !m.thread.clientVisible || !canOpen(user, m.thread)) throw new Error("Message not found");
  if (m.author?.role === "CLIENT") throw new Error("A client's own message can't be hidden from them");
  await db.message.update({
    where: { id: m.id },
    // Hidden before its email went: it never goes. Shown again and never emailed: it goes in 2 minutes.
    data: hide ? { hiddenFromClient: true, emailDueAt: null } : { hiddenFromClient: false, ...(m.emailedAt ? {} : holdEmail(true)) },
  });
  await logActivity({ projectId: m.thread.projectId, userId: user.id, type: hide ? "message.hidden" : "message.shown", description: `${hide ? "Hid a message from" : "Showed a message to"} the client in "${m.thread.subject}"` });
  refresh(m.thread.projectId);
  redirect(withThread(backTo(fd), m.thread.id));
});

export const deleteThread = friendly(async function deleteThread(fd: FormData) {
  const user = await requireAdmin();
  const thread = await db.messageThread.findUnique({ where: { id: str(fd, "id") } });
  if (!thread) throw new Error("Conversation not found");
  await db.messageThread.delete({ where: { id: thread.id } });
  await logActivity({ projectId: thread.projectId, userId: user.id, type: "message.thread_deleted", description: `Deleted conversation "${thread.subject}"` });
  refresh(thread.projectId);
  const u = new URL(backTo(fd), "http://x");
  u.searchParams.delete("thread");
  redirect(`${u.pathname}${u.search}`);
});
