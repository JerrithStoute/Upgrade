import Link from "@/components/link";
import { LogOut, Bell, Check, ChevronDown, Plus } from "lucide-react";
import type { MyCompany } from "@/lib/companies";
import { switchCompany } from "@/app/(app)/companies/actions";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { SessionUser } from "@/lib/auth";
import { TopbarTitle } from "./topbar-slot";
import { DropMenu } from "./drop-menu";
import { HelpButton } from "@/components/help/help-button";
import { ReportProblemButton } from "@/components/report-problem";

export function Topbar({ user, title, companies = [] }: { user: SessionUser; title?: string; companies?: MyCompany[] }) {
  return (
    <header className="no-print sticky top-0 z-10 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:px-6">
      <TopbarTitle title={title} />
      <div className="flex shrink-0 items-center gap-3">
        <HelpButton role={user.role} access={user.access} canAsk={!!process.env.ANTHROPIC_API_KEY} />
        <ReportProblemButton />
        <Link href="/todos" className="rounded-md p-2 text-slate-500 hover:bg-slate-100" title="My to-dos">
          <Bell className="h-4 w-4" />
        </Link>
        {companies.length > 1 || user.role === "ADMIN" ? <CompanyMenu companies={companies} admin={user.role === "ADMIN"} /> : null}
        <Link href="/account" className="flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-slate-100" title="Your account: password and two-step sign-in">
          <Avatar name={user.name} />
          <div className="hidden leading-tight sm:block">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <Badge status={user.role} className="mt-0.5 !px-1.5 !py-0 text-[10px]" />
          </div>
        </Link>
        <form action="/logout" method="post">
          <button type="submit" className="rounded-md p-2 text-slate-500 hover:bg-slate-100" title="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </form>
      </div>
    </header>
  );
}

/** Switch company / Add a company (src/lib/companies.ts): every company this sign-in works in. */
function CompanyMenu({ companies, admin }: { companies: MyCompany[]; admin: boolean }) {
  const current = companies.find((c) => c.current);
  return (
    <DropMenu
      className="relative"
      summaryClassName="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100 [&::-webkit-details-marker]:hidden"
      title="Switch company"
      summary={
        <>
          <span className="hidden max-w-40 truncate md:inline">{current?.name ?? "Companies"}</span>
          <ChevronDown className="h-4 w-4" />
        </>
      }
    >
      <div className="absolute right-0 z-20 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
        <p className="px-3 py-1 text-xs font-medium text-slate-500">Companies</p>
        {companies.map((c) =>
          c.current ? (
            <p key={c.seatId} className="flex items-center justify-between px-3 py-1.5 text-sm font-medium text-slate-900">
              <span className="truncate">{c.name}</span>
              <Check className="h-4 w-4 shrink-0 text-blue-700" />
            </p>
          ) : (
            <form key={c.seatId} action={switchCompany}>
              <input type="hidden" name="seat" value={c.seatId} />
              <button type="submit" className="block w-full truncate px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100">
                {c.name}
              </button>
            </form>
          ),
        )}
        {admin ? (
          <Link href="/companies/new" className="flex items-center gap-1.5 border-t border-slate-100 px-3 py-1.5 text-sm text-blue-700 hover:bg-slate-100">
            <Plus className="h-4 w-4" /> Add a company
          </Link>
        ) : null}
      </div>
    </DropMenu>
  );
}
