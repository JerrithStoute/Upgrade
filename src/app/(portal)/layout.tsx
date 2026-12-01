import { Suspense } from "react";
import Link from "@/components/link";
import { Eye, LogOut } from "lucide-react";
import { closeClientView } from "@/app/(app)/projects/[id]/client-view-actions";
import { BrandMark } from "@/components/brand-mark";
import { getBrand } from "@/lib/company-brand";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { TermsLinks } from "@/components/terms-agree";
import { Avatar } from "@/components/ui/avatar";
import { GetTheAppBanner } from "@/components/phone-app";
import { PortalNav } from "@/components/portal/nav";
import { getClientProjects } from "@/lib/portal";
import { showsWarranty } from "@/lib/warranty";

// Tabs read "Selections · JT&I Custom Homes": the builder's name, never The Builder Station's.
export async function generateMetadata() {
  const name = (await db.company.findFirst({ select: { name: true } }))?.name ?? "Client Portal";
  return { title: { default: name, template: `%s · ${name}` } };
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireClient();
  const company = await db.company.findFirst();
  const brand = await getBrand();
  const companyName = company?.name ?? "Your Builder";
  // The Warranty tab: once one of their homes is finished (or already has a request).
  const projects = await getClientProjects(user.clientId);
  const warranty =
    projects.some((p) => showsWarranty(p, 0)) || (projects.length > 0 && (await db.warrantyRequest.count({ where: { projectId: { in: projects.map((p) => p.id) } } })) > 0);

  // The Schedule tab: when one of their jobs uses a schedule.
  const schedule = projects.some((p) => p.scheduleOn);

  return (
    <div className="flex min-h-screen flex-col">
      {user.preview ? (
        // Client view: always on screen, always a way back.
        <div className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-indigo-700 px-4 py-2 text-sm text-white shadow">
          <span className="flex items-center gap-1.5">
            <Eye className="h-4 w-4" />
            <span>
              <b>Client view</b> . You are viewing {user.name}&apos;s portal exactly as they see it. Nothing you do here is saved.
            </span>
          </span>
          <form action={closeClientView}>
            <button type="submit" className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-50">
              ← Back to my view
            </button>
          </form>
        </div>
      ) : null}
      <header className={`no-print sticky ${user.preview ? "top-10" : "top-0"} z-10 border-b border-slate-200 bg-white/95 backdrop-blur`}>
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
          <Link href="/portal" className="flex min-w-0 items-center gap-2">
            {/* (No logo yet: just the builder's name — never The Builder Station's icon.) */}
            {brand.logoUrl ? <BrandMark logoUrl={brand.logoUrl} /> : null}
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900">{companyName}</span>
              <span className="block text-xs text-slate-500">Client Portal</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <Avatar name={user.name} />
              <p className="hidden max-w-[200px] truncate text-sm font-medium text-slate-900 sm:block">{user.name}</p>
            </div>
            {user.preview ? null : (
              <>
                <a href="/account" className="rounded-md px-2 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Password and sign-in">
                  Account
                </a>
                <form action="/logout" method="post">
                  <button type="submit" className="flex items-center gap-1.5 rounded-md px-2 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Sign out">
                    <LogOut className="h-4 w-4" />
                    <span className="hidden sm:inline">Sign out</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
          <Suspense fallback={<div className="h-10" />}>
            <PortalNav warranty={warranty} schedule={schedule} />
          </Suspense>
        </div>
      </header>
      <main className="flex-1 px-4 py-6 md:px-6 md:py-8">
        <div className="mx-auto w-full max-w-6xl">
          <GetTheAppBanner name={companyName} />
          {children}
        </div>
      </main>
      <footer className="no-print border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        {companyName}
        {company?.phone ? ` · ${company.phone}` : ""}
        {company?.email ? ` · ${company.email}` : ""}
        {company?.licenseNumber ? ` · License ${company.licenseNumber}` : ""}
        <TermsLinks className="mt-1 block text-slate-400" />
      </footer>
    </div>
  );
}
