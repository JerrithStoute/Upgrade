import Link from "@/components/link";
import { ArrowLeft, KeyRound, Languages, LogOut, Mail, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { systemDb } from "@/lib/db";
import { setupSecret } from "@/lib/two-step-setup";
import { fmtDateTime } from "@/lib/utils";
import { SetupForm } from "../login/two-step/forms";
import { PasswordForm, TwoStepOnForms } from "./forms";
import { setLanguage, setMorningEmail, signOutAll, startStationOwner } from "./actions";
import { LANGUAGES } from "@/lib/languages";
import { parseWritingHelp } from "@/lib/writing-help";
import { isPlatformAdmin } from "@/lib/builder-invites";
import { companyClock } from "@/lib/company-zone";
import { PhoneAppCard } from "@/components/phone-app";
import { appIdentity } from "@/lib/app-identity";
import { PUSH_KINDS, kindsFor, pushOffList, pushPublicKey } from "@/lib/push";
import { MailboxCard } from "./mailbox-card";

export const metadata = { title: "Your account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ twostep?: string; setup?: string; mail?: string; language?: string }> }) {
  const me = await requireUser();
  const { dateTime } = await companyClock();
  const sp = await searchParams;
  const [seat, login, company] = await Promise.all([
    systemDb.user.findUniqueOrThrow({ where: { id: me.id }, select: { email: true, name: true, morningEmail: true, lastSignInAt: true, pushOff: true, language: true } }),
    // Password and two-step belong to the main login, whichever company they're in now (companies.ts).
    systemDb.user.findUniqueOrThrow({ where: { id: me.loginId }, select: { totpEnabledAt: true, backupCodes: true, passwordChangedAt: true } }),
    systemDb.company.findUnique({ where: { id: me.companyId }, select: { name: true, requireTwoStep: true, writingHelp: true } }),
  ]);
  const user = { ...seat, ...login };
  const app = await appIdentity();
  const off = pushOffList(user.pushOff);
  const home = me.role === "CLIENT" ? "/portal" : me.role === "VENDOR" ? "/vendor" : "/dashboard";
  const team = me.role === "ADMIN" || me.role === "STAFF";
  const backupLeft = user.backupCodes ? (JSON.parse(user.backupCodes) as string[]).length : 0;
  const setup = !user.totpEnabledAt && sp.setup === "1" ? await setupSecret(me.loginId) : null;
  const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";
  // Whoever runs The Builder Station: until it has an owner, they start its own sign-in from here.
  // (Until an owner has finished — password and phone code — so a setup left halfway can be started again.)
  const stationOwnerNeeded =
    isPlatformAdmin(user.email) && !(await systemDb.stationUser.count({ where: { role: "OWNER", active: true, passwordHash: { not: null }, totpEnabledAt: { not: null } } }));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <Link href={home} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Your account</h1>
          <p className="text-sm text-slate-500">
            {user.name} · {user.email} · {company?.name}
          </p>
        </div>
        {sp.twostep === "on" ? <p className="rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Two-step sign-in is on.</p> : null}
        {stationOwnerNeeded ? (
          <section className={card}>
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
              <UserPlus className="h-4 w-4 text-slate-400" /> The Builder Station
            </h2>
            <p className="mb-3 text-sm text-slate-500">
              You are the owner. The Builder Station admin area has its own sign-in, separate from {company?.name ?? "your company"}: set a password and a phone code for it, then sign in at /station/login. Your Station staff receive their own Station sign-in, never through {company?.name ?? "your company"}.
            </p>
            <form action={startStationOwner}>
              <button type="submit" className="rounded-md bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800">
                Set up my Station sign-in
              </button>
            </form>
          </section>
        ) : null}

        {process.env.ANTHROPIC_API_KEY && parseWritingHelp(company?.writingHelp).translation ? (
          <section id="language" className={card}>
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
              <Languages className="h-4 w-4 text-slate-400" /> Language
            </h2>
            <p className="mb-3 text-sm text-slate-500">Job messages from people who write in another language are translated into this one. The rest of the program stays in English.</p>
            {sp.language ? <p className="mb-3 rounded-md bg-emerald-50 px-3 py-1.5 text-sm text-emerald-800">Language saved.</p> : null}
            <form action={setLanguage} className="flex items-center gap-2">
              <select name="language" defaultValue={user.language ?? "en"} className="input !w-56" aria-label="Language">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native === l.name ? l.name : `${l.native} (${l.name})`}
                  </option>
                ))}
              </select>
              <button type="submit" className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Save
              </button>
            </form>
          </section>
        ) : null}

        <section id="app" className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
            <Smartphone className="h-4 w-4 text-slate-400" /> Phone app
          </h2>
          <p className="mb-4 text-sm text-slate-500">{app.name} on your home screen like any other app, with a notification when something needs your attention.</p>
          <PhoneAppCard name={app.name} publicKey={pushPublicKey()} kinds={kindsFor(me.role).map((k) => ({ key: k, label: PUSH_KINDS[k].label, on: !off.includes(k) }))} />
        </section>

        <section className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
            <KeyRound className="h-4 w-4 text-slate-400" /> Password
          </h2>
          <p className="mb-4 text-sm text-slate-500">{user.passwordChangedAt ? `Last changed ${dateTime(user.passwordChangedAt)}.` : "Changing it signs you out on your other devices."}</p>
          <PasswordForm />
        </section>

        <section className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-slate-400" /> Two-step sign-in
          </h2>
          {user.totpEnabledAt ? (
            <>
              <p className="mb-4 text-sm text-slate-500">
                <span className="font-medium text-emerald-700">On</span> since {dateTime(user.totpEnabledAt)} — signing in requires a code from your authenticator app. {backupLeft} backup
                code{backupLeft === 1 ? "" : "s"} left.
              </p>
              <TwoStepOnForms canTurnOff={!(company?.requireTwoStep && team)} />
            </>
          ) : setup ? (
            <div className="max-w-sm">
              <SetupForm qr={setup.qr} secret={setup.secret} />
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-slate-500">
                Off. When on, signing in also requires a 6-digit code from an app on your phone, so a stolen password alone cannot be used to sign in.
              </p>
              <Link href="/account?setup=1" className="inline-block rounded-md bg-blue-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-800">
                Set up two-step sign-in
              </Link>
            </>
          )}
        </section>

        {team ? <MailboxCard userId={me.id} email={user.email} company={company?.name ?? "your company"} said={sp.mail} /> : null}

        {team ? (
          <section className={card}>
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
              <Mail className="h-4 w-4 text-slate-400" /> Morning email
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              <span className={user.morningEmail ? "font-medium text-emerald-700" : "font-medium text-slate-700"}>{user.morningEmail ? "On" : "Off"}</span> — one email each morning with your items for the day: to-dos and reminders due, tasks starting and selections awaiting a decision. No email is sent on days with nothing due.
            </p>
            <form action={setMorningEmail}>
              <input type="hidden" name="on" value={user.morningEmail ? "0" : "1"} />
              <button type="submit" className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                {user.morningEmail ? "Turn it off" : "Turn it on"}
              </button>
            </form>
          </section>
        ) : null}

        <section className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
            <LogOut className="h-4 w-4 text-slate-400" /> Sign out everywhere
          </h2>
          <p className="mb-4 text-sm text-slate-500">
            Signs you out on all phones and computers, including this one. Use this if a phone is lost or a computer is shared.{" "}
            {user.lastSignInAt ? `Last sign-in ${dateTime(user.lastSignInAt)}.` : ""}
          </p>
          <form action={signOutAll}>
            <button type="submit" className="rounded-md border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50">
              Sign out everywhere
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
