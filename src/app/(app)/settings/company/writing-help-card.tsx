"use client";

import { useState, useTransition } from "react";
import { saveWritingHelp } from "@/app/account/write-actions";
import { WRITING_AREAS, type WritingHelp } from "@/lib/writing-help";
import { cn } from "@/lib/utils";

/**
 * Settings → Company → Writing help: a switch for each part of the program. Off hides Draft and
 * Make this clearer (or the help bot) there; typing your own text always works. Saved as flipped.
 */
export function WritingHelpCard({ initial, ready }: { initial: WritingHelp; ready: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const flip = (key: keyof WritingHelp) => {
    const v = !on[key];
    setOn((o) => ({ ...o, [key]: v }));
    setError(null);
    start(async () => {
      const r = await saveWritingHelp(key, v);
      if (!r.ok) {
        setOn((o) => ({ ...o, [key]: !v }));
        setError("The change wasn't saved. Try again.");
      }
    });
  };
  return (
    <section id="writing-help" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white">
      <div className="px-4 py-2.5">
        <h2 className="inline text-sm font-semibold text-slate-900">Writing help</h2>
        <span className="text-xs text-slate-500"> · AI drafts you can edit. Off hides the buttons in that area.</span>
        {!ready ? <p className="mt-1 text-xs text-amber-700">Not set up on this server yet (no AI key), so the buttons don&apos;t show anywhere.</p> : null}
      </div>
      {WRITING_AREAS.map((a) => (
        <div key={a.key} className={cn("grid grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-2 border-t border-slate-100 px-4 py-2 text-sm", a.key === "matchStyle" && "bg-slate-50/60")}>
          <span className="text-slate-800">{a.label}</span>
          <span className="text-xs text-slate-500">{a.note}</span>
          <button
            type="button"
            role="switch"
            aria-checked={on[a.key]}
            aria-label={a.label}
            onClick={() => flip(a.key)}
            className={cn("relative h-4 w-7 rounded-full transition-colors", on[a.key] ? "bg-blue-600" : "bg-slate-300")}
          >
            <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", on[a.key] ? "left-3.5" : "left-0.5")} />
          </button>
        </div>
      ))}
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
        Only admins can change these. Typing your own text always works.{error ? <span className="ml-2 text-rose-700">{error}</span> : null}
      </p>
    </section>
  );
}
