import Link from "@/components/link";
import { AuthCard, authButton as authButtonClass } from "@/components/auth-card";
import { systemDb } from "@/lib/db";
import { hashToken } from "@/lib/account";
import { InviteForm, JoinForm } from "../forms";
import { getCurrentUser } from "@/lib/auth";
import { existingLogin } from "@/lib/invites";
import { brandForCompany } from "@/lib/customer-brand";
import { appIdentityForCompany, customerPageMetadata } from "@/lib/app-identity";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const invite = token ? await systemDb.invite.findUnique({ where: { tokenHash: hashToken(token) }, select: { companyId: true, kind: true } }) : null;
  const customer = invite && (invite.kind === "CLIENT" || invite.kind === "VENDOR") ? invite : null;
  const [app, brand] = customer ? await Promise.all([appIdentityForCompany(customer.companyId, customer.kind), brandForCompany(customer.companyId)]) : [null, null];
  return customerPageMetadata(app, "Accept invitation", brand?.logoUrl);
}

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const invite = token ? await systemDb.invite.findUnique({ where: { tokenHash: hashToken(token) } }) : null;
  const company = invite ? await systemDb.company.findUnique({ where: { id: invite.companyId }, select: { name: true } }) : null;
  if (!invite || !company || invite.acceptedAt || invite.expiresAt < new Date())
    return (
      <AuthCard title="This invitation is no longer valid" intro="Invitations can be used once and expire after 7 days. Ask the person who invited you to send a new one.">
        <Link href="/login" className="font-medium text-blue-700 hover:underline">
          Go to sign in
        </Link>
      </AuthCard>
    );
  // Already a team member of another company: join with the same sign-in, no new password.
  if (invite.kind === "TEAM" && (await existingLogin(invite.email, invite.companyId, "TEAM")) === "team") {
    const me = await getCurrentUser();
    if (me?.email === invite.email)
      return (
        <AuthCard title={`Join ${company.name}`} intro={`You have been invited to the team. ${company.name} is added to your company menu, next to your name.`}>
          <JoinForm token={token} company={company.name} />
        </AuthCard>
      );
    return (
      <AuthCard title={`Join ${company.name}`} intro={`${invite.email} already has a Builder Station login. Sign in to join ${company.name}.`}>
        {me ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p>You are signed in as {me.email}. Sign out, then sign in as {invite.email}.</p>
            <form action="/logout" method="post">
              <button type="submit" className={authButtonClass}>Sign out</button>
            </form>
          </div>
        ) : (
          <Link href={`/login?next=${encodeURIComponent(`/invite?token=${token}`)}`} className={`${authButtonClass} block text-center`}>
            Sign in to join
          </Link>
        )}
      </AuthCard>
    );
  }
  const what = invite.kind === "CLIENT" ? "your client portal" : invite.kind === "VENDOR" ? "the vendor portal" : "the team";
  // A client or sub sees their builder's logo, not The Builder Station's.
  const brand = invite.kind === "CLIENT" || invite.kind === "VENDOR" ? await brandForCompany(invite.companyId) : null;
  return (
    <AuthCard brand={brand} title={`Join ${company.name}`} intro={`You have been invited to ${what}. Choose a password to get started.`}>
      <InviteForm token={token} email={invite.email} name={invite.name ?? ""} builder={brand ? company.name : null} />
    </AuthCard>
  );
}
