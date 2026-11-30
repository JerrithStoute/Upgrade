"use client";

import { useActionState } from "react";
import { authButton, FormNote } from "@/components/auth-card";
import { TermsAgree } from "@/components/terms-agree";
import { acceptTerms, type FormState } from "../actions";

export function AcceptTermsForm({ builder }: { builder: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptTerms, undefined);
  return (
    <form action={action} className="space-y-4">
      <TermsAgree builder={builder} />
      <FormNote error={state?.error} />
      <button type="submit" disabled={pending} className={authButton}>
        {pending ? "Saving…" : "Accept and continue"}
      </button>
    </form>
  );
}
