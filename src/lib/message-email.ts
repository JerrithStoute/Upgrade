import "server-only";
import { db, systemDb } from "./db";
import { runAsCompany } from "./tenant";
import { emailMessageToClient } from "./notify-client";

/**
 * The client's email about a team message waits 2 minutes (inbox.ts CLIENT_EMAIL_HOLD_MS): a message
 * sent to the wrong client can be hidden before it goes. Every 20 seconds, the ones whose time is up
 * are sent — each claimed first, so with several copies of the app online it's still sent once.
 */
export async function sendDueMessageEmails(now = new Date()) {
  const due = await systemDb.message.findMany({ where: { emailDueAt: { lte: now } }, select: { id: true, companyId: true }, take: 200 });
  let sent = 0;
  for (const m of due) {
    const claimed = await systemDb.message.updateMany({ where: { id: m.id, emailDueAt: { not: null } }, data: { emailDueAt: null } });
    if (claimed.count !== 1) continue;
    try {
      await runAsCompany(m.companyId, async () => {
        const msg = await db.message.findUnique({
          where: { id: m.id },
          select: { id: true, body: true, hiddenFromClient: true, threadId: true, thread: { select: { clientVisible: true } }, author: { select: { id: true, name: true, email: true } } },
        });
        if (!msg || msg.hiddenFromClient || !msg.thread.clientVisible || !msg.author) return;
        await emailMessageToClient(msg.threadId, msg.body, msg.author, msg.id);
        await db.message.update({ where: { id: msg.id }, data: { emailedAt: new Date() } });
        sent++;
      });
    } catch (e) {
      console.error("[message email] failed:", e instanceof Error ? e.message : e);
    }
  }
  return sent;
}

export function startMessageEmails() {
  const g = globalThis as unknown as { __messageEmailTimer?: ReturnType<typeof setInterval> };
  if (g.__messageEmailTimer) return; // dev reloads re-run register()
  g.__messageEmailTimer = setInterval(() => void sendDueMessageEmails().catch((e) => console.error("[message email]", e)), 20_000);
}
