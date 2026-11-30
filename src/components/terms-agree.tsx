/**
 * The "I agree" box on sign-up and on every invitation (Terms § 1.1). `builder`: a client's or sub's
 * portal, where the Terms are The Builder Station's, not their builder's — said so plainly.
 */
export function TermsAgree({ builder }: { builder?: string | null }) {
  const link = "font-medium text-blue-700 underline hover:text-blue-800";
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" name="terms" required className="mt-1" />
      <span>
        I agree to {builder ? "The Builder Station's " : "the "}
        <a href="/terms" target="_blank" rel="noopener" className={link}>
          Terms of Service
        </a>{" "}
        and{" "}
        <a href="/privacy" target="_blank" rel="noopener" className={link}>
          Privacy Policy
        </a>
        .
        {builder ? <span className="block text-xs text-slate-500">The Builder Station is the software {builder} uses for this portal.</span> : null}
      </span>
    </label>
  );
}

/** The small Terms · Privacy links under sign-in pages and at the bottom of the program and portals. */
export function TermsLinks({ className = "" }: { className?: string }) {
  return (
    <span className={className}>
      <a href="/terms" target="_blank" rel="noopener" className="hover:text-slate-700 hover:underline">
        Terms
      </a>
      {" · "}
      <a href="/privacy" target="_blank" rel="noopener" className="hover:text-slate-700 hover:underline">
        Privacy
      </a>
    </span>
  );
}

/** On pages opened from an emailed link, with no sign-in (bid page, price request): one quiet line. */
export function TermsLinkLine({ className = "" }: { className?: string }) {
  return (
    <p className={`no-print text-center text-xs text-slate-400 ${className}`}>
      Use of this page is subject to The Builder Station&apos;s{" "}
      <a href="/terms" target="_blank" rel="noopener" className="underline hover:text-slate-600">
        Terms of Service
      </a>{" "}
      and{" "}
      <a href="/privacy" target="_blank" rel="noopener" className="underline hover:text-slate-600">
        Privacy Policy
      </a>
      .
    </p>
  );
}
