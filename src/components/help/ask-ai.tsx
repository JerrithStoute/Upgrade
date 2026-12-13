"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Sparkles } from "lucide-react";
import type { Access } from "@/lib/access";
import { useWritingHelp } from "@/components/write-help";
import { ASK_AI } from "./ask-ai-event";

export { askAi } from "./ask-ai-event";

// The window (and the manual it needs) loads the first time it's opened, so every page stays light.
const AskAiWindow = dynamic(() => import("./ask-ai-window"), { ssr: false });

/**
 * Ask AI: the round button in the lower right of every page. It opens a small window that answers
 * questions about the program from the help manual. Hidden when the AI key isn't set or the
 * company switched the help bot off (Settings → Company → Writing help).
 */
export function AskAi({ role, access }: { role: string; access: Access }) {
  const flags = useWritingHelp();
  const [started, setStarted] = useState<{ first: string | null } | null>(null);
  // Help's search box can ask before the window has ever been opened.
  useEffect(() => {
    if (started) return;
    const onAsk = (e: Event) => setStarted({ first: (e as CustomEvent<string>).detail });
    window.addEventListener(ASK_AI, onAsk);
    return () => window.removeEventListener(ASK_AI, onAsk);
  }, [started]);
  if (!flags?.ready || !flags.help) return null;
  if (started) return <AskAiWindow role={role} access={access} first={started.first} />;
  return (
    <div className="no-print fixed bottom-20 right-4 z-40 md:bottom-28">
      <button
        type="button"
        aria-label="Ask AI"
        title="Ask AI"
        onClick={() => setStarted({ first: null })}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-700 text-white shadow-lg hover:bg-violet-800"
      >
        <Sparkles className="h-5 w-5" />
      </button>
    </div>
  );
}
