"use client";

import { PurposeField } from "../purpose-field";
import { useMemo, useRef, useState, useTransition } from "react";
import { Button, Card, CardHeader, Field } from "@/components/ui";
import { FormNote } from "@/components/auth-card";
import { planTotals, type CcCategoryPlan, type CcEstimate, type CcPlan, type CcRole, type CcChoiceStatus } from "@/lib/coconstruct/estimate";
import { bringInCoConstruct, previewCoConstruct, type CcZipSummary } from "./actions";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/**
 * 1. Pick the builder, add CoConstruct's ZIP (Download Project Data) or just the estimate export (and PDFs), read it.
 * 2. Say what each category is — part of the estimate (a selection or not), a change order, or
 *    left out — check the totals against CoConstruct's, and bring it in.
 */
export function BringInForm({ builders }: { builders: { id: string; name: string }[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [est, setEst] = useState<CcEstimate | null>(null);
  const [plan, setPlan] = useState<CcPlan | null>(null);
  const blank = { jobName: "", clientFirst: "", clientLast: "", markupPct: "15", email: "", phone: "", clientNotes: "", address: "", city: "", state: "", zip: "" };
  const [job, setJob] = useState(blank);
  const [zip, setZip] = useState<CcZipSummary | null>(null);
  const [schedule, setSchedule] = useState(true);
  const [scheduleOn, setScheduleOn] = useState(true);
  const [finalApproved, setFinalApproved] = useState(true);
  const [open, setOpen] = useState<number | null>(null);

  const read = () =>
    start(async () => {
      setError(undefined);
      setDone(undefined);
      const r = await previewCoConstruct(new FormData(form.current!));
      if (r.error || !r.est || !r.plan) {
        setError(r.error);
        return;
      }
      setEst(r.est);
      setPlan(r.plan);
      const z = r.zip ?? null;
      setZip(z);
      const first = z?.clients[0];
      setJob({
        ...blank,
        jobName: r.jobName ?? "",
        clientFirst: r.clientFirst ?? "",
        clientLast: r.clientLast ?? "",
        markupPct: String(r.markupPct ?? 15),
        email: first?.email ?? "",
        phone: first?.phone ?? "",
        // Everyone else on the job in CoConstruct, so their email and phone aren't lost.
        clientNotes: (z?.clients ?? []).length > 1 ? (z?.clients ?? []).map((p) => [p.name, p.email, p.phone].filter(Boolean).join(", ")).join("\n") : "",
        address: z?.address.address ?? "",
        city: z?.address.city ?? "",
        state: z?.address.state ?? "",
        zip: z?.address.zip ?? "",
      });
      setSchedule(true);
      setScheduleOn(z?.scheduleDefault ?? true);
    });

  const bringIn = () =>
    start(async () => {
      setError(undefined);
      const fd = new FormData(form.current!);
      fd.set("plan", JSON.stringify(plan));
      const r = await bringInCoConstruct(fd);
      if (r.error) setError(r.error);
      else {
        setDone(r.done);
        setEst(null);
        setPlan(null);
        setZip(null);
      }
    });

  const set = (row: number, change: Partial<CcCategoryPlan>) =>
    setPlan((p) => (p ? { ...p, categories: p.categories.map((c) => (c.row === row ? { ...c, ...change } : c)) } : p));
  const totals = useMemo(() => (est && plan ? planTotals(est, plan) : null), [est, plan]);
  const notesOf = (row: number) => zip?.notes.find((n) => n.row === row)?.notes ?? [];
  const paid = zip ? zip.payments.reduce((n, p) => n + p.amount, 0) : 0;
  const contract = totals ? (finalApproved ? totals.contract : totals.contract - totals.finalChoices) : 0;

  const divisions = useMemo(() => {
    const out: { name: string; cats: CcEstimate["categories"] }[] = [];
    for (const c of est?.categories ?? []) {
      const last = out.at(-1);
      if (last && last.name === c.division) last.cats.push(c);
      else out.push({ name: c.division, cats: [c] });
    }
    return out;
  }, [est]);

  return (
    <form ref={form} onSubmit={(e) => e.preventDefault()} className="space-y-6">
      <Card>
        <CardHeader
          title="1. The files"
          description="From CoConstruct: the project ZIP (Project → Download Project Data), which has the estimate, change orders, selections, messages, schedule and files. Or only the estimate (Estimate → Export → Excel) and any PDFs. Files are saved to the job's Files, visible to the team only."
        />
        <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-4">
          <Field label="Builder" htmlFor="builder">
            <select id="builder" name="builder" className="input" defaultValue="" required>
              <option value="" disabled>
                Pick a builder…
              </option>
              {builders.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Project ZIP (recommended)" htmlFor="zip">
            <input id="zip" name="zip" type="file" accept=".zip" className="input" onChange={() => (setEst(null), setPlan(null), setZip(null))} />
          </Field>
          <Field label="Or estimate export (.xlsx)" htmlFor="estimate">
            <input id="estimate" name="estimate" type="file" accept=".xlsx" className="input" onChange={() => (setEst(null), setPlan(null), setZip(null))} />
          </Field>
          <Field label="PDFs (optional)" htmlFor="pdfs">
            <input id="pdfs" name="pdfs" type="file" accept=".pdf,image/*" multiple className="input" />
          </Field>
          <div className="md:col-span-4 flex items-center gap-3">
            <Button type="button" variant="secondary" onClick={read} disabled={pending}>
              {pending && !est ? "Reading…" : "Read the files"}
            </Button>
            {done ? <span className="text-sm text-emerald-700">{done}</span> : null}
          </div>
        </div>
      </Card>

      {est && plan && totals ? (
        <>
          <Card>
            <CardHeader title="2. The job" description="The job name must match the job name in QuickBooks exactly so the two are linked (bills and payments are matched by name)." />
            <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-4">
              <Field label="Job name" htmlFor="jobName">
                <input id="jobName" name="jobName" className="input" value={job.jobName} onChange={(e) => setJob({ ...job, jobName: e.target.value })} />
              </Field>
              <Field label="Client first name(s)" htmlFor="clientFirst">
                <input id="clientFirst" name="clientFirst" className="input" value={job.clientFirst} onChange={(e) => setJob({ ...job, clientFirst: e.target.value })} />
              </Field>
              <Field label="Client last name" htmlFor="clientLast">
                <input id="clientLast" name="clientLast" className="input" value={job.clientLast} onChange={(e) => setJob({ ...job, clientLast: e.target.value })} />
              </Field>
              <Field label="Usual profit %" htmlFor="markupPct" hint="The estimate's default">
                <input id="markupPct" name="markupPct" type="number" step="0.01" className="input" value={job.markupPct} onChange={(e) => setJob({ ...job, markupPct: e.target.value })} />
              </Field>
              <Field label="Address" htmlFor="address" className="md:col-span-2">
                <input id="address" name="address" className="input" value={job.address} onChange={(e) => setJob({ ...job, address: e.target.value })} />
              </Field>
              <Field label="City" htmlFor="city">
                <input id="city" name="city" className="input" value={job.city} onChange={(e) => setJob({ ...job, city: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="State" htmlFor="state">
                  <input id="state" name="state" className="input" value={job.state} onChange={(e) => setJob({ ...job, state: e.target.value })} />
                </Field>
                <Field label="ZIP code" htmlFor="postal">
                  <input id="postal" name="zipCode" className="input" value={job.zip} onChange={(e) => setJob({ ...job, zip: e.target.value })} />
                </Field>
              </div>
              <Field label="Client email" htmlFor="email">
                <input id="email" name="email" type="email" className="input" value={job.email} onChange={(e) => setJob({ ...job, email: e.target.value })} />
              </Field>
              <Field label="Client phone" htmlFor="phone">
                <input id="phone" name="phone" className="input" value={job.phone} onChange={(e) => setJob({ ...job, phone: e.target.value })} />
              </Field>
              <Field label="Client notes" htmlFor="clientNotes" className="md:col-span-2" hint="Everyone on the job in CoConstruct">
                <textarea id="clientNotes" name="clientNotes" rows={2} className="input" value={job.clientNotes} onChange={(e) => setJob({ ...job, clientNotes: e.target.value })} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="3. Each category"
              description="CoConstruct's file includes change orders and client selections within the estimate. Mark each one as part of the estimate, a separate change order (approved), or excluded (declined or duplicated). Click a category to exclude individual lines."
            />
            <div className="divide-y divide-slate-100">
              {divisions.map((d) => (
                <div key={d.name}>
                  <div className="bg-slate-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{d.name}</div>
                  {d.cats.map((c) => {
                    const p = plan.categories.find((x) => x.row === c.row)!;
                    return (
                      <div key={c.row} className={p.role === "SKIP" ? "bg-slate-50/60 opacity-70" : ""}>
                        <div className="grid grid-cols-1 items-center gap-2 px-5 py-2 text-sm md:grid-cols-[1fr_7rem_9rem_auto]">
                          <button type="button" className="min-w-0 text-left" onClick={() => setOpen(open === c.row ? null : c.row)}>
                            <span className="font-medium text-slate-900">{c.name}</span>
                            {c.isAllowance ? <span className="ml-1.5 rounded bg-amber-50 px-1 text-[11px] text-amber-800">Allowance</span> : null}
                            {c.choice ? <span className="block truncate text-xs text-slate-500">Choice: {c.choice}</span> : null}
                            {notesOf(c.row).length ? <span className="block truncate text-xs text-blue-700">CoConstruct: {notesOf(c.row).join(" · ")}</span> : null}
                          </button>
                          <span className="text-right tabular-nums text-slate-700">{money(c.price)}</span>
                          <select className="input" value={p.role} onChange={(e) => set(c.row, { role: e.target.value as CcRole })} aria-label={`${c.name}: what it is`}>
                            <option value="ESTIMATE">Estimate</option>
                            <option value="CO">Change order</option>
                            <option value="SKIP">Leave out</option>
                          </select>
                          <div className="flex flex-wrap items-center gap-2">
                            {p.role === "ESTIMATE" ? (
                              <>
                                <label className="flex items-center gap-1 text-xs text-slate-600">
                                  <input type="checkbox" checked={p.selection} disabled={c.isAllowance} onChange={(e) => set(c.row, { selection: e.target.checked })} /> Selection
                                </label>
                                {p.selection && c.isAllowance && c.choice ? (
                                  <label className="flex items-center gap-1 text-xs text-slate-600">
                                    Allowance $
                                    <input
                                      type="number"
                                      step="0.01"
                                      className="input h-8 w-28"
                                      value={p.allowance ?? ""}
                                      onChange={(e) => set(c.row, { allowance: e.target.value === "" ? null : Number(e.target.value) })}
                                    />
                                  </label>
                                ) : null}
                                {p.selection && c.choice ? (
                                  <select className="input h-8 w-auto text-xs" value={p.status} onChange={(e) => set(c.row, { status: e.target.value as CcChoiceStatus })} aria-label={`${c.name}: choice`}>
                                    <option value="OPEN">Not chosen</option>
                                    <option value="CHOSEN">Chosen</option>
                                    <option value="FINAL">Final</option>
                                  </select>
                                ) : null}
                              </>
                            ) : p.role === "CO" ? (
                              <>
                                <input className="input h-8 w-48 text-xs" value={p.coTitle} onChange={(e) => set(c.row, { coTitle: e.target.value })} aria-label="Change order title" />
                                <input type="date" className="input h-8 w-36 text-xs" value={p.coDate} onChange={(e) => set(c.row, { coDate: e.target.value })} aria-label="Approved on" title="Approved on (blank = today)" />
                              </>
                            ) : null}
                          </div>
                        </div>
                        {open === c.row ? (
                          <ul className="space-y-1 px-5 pb-3 text-xs text-slate-600">
                            {c.items.map((i) => (
                              <li key={i.row} className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={!p.skip.includes(i.row)}
                                  onChange={(e) => set(c.row, { skip: e.target.checked ? p.skip.filter((r) => r !== i.row) : [...p.skip, i.row] })}
                                  aria-label={`Keep ${i.description}`}
                                />
                                <span className="min-w-0 flex-1 truncate">
                                  {i.description} <span className="text-slate-400">· {i.code ? `${i.code} ${i.codeName ?? ""}` : "no code"}</span>
                                </span>
                                <span className="tabular-nums">cost {money(i.cost)}</span>
                                <span className="w-24 text-right tabular-nums">{money(i.price)}</span>
                              </li>
                            ))}
                            {c.items.length === 0 ? <li className="text-slate-400">No lines</li> : null}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </Card>

          {zip ? (
            <Card>
              <CardHeader title="Also in the ZIP" description="Brought in with the job. Messages and files are visible to the team only until you share them." />
              <div className="grid grid-cols-1 gap-6 p-5 text-sm md:grid-cols-2">
                <div>
                  <p className="mb-1 font-medium text-slate-800">CoConstruct&apos;s change orders</p>
                  <ul className="divide-y divide-slate-100">
                    {zip.changeOrders.map((c, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 py-1">
                        <span className="min-w-0">
                          <span className="block truncate">{c.title}</span>
                          <span className={`text-xs ${/^approved/i.test(c.status) ? "text-emerald-700" : "text-slate-500"}`}>
                            {c.status}
                            {c.approvedOn && /^approved/i.test(c.status) ? ` · ${c.approvedOn}` : ""}
                          </span>
                        </span>
                        <span className="tabular-nums text-slate-700">{money(c.total)}</span>
                      </li>
                    ))}
                    {zip.changeOrders.length === 0 ? <li className="py-1 text-slate-400">None</li> : null}
                  </ul>
                  <p className="mt-1 text-xs text-slate-500">Approved ones come in as approved change orders. Declined and voided ones come in marked that way, for the record — they don’t count in the contract or budget.</p>
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="mb-1 font-medium text-slate-800">Payments in CoConstruct (for checking only)</p>
                    <p className="text-slate-700">
                      {zip.payments.length} payment{zip.payments.length === 1 ? "" : "s"}, <span className="tabular-nums">{money(paid)}</span>
                    </p>
                    <p className="text-xs text-slate-500">Payments are not imported from the ZIP. They come from QuickBooks; compare this total with it.</p>
                  </div>
                  <div>
                    <p className="mb-1 font-medium text-slate-800">Messages and files</p>
                    <p className="text-slate-700">
                      {zip.messages} message{zip.messages === 1 ? "" : "s"} (one conversation) · {zip.files - zip.copies} file{zip.files - zip.copies === 1 ? "" : "s"}
                      {zip.copies ? <span className="text-slate-500"> ({zip.copies} duplicate copies skipped)</span> : null}
                    </p>
                  </div>
                  <div>
                    <p className="mb-1 font-medium text-slate-800">Schedule</p>
                    {zip.tasks ? (
                      <div className="space-y-1">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="schedule" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} />
                          Import the schedule ({zip.tasks} tasks{zip.scheduleStart ? `, starting ${zip.scheduleStart}` : ""})
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="scheduleOn" checked={scheduleOn} onChange={(e) => setScheduleOn(e.target.checked)} />
                          Schedule on for this job
                        </label>
                        <p className="text-xs text-slate-500">
                          Off: the tasks are saved but hidden from the calendar, the dashboard and the client portal until the schedule is turned on from the job&apos;s Schedule tab. The starting choice comes from the builder&apos;s Settings → Schedule.
                        </p>
                      </div>
                    ) : (
                      <>
                        <p className="text-slate-500">No schedule in the ZIP.</p>
                        <input type="hidden" name="scheduleOn" value={scheduleOn ? "on" : ""} />
                      </>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="4. Compare with CoConstruct" description="CoConstruct's file totals its current estimate. The job will be imported as shown below." />
            <div className="space-y-3 p-5 text-sm">
              <table className="w-full max-w-xl">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-1.5 text-slate-600">CoConstruct file total</td>
                    <td className="text-right tabular-nums">{money(est.price)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-600">Estimate lines imported</td>
                    <td className="text-right tabular-nums">{money(totals.lines)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5">
                      <label className="flex items-center gap-2">
                        Price quoted (the base price)
                        <input
                          type="number"
                          step="0.01"
                          className="input h-8 w-36"
                          value={plan.basePrice ?? ""}
                          placeholder={String(totals.lines)}
                          onChange={(e) => setPlan({ ...plan, basePrice: e.target.value === "" ? null : Number(e.target.value) })}
                        />
                      </label>
                    </td>
                    <td className="text-right tabular-nums">{money(totals.basePrice)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-600">
                      {totals.changeOrders.length} change order{totals.changeOrders.length === 1 ? "" : "s"}
                      <span className="block text-xs text-slate-400">{totals.changeOrders.map((c) => `${c.title} ${money(c.amount)}`).join(" · ")}</span>
                    </td>
                    <td className="text-right tabular-nums">{money(totals.coTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-600">
                      Final selections, over/under
                      <label className="mt-0.5 flex items-center gap-1.5 text-xs">
                        <input type="checkbox" name="finalApproved" checked={finalApproved} onChange={(e) => setFinalApproved(e.target.checked)} />
                        Approved now (off: a draft &quot;Selections&quot; change order for you to approve)
                      </label>
                    </td>
                    <td className={`text-right tabular-nums ${finalApproved ? "" : "text-slate-400"}`}>{money(totals.finalChoices)}</td>
                  </tr>
                  <tr className="font-semibold">
                    <td className="py-1.5">Contract</td>
                    <td className="text-right tabular-nums">{money(contract)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Selected, not final (on a draft &quot;Selections&quot; change order, not in the contract)</td>
                    <td className="text-right tabular-nums text-slate-500">{money(totals.chosenChoices)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="max-w-sm">
                <PurposeField />
              </div>
              <div className="flex items-center gap-3">
                <Button type="button" onClick={bringIn} disabled={pending}>
                  {pending ? "Bringing it in…" : "Bring it in"}
                </Button>
                <span className="text-xs text-slate-500">No emails are sent. Invoices and payments are imported later from QuickBooks.</span>
              </div>
            </div>
          </Card>
        </>
      ) : null}
      <FormNote error={error} />
    </form>
  );
}
