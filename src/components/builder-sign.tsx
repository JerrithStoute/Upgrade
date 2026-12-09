"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClasses } from "@/components/ui";
import { removeBuilderSignature, signAsBuilder, type BuilderSignTarget } from "@/app/(app)/projects/[id]/builder-sign-actions";

/**
 * Under the company's signature line, in the app only (never on the client's copy or the printout): an admin
 * signs for the company once the client has approved — their name typed, as the client types theirs — or
 * removes that signature.
 */
export function BuilderSign({ target, company, myName, signed, ready }: { target: BuilderSignTarget; company: string; myName: string; signed: boolean; ready: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(myName);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const run = (act: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await act();
      if (!r.ok) return setError(r.error);
      setError(null);
      setOpen(false);
      router.refresh();
    });

  if (signed)
    return (
      <div className="no-print mt-1.5">
        <button
          type="button"
          className="text-xs text-slate-500 hover:text-rose-700 hover:underline"
          disabled={busy}
          onClick={() => {
            if (confirm(`Remove the signature for ${company}?`)) run(() => removeBuilderSignature(target));
          }}
        >
          {busy ? "Removing…" : "Remove signature"}
        </button>
        {error ? <p className="mt-1 text-xs text-rose-700">{error}</p> : null}
      </div>
    );
  if (!ready) return <p className="no-print mt-1 text-xs text-slate-400">Signs after the client</p>;
  return (
    <div className="no-print mt-2">
      {open ? (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => signAsBuilder(target, name));
          }}
        >
          <label className="block text-xs text-slate-600">
            Type your name to sign for {company}
            <input className="input mt-1 !h-8 !text-sm" value={name} maxLength={120} autoFocus onChange={(e) => (setName(e.target.value), setError(null))} />
          </label>
          <div className="flex gap-1.5">
            <button type="submit" className={buttonClasses("primary", "xs")} disabled={busy}>
              {busy ? "Signing…" : "Sign"}
            </button>
            <button type="button" className={buttonClasses("ghost", "xs")} disabled={busy} onClick={() => (setOpen(false), setError(null))}>
              Cancel
            </button>
          </div>
          {error ? <p className="text-xs text-rose-700">{error}</p> : null}
        </form>
      ) : (
        <button type="button" className={buttonClasses("primary", "xs")} onClick={() => setOpen(true)}>
          Sign for {company}
        </button>
      )}
    </div>
  );
}
