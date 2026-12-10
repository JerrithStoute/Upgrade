import Link from "@/components/link";
import { Building2, HardHat, MessageSquare, Plus } from "lucide-react";
import { requireView } from "@/lib/auth";
import { db } from "@/lib/db";
import { cn, timeAgo } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui";
import { messageFor } from "@/lib/languages";
import { canOpen, markRead, mineWhere, teamPeople, unreadIds } from "@/lib/inbox";
import { NewThreadForm, ThreadView } from "@/components/messages/conversation";

const SHOWS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "team", label: "Team" },
  { key: "client", label: "Clients" },
] as const;
type Show = (typeof SHOWS)[number]["key"];

/**
 * Your messages in one place: Company conversations, then each job's, newest first. Admins can
 * switch to every conversation.
 */
export default async function InboxPage({ searchParams }: { searchParams: Promise<{ thread?: string; new?: string; show?: string; scope?: string }> }) {
  const user = await requireView("files");
  const reader = (await db.user.findUnique({ where: { id: user.id }, select: { language: true } }))?.language;
  const sp = await searchParams;
  const show: Show = SHOWS.some((s) => s.key === sp.show) ? (sp.show as Show) : "all";
  const everything = user.role === "ADMIN" && sp.scope === "all";
  const params = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    if (show !== "all") q.set("show", show);
    if (everything) q.set("scope", "all");
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    else q.delete(k);
    const s = q.toString();
    return `/messages${s ? `?${s}` : ""}`;
  };

  const threads = await db.messageThread.findMany({
    where: mineWhere(user, everything),
    orderBy: { lastMessageAt: "desc" },
    take: 300,
    include: {
      project: { select: { id: true, name: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, lang: true, translations: true, author: { select: { name: true } } } },
    },
  });
  const unread = await unreadIds(user.id, threads);

  // The open one: from the list, or a link (a notification) to any conversation they may open.
  const asked = sp.thread
    ? await db.messageThread.findUnique({
        where: { id: sp.thread },
        include: {
          project: { select: { id: true, name: true } },
          members: { select: { userId: true } },
          messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true, role: true } } } },
        },
      })
    : null;
  const selected = asked && canOpen(user, asked) ? asked : null;
  if (selected) {
    await markRead(user.id, selected.id);
    unread.delete(selected.id);
  }

  const shown = threads.filter((t) => (show === "unread" ? unread.has(t.id) : show === "team" ? !t.clientVisible : show === "client" ? t.clientVisible : true));
  // Company first, then jobs by their newest message.
  const groups = new Map<string, { key: string; name: string; company: boolean; jobId: string | null; items: typeof shown }>();
  for (const t of shown) {
    const key = t.project?.id ?? "company";
    if (!groups.has(key)) groups.set(key, { key, name: t.project?.name ?? "Company", company: !t.project, jobId: t.project?.id ?? null, items: [] });
    groups.get(key)!.items.push(t);
  }
  const ordered = [...groups.values()].sort((a, b) => Number(b.company) - Number(a.company));

  const people = await teamPeople();
  const jobs = await db.project.findMany({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const composing = sp.new === "1";
  const here = params({ thread: selected?.id });
  const canWrite = user.access.files >= 2;

  return (
    <div className="space-y-3">
      <PageHeader title="Messages" description="Your conversations: Company, and each job you're on." />
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
          <nav className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs" aria-label="Show">
            {SHOWS.map((s) => (
              <Link
                key={s.key}
                href={(() => {
                  const q = new URLSearchParams();
                  if (s.key !== "all") q.set("show", s.key);
                  if (everything) q.set("scope", "all");
                  return `/messages${q.size ? `?${q}` : ""}`;
                })()}
                aria-current={show === s.key ? "page" : undefined}
                className={cn("px-3 py-1.5 font-medium", show === s.key ? "bg-blue-50 text-blue-800" : "text-slate-600 hover:bg-slate-50")}
              >
                {s.label}
                {s.key === "unread" && unread.size ? <span className="ml-1 rounded bg-blue-600 px-1.5 text-[11px] text-white">{unread.size}</span> : null}
              </Link>
            ))}
          </nav>
          {user.role === "ADMIN" ? (
            <Link href={`/messages${show !== "all" ? `?show=${show}` : ""}${everything ? "" : `${show !== "all" ? "&" : "?"}scope=all`}`} className="text-xs font-medium text-blue-700 hover:underline">
              {everything ? "Show only mine" : "Show every conversation"}
            </Link>
          ) : null}
          {canWrite ? (
            <Link href={params({ thread: selected?.id, new: "1" })} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800">
              <Plus className="h-3.5 w-3.5" /> New team conversation
            </Link>
          ) : null}
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr]">
          {/* On a phone: the list, or the open conversation. */}
          <div className={cn("border-b border-slate-100 lg:border-b-0 lg:border-r", (selected || composing) && "hidden lg:block")}>
            {ordered.length === 0 ? (
              <EmptyState icon={MessageSquare} title={show === "unread" ? "All caught up" : "No conversations yet"} description={show === "unread" ? "Nothing new." : "Start a team conversation, or one with a client from a job's Messages tab."} />
            ) : (
              ordered.map((g) => (
                <div key={g.key}>
                  <div className="flex items-center justify-between gap-2 bg-slate-50 px-4 py-1.5 text-xs font-medium text-slate-600">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {g.company ? <Building2 className="h-3.5 w-3.5 shrink-0" /> : <HardHat className="h-3.5 w-3.5 shrink-0" />}
                      {g.jobId ? (
                        <Link href={`/projects/${g.jobId}/messages`} className="truncate hover:underline">
                          {g.name}
                        </Link>
                      ) : (
                        <span>{g.name}</span>
                      )}
                    </span>
                    {g.items.some((t) => unread.has(t.id)) ? <span className="text-blue-700">{g.items.filter((t) => unread.has(t.id)).length} new</span> : null}
                  </div>
                  <ul>
                    {g.items.map((t) => {
                      const last = t.messages[0];
                      const isNew = unread.has(t.id);
                      const active = t.id === selected?.id;
                      return (
                        <li key={t.id} className="border-b border-slate-100 last:border-b-0">
                          <Link href={params({ thread: t.id })} className={cn("flex gap-2 px-4 py-2.5 hover:bg-slate-50", active && "bg-blue-50 hover:bg-blue-50")}>
                            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", isNew ? "bg-blue-600" : "bg-transparent")} aria-label={isNew ? "Unread" : undefined} />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="flex min-w-0 items-baseline gap-1.5">
                                  <span className={cn("min-w-0 truncate text-sm text-slate-900", isNew ? "font-semibold" : "font-medium")}>{t.subject}</span>
                                  <span className="shrink-0 rounded bg-slate-100 px-1.5 text-[10px] font-normal text-slate-600">{t.clientVisible ? "Client" : "Team"}</span>
                                </span>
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
                </div>
              ))
            )}
          </div>

          <div className={cn("flex min-h-[440px] flex-col", !(selected || composing) && "hidden lg:flex")}>
            {selected || composing ? (
              <Link href={params({})} className="border-b border-slate-100 px-4 py-2 text-xs font-medium text-blue-700 hover:underline lg:hidden">
                ← All messages
              </Link>
            ) : null}
            {composing && canWrite ? <NewThreadForm projectId={null} kind="team" people={people} checked={[]} me={user.id} back={params({})} jobs={jobs} cancel={here} /> : null}
            {selected ? (
              <ThreadView thread={selected} user={user} reader={reader} back={here} people={people} showJob />
            ) : !composing ? (
              <p className="m-auto px-4 text-sm text-slate-500">Pick a conversation.</p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
