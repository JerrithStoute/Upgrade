import { ArrowRight } from "lucide-react";
import Link from "@/components/link";
import { CheckList, InviteBand, Shot } from "../parts";

// The page for builders moving off CoConstruct ("CoConstruct alternative" searches land here).
export const metadata = {
  title: "Leaving CoConstruct? Bring your jobs with you",
  description:
    "Moving off CoConstruct? The Builder Station brings your running jobs over from CoConstruct's own project download — estimate, selections, allowances, change orders, messages, files and schedule — and checks the contract to the penny.",
};

const COMES_OVER = [
  "Your estimate, by division, category and item, with your cost codes",
  "Specifications and their wording",
  "Selections and allowances — what's chosen, what's locked, what's still open",
  "Approved change orders, in order and dated — declined and voided ones are left out",
  "Client names, emails, phone numbers and the job address",
  "The job's messages",
  "Files and photos (exact copies are skipped)",
  "The schedule with its task links — or leave it behind if you don't use one",
];

// What a CoConstruct builder used every day, and where it lives here.
const SAME_WORK = [
  { was: "Specs & Selections", now: "Selections and allowances on the estimate; clients choose in their portal" },
  { was: "Change orders", now: "Priced from your items, sent, and approved by the client online" },
  { was: "Client portal", now: "Your company's name only — clients sign in free" },
  { was: "Schedule", now: "Tasks with links and delays, on or off per job" },
  { was: "Budget", now: "Estimated, committed and actual by cost code" },
  { was: "QuickBooks", now: "QuickBooks Desktop sync (Online coming soon)" },
];

const STEPS = [
  { title: "Download the job from CoConstruct", text: "Open the job and download its project data. CoConstruct gives you one ZIP file with everything in it." },
  { title: "Send us the ZIP", text: "Once you have your invitation, send us the file for each job you're running now." },
  { title: "We bring it in and check it", text: "We bring the job over and check that the contract total matches CoConstruct's, to the penny." },
  { title: "Look it over and keep building", text: "Your team and your client pick up where they left off." },
];

// Founding-builder price — change these two and the page follows.
const FOUNDING_PRICE = 199;
const FOUNDING_SPOTS = 50;

const QUESTIONS = [
  {
    q: "What does the move cost?",
    a: "Nothing. We bring your running jobs over for free.",
  },
  {
    q: "Which jobs should I bring over?",
    a: "The jobs you're running now. For finished jobs, keep CoConstruct's downloads as your records.",
  },
  {
    q: "Do I have to set everything up first?",
    a: "No. Your cost codes and items come over with your first job, and the rest of your lists fill in as you work.",
  },
  {
    q: "Will my clients have to start over?",
    a: "They get their own free sign-in and see the same job — selections, change orders, schedule and files — under your company's name.",
  },
  {
    q: "What about invoices and payments?",
    a: "If they're already in QuickBooks, they stay there. The job connects to the same QuickBooks job, so nothing gets entered twice.",
  },
  {
    q: "What does the program cost?",
    a: `For the first ${FOUNDING_SPOTS} builders, $${FOUNDING_PRICE} a month, locked in for as long as you stay. After that it's $299 a month. Either way, five users are included, each one after that is $20 a month, it's month to month, and your clients and vendors log in free.`,
  },
];

export default function LeavingCoConstructPage() {
  return (
    <>
      {/* The pitch */}
      <section className="overflow-hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 pt-14 pb-16 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-20">
          <div>
            <p className="text-sm font-medium text-blue-700">Built by a home builder who ran their jobs on CoConstruct</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Leaving CoConstruct? Bring your jobs with you.</h1>
            <p className="mt-5 text-lg text-slate-600">
              CoConstruct is being phased out. Your jobs don’t have to start over: we bring them across from CoConstruct’s own project download — selections, allowances
              and change orders included — and check the numbers before you take over.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/site/request-invite" className="rounded-md bg-blue-700 px-5 py-3 font-medium text-white shadow-sm hover:bg-blue-800">
                Request an invite
              </Link>
              <a href="#how" className="rounded-md px-5 py-3 font-medium text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
                How the move works
              </a>
            </div>
            <p className="mt-5 text-sm text-slate-500">We move your running jobs for free · Contract total checked to the penny · No contract</p>
          </div>
          <Shot shot="estimate" priority />
        </div>
      </section>

      {/* Why we built it */}
      <section className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">We were CoConstruct builders too.</h2>
          <p className="mt-4 text-slate-600">
            We built our homes on CoConstruct for years. The selections, the allowances and the client portal are why we picked it. With it winding down, we didn’t want
            a program built for remodelers or big commercial jobs — we wanted the same way of working, plus the parts CoConstruct never had. So we built it, and moved our
            own jobs over the same way we’ll move yours.
          </p>
        </div>
      </section>

      {/* What comes over */}
      <section>
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-blue-700">The move</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">What comes over from CoConstruct</h2>
            <p className="mt-4 text-slate-600">
              Everything comes from CoConstruct’s own records — not a spreadsheet you rebuild by hand. Before you take over, the contract total is checked against
              CoConstruct’s: base price, approved change orders and final selections.
            </p>
          </div>
          <CheckList className="text-slate-700" items={COMES_OVER} />
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 border-t border-slate-100 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">How the move works</h2>
          <ol className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-blue-700 font-semibold text-white">{i + 1}</span>
                <h3 className="mt-3 font-medium">{s.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* The same work, here */}
      <section>
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">The way you already work</h2>
          <p className="mt-3 max-w-2xl text-slate-600">What you used every day in CoConstruct is here, organized the way a home builder thinks.</p>
          <div className="mt-10 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {SAME_WORK.map((r) => (
              <div key={r.was} className="grid grid-cols-1 gap-1 px-5 py-4 sm:grid-cols-[14rem_1.5rem_1fr] sm:items-center sm:gap-3">
                <span className="font-medium">{r.was}</span>
                <ArrowRight className="hidden h-4 w-4 text-slate-400 sm:block" />
                <span className="text-slate-600">{r.now}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What CoConstruct never had */}
      <section className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-blue-700">New to you</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">And the takeoff CoConstruct never had.</h2>
            <p className="mt-4 text-slate-600">Measure the plans in the same program, and the quantities price the estimate. No second program, no re-typing.</p>
            <CheckList
              className="mt-5 text-slate-700"
              items={[
                "Walls and rooms found on the plan for you — check them, don't draw them all",
                "Studs, plates, headers, sheathing and drywall from every wall",
                "Joists and rafters at your spacing, with the IRC span tables at hand",
                "Included in the one price",
              ]}
            />
          </div>
          <Shot shot="takeoff" />
        </div>
      </section>

      {/* Founding-builder price */}
      <section className="border-t border-slate-100">
        <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
          <div className="rounded-2xl border-2 border-blue-700 bg-white p-6 text-center shadow-lg">
            <p className="text-sm font-medium text-blue-700">Founding builders · first {FOUNDING_SPOTS} companies</p>
            <p className="mt-3 text-4xl font-semibold tracking-tight text-slate-900">
              ${FOUNDING_PRICE}
              <span className="text-lg font-normal text-slate-500"> a month</span>
            </p>
            <p className="mt-1 text-sm text-slate-500">
              <s>$299</s> · locked in for as long as you stay
            </p>
            <CheckList
              className="mx-auto mt-6 max-w-xs text-left text-sm text-slate-700"
              items={["Your running jobs moved for free", "Five users included, $20 a month each after that", "Everything included, takeoff too", "Month to month, no contract"]}
            />
            <Link href="/site/request-invite" className="mt-6 inline-block rounded-md bg-blue-700 px-5 py-2.5 font-medium text-white hover:bg-blue-800">
              Request an invite
            </Link>
          </div>
        </div>
      </section>

      {/* Questions */}
      <section>
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Questions</h2>
          <dl className="mt-8 space-y-6">
            {QUESTIONS.map((x) => (
              <div key={x.q}>
                <dt className="font-medium">{x.q}</dt>
                <dd className="mt-1 text-slate-600">{x.a}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-10 text-xs text-slate-400">
            CoConstruct and Buildertrend are trademarks of their owners. The Builder Station is not affiliated with or endorsed by them.
          </p>
        </div>
      </section>

      <InviteBand />
    </>
  );
}
