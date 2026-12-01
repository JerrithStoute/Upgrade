import { CheckCircle2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { nextInvoiceNumber } from "@/lib/projects";
import { costCodeLabel } from "@/lib/utils";
import { invoiceFallbackCodes } from "@/lib/billing-flow";
import { parseCoDefaults } from "@/lib/change-orders";
import { CodePick } from "./code-pick";
import { Card, CardBody, CardHeader, SubmitButton } from "@/components/ui";
import { saveBilling } from "./actions";

export const metadata = { title: "Invoices" };

/** What flows on by itself (overages → change orders → invoices) and how invoices are numbered. */
export default async function InvoiceSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  const { saved } = await searchParams;
  const [company, next, highest, fallback, codes] = await Promise.all([
    db.company.findFirst({ select: { autoSelectionCO: true, autoInvoiceCO: true, invoiceNumbering: true, invoiceNextNumber: true, paymentInstructions: true, changeOrderDefaults: true } }),
    nextInvoiceNumber(),
    db.invoice.findFirst({ orderBy: { number: "desc" }, select: { number: true } }),
    invoiceFallbackCodes(),
    db.costCode.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true, name: true } }),
  ]);
  const codeList = codes.map((x) => ({ id: x.id, label: costCodeLabel(x, " ") }));
  const c = company ?? { autoSelectionCO: true, autoInvoiceCO: true, invoiceNumbering: "AUTO", invoiceNextNumber: null, paymentInstructions: null, changeOrderDefaults: null };
  const perItem = parseCoDefaults(c.changeOrderDefaults).invoiceLines === "ITEM";
  const box = "flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-800 has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/50";

  return (
    <form action={saveBilling} className="space-y-6">
      {saved ? (
        <p className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> Saved.
        </p>
      ) : null}

      <Card>
        <CardHeader title="Selections → change orders → invoices" description="Automatic transfers so nothing is missed. Turn either off to handle it manually." />
        <CardBody className="space-y-3">
          <label className={box}>
            <input type="checkbox" name="autoSelectionCO" defaultChecked={c.autoSelectionCO} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span>
              <span className="block font-medium">Selection overages and credits go on a change order</span>
              <span className="block text-xs text-slate-500">
                When a choice is made (by you or the client), the difference from the allowance is added to the job&apos;s draft “Selections” change order, which is created if needed. A new choice updates it while it is a draft; clearing the choice removes it.
              </span>
            </span>
          </label>
          <label className={box}>
            <input type="checkbox" name="autoInvoiceCO" defaultChecked={c.autoInvoiceCO} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span>
              <span className="block font-medium">Approved change orders go on the next invoice</span>
              <span className="block text-xs text-slate-500">
                When a change order is approved, it is added to the job&apos;s draft invoice, which is created if needed. A change order is never billed twice.
              </span>
            </span>
          </label>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Change orders on invoices" description="How an approved change order is listed on an invoice, whether added manually or automatically. The total is the same either way." />
        <CardBody className="space-y-3">
          <label className={box}>
            <input type="radio" name="invoiceLines" value="CODE" defaultChecked={!perItem} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="block font-medium">One line per cost code</span>
              <span className="block text-xs text-slate-500">
                Items on a change order with the same cost code are combined for a shorter invoice. Two cost codes produce two lines.
              </span>
            </span>
          </label>
          <label className={box}>
            <input type="radio" name="invoiceLines" value="ITEM" defaultChecked={perItem} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="block font-medium">One line per item</span>
              <span className="block text-xs text-slate-500">
                Each item on its own line, even items with the same cost code. On the Selections change order, each selection is a separate line showing the client&apos;s choice.
              </span>
            </span>
          </label>
          <p className="text-xs text-slate-500">The builder&apos;s fee and sales tax follow each change order&apos;s setting: shown as separate lines or included in the prices.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Cost codes on invoice lines"
          description="For internal use and QuickBooks (each line maps to the QuickBooks item named for its code). Cost codes do not appear on the client's invoice. These apply to lines with no code of their own; any line's code can be changed on the invoice."
        />
        <CardBody className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-800">
            <span>
              <span className="block font-medium">Draws and deposits</span>
              <span className="block text-xs text-slate-500">A progress draw (percent of contract), e.g. “Contract” or “Building sale”.</span>
            </span>
            <CodePick name="invoiceDrawCodeId" label="Cost code for draws and deposits" codes={codeList} value={fallback.draw} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-sm text-slate-800">
            <span>
              <span className="block font-medium">Change orders</span>
              <span className="block text-xs text-slate-500">Change order lines without a cost code, and the builder&apos;s fee or sales tax when shown as separate lines.</span>
            </span>
            <CodePick name="invoiceCoCodeId" label="Cost code for change orders" codes={codeList} value={fallback.co} />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Invoice numbers"
          description={`Every invoice has its own number, across all jobs. ${highest ? `The highest used is #${highest.number}.` : "None used yet."}`}
        />
        <CardBody className="space-y-3">
          <label className={box}>
            <input type="radio" name="invoiceNumbering" value="AUTO" defaultChecked={c.invoiceNumbering !== "MANUAL"} className="mt-0.5 h-4 w-4" />
            <span className="min-w-0">
              <span className="block font-medium">Number invoices automatically</span>
              <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                Start at
                <input
                  name="invoiceNextNumber"
                  type="number"
                  min={1}
                  step={1}
                  defaultValue={c.invoiceNextNumber ?? ""}
                  placeholder={String(next)}
                  className="input !h-8 !w-28 !py-0 text-right"
                  aria-label="Start invoice numbers at"
                />
                <span>
                  . Next invoice number: <strong>#{next}</strong>. To continue from QuickBooks, enter its next number. Numbers below the highest one used are skipped so that no two invoices share a number.
                </span>
              </span>
            </span>
          </label>
          <label className={box}>
            <input type="radio" name="invoiceNumbering" value="MANUAL" defaultChecked={c.invoiceNumbering === "MANUAL"} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="block font-medium">Enter numbers manually</span>
              <span className="block text-xs text-slate-500">
                Each new invoice asks for a number (the next unused number is filled in). Invoices created automatically for an approved change order receive the next unused number, which can be changed while the invoice is a draft.
              </span>
            </span>
          </label>
          <p className="text-xs text-slate-500">In either case, a draft invoice&apos;s number can be changed with Edit on its Details.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Payment instructions" description="Prints on every invoice, above “Please include invoice No. … with your payment.” It can also be changed on an invoice's Print page." />
        <CardBody>
          <textarea
            name="paymentInstructions"
            rows={6}
            className="input text-sm"
            defaultValue={c.paymentInstructions ?? ""}
            aria-label="How to pay"
            placeholder={"By check\nPayable to … and where to mail it\n\nBy bank transfer (ACH)\nCall the office for our bank details."}
          />
          <p className="mt-1 text-xs text-slate-500">A short line by itself above a paragraph prints as a heading.</p>
        </CardBody>
      </Card>

      <SubmitButton>Save</SubmitButton>
    </form>
  );
}
