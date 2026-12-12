import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { AddCompanyForm } from "./add-company-form";

export const metadata = { title: "Add a company" };

/** Add a company: another builder company for this same sign-in (src/lib/companies.ts), set up like a new sign-up. */
export default async function AddCompanyPage() {
  await requireAdmin();
  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Add a company" description="You'll be its admin and sign in with this same email and password. Switch between companies from the menu by your name." />
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <AddCompanyForm price="$299 a month" />
      </section>
    </div>
  );
}
