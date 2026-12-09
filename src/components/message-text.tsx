import { messageFor, translatedLine } from "@/lib/languages";
import { cn } from "@/lib/utils";

/**
 * A job message as one reader sees it: in their language when it was translated for them, with
 * "Translated · Español · Show original" under it (in their language). Works without JavaScript.
 */
export function MessageText({ m, reader, onDark }: { m: { body: string; lang?: string | null; translations?: string | null }; reader: string | null | undefined; onDark?: boolean }) {
  const v = messageFor(m, reader);
  if (!v.from) return <>{v.text}</>;
  const line = translatedLine(v.from, reader);
  return (
    <>
      {v.text}
      <details className={cn("mt-1 text-[11px]", onDark ? "text-blue-100" : "text-slate-500")}>
        <summary className="cursor-pointer select-none list-none hover:underline">
          {line.label} · {line.show}
        </summary>
        <span className="mt-1 block whitespace-pre-line">{v.original}</span>
      </details>
    </>
  );
}
