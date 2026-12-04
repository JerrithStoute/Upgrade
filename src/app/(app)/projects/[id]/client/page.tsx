import Link from "@/components/link";
import { notFound } from "next/navigation";
import { requireView } from "@/lib/auth";
import { allows } from "@/lib/access";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { loadHouseholdCards } from "@/lib/client-people-server";
import { ClientInfo } from "@/components/clients/client-info";
import { ClientPeople } from "@/components/clients/client-people";

export const metadata = { title: "Client" };

/**
 * The job's client, right in the job: everyone in the household (each with their own email, portal sign-in and
 * signature line) and the household's info — edited here, so you never leave the job.
 */
export default async function ProjectClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reset?: string }> }) {
  const user = await requireView("leads");
  const canEdit = user.role === "ADMIN" || allows(user.access, "leads", 2);
  const { id } = await params;
  const { reset } = await searchParams;
  const project = await getProject(id);
  if (!project.clientId) notFound();
  const house = await loadHouseholdCards(project.clientId);
  if (!house) notFound();
  const others = await db.project.count({ where: { clientId: project.clientId, id: { not: project.id } } });

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{house.name}</h2>
          <p className="text-xs text-slate-500">Everyone here gets the job&apos;s emails. Each signer gets their own line on proposals and change orders.</p>
        </div>
        <Link href={`/clients/${house.client.id}`} className="text-xs text-slate-500 hover:text-slate-800">
          {others ? `In the Directory · ${others + 1} jobs` : "In the Directory"}
        </Link>
      </div>
      <ClientPeople clientId={house.client.id} people={house.people} canEdit={canEdit} back={`/projects/${project.id}/client`} resetFor={reset ?? null} />
      <div className="max-w-xl">
        <ClientInfo client={house.client} autoName={house.autoName} canEdit={canEdit} />
      </div>
    </div>
  );
}
