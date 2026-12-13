"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { SendHorizontal, Sparkles, X } from "lucide-react";
import type { Access } from "@/lib/access";
import type { HelpArticle } from "@/help/types";
import { visibleArticles } from "@/help/find";
import { askHelp } from "@/app/account/help-actions";
import { useWritingHelp } from "@/components/write-help";
import { AskThread, type AskTurn } from "./help-ask";
import { OPEN_HELP, type OpenHelp } from "./help-link";
import { ASK_AI } from "./ask-ai-event";

/** Opens Ask AI with a question already asked (Help's search box sends its question here). */

const EXAMPLES = ["How do I add an item to a takeoff?", "How do I send a change order to the client?", "How do I invoice the client?"];

/**
 * Ask AI's window (loaded the first time the round button is used; see ask-ai.tsx).
 * Ask AI: the round button in the lower right of every page. A small window above it answers
 * questions about the program from the help manual (src/app/account/help-actions.ts). Hidden when
 * the AI key isn't set or the company switched the help bot off (Settings → Company → Writing help).
 */
export default function AskAiWindow({ role, access, first }: { role: string; access: Access; first: string | null }) {
  const flags = useWritingHelp();
  const pathname = usePathname();
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState<HelpArticle[] | null>(null);
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [text, setText] = useState("");
  const [asking, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const articles = useMemo(() => (all ? visibleArticles(all, role, access) : []), [all, role, access]);
  const on = !!flags?.ready && !!flags.help;

  const load = () => {
    if (!all) void import("@/help").then((m) => setAll(m.ARTICLES));
  };
  const show = () => {
    setOpen(true);
    load();
    setTimeout(() => box.current?.focus(), 0);
  };
  const ask = (q: string) => {
    const question = q.trim();
    if (!question || asking) return;
    const earlier = turns.filter((t) => t.answer?.found).map((t) => ({ question: t.question, answer: t.answer!.steps.join(" ") }));
    setTurns((ts) => [...ts, { question }]);
    setText("");
    start(async () => {
      const r = await askHelp(question, pathname, earlier);
      setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? (r.ok ? { ...t, answer: r.answer } : { ...t, error: r.error }) : t)));
    });
  };

  // A question handed over before this window loaded (Help's search box).
  useEffect(() => {
    load();
    if (first) ask(first);
    else box.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Help's search box: "Ask: …" opens this with the question asked. Esc closes it.
  useEffect(() => {
    const onAsk = (e: Event) => {
      setOpen(true);
      load();
      ask((e as CustomEvent<string>).detail);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && open && setOpen(false);
    window.addEventListener(ASK_AI, onAsk);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(ASK_AI, onAsk);
      window.removeEventListener("keydown", onKey);
    };
  });
  // The newest answer in view.
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [turns, open]);

  if (!on) return null;
  return (
    <div className="no-print fixed bottom-20 right-4 z-40 flex flex-col items-end gap-3 md:bottom-28">
      {open ? (
        <section role="dialog" aria-label="Ask AI" className="flex max-h-[min(36rem,calc(100vh-14rem))] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <Sparkles className="h-4 w-4 text-violet-700" />
            <h2 className="flex-1 text-sm font-semibold text-slate-900">Ask AI</h2>
            <button type="button" aria-label="Close" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </button>
          </header>
          <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {turns.length ? (
              <AskThread
                turns={turns}
                asking={asking}
                articles={articles}
                pathname={pathname}
                onNew={() => {
                  setTurns([]);
                  box.current?.focus();
                }}
                onOpen={(slug, section) => window.dispatchEvent(new CustomEvent<OpenHelp>(OPEN_HELP, { detail: { slug, section: section ?? undefined } }))}
                onLeave={() => setOpen(false)}
              />
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-slate-600">Ask how to do something in the program.</p>
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLES.map((q) => (
                    <button key={q} type="button" className="rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50" onClick={() => ask(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <form
            className="flex items-end gap-2 border-t border-slate-100 px-3 py-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <textarea
              ref={box}
              rows={1}
              value={text}
              aria-label="Ask a question"
              placeholder="Ask a question"
              className="input field-sizing-content max-h-32 min-h-9 flex-1 resize-none text-sm"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(text);
                }
              }}
            />
            <button type="submit" aria-label="Send" disabled={asking || !text.trim()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-700 text-white hover:bg-violet-800 disabled:bg-slate-300">
              <SendHorizontal className="h-4 w-4" />
            </button>
          </form>
        </section>
      ) : null}
      <button
        type="button"
        aria-label={open ? "Close Ask AI" : "Ask AI"}
        title="Ask AI"
        onClick={() => (open ? setOpen(false) : show())}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-700 text-white shadow-lg hover:bg-violet-800"
      >
        {open ? <X className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
      </button>
    </div>
  );
}
