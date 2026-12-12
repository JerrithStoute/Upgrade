"use client";

import { useActionState } from "react";
import { FormNote } from "@/components/auth-card";
import { TermsAgree } from "@/components/terms-agree";
import { Button } from "@/components/ui/button";
import { addCompany, type AddCompanyState } from "../actions";

export function AddCompanyForm({ price }: { price: string }) {
  const [state, action, pending] = useActionState<AddCompanyState, FormData>(addCompany, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="companyName">
          Company name
        </label>
        <input id="companyName" name="companyName" required maxLength={120} className="input" autoComplete="organization" autoFocus />
      </div>
      <fieldset>
        <legend className="label">Cost codes</legend>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="radio" name="starter" value="standard" defaultChecked className="mt-1" />
          <span>
            Start with a standard list <span className="block text-xs text-slate-500">Common residential codes. Rename or remove any of them.</span>
          </span>
        </label>
        <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
          <input type="radio" name="starter" value="blank" className="mt-1" />
          <span>
            Start blank <span className="block text-xs text-slate-500">Add your own as you work, or import them from a spreadsheet.</span>
          </span>
        </label>
      </fieldset>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="starterLumber" defaultChecked className="mt-1" />
        <span>
          Start with common lumber
          <span className="block text-xs text-slate-500">
            2x4–2x12, TJI, BCI, LVL and glulam sizes, plus studs, plates, sheathing and drywall for your first walls (no prices). Change or remove any of them.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="sampleJob" defaultChecked className="mt-1" />
        <span>
          Add a sample job to explore
          <span className="block text-xs text-slate-500">A sample house with an estimate, schedule, selections and invoices filled in. Remove it with one click when you are finished.</span>
        </span>
      </label>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Billed separately: {price}. It has its own team, lists, settings and QuickBooks connection.
      </p>
      <TermsAgree />
      <FormNote error={state?.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => history.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Setting up…" : "Create company"}
        </Button>
      </div>
    </form>
  );
}
