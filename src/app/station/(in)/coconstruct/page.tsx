import { systemDb } from "@/lib/db";
import { requireStation } from "@/lib/station-auth";
import { PageHeader } from "@/components/ui";
import { BringInForm } from "./bring-in-form";

export const metadata = { title: "Import a CoConstruct job" };

/**
 * The Station owner's "Bring in a CoConstruct job" — a builder's running job, moved over from
 * CoConstruct the way it stands today. See src/lib/coconstruct/import.ts for what's made.
 */
export default async function CoConstructPage() {
  await requireStation({ owner: true });
  const companies = await systemDb.company.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Import a CoConstruct job"
        description="An active job, imported as it currently stands: the estimate, selections, change orders and PDFs. Invoices, payments and bills are not imported here because they are already in QuickBooks."
      />
      <BringInForm builders={companies} />
    </div>
  );
}
