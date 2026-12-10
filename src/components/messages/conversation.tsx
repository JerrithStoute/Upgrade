import Link from "@/components/link";
import { Lock, Send, Users, EyeOff } from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { cn, timeAgo } from "@/lib/utils";
import { Badge, Avatar, SubmitButton, ConfirmForm } from "@/components/ui";
import { WriteHelp } from "@/components/write-help";
import { MessageText } from "@/components/message-text";
import { companyClock } from "@/lib/company-zone";
import { replyToThread, deleteThread, setThreadPeople, setHiddenFromClient, createThread } from "@/app/(app)/messages/actions";

/**
 * One conversation, its people and its reply box — the same on a job's Messages tab and on the
 * Messages page. Server-rendered; every button is a plain form.
 */

export type Person = { id: string; name: string };
export type OpenThread = {
  id: string;
  subject: string;
  clientVisible: boolean;
  createdAt: Date;
  project: { id: string; name: string } | null;
  members: { userId: string }[];
  messages: {
    id: string;
    body: string;
    lang: string | null;
    translations: string | null;
    hiddenFromClient: boolean;
    emailDueAt: Date | null;
    createdAt: Date;
    author: { id: string; name: string; role: string } | null;
  }[];
};

/** Checkboxes for who's in a team conversation (the person writing is always in it). */
export function PeoplePicker({ people, checked, me }: { people: Person[]; checked: string[]; me?: string }) {
  const others = people.filter((p) => p.id !== me);
  if (!others.length) return <p className="text-xs text-slate-500">Nobody else is on the team yet.</p>;
  return (
    <fieldset>
      <legend className="mb-1 text-xs text-slate-600">Who&apos;s in it · only they&apos;re notified</legend>
      <div className="flex flex-wrap gap-1.5">
        {others.map((p) => (
          <label key={p.id} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 has-checked:border-blue-400 has-checked:bg-blue-50">
            <input type="checkbox" name="member" value={p.id} defaultChecked={checked.includes(p.id)} className="h-3.5 w-3.5 rounded border-slate-300" />
            {p.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Start a conversation: with the client (a job's), or a team one with the people picked. */
export function NewThreadForm({
  projectId,
  kind,
  people,
  checked,
  me,
  back,
  jobs,
  cancel,
}: {
  projectId: string | null;
  kind: "client" | "team";
  people: Person[];
  checked: string[];
  me: string;
  back: string;
  /** The Messages page: pick Company or a job. */
  jobs?: { id: string; name: string }[];
  cancel?: string;
}) {
  return (
    <div className="border-b border-slate-100 bg-blue-50/50 px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900">{kind === "client" ? "New conversation with the client" : "New team conversation"}</span>
        {cancel ? (
          <Link href={cancel} className="text-xs font-medium text-blue-700 hover:underline">
            Cancel
          </Link>
        ) : null}
      </div>
      <form action={createThread} className="space-y-2">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="back" value={back} />
        {jobs ? (
          <label className="flex items-center gap-2 text-xs text-slate-700">
            About
            <select name="projectId" className="input h-8 py-1! w-auto text-sm" defaultValue="">
              <option value="">Company (not a job)</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="projectId" value={projectId ?? ""} />
        )}
        <input name="subject" className="input h-8 py-1! text-sm" required placeholder="Subject" aria-label="Subject" autoFocus />
        {kind === "team" ? <PeoplePicker people={people} checked={checked} me={me} /> : null}
        <textarea id="msg-first" name="body" className="input text-sm" rows={3} required placeholder="Write the first message…" aria-label="First message" />
        <WriteHelp area="messages" box="msg-first" />
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton size="xs" pendingText="Starting…">
            Start conversation
          </SubmitButton>
          {kind === "client" ? <span className="text-xs text-slate-500">The client is emailed 2 minutes after each message.</span> : null}
        </div>
      </form>
    </div>
  );
}

export async function ThreadView({ thread, user, reader, back, people, showJob }: { thread: OpenThread; user: SessionUser; reader: string | null | undefined; back: string; people: Person[]; showJob?: boolean }) {
  const { dateTime } = await companyClock();
  const team = !thread.clientVisible;
  const starter = thread.messages[0]?.author?.id ?? null;
  const canPick = team && (user.role === "ADMIN" || starter === user.id);
  const names = thread.members.map((m) => people.find((p) => p.id === m.userId)?.name).filter(Boolean) as string[];
  const canWrite = user.access.files >= 2;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-slate-100 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-slate-900">{thread.subject}</h2>
        {team ? (
          <Badge className="bg-slate-100 text-slate-600 ring-slate-200">
            <Lock className="mr-1 h-2.5 w-2.5" /> Team
          </Badge>
        ) : null}
        <span className="text-xs text-slate-500" title={`Started ${dateTime(thread.createdAt)}`}>
          {showJob ? (
            thread.project ? (
              <>
                <Link href={`/projects/${thread.project.id}/messages?thread=${thread.id}${team ? "&view=team" : ""}`} className="text-blue-700 hover:underline">
                  {thread.project.name}
                </Link>
                {" · "}
              </>
            ) : (
              "Company · "
            )
          ) : null}
          {team ? (names.length ? names.join(", ") : "The job's team") : "with the client"}
        </span>
        {user.role === "ADMIN" ? (
          <ConfirmForm action={deleteThread} hidden={{ id: thread.id, back }} message={`Delete "${thread.subject}" and all of its messages?`} variant="ghost" size="xs" className="ml-auto">
            <span className="text-rose-600">Delete…</span>
          </ConfirmForm>
        ) : null}
      </div>
      {canPick ? (
        <details className="border-b border-slate-100 px-4 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-blue-700">
            <Users className="mr-1 inline h-3.5 w-3.5" />
            Change who&apos;s in it
          </summary>
          <form action={setThreadPeople} className="mt-2 space-y-2">
            <input type="hidden" name="threadId" value={thread.id} />
            <input type="hidden" name="back" value={back} />
            <PeoplePicker people={people} checked={thread.members.map((m) => m.userId)} me={starter ?? undefined} />
            <SubmitButton size="xs" variant="secondary" pendingText="Saving…">
              Save
            </SubmitButton>
          </form>
        </details>
      ) : null}
      <div className="flex-1 space-y-3 bg-slate-50/60 px-4 py-3">
        {thread.messages.map((m) => {
          const mine = m.author?.id === user.id;
          const name = m.author?.name ?? "Unknown";
          const hideable = !team && canWrite && m.author?.role !== "CLIENT";
          return (
            <div key={m.id} className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
              <Avatar name={name} className={cn(m.author?.role === "CLIENT" && "bg-emerald-100 text-emerald-800")} />
              <div className={cn("max-w-[75%]", mine ? "items-end text-right" : "items-start")}>
                <div className={cn("mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500", mine && "justify-end")}>
                  <span className="font-medium text-slate-700">{mine ? "You" : name}</span>
                  {m.author && !mine ? <Badge status={m.author.role} className="px-1.5 py-0 text-[10px]" /> : null}
                  <span title={dateTime(m.createdAt)}>{timeAgo(m.createdAt)}</span>
                  {m.hiddenFromClient ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 text-amber-800 ring-1 ring-amber-200">
                      <EyeOff className="h-2.5 w-2.5" /> Hidden from client
                    </span>
                  ) : null}
                </div>
                <div
                  className={cn(
                    "inline-block whitespace-pre-line rounded-2xl px-3.5 py-2 text-left text-sm shadow-sm",
                    m.hiddenFromClient
                      ? "border border-dashed border-slate-300 bg-slate-100 text-slate-600 shadow-none"
                      : mine
                        ? "rounded-br-sm bg-blue-700 text-white"
                        : "rounded-bl-sm bg-white text-slate-800 ring-1 ring-slate-200",
                  )}
                >
                  <MessageText m={m} reader={reader} onDark={mine && !m.hiddenFromClient} />
                </div>
                {hideable ? (
                  <form action={setHiddenFromClient} className={cn("mt-0.5 text-[11px]", mine && "text-right")}>
                    <input type="hidden" name="messageId" value={m.id} />
                    <input type="hidden" name="hide" value={m.hiddenFromClient ? "0" : "1"} />
                    <input type="hidden" name="back" value={back} />
                    {!m.hiddenFromClient && m.emailDueAt ? <span className="mr-1.5 text-slate-400">Client email pending ·</span> : null}
                    <button type="submit" className="font-medium text-blue-700 hover:underline">
                      {m.hiddenFromClient ? "Show to client" : "Hide from client"}
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {canWrite ? (
        <>
          <form action={replyToThread} className="flex items-end gap-2 border-t border-slate-100 px-4 py-2.5">
            <input type="hidden" name="threadId" value={thread.id} />
            <input type="hidden" name="back" value={back} />
            <textarea id="msg-reply" name="body" aria-label="Reply" className="input min-h-9 flex-1 text-sm" rows={2} required placeholder={team ? "Reply to the team…" : "Reply (visible to the client)…"} />
            <SubmitButton size="xs" pendingText="Sending…">
              <Send className="h-3.5 w-3.5" /> Send
            </SubmitButton>
          </form>
          <WriteHelp area="messages" box="msg-reply" className="px-4 pb-2" />
        </>
      ) : null}
    </>
  );
}
