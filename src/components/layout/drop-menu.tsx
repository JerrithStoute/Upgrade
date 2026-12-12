"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * A <details> menu that closes like a menu should: after picking something in it, on a click
 * outside, on Escape, and when the page changes (the top bar stays put between pages).
 */
export function DropMenu({ summary, children, className, summaryClassName, title }: { summary: React.ReactNode; children: React.ReactNode; className?: string; summaryClassName?: string; title?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    ref.current?.removeAttribute("open");
  }, [pathname]);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.removeAttribute("open");
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className={className}>
      <summary className={summaryClassName} title={title}>
        {summary}
      </summary>
      {/* Picking anything in it closes it (a switch or a link). */}
      <div onClick={() => setTimeout(() => ref.current?.removeAttribute("open"), 0)}>{children}</div>
    </details>
  );
}
