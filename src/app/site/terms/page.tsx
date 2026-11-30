import { LegalPage } from "../legal";
import { TERMS_UPDATED } from "@/lib/terms";
import { BETA_INTRO, BETA_TERMS, TERMS_INTRO, TERMS_SECTIONS } from "./text";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated={TERMS_UPDATED} intro={TERMS_INTRO} sections={TERMS_SECTIONS} draft={false}>
      <section id="appendix-a" className="mt-14 border-t border-slate-200 pt-10">
        <h2 className="text-center text-lg font-semibold">Appendix A</h2>
        <p className="text-center text-sm font-semibold tracking-wide text-slate-600">BETA TERMS</p>
        <p className="mt-4 text-slate-700">{BETA_INTRO}</p>
        <div className="mt-6 overflow-hidden rounded-md ring-1 ring-slate-300">
          <p className="bg-slate-200 px-4 py-2 text-center text-sm font-semibold">Beta Period</p>
          <dl className="divide-y divide-slate-200">
            {BETA_TERMS.map((r) => (
              <div key={r.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
                <dt className="font-semibold text-slate-900">{r.label}</dt>
                <dd className="text-slate-700">{r.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </LegalPage>
  );
}
