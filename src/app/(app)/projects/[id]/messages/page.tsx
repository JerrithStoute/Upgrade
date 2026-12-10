import Link from "@/components/link";
import { MessageSquare, Plus } from "lucide-react";
import { requireView } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { cn, timeAgo } from "@/lib/utils";
import { EmptyState } from "@/components/ui";
import { ListFind } from "@/components/list-find";
import { messageFor } from "@/lib/languages";
import { markRead, teamPeople, unreadIds, visibleWhere } from "@/lib/inbox";
import { NewThreadForm, ThreadView } from "@/components/messages/conversation";

/** A job's conversations: With client (in the client's portal) and Team (the people picked). */
export default async function MessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ thread?: string; new?: string; view?: string }>;
}) {
  const user = await requireView("files");
  const reader = (await db.user.findUnique({ where: { id: user.id }, select: { language: true } }))?.language;
  const { id } = await params;
  const { thread: threadParam, new: newParam, view: viewParam } = await searchParams;
  const project = await getProject(id);
  const all = await db.messageThread.findMany({
    where: { AND: [{ projectId: project.id }, visibleWhere(user)] },
    orderBy: { lastMessageAt: "desc" },
    // Every message's words and who wrote them, so Find can narrow by them; the newest is the preview.
    include: { messages: { orderBy: { createdAt: "desc" }, select: { body: true, lang: true, translations: true, author: { select: { name: true } } } } },
  });
  // Opened from a link to a conversation: its own tab.
  const linked = all.find((t) => t.id === threadParam);
  const view: "client" | "team" = linked ? (linked.clientVisible ? "client" : "team") : viewParam === "team" ? "team" : "client";
  const threads = all.filter((t) => t.clientVisible === (view === "client"));
  const unread = await unreadIds(user.id, all);
  const selectedId = linked?.id ?? threads[0]?.id;
  const selected = selectedId
    ? await db.messageThread.findUnique({
        where: { id: selectedId },
        include: {
          project: { select: { id: true, name: true } },
          members: { select: { userId: true } },
          messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true, role: true } } } },
        },
      })
    : null;
  if (selected) {
    await markRead(user.id, selected.id);
    unread.delete(selected.id);
  }
  const people = await teamPeople();
  const base = `/projects/${project.id}/messages${view === "team" ? "?view=team" : ""}`;
  const link = (q: string) => `${base}${base.includes("?") ? "&" : "?"}${q}`;
  const here = selectedId ? link(`thread=${selectedId}`) : base;
  const starting = !!newParam || threads.length === 0;
  const jobTeam = [project.managerId, ...(await db.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true } })).map((m) => m.userId)].filter((x): x is string => !!x);
  const count = (client: boolean) => all.filter((t) => t.clientVisible === client).length;
  const newCount = (client: boolean) => all.filter((t) => t.clientVisible === client && unread.has(t.id)).length;

  const newBox = <NewThreadForm projectId={project.id} kind={view} people={people} checked={jobTeam} me={user.id} back={base} cancel={threads.length ? here : undefined} />;

  return (
    <div className="space-y-2">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
          <nav className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs" aria-label="Conversations">
            {(["client", "team"] as const).map((v) => (
              <Link
                key={v}
                href={`/projects/${project.id}/messages${v === "team" ? "?view=team" : ""}`}
                aria-current={view === v ? "page" : undefined}
                className={cn("flex items-center gap-1.5 px-3 py-1.5 font-medium", view === v ? "bg-blue-50 text-blue-800" : "text-slate-600 hover:bg-slate-50")}
              >
                {v === "client" ? "With client" : "Team"}
                <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">{count(v === "client")}</span>
                {newCount(v === "client") ? <span className="h-2 w-2 rounded-full bg-blue-600" aria-label="Unread" /> : null}
              </Link>
            ))}
          </nav>
          {threads.length ? <ListFind listId="thread-list" placeholder="Find a conversation…" /> : null}
          <Link href={link(`${selectedId ? `thread=${selectedId}&` : ""}new=1`)} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800">
            <Plus className="h-3.5 w-3.5" /> {view === "team" ? "New team conversation" : "New conversation"}
          </Link>
        </header>
        <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
          {view === "client"
            ? "These appear in the client's portal. The client is emailed 2 minutes after each message; Hide from client takes one back."
            : "Your team only. Only the people in a conversation are notified."}
        </p>

        {threads.length === 0 ? (
          <>
            {newBox}
            <EmptyState icon={MessageSquare} title={view === "team" ? "No team conversations yet" : "No conversations with the client yet"} description="Start one above." />
          </>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr]">
            <div id="thread-list" className="border-b border-slate-100 lg:border-b-0 lg:border-r">
              <div data-find-group>
                <ul>
                  {threads.map((t) => {
                    const last = t.messages[0];
                    const active = t.id === selectedId;
                    const isNew = unread.has(t.id);
                    return (
                      <li
                        key={t.id}
                        data-find={[t.subject, ...t.messages.map((m) => `${m.author?.name ?? ""} ${m.body} ${messageFor(m, reader).text}`)].join(" ").toLowerCase()}
                        className="border-b border-slate-100 last:border-b-0"
                      >
                        <Link href={link(`thread=${t.id}`)} className={cn("flex gap-2 px-4 py-2.5 hover:bg-slate-50", active && "bg-blue-50 hover:bg-blue-50")}>
                          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", isNew ? "bg-blue-600" : "bg-transparent")} aria-label={isNew ? "Unread" : undefined} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className={cn("min-w-0 truncate text-sm", isNew ? "font-semibold" : "font-medium", active ? "text-blue-900" : "text-slate-900")}>{t.subject}</span>
                              <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(t.lastMessageAt)}</span>
                            </span>
                            {last ? (
                              <span className="block truncate text-xs text-slate-500">
                                {last.author ? <span className="font-medium text-slate-600">{last.author.name.split(" ")[0]}: </span> : null}
                                {messageFor(last, reader).text}
                              </span>
                            ) : null}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <p data-find-none hidden className="px-4 py-3 text-sm text-slate-500">
                  None match.
                </p>
              </div>
            </div>

            <div className="flex min-h-[440px] flex-col">
              {starting ? newBox : null}
              {selected ? <ThreadView thread={selected} user={user} reader={reader} back={here} people={people} /> : null}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
