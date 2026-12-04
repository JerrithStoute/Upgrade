import Link from "@/components/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { requireView } from "@/lib/auth";
import { allows } from "@/lib/access";
import { db } from "@/lib/db";
import { contractValues } from "@/lib/projects";
import { fmtDate, money } from "@/lib/utils";
import { Badge, ConfirmForm } from "@/components/ui";
import { ClientInfo, ClientName } from "@/components/clients/client-info";
import { ClientPeople } from "@/components/clients/client-people";
import { loadHouseholdCards } from "@/lib/client-people-server";
import { deleteClient } from "../actions";

const pill = "rounded-full px-2.5 py-0.5 text-xs font-medium";

/**
 * One client, everything in one place, like a sub's page: their info (edited right here), their portal sign-in,
 * and their jobs.
 */
export default async function ClientDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reset?: string; edit?: string }> }) {
  const user = await requireView("leads");
  const canEdit = user.role === "ADMIN" || allows(user.access, "leads", 2);
  const { id } = await params;
  const { reset, edit } = await searchParams;
  const [house, client] = await Promise.all([
    loadHouseholdCards(id),
    db.client.findUnique({ where: { id }, include: { projects: { orderBy: { number: "desc" } } } }),
  ]);
  if (!client || !house) notFound();
  const values = await contractValues(client.projects);
  const name = house.name;
  const portals = house.people.filter((p) => p.portal.state === "on").length;
  const invited = house.people.filter((p) => p.portal.state === "invited").length;
  const jobs = client.projects.length;

  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <Link href="/clients" className="text-xs text-slate-500 hover:text-slate-800">
          ← Clients
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1>
              <ClientName id={client.id} shown={name} typed={client.name} canEdit={canEdit} className="text-2xl font-semibold text-slate-900" />
            </h1>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {portals ? (
                <span className={`${pill} bg-emerald-50 text-emerald-800`}>Portal: {portals === house.people.length ? (portals === 1 ? "set up" : "all set up") : `${portals} of ${house.people.length} set up`}</span>
              ) : invited ? (
                <span className={`${pill} bg-amber-50 text-amber-800`}>Portal: invited</span>
              ) : (
                <span className={`${pill} bg-slate-100 text-slate-600`}>No portal yet</span>
              )}
              {jobs ? <span className={`${pill} bg-blue-50 text-blue-800`}>{jobs === 1 ? "1 job" : `${jobs} jobs`}</span> : null}
              {client.source ? <span className={`${pill} bg-slate-100 text-slate-600`}>{client.source}</span> : null}
            </div>
          </div>
          {canEdit ? (
            jobs ? (
              <span className="text-xs text-slate-400">This client has jobs and can&apos;t be deleted</span>
            ) : (
              <ConfirmForm action={deleteClient} hidden={{ id: client.id }} message={`Delete ${name}? Their portal sign-in will also be removed.`} variant="ghost">
                <span className="inline-flex items-center gap-1 text-xs text-rose-600">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </span>
              </ConfirmForm>
            )
          ) : null}
        </div>
      </div>

      <ClientPeople clientId={client.id} people={house.people} canEdit={canEdit} resetFor={reset ?? null} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <ClientInfo client={client} canEdit={canEdit} startEditing={edit === "1"} />

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Jobs</h2>
          <Link href={`/projects/new?client=${client.id}`} className="text-xs font-medium text-blue-700 hover:underline">
            + Start a job for {name}
          </Link>
        </header>
        {jobs ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Job</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 font-medium">Start</th>
                  <th className="px-4 py-2 text-right font-medium">Contract</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {client.projects.map((p, i) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <Link href={`/projects/${p.id}`} className="text-slate-900 hover:text-blue-700">
                        <span className="text-slate-400">#{p.number}</span> {p.name}
                      </Link>
                    </td>
                    <td className="px-2 py-2">
                      <Badge status={p.status} />
                    </td>
                    <td className="px-2 py-2 text-slate-600">{p.startDate ? fmtDate(p.startDate) : <span className="text-slate-400">Not started</span>}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{money(values[i], true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-4 py-3 text-sm text-slate-500">No jobs yet.</p>
        )}
      </section>
      </div>
    </div>
  );
}
