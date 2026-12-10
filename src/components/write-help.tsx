"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { MessageSquareText, Sparkles, TriangleAlert } from "lucide-react";
import { writeHelp, type WriteRequest } from "@/app/account/write-actions";
import type { WritingHelp } from "@/lib/writing-help";
import { buttonClasses } from "@/components/ui";

export type WritingFlags = WritingHelp & { ready: boolean };
// The switches come with the page (the app's layout), so nothing is asked in the background as a page opens.
const FlagsContext = createContext<WritingFlags | null>(null);

export function WritingHelpProvider({ flags, children }: { flags: WritingFlags; children: React.ReactNode }) {
  return <FlagsContext.Provider value={flags}>{children}</FlagsContext.Provider>;
}

/** Writing help's switches for this company (null outside the team's pages: nothing shows). */
export function useWritingHelp() {
  return useContext(FlagsContext);
}

/**
 * Under a text box: Draft (when it's empty and there's something to write from) or Make this clearer
 * (the builder's own words). The suggestion shows below; Use this puts it in the box, where it's still
 * theirs to edit and save as usual. Hidden when the area's switch is off (Settings → Company).
 *
 * The box is either one on the page found by its id (`box`, a form's plain textarea), or a
 * controlled one (`value` + `onUse`).
 */
export function WriteHelp({
  area,
  box,
  value,
  onUse,
  facts,
  part,
  className,
}: {
  area: WriteRequest["area"];
  box?: string;
  value?: string;
  onUse?: (text: string) => void;
  /** What a draft is written from; leave out where only Make this clearer makes sense. */
  facts?: () => string;
  /** Proposals: the introduction or the closing, not a category's text. */
  part?: WriteRequest["part"];
  className?: string;
}) {
  const flags = useWritingHelp();
  const [boxText, setBoxText] = useState("");
  const [shown, setShown] = useState<{ mode: WriteRequest["mode"]; text: string; legal?: boolean } | null>(null);
  // Prompt AI: the line to type in is open, and what's typed (kept for Shorter / Try again).
  const [prompting, setPrompting] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  // A form's own box: follow what's typed in it.
  useEffect(() => {
    if (!box) return;
    const el = document.getElementById(box) as HTMLTextAreaElement | HTMLInputElement | null;
    if (!el) return;
    const read = () => setBoxText(el.value);
    read();
    el.addEventListener("input", read);
    return () => el.removeEventListener("input", read);
  }, [box]);

  if (!flags?.ready || !flags[area]) return null;
  const current = (box ? boxText : (value ?? "")).trim();
  const mode: WriteRequest["mode"] | null = current ? "clearer" : facts ? "draft" : null;

  const run = (m: WriteRequest["mode"], adjust?: WriteRequest["adjust"]) => {
    setError(null);
    // What's in the box right now (a form may have cleared it since it was last typed in).
    const now = box ? ((document.getElementById(box) as HTMLTextAreaElement | null)?.value ?? "").trim() : current;
    if (!adjust && box) setBoxText(now);
    if (!adjust && m === "clearer" && !now) return;
    if (m === "prompt" && !prompt.trim()) return setError("Type what you want it to write.");
    start(async () => {
      const r = await writeHelp({
        area,
        mode: m,
        text: now,
        facts: m !== "clearer" ? facts?.() : undefined,
        prompt: m === "prompt" ? prompt : undefined,
        adjust,
        part,
      });
      if (r.ok) {
        setShown({ mode: m, text: r.text, legal: r.legal });
        setPrompting(false);
      } else setError(r.error);
    });
  };
  const use = () => {
    if (!shown) return;
    if (box) {
      const el = document.getElementById(box) as HTMLTextAreaElement | HTMLInputElement | null;
      if (el) {
        el.value = shown.text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.focus();
      }
    } else onUse?.(shown.text);
    setShown(null);
  };

  if (shown)
    return (
      <div className={`space-y-1.5 rounded-md border border-blue-200 bg-blue-50/40 p-2 ${className ?? ""}`}>
        {shown.text ? <p className="whitespace-pre-line text-sm text-slate-800">{shown.text}</p> : null}
        {shown.legal ? (
          <p className="flex items-start gap-1.5 border-t border-blue-200 pt-1.5 text-xs text-amber-800">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {shown.text ? "AI wording, not legal advice. Have your attorney review terms before you use them." : "AI can't give legal advice. Ask your attorney."}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5">
          {shown.text ? (
            <button type="button" className={buttonClasses("primary", "xs")} disabled={busy} onClick={use}>
              Use this
            </button>
          ) : null}
          {(shown.text ? (["shorter", "longer", "again"] as const) : []).map((how) => (
            <button key={how} type="button" className={buttonClasses("secondary", "xs")} disabled={busy} onClick={() => run(shown.mode, { previous: shown.text, how })}>
              {how === "shorter" ? "Shorter" : how === "longer" ? "More detail" : "Try again"}
            </button>
          ))}
          <button type="button" className="px-1 text-xs text-slate-500 hover:text-slate-800" disabled={busy} onClick={() => setShown(null)}>
            Cancel
          </button>
          <span className="ml-auto text-xs text-slate-400">{busy ? "Writing…" : shown.mode === "clearer" ? "Suggestion · your text is unchanged" : "Draft · edit before saving"}</span>
        </div>
        {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      </div>
    );

  if (prompting)
    return (
      <div className={`space-y-1 ${className ?? ""}`}>
        <div className="flex items-center gap-1.5">
          <input
            className="input h-8 flex-1 text-sm"
            value={prompt}
            autoFocus
            maxLength={1000}
            aria-label="Prompt AI"
            placeholder="Fixed price, 10% deposit, 1-year warranty"
            onChange={(e) => {
              setPrompt(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                run("prompt");
              } else if (e.key === "Escape") setPrompting(false);
            }}
          />
          <button type="button" className={buttonClasses("primary", "xs")} disabled={busy} onClick={() => run("prompt")}>
            {busy ? "Writing…" : "Write"}
          </button>
          <button type="button" className="px-1 text-xs text-slate-500 hover:text-slate-800" disabled={busy} onClick={() => setPrompting(false)}>
            Cancel
          </button>
        </div>
        <p className="text-xs text-slate-500">Tell it what to write or change. It uses this job&apos;s facts, never prices.</p>
        {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      </div>
    );

  return (
    <div className={`flex items-center gap-4 text-xs ${className ?? ""}`}>
      {mode ? (
        <button type="button" className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline disabled:text-slate-400" disabled={busy} onClick={() => run(mode)}>
          <Sparkles className="h-3.5 w-3.5" />
          {busy ? "Writing…" : mode === "draft" ? "Draft" : "Make this clearer"}
        </button>
      ) : null}
      <button
        type="button"
        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline disabled:text-slate-400"
        disabled={busy}
        onClick={() => {
          setError(null);
          setPrompting(true);
        }}
      >
        <MessageSquareText className="h-3.5 w-3.5" />
        Prompt AI
      </button>
      {error ? <span className="text-rose-700">{error}</span> : null}
    </div>
  );
}
