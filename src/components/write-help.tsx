"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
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
  const [shown, setShown] = useState<{ mode: WriteRequest["mode"]; text: string } | null>(null);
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
    start(async () => {
      const r = await writeHelp({ area, mode: m, text: now, facts: m === "draft" ? facts?.() : undefined, adjust, part });
      if (r.ok) setShown({ mode: m, text: r.text });
      else setError(r.error);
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
        <p className="whitespace-pre-line text-sm text-slate-800">{shown.text}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={buttonClasses("primary", "xs")} disabled={busy} onClick={use}>
            Use this
          </button>
          {(["shorter", "longer", "again"] as const).map((how) => (
            <button key={how} type="button" className={buttonClasses("secondary", "xs")} disabled={busy} onClick={() => run(shown.mode, { previous: shown.text, how })}>
              {how === "shorter" ? "Shorter" : how === "longer" ? "More detail" : "Try again"}
            </button>
          ))}
          <button type="button" className="px-1 text-xs text-slate-500 hover:text-slate-800" disabled={busy} onClick={() => setShown(null)}>
            Cancel
          </button>
          <span className="ml-auto text-xs text-slate-400">{busy ? "Writing…" : shown.mode === "draft" ? "Draft · edit before saving" : "Suggestion · your text is unchanged"}</span>
        </div>
        {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      </div>
    );

  if (!mode) return null;
  return (
    <div className={`flex items-center gap-2 text-xs ${className ?? ""}`}>
      <button type="button" className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline disabled:text-slate-400" disabled={busy} onClick={() => run(mode)}>
        <Sparkles className="h-3.5 w-3.5" />
        {busy ? "Writing…" : mode === "draft" ? "Draft" : "Make this clearer"}
      </button>
      {error ? <span className="text-rose-700">{error}</span> : null}
    </div>
  );
}
