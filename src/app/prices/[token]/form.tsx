"use client";

import { useActionState, useState } from "react";
import { Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";
import { submitBidPrices, type PricesState } from "../actions";

/** `len`: a beam (its length in feet) — priced per beam or per lf, their pick. */
type Line = { id: string; name: string; unit: string; quantity: number; ladder: boolean; price: number | null; substitute: string | null; len: number | null };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
const num = (s: string) => {
  const n = Number(s.replace(/[$,\s]/g, ""));
  return s.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Their note and their own quote first; then one short row per item — quantity, item, price box, line total — like a price
 * sheet, with "Sub" on the row to offer something else; the total and Send pinned to the bottom of the screen.
 */
export function PricesForm({ token, lines, company, attached }: { token: string; lines: Line[]; company: string; attached: boolean }) {
  const [state, action, pending] = useActionState<PricesState, FormData>(submitBidPrices, undefined);
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, l.price != null ? String(l.price) : ""])));
  const [quote, setQuote] = useState<string | null>(null);
  const [subOpen, setSubOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(lines.filter((l) => l.substitute).map((l) => [l.id, true])));
  const [basis, setBasis] = useState<Record<string, "beam" | "lf">>({});
  const items = lines.filter((l) => !l.ladder);
  const ladder = lines.filter((l) => l.ladder);
  // A beam priced per lf: × its length too.
  const lineTotal = (l: Line, p: number) => p * l.quantity * (l.len && basis[l.id] === "lf" ? l.len : 1);
  const total = items.reduce((s, l) => s + lineTotal(l, num(prices[l.id] ?? "") ?? 0), 0);
  const priced = items.filter((l) => num(prices[l.id] ?? "") != null).length;
  const priceBox = (l: Line) => (
    <input
      name={`price_${l.id}`}
      inputMode="decimal"
      className="h-8 w-20 shrink-0 rounded-md border border-slate-300 px-2 text-right text-sm tabular-nums focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
      placeholder="$"
      aria-label={`Price for ${l.name}`}
      value={prices[l.id] ?? ""}
      onChange={(e) => setPrices((p) => ({ ...p, [l.id]: e.target.value }))}
    />
  );
  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="t" value={token} />
      {/* Their note and their own quote first, where they're seen. */}
      <label className="mb-3 block">
        <span className="text-xs font-medium text-slate-700">A note for {company} (optional)</span>
        <textarea
          name="message"
          rows={2}
          className="mt-0.5 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          placeholder="Delivery time, price expiration date, other details…"
        />
      </label>
      {/* Their own paperwork, sent along with the prices (or instead of typing them). */}
      <label className="mb-3 flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">
        <Paperclip className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="font-medium text-slate-800">
          {quote ? quote : attached ? "Your quote is attached. Attach another file to replace it." : "Attach your quote (optional)"}
        </span>
        <span className="text-xs text-slate-500">PDF, photo or Excel · sent with your prices</span>
        <input
          type="file"
          name="quote"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xlsx,application/pdf,image/*"
          className="sr-only"
          onChange={(e) => setQuote(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      <p className="mb-2 text-xs text-slate-500">Enter a price per unit on each line. Leave it blank if you do not carry the item.</p>
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
        {items.map((l) => {
          const p = num(prices[l.id] ?? "");
          return (
            <div key={l.id} className="px-2 py-1">
              <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-right text-xs text-slate-500 tabular-nums">
                  {qty(l.quantity)} {l.unit}
                </span>
                <span className="min-w-0 flex-1 leading-tight text-slate-900">{l.name}</span>
                {l.len ? (
                  <select
                    name={`basis_${l.id}`}
                    value={basis[l.id] ?? "beam"}
                    onChange={(e) => setBasis((b) => ({ ...b, [l.id]: e.target.value as "beam" | "lf" }))}
                    className="h-8 shrink-0 rounded-md border border-slate-300 px-1 text-xs"
                    aria-label={`Price ${l.name} per beam or per lf`}
                  >
                    <option value="beam">per beam</option>
                    <option value="lf">per lf</option>
                  </select>
                ) : null}
                {priceBox(l)}
                <span className="hidden w-20 shrink-0 text-right text-xs text-slate-500 tabular-nums sm:block">{p != null ? money(lineTotal(l, p)) : ""}</span>
                <button
                  type="button"
                  className={cn(
                    "shrink-0 rounded px-1.5 py-1 text-xs font-medium ring-1 ring-inset",
                    subOpen[l.id] ? "bg-amber-50 text-amber-800 ring-amber-300" : "text-slate-600 ring-slate-300 hover:bg-slate-50",
                  )}
                  title="Substitute: offer a different product for this line"
                  aria-label={`Substitute something else for ${l.name}`}
                  onClick={() => setSubOpen((s) => ({ ...s, [l.id]: !s[l.id] }))}
                >
                  Sub
                </button>
              </div>
              {subOpen[l.id] ? (
                <input
                  name={`sub_${l.id}`}
                  defaultValue={l.substitute ?? ""}
                  className="mb-1 ml-[4.5rem] mt-1 h-8 w-[calc(100%-4.5rem)] rounded-md border border-amber-300 px-2 text-sm"
                  placeholder="Substitute: the product you would send instead (the price applies to it)"
                  aria-label={`Instead of ${l.name}`}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      {ladder.length ? (
        <div className="mt-3">
          <p className="text-xs text-slate-500">Other lengths: a price per board (optional), so {company} can order the lowest-cost lengths.</p>
          <div className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {ladder.map((l) => (
              <div key={l.id} className="flex items-center gap-2 px-2 py-1">
                <span className="min-w-0 flex-1 text-slate-800">{l.name}</span>
                {priceBox(l)}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {/* The total and Send, always on screen. */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-xs text-slate-500">
            {priced} of {items.length} priced
          </span>
          <span className="text-sm font-semibold text-slate-900 tabular-nums">Total {money(total)}</span>
          <button
            type="submit"
            disabled={pending}
            className="ml-auto rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {pending ? "Sending…" : state?.ok ? "Send again" : "Send my prices"}
          </button>
          {state?.error ? <p className="w-full text-sm text-rose-700">{state.error}</p> : null}
          {state?.ok ? <p className="w-full text-sm text-emerald-700">{state.ok}</p> : null}
        </div>
      </div>
    </form>
  );
}

type Trade = { id: string; name: string; price: number | null; note: string | null };

/**
 * A sub's bid: their note and quote first (like the price form), then a price for each trade with what it
 * includes and doesn't; the total and Send pinned to the bottom of the screen.
 */
export function SubBidForm({ token, trades, company, attached }: { token: string; trades: Trade[]; company: string; attached: boolean }) {
  const [state, action, pending] = useActionState<PricesState, FormData>(submitBidPrices, undefined);
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(trades.map((t) => [t.id, t.price != null ? String(t.price) : ""])));
  const [quote, setQuote] = useState<string | null>(null);
  const total = trades.reduce((s, t) => s + (num(prices[t.id] ?? "") ?? 0), 0);
  const priced = trades.filter((t) => num(prices[t.id] ?? "") != null).length;
  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="t" value={token} />
      <label className="mb-3 block">
        <span className="text-xs font-medium text-slate-700">A note for {company} (optional)</span>
        <textarea
          name="message"
          rows={2}
          className="mt-0.5 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          placeholder="Start date, price expiration date, other details…"
        />
      </label>
      <label className="mb-3 flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">
        <Paperclip className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="font-medium text-slate-800">
          {quote ? quote : attached ? "Your quote is attached. Attach another file to replace it." : "Attach your quote (optional)"}
        </span>
        <span className="text-xs text-slate-500">PDF, photo or Excel · sent with your bid</span>
        <input
          type="file"
          name="quote"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xlsx,application/pdf,image/*"
          className="sr-only"
          onChange={(e) => setQuote(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      <div className="space-y-3">
        {trades.map((t) => (
          <div key={t.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 font-medium text-slate-900">{t.name}</span>
              <span className="text-xs text-slate-500">Your price</span>
              <input
                name={`price_${t.id}`}
                inputMode="decimal"
                className="h-9 w-32 rounded-md border border-slate-300 px-2 text-right text-sm tabular-nums focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
                placeholder="$"
                aria-label={`Your price for ${t.name}`}
                value={prices[t.id] ?? ""}
                onChange={(e) => setPrices((p) => ({ ...p, [t.id]: e.target.value }))}
              />
            </div>
            <textarea
              name={`note_${t.id}`}
              rows={2}
              defaultValue={t.note ?? ""}
              className="mt-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              placeholder="What's included and excluded"
              aria-label={`What's included for ${t.name}`}
            />
          </div>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1">
          {trades.length > 1 ? (
            <span className="text-xs text-slate-500">
              {priced} of {trades.length} priced
            </span>
          ) : null}
          <span className="text-sm font-semibold text-slate-900 tabular-nums">Total {money(total)}</span>
          <button
            type="submit"
            disabled={pending}
            className="ml-auto rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {pending ? "Sending…" : state?.ok ? "Send again" : "Send my bid"}
          </button>
          {state?.error ? <p className="w-full text-sm text-rose-700">{state.error}</p> : null}
          {state?.ok ? <p className="w-full text-sm text-emerald-700">{state.ok}</p> : null}
        </div>
      </div>
    </form>
  );
}
