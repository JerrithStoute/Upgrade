import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { getCurrentUser } from "@/lib/auth";
import { systemDb } from "@/lib/db";
import { brandForCompany } from "@/lib/customer-brand";
import { AcceptTermsForm } from "./form";

export const metadata = { title: "Terms of Service" };

/**
 * Anyone signed in who hasn't accepted the current Terms comes here first (requireUser): people who
 * joined before there were Terms, and everyone after a material change (src/lib/terms.ts).
 */
export default async function AcceptTermsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.termsOk !== false) redirect(user.role === "CLIENT" ? "/portal" : user.role === "VENDOR" ? "/vendor" : "/dashboard");
  const row = await systemDb.user.findUnique({ where: { id: user.id }, select: { termsVersion: true } });
  const customer = user.role === "CLIENT" || user.role === "VENDOR";
  // A client or sub sees their builder's logo, and that the Terms are The Builder Station's.
  const brand = customer ? await brandForCompany(user.companyId) : null;
  const signOut = (
    <form action="/logout" method="post">
      <button type="submit" className="text-sm text-slate-500 hover:underline">
        Sign out
      </button>
    </form>
  );
  return (
    <AuthCard
      brand={brand}
      title={row?.termsVersion ? "The Terms of Service have changed" : "Terms of Service"}
      intro={
        row?.termsVersion
          ? "Please read the updated Terms and accept them to keep going."
          : "Before you go on, please read The Builder Station's Terms of Service and Privacy Policy and accept them."
      }
      footer={signOut}
    >
      <AcceptTermsForm builder={brand?.name ?? null} />
    </AuthCard>
  );
}
