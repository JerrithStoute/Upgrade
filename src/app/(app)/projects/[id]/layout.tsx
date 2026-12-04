import { getProject } from "@/lib/projects";
import { requireStaff } from "@/lib/auth";
import { allows, areaForPath } from "@/lib/access";
import { Badge } from "@/components/ui/badge";
import { Tabs } from "@/components/ui/tabs";
import { ClientViewButton } from "./_components/client-view-button";
import Link from "@/components/link";
import { ChevronRight, Copy, Pencil, Download } from "lucide-react";
import { cn, titleCase } from "@/lib/utils";
import { ProjectHeaderSwitch } from "@/components/layout/topbar-slot";
import { StickyJobHead } from "@/components/layout/sticky-job-head";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { removeSample } from "../sample-actions";
import { db } from "@/lib/db";
import { showsWarranty } from "@/lib/warranty";
import { householdName } from "@/lib/client-people";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [user, project, warranty] = await Promise.all([requireStaff(), getProject(id), db.warrantyRequest.count({ where: { projectId: id } })]);
  const base = `/projects/${project.id}`;
  const address = [project.address, project.city, project.state].filter(Boolean).join(", ");
  const clientName = project.client ? householdName(project.client) : "No client";
  const kind = project.isSpec ? "Spec home" : project.type === "NEW_HOME" ? "Custom home" : titleCase(project.type);
  const pill = "rounded-full px-2.5 py-0.5 text-xs font-medium";
  const small = "inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50";

  return (
    <div>
      <ProjectHeaderSwitch
        compact={
          // The project up in the top bar: on the drawing screen, and once you scroll the header away.
          <div className="flex min-w-0 items-center gap-2 text-sm">
            {/* Phones: just the job's name — the rest needs a wider bar. */}
            <Link href="/projects" className="hidden shrink-0 text-xs text-slate-500 hover:text-slate-800 sm:inline">
              Projects
            </Link>
            <ChevronRight className="hidden h-3 w-3 shrink-0 text-slate-400 sm:block" />
            <Link href={base} className="min-w-0 truncate font-semibold text-slate-900 hover:text-blue-700" title={project.name}>
              #{project.number} {project.name}
            </Link>
            <Badge status={project.status} className="hidden shrink-0 sm:inline-flex" />
            <span className="hidden min-w-0 truncate text-xs text-slate-500 xl:inline">{[clientName, address].filter(Boolean).join(" · ")}</span>
            {project.clientId ? (
              <span className="ml-auto hidden shrink-0 md:block">
                <ClientViewButton projectId={project.id} />
              </span>
            ) : null}
            <Link href={`${base}?edit=1`} className="hidden shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:block" title="Edit the job's details">
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          </div>
        }
      >
        <div className="mb-3">
          <Link href="/projects" className="text-xs text-slate-500 hover:text-slate-800">
            ← Projects
          </Link>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold text-slate-900">
                <span className="text-slate-400">#{project.number}</span> {project.name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge status={project.status} />
                {project.client ? (
                  <Link href={`${base}/client`} className={cn(pill, "bg-blue-50 text-blue-800 hover:bg-blue-100")} title="The client's people, emails and portal sign-ins">
                    {clientName}
                  </Link>
                ) : null}
                <span className={cn(pill, "bg-slate-100 text-slate-600")}>{kind}</span>
                {address ? <span className={cn(pill, "max-w-full truncate bg-slate-100 text-slate-600")}>{address}</span> : null}
                {project.isSample ? <span className={cn(pill, "bg-amber-100 text-amber-900")}>Sample</span> : null}
                {project.isTemplate ? (
                  <Link href={`${base}/copy`} className={cn(pill, "bg-violet-100 text-violet-800")} title="Used to create new jobs; not shown on job lists">
                    Plan template
                  </Link>
                ) : null}
              </div>
            </div>
            <span className="flex flex-wrap items-center gap-1.5">
              {project.clientId ? <ClientViewButton projectId={project.id} className="!h-7 !px-2.5 !text-xs" /> : null}
              <Link href={`${base}/copy`} className={small} title="Create a new job from this one (plans, takeoff, estimate and schedule) for another lot">
                <Copy className="h-3.5 w-3.5" /> {project.isTemplate ? "Use this plan" : "Copy"}
              </Link>
              {user.role === "ADMIN" ? (
                // A file download, not a page: a plain link.
                <a href={`/api/projects/${project.id}/export`} className={small} title="Download everything on this job (a readable page, spreadsheets and all files) as one ZIP file" download>
                  <Download className="h-3.5 w-3.5" /> Download job data
                </a>
              ) : null}
            </span>
          </div>
        </div>
      </ProjectHeaderSwitch>
      {project.isSample ? (
        // The made-up job to explore (sample-job.ts): what it is, and the way out.
        <div className="no-print mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-inset ring-amber-200">
          <p className="min-w-0 flex-1">
            <span className="font-semibold">This is a sample job</span> . It is a fictional house for exploring the software. You can click and change anything; nothing here is sent to anyone or to QuickBooks.
          </p>
          {user.role === "ADMIN" ? (
            <ConfirmForm action={removeSample} variant="secondary" message="Remove the sample job and everything in it? You can add it again from Getting started on the dashboard.">
              Remove sample job
            </ConfirmForm>
          ) : null}
        </div>
      ) : null}
      <StickyJobHead>
        <Tabs
          items={[
            { href: base, label: "Overview", exact: true },
            ...(project.client ? [{ href: `${base}/client`, label: "Client" }] : []),
            { href: `${base}/plans`, label: "Plans" },
            { href: `${base}/materials`, label: "Material list" },
            { href: `${base}/takeoff`, label: "Takeoff" },
            { href: `${base}/estimate`, label: "Estimate" },
            { href: `${base}/bids`, label: "Bids" },
            { href: `${base}/selections`, label: "Selections" },
            { href: `${base}/change-orders`, label: "Change Orders" },
            { href: `${base}/schedule`, label: "Schedule" },
            ...(project.isSpec ? [{ href: `${base}/spec`, label: "Spec sale" }] : []),
            { href: `${base}/purchasing`, label: "Purchasing" },
            { href: `${base}/budget`, label: "Budget" },
            { href: `${base}/invoices`, label: "Invoices" },
            { href: `${base}/daily-logs`, label: "Daily Logs" },
            { href: `${base}/todos`, label: "To-Dos" },
            { href: `${base}/files`, label: "Files" },
            { href: `${base}/messages`, label: "Messages" },
            ...(showsWarranty(project, warranty) ? [{ href: `${base}/warranty`, label: "Warranty" }] : []),
          ].filter((t) => allows(user.access, areaForPath(t.href), 1))}
        />
      </StickyJobHead>
      {children}
    </div>
  );
}
