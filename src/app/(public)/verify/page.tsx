import Link from "@/components/link";
import { AuthCard } from "@/components/auth-card";
import { peekLink } from "@/lib/account";
import { ConfirmForm } from "../forms";

export const metadata = { title: "Confirm your email" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const user = await peekLink(token, "VERIFY_EMAIL");
  if (!user)
    return (
      <AuthCard title="This link is no longer valid" intro="Confirmation links can be used once and expire after 3 days. Sign in to request a new one.">
        <Link href="/login" className="font-medium text-blue-700 hover:underline">
          Go to sign in
        </Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Confirm your email" intro={<>Hi {user.name.split(" ")[0]} . Confirm that {user.email} is your email address to finish signing up.</>}>
      <ConfirmForm token={token} />
    </AuthCard>
  );
}
