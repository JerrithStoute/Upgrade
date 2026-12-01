"use client";

import { useActionState, useState } from "react";
import { Field, SubmitButton } from "@/components/ui";
import { FormNote } from "@/components/auth-card";
import { STATUS_LABEL, BUILDER_STATUSES, type BuilderStatus } from "@/lib/builder-status";
import { saveBuilderNotes, setBuilderStatus, type BuilderFormState } from "../actions";

const WHAT: Record<BuilderStatus, string> = {
  TRIAL: "Trial account. Their admins see a notice during the last week of the trial and after it ends.",
  ACTIVE: "A customer.",
  FREE: "Complimentary account (for example, a founding builder).",
  PAUSED: "No one at this company can sign in, including team, clients and vendors. Their data is kept; change the status to restore access.",
};

export function StatusForm({ companyId, status, trialEndsAt }: { companyId: string; status: BuilderStatus; trialEndsAt: string }) {
  const [state, action] = useActionState<BuilderFormState, FormData>(setBuilderStatus, undefined);
  const [pick, setPick] = useState<BuilderStatus>(status);
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        if (pick === "PAUSED" && status !== "PAUSED" && !window.confirm("Pause this builder? Everyone at the company will be signed out and unable to sign back in.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Status" htmlFor="status">
          <select id="status" name="status" className="input" value={pick} onChange={(e) => setPick(e.target.value as BuilderStatus)}>
            {BUILDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        {pick === "TRIAL" ? (
          <Field label="Trial ends" htmlFor="trialEndsAt">
            <input id="trialEndsAt" name="trialEndsAt" type="date" className="input" defaultValue={trialEndsAt} required />
          </Field>
        ) : null}
      </div>
      <p className="text-xs text-slate-500">{WHAT[pick]}</p>
      <FormNote error={state?.error} ok={state?.ok} />
      <SubmitButton pendingText="Saving…">Save status</SubmitButton>
    </form>
  );
}

export function NotesForm({ companyId, notes }: { companyId: string; notes: string }) {
  const [state, action] = useActionState<BuilderFormState, FormData>(saveBuilderNotes, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="companyId" value={companyId} />
      <textarea name="notes" rows={6} className="input" defaultValue={notes} placeholder="Calls, requests, referral source… Visible only to the Station." />
      <FormNote error={state?.error} ok={state?.ok} />
      <SubmitButton pendingText="Saving…">Save notes</SubmitButton>
    </form>
  );
}
