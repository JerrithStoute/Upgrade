"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Mail, Pencil, Phone, Plus } from "lucide-react";
import { cn, fmtDate } from "@/lib/utils";
import { ConfirmForm, SubmitButton } from "@/components/ui";
import {
  cancelPortalInvite,
  grantPortalAccess,
  removePerson,
  resendPortalInvite,
  resetPortalPassword,
  revokePortalAccess,
  savePerson,
} from "@/app/(app)/(directory)/clients/actions";

/** One person in a client's household, as their card shows them. `key`: "main" (the main contact) or their id. */
export type PersonCardValues = {
  key: string;
  personId: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  signs: boolean;
  portal: { state: "on" | "invited" | "none"; email: string | null; lastSignInAt: Date | null; inviteId: string | null; inviteExpires: Date | null };
};

const small = "!h-7 !px-2.5 !text-xs";
const box = "input !h-8 !py-0 text-sm";

/**
 * Everyone in a client's household, a card each: name, role, email, phone, whether they sign proposals and
 * change orders, and their own portal sign-in. Edited right on the card — on the client's page or a job's
 * Client tab (`back`), you stay where you are.
 */
export function ClientPeople({ clientId, people, canEdit, back, resetFor }: { clientId: string; people: PersonCardValues[]; canEdit: boolean; back?: string; resetFor?: string | null }) {
  const [adding, setAdding] = useState(false);
  const blank: PersonCardValues = {
    key: "new",
    personId: null,
    firstName: "",
    lastName: people[0]?.lastName ?? "",
    email: null,
    phone: null,
    role: null,
    signs: true,
    portal: { state: "none", email: null, lastSignInAt: null, inviteId: null, inviteExpires: null },
  };
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">People</h2>
        <span className="text-xs text-slate-500">
          {people.filter((p) => p.signs).length || 1} of {people.length} sign{people.length === 1 ? "s" : ""} proposals and change orders
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {people.map((p, i) => (
          <PersonCard key={p.key} clientId={clientId} p={p} main={i === 0} next={i === 0 ? people[1] : undefined} canEdit={canEdit} back={back} resetFor={resetFor} />
        ))}
        {adding ? <PersonCard clientId={clientId} p={blank} main={false} canEdit startEditing onDone={() => setAdding(false)} back={back} /> : null}
      </div>
      {canEdit && !adding ? (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
          <Plus className="h-3.5 w-3.5" /> Add person <span className="font-normal text-slate-400">· spouse, co-owner, lender, attorney…</span>
        </button>
      ) : null}
    </section>
  );
}

function PersonCard({
  clientId,
  p,
  main,
  next,
  canEdit,
  startEditing,
  onDone,
  back,
  resetFor,
}: {
  clientId: string;
  p: PersonCardValues;
  main: boolean;
  /** The main contact's card: who becomes the main contact if they're removed (none = they can't be). */
  next?: PersonCardValues;
  canEdit: boolean;
  startEditing?: boolean;
  onDone?: () => void;
  back?: string;
  resetFor?: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(!!startEditing);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const name = `${p.firstName} ${p.lastName}`.trim();
  const hidden = { id: clientId, ...(p.personId ? { personId: p.personId } : {}), ...(back ? { back } : {}) };
  const close = () => {
    setError(null);
    setEditing(false);
    onDone?.();
  };

  if (editing)
    return (
      <form
        className="rounded-xl border border-blue-200 bg-white px-4 py-3 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          fd.set("clientId", clientId);
          fd.set("key", p.key);
          start(async () => {
            setError(null);
            const r = await savePerson(fd);
            if (!r.ok) return setError(r.error);
            close();
            router.refresh();
          });
        }}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <input name="firstName" defaultValue={p.firstName} placeholder="First name" aria-label="First name" className={box} required autoFocus={p.key === "new"} />
          <input name="lastName" defaultValue={p.lastName} placeholder="Last name" aria-label="Last name" className={box} required />
          <input name="role" defaultValue={p.role ?? ""} placeholder={main ? "Owner" : "Spouse, co-owner, lender…"} aria-label="Role" className={cn(box, "col-span-2")} maxLength={60} />
          <input name="email" type="email" defaultValue={p.email ?? ""} placeholder="Email" aria-label="Email" className={cn(box, "col-span-2")} />
          <input name="phone" type="tel" defaultValue={p.phone ?? ""} placeholder="Phone" aria-label="Phone" className={cn(box, "col-span-2")} />
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="signs" defaultChecked={p.signs} className="h-4 w-4" /> Signs proposals and change orders
        </label>
        {error ? <p className="pt-1 text-sm text-rose-700">{error}</p> : null}
        <div className="mt-2 flex items-center gap-1.5 border-t border-slate-100 pt-2">
          <button type="submit" disabled={busy} className="inline-flex h-7 items-center rounded-md bg-blue-600 px-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? "Saving…" : p.key === "new" ? "Add" : "Save"}
          </button>
          <button type="button" onClick={close} className="inline-flex h-7 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          {(!main || next) && p.key !== "new" ? (
            <button
              type="button"
              disabled={busy}
              className="ml-auto text-xs text-rose-600 hover:underline"
              onClick={() => {
                const after = next ? ` ${next.firstName} ${next.lastName} becomes the main contact.` : "";
                if (!window.confirm(`Remove ${name} from this client?${after}${p.portal.state === "on" ? " Their portal sign-in will also be removed." : ""} Signatures they already gave are kept.`)) return;
                const fd = new FormData();
                fd.set("clientId", clientId);
                fd.set("key", p.key);
                start(async () => {
                  const r = await removePerson(fd);
                  if (!r.ok) return setError(r.error);
                  close();
                  router.refresh();
                });
              }}
            >
              Remove person
            </button>
          ) : null}
        </div>
      </form>
    );

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{name}</p>
          <p className="text-xs text-slate-500">{p.role || (main ? "Main contact" : "—")}</p>
        </div>
        {canEdit ? (
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline" onClick={() => setEditing(true)}>
            <Pencil className="h-3 w-3" /> Edit
          </button>
        ) : null}
      </div>
      <div className="mt-2 space-y-0.5 text-sm">
        {p.email ? (
          <a href={`mailto:${p.email}`} className="flex min-w-0 items-center gap-1.5 break-all text-blue-700 hover:underline">
            <Mail className="h-3.5 w-3.5 shrink-0" /> {p.email}
          </a>
        ) : (
          <p className="flex items-center gap-1.5 text-slate-400">
            <Mail className="h-3.5 w-3.5" /> No email
          </p>
        )}
        {p.phone ? (
          <a href={`tel:${p.phone}`} className="flex items-center gap-1.5 text-blue-700 hover:underline">
            <Phone className="h-3.5 w-3.5" /> {p.phone}
          </a>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-xs">
        {p.signs ? (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Signs documents
          </span>
        ) : (
          <span className="text-slate-500">Doesn&apos;t sign</span>
        )}
        <Portal p={p} hidden={hidden} canEdit={canEdit} name={name} resetFor={resetFor} />
      </div>
    </div>
  );
}

/** Their portal sign-in: signed in / invited / none, and what you can do about it. */
function Portal({ p, hidden, canEdit, name, resetFor }: { p: PersonCardValues; hidden: Record<string, string>; canEdit: boolean; name: string; resetFor?: string | null }) {
  const [inviting, setInviting] = useState(false);
  const fields = (extra: Record<string, string> = {}) =>
    Object.entries({ ...hidden, ...extra }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  if (p.portal.state === "on")
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-slate-500">
        Portal: {p.portal.lastSignInAt ? `signed in ${fmtDate(p.portal.lastSignInAt)}` : "set up, not signed in yet"}
        {resetFor && resetFor === p.portal.email ? <span className="text-emerald-700">· reset link emailed</span> : null}
        {canEdit ? (
          <>
            <form action={resetPortalPassword}>
              {fields()}
              <SubmitButton size="sm" variant="ghost" className={small} pendingText="Sending…">
                Reset password
              </SubmitButton>
            </form>
            <ConfirmForm action={revokePortalAccess} hidden={hidden} message={`Remove ${name}'s portal sign-in? You can invite them again later.`} variant="ghost">
              <span className="text-xs text-rose-600">Remove sign-in</span>
            </ConfirmForm>
          </>
        ) : null}
      </span>
    );
  if (p.portal.state === "invited")
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-amber-700">
        Portal: invited{p.portal.inviteExpires && p.portal.inviteExpires < new Date() ? ", expired" : ""}
        {canEdit && p.portal.inviteId ? (
          <>
            <form action={resendPortalInvite}>
              {fields({ inviteId: p.portal.inviteId })}
              <SubmitButton size="sm" variant="ghost" className={small} pendingText="Sending…">
                Resend
              </SubmitButton>
            </form>
            <ConfirmForm action={cancelPortalInvite} hidden={{ ...hidden, inviteId: p.portal.inviteId }} variant="ghost" message="Cancel the invitation? The link in their email will no longer work.">
              <span className="text-xs text-rose-600">Cancel</span>
            </ConfirmForm>
          </>
        ) : null}
      </span>
    );
  if (!canEdit) return <span className="text-slate-400">No portal sign-in</span>;
  return inviting ? (
    <form action={grantPortalAccess} className="flex w-full flex-wrap items-center gap-1.5">
      {fields()}
      <input name="email" type="email" required className="input !h-7 !w-52 !py-0 text-xs" placeholder="Sign-in email" aria-label="Email" defaultValue={p.email ?? ""} />
      <SubmitButton size="sm" variant="secondary" className={small} pendingText="Sending…">
        Send invite
      </SubmitButton>
    </form>
  ) : (
    <button type="button" className="font-medium text-blue-700 hover:underline" onClick={() => setInviting(true)}>
      Invite to portal
    </button>
  );
}
