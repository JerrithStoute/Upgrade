"use client";

import { useState } from "react";
import Link from "@/components/link";
import { ArrowRight, Sparkles, ThumbsDown, ThumbsUp, TriangleAlert } from "lucide-react";
import type { HelpArticle } from "@/help/types";
import { pageFor } from "@/help/as-text";
import type { HelpAnswer } from "@/app/account/help-actions";
import { openReportProblemWith } from "@/components/report-problem";
import { Rich } from "./help-article";

/** Under an answer to a legal question: the program's help isn't a lawyer. */
function LegalNote() {
  return (
    <p className="flex items-start gap-1.5 text-xs text-amber-800">
      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      AI can&apos;t give legal advice. Ask your attorney.
    </p>
  );
}

export type AskTurn = { question: string; answer?: HelpAnswer; error?: string };

/** Help's Ask: each question, its answer in short steps, where it came from in the manual, and Go to. */
export function AskThread({
  turns,
  asking,
  articles,
  pathname,
  onNew,
  onOpen,
  onLeave,
}: {
  turns: AskTurn[];
  asking: boolean;
  articles: HelpArticle[];
  pathname: string;
  onNew: () => void;
  onOpen: (slug: string, section: string | null) => void;
  /** Closes the panel (Go to another page). */
  onLeave: () => void;
}) {
  if (!turns.length)
    return (
      <p className="text-sm text-slate-500">
        Type a question in the box above and press Enter. Answers come from the help manual.
      </p>
    );
  return (
    <div className="space-y-4">
      {turns.map((t, i) => (
        <Turn key={i} turn={t} pending={asking && i === turns.length - 1 && !t.answer && !t.error} articles={articles} pathname={pathname} onOpen={onOpen} onLeave={onLeave} />
      ))}
      {!asking ? (
        <div className="flex items-center gap-3 border-t border-slate-200 pt-2 text-xs">
          <button type="button" className="shrink-0 font-medium text-slate-600 hover:text-slate-900" onClick={onNew}>
            New question
          </button>
          <span className="text-slate-400">AI answers can be wrong. Check the manual if unsure.</span>
        </div>
      ) : null}
    </div>
  );
}

function Turn({
  turn,
  pending,
  articles,
  pathname,
  onOpen,
  onLeave,
}: {
  turn: AskTurn;
  pending: boolean;
  articles: HelpArticle[];
  pathname: string;
  onOpen: (slug: string, section: string | null) => void;
  onLeave: () => void;
}) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const a = turn.answer;
  const source = a?.slug ? articles.find((x) => x.slug === a.slug) : undefined;
  const goTo = source ? pageFor(source, pathname) : null;
  const report = () =>
    openReportProblemWith(
      `Help's Ask didn't answer this.\n\nI asked: “${turn.question}”\n\n${a?.found ? `It said:\n${a.steps.join("\n")}\n\n` : ""}What I was trying to do: `,
    );

  return (
    <div className="space-y-2">
      <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-900">{turn.question}</p>
      {pending ? (
        <p className="flex items-center gap-1.5 text-sm text-slate-500">
          <Sparkles className="h-3.5 w-3.5 animate-pulse" /> Finding the answer…
        </p>
      ) : turn.error ? (
        <p className="text-sm text-slate-600">{turn.error}</p>
      ) : a && !a.found ? (
        <div className="space-y-1 text-sm text-slate-700">
          {a.legal ? <LegalNote /> : <p>The help manual doesn&apos;t cover this.</p>}
          <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={report}>
            Report a problem
          </button>
        </div>
      ) : a ? (
        <div className="space-y-2 text-sm text-slate-800">
          {a.legal ? <LegalNote /> : null}
          {a.steps.length > 1 ? (
            <ol className="list-decimal space-y-1 pl-5">
              {a.steps.map((s, i) => (
                <li key={i}>
                  <Rich text={s.replace(/^\d+[.)]\s*/, "")} />
                </li>
              ))}
            </ol>
          ) : (
            <p>
              <Rich text={a.steps[0] ?? ""} />
            </p>
          )}
          {goTo && goTo !== pathname.split("?")[0] && source ? (
            <Link href={goTo} onClick={onLeave} className="btn plain inline-flex h-7 items-center gap-1 text-xs">
              Go to {source.title} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
          {source ? (
            <p className="text-xs text-slate-500">
              From the help manual:{" "}
              <button type="button" className="text-blue-700 hover:underline" onClick={() => onOpen(source.slug, a.section || null)}>
                {source.title}
                {a.section ? ` · ${a.section}` : ""}
              </button>
            </p>
          ) : null}
          <div className="flex items-center gap-3 text-xs text-slate-500">
            {vote === "up" ? (
              <span>Thanks.</span>
            ) : vote === "down" ? (
              <span>
                Sorry about that.{" "}
                <button type="button" className="font-medium text-blue-700 hover:underline" onClick={report}>
                  Report a problem
                </button>
              </span>
            ) : (
              <>
                <button type="button" className="flex items-center gap-1 hover:text-slate-800" onClick={() => setVote("up")}>
                  <ThumbsUp className="h-3.5 w-3.5" /> Helped
                </button>
                <button type="button" className="flex items-center gap-1 hover:text-slate-800" onClick={() => setVote("down")}>
                  <ThumbsDown className="h-3.5 w-3.5" /> Didn&apos;t help
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
