import { requireStaff } from "@/lib/auth";
import { db, systemDb } from "@/lib/db";
import { readStatus, trialNote } from "@/lib/builder-status";
import { AppMain, Sidebar, MobileNav } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { getBrand } from "@/lib/company-brand";
import { navPages } from "@/lib/access";
import { ViewOnly } from "@/components/layout/view-only";
import { workScreenCss } from "@/lib/brand-style";
import { providerOf } from "@/lib/mailbox";
import { AskAi } from "@/components/help/ask-ai";
import { WritingHelpProvider } from "@/components/write-help";
import { parseWritingHelp } from "@/lib/writing-help";
import { unreadCount } from "@/lib/inbox";
import { myCompanies } from "@/lib/companies";

/** Today (a function, so the layout itself stays free of the clock). */
const nowDate = () => new Date();

const MENU = ["/dashboard", "/messages", "/leads", "/projects", "/spec", "/directory", "/schedule", "/todos", "/warranty", "/time", "/invoices", "/bills", "/inventory", "/reports", "/catalog", "/settings"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const [company, brand, standing, mailbox, companies] = await Promise.all([
    db.company.findFirst(),
    getBrand(),
    // Where the company stands with The Builder Station — only its status and trial date, never the Station's notes.
    user.role === "ADMIN" ? systemDb.stationBuilder.findUnique({ where: { companyId: user.companyId }, select: { status: true, trialEndsAt: true } }) : null,
    // Their own Gmail / Outlook stopped working (mailbox.ts): said on every page until they reconnect, so nothing goes unnoticed.
    db.mailbox.findUnique({ where: { userId: user.id }, select: { brokenAt: true, provider: true } }).catch(() => null),
    // Their other companies (companies.ts), for the switcher by their name.
    myCompanies(user.loginId, user.id),
  ]);
  const trial = standing ? trialNote(readStatus(standing.status), standing.trialEndsAt, nowDate()) : null;
  const allowed = navPages(user.role, user.access, MENU);
  const counts = { "/messages": allowed.includes("/messages") ? await unreadCount(user) : 0 };
  // The company's look for the work screens (highlight color, Soft, dimmed plans) — the same for everyone on the team.
  const screenCss = workScreenCss(brand.style);
  // Writing help and Ask AI: on when the AI key is set, each part per the company's switches (Settings → Company).
  const writing = { ...parseWritingHelp(company?.writingHelp), ready: !!process.env.ANTHROPIC_API_KEY };
  return (
    <WritingHelpProvider flags={writing}>
    <div className="flex min-h-screen shrink-0">
      {screenCss ? <style dangerouslySetInnerHTML={{ __html: screenCss }} /> : null}
      <Sidebar allowed={allowed} counts={counts} companyName={company?.name ?? "Your Company"} logoUrl={brand.logoUrl} menu={brand.style.menu} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} title={company?.name} companies={companies} />
        <AppMain>
          {trial ? <div className="no-print mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">{trial}</div> : null}
          {mailbox?.brokenAt ? (
            <div className="no-print mb-4 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
              <span className="flex-1">Your {providerOf(mailbox.provider).label} needs to be reconnected. Until then, emails are sent from The Builder Station.</span>
              <a href={`/api/mailbox/${providerOf(mailbox.provider).route}/connect`} className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800">
                Reconnect
              </a>
            </div>
          ) : null}
          <ViewOnly access={user.access} />
          {children}
        </AppMain>
      </div>
      <MobileNav allowed={allowed} counts={counts} />
      <AskAi role={user.role} access={user.access} />
    </div>
    </WritingHelpProvider>
  );
}
