import { Check } from "lucide-react";
import { fmtDateTime } from "@/lib/utils";
import { joinNames } from "@/lib/client-people";

/** Above Approve: their agreement to sign electronically (the Approve won't go without it). */
export function ESignConsent() {
  return (
    <label className="flex items-start gap-2 text-xs text-slate-600">
      <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 shrink-0" />
      <span>I agree to sign electronically. My typed name is my signature.</span>
    </label>
  );
}

/** This person has signed; the others in the household still to. */
export function SignedWaiting({ when, typed, waiting }: { when: Date; typed: string; waiting: string[] }) {
  return (
    <div className="mt-3 border-t border-slate-100 pt-3 text-sm">
      <p className="flex items-start gap-1.5 text-emerald-700">
        <Check className="mt-0.5 h-4 w-4 shrink-0" /> You signed {fmtDateTime(when)}, as {typed}
      </p>
      {waiting.length ? <p className="mt-1 text-xs text-amber-700">Waiting on {joinNames(waiting)} to sign.</p> : null}
    </div>
  );
}

/** Someone in the household who doesn't sign: who does. */
export function OthersSign({ waiting }: { waiting: string[] }) {
  return waiting.length ? <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">Waiting on {joinNames(waiting)} to sign.</p> : null;
}
