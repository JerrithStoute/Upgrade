/** Terms and Privacy share this: plain, readable sections (with a draft notice until the attorney's final text is in). */
export function LegalPage({
  title,
  updated,
  sections,
  intro,
  draft = true,
  children,
}: {
  title: string;
  updated: string;
  sections: { h: string; p: string[] }[];
  intro?: string[];
  draft?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      {draft ? (
        <p className="mb-6 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          Draft — to be reviewed by an attorney before The Builder Station opens to the public.
        </p>
      ) : null}
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated {updated}</p>
      {intro?.length ? (
        <div className="mt-8 space-y-3 text-slate-700">
          {intro.map((t) => (
            <p key={t} className={t === t.toUpperCase() ? "font-semibold text-slate-900" : undefined}>
              {t}
            </p>
          ))}
        </div>
      ) : null}
      <div className="mt-10 space-y-8">
        {sections.map((s) => (
          <section key={s.h} id={s.h.match(/^(\d+)\./)?.[1] ? `s${s.h.match(/^(\d+)\./)![1]}` : undefined}>
            <h2 className="text-lg font-semibold">{s.h}</h2>
            {s.p.map((t) => (
              <LegalParagraph key={t} text={t} />
            ))}
          </section>
        ))}
      </div>
      {children}
    </article>
  );
}

/** "1.1  Acceptance.  You accept…" shows its number and heading in bold; "(a) …" list items are indented. */
function LegalParagraph({ text }: { text: string }) {
  const sub = text.match(/^(\d+\.\d+)\s+([^.]+\.)\s+([\s\S]*)$/);
  if (sub)
    return (
      <p className="mt-2 text-slate-700">
        <b className="font-semibold text-slate-900">
          {sub[1]} {sub[2]}
        </b>{" "}
        {sub[3]}
      </p>
    );
  if (/^\([a-z]\)\s/.test(text)) return <p className="mt-1 pl-6 text-slate-700">{text}</p>;
  return <p className="mt-2 text-slate-700">{text}</p>;
}
