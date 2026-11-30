import { StationBlock } from "@/components/station-logo";
import Link from "@/components/link";
import { brandCss } from "@/lib/brand";
import { TermsLinks } from "@/components/terms-agree";

/** A client's or sub's builder, on their sign-in pages (src/lib/customer-brand.ts). */
export type AuthBrand = { name: string; slug: string; color: string | null; logoUrl: string | null };

/** The builder's logo — or its name, when it has no logo yet. Never The Builder Station's. */
export function BuilderHeader({ brand }: { brand: AuthBrand }) {
  const css = brandCss(brand.color);
  return (
    <>
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      <Link href={`/login/${brand.slug}`} className="mb-6 flex justify-center" aria-label={`${brand.name} — sign in`}>
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoUrl} alt={brand.name} className="max-h-20 max-w-[18rem] object-contain" />
        ) : (
          <span className="text-center text-2xl font-semibold tracking-tight text-slate-900">{brand.name}</span>
        )}
      </Link>
    </>
  );
}

/**
 * The plain card the sign-in-type pages share (sign up, forgot password, invitations…). With `brand`
 * (a client's or sub's page), their builder's logo and colors instead of The Builder Station's.
 */
export function AuthCard({
  title,
  intro,
  children,
  footer,
  home = "/login",
  brand,
}: {
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Where the logo goes: the builders' sign-in, or the Station's own (/station/login). */
  home?: string;
  brand?: AuthBrand | null;
}) {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-sm">
        {brand ? (
          <BuilderHeader brand={brand} />
        ) : (
          <Link href={home} className="mb-6 block" aria-label="The Builder Station — sign in">
            <StationBlock />
          </Link>
        )}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="mb-1 text-lg font-semibold">{title}</h1>
          {intro ? <div className="mb-5 text-sm text-slate-500">{intro}</div> : <div className="mb-4" />}
          {children}
        </div>
        {footer ? <div className="mt-4 text-center text-sm text-slate-600">{footer}</div> : null}
        <TermsLinks className="mt-4 block text-center text-xs text-slate-400" />
      </div>
    </main>
  );
}

/** A form's message: what went wrong (red) or what happened (green). */
export function FormNote({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>;
  if (ok) return <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{ok}</p>;
  return null;
}

export const authButton = "w-full rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60";
