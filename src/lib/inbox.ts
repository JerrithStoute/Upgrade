import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { SessionUser } from "./auth";

/**
 * Who sees which conversation, and what's unread.
 *
 * - With the client: everyone on the team who can open the job's messages.
 * - Team (a job's, or the Company's): the people whoever started it picked. An older team
 *   conversation with nobody picked stays open to the job's team, as before.
 * - Admins can open any conversation.
 *
 * "Your" conversations (the Messages page and its unread count): the team ones you're in, the
 * client ones on jobs you manage or are on the team of, and any you've written in.
 */

/** Messages from before the unread dots existed count as read. */
export const INBOX_START = new Date("2026-12-10T02:00:00Z");

const theirJobs = (userId: string): Prisma.ProjectWhereInput => ({ OR: [{ managerId: userId }, { members: { some: { userId } } }] });

/** The conversations this person may open (admins: all). */
export function visibleWhere(user: Pick<SessionUser, "id" | "role">): Prisma.MessageThreadWhereInput {
  if (user.role === "ADMIN") return {};
  return { OR: [{ clientVisible: true }, { members: { none: {} } }, { members: { some: { userId: user.id } } }] };
}

/** This person's own conversations (the Messages page). `all`: an admin's every conversation. */
export function mineWhere(user: Pick<SessionUser, "id" | "role">, all = false): Prisma.MessageThreadWhereInput {
  if (all && user.role === "ADMIN") return {};
  return {
    AND: [
      visibleWhere(user),
      {
        OR: [
          { clientVisible: false, members: { some: { userId: user.id } } },
          { clientVisible: false, projectId: { not: null }, members: { none: {} }, project: theirJobs(user.id) },
          { clientVisible: true, project: theirJobs(user.id) },
          { messages: { some: { authorId: user.id } } },
        ],
      },
    ],
  };
}

/** May this person open this conversation? */
export function canOpen(user: Pick<SessionUser, "id" | "role">, t: { clientVisible: boolean; members: { userId: string }[] }) {
  return user.role === "ADMIN" || t.clientVisible || t.members.length === 0 || t.members.some((m) => m.userId === user.id);
}

/** Of these conversations, the ones with something this person hasn't read. */
export async function unreadIds(userId: string, threads: { id: string; lastMessageAt: Date }[]) {
  const fresh = threads.filter((t) => t.lastMessageAt > INBOX_START);
  if (!fresh.length) return new Set<string>();
  const reads = await db.messageThreadRead.findMany({ where: { userId, threadId: { in: fresh.map((t) => t.id) } }, select: { threadId: true, readAt: true } });
  const at = new Map(reads.map((r) => [r.threadId, r.readAt]));
  return new Set(fresh.filter((t) => t.lastMessageAt > (at.get(t.id) ?? INBOX_START)).map((t) => t.id));
}

/** How many of this person's conversations have something new (the menu's count). */
export async function unreadCount(user: Pick<SessionUser, "id" | "role">) {
  try {
    const threads = await db.messageThread.findMany({ where: { AND: [mineWhere(user), { lastMessageAt: { gt: INBOX_START } }] }, select: { id: true, lastMessageAt: true } });
    return (await unreadIds(user.id, threads)).size;
  } catch {
    return 0;
  }
}

/** They've read it (opened it, or just wrote in it). */
export async function markRead(userId: string, threadId: string, at = new Date()) {
  await db.messageThreadRead.upsert({ where: { threadId_userId: { threadId, userId } }, create: { threadId, userId, readAt: at }, update: { readAt: at } }).catch(() => {});
}

/** The team, for picking who's in a conversation. */
export async function teamPeople() {
  return db.user.findMany({ where: { role: { in: ["ADMIN", "STAFF"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** How long a team message to the client waits before its email goes, so a slip can be hidden. */
export const CLIENT_EMAIL_HOLD_MS = 2 * 60 * 1000;
