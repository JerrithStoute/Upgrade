import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Eye } from "lucide-react";
import { requireView } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { cn, fmtDate, money, num } from "@/lib/utils";
import { Card, SubmitButton, buttonClasses } from "@/components/ui";
import { saveBidPrices } from "../actions";
import { isLadderLine } from "@/lib/bids";
import { asSent } from "@/lib/bid-beams";
import { FilePreview } from "@/components/file-preview";

export const metadata = { title: "Bid" };

/** One bid's lines as sent, with the vendor's prices — typed in here when they came another way. */
export default async function BidPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; bidId: string }>;
  searchParams: Promise<{ saved?: string; attached?: string }>;
}) {
  await requireView("estimates", { costs: "/dashboard" });
  const { id, bidId } = await params;
  const { saved, attached } = await searchParams;
  const project = await getProject(id);
  const bid = await db.bid.findFirst({
    where: { id: bidId, projectId: project.id },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      returnFile: { select: { id: true, name: true, mimeType: true } },
    },
  });
  if (!bid) notFound();
  // What this job orders instead (Substitute… on the Material list), by the item it replaces.
  const jobSubs = new Map(
    (await db.jobSubstitution.findMany({ where: { projectId: project.id }, select: { fromItemId: true, toName: true } })).map((x) => [x.fromItemId, x.toName]),
  );
  // What they sent shows beside the price boxes, to type the prices off it.
  const beside = bid.returnFile && !bid.returnFile.mimeType.includes("spreadsheet") ? bid.returnFile : null;
  // The price list (other lengths, no quantity) gets its own section at the end.
  const codes: [string, string][] = [
    ...Array.from(new Map(bid.lines.filter((l) => !isLadderLine(l)).map((l) => [l.codeKey, l.codeLabel])).entries()),
    ...(bid.lines.some(isLadderLine) ? ([["__ladder", "Price list — other lengths (a price per board, no quantity)"]] as [string, string][]) : []),
  ];
  const inSection = (l: (typeof bid.lines)[number], key: string) => (key === "__ladder" ? isLadderLine(l) : !isLadderLine(l) && l.codeKey === key);
  const total = bid.lines.reduce((s, l) => s + (l.unitPrice ?? 0) * l.quantity, 0);
  const priced = bid.lines.filter((l) => l.unitPrice != null).length;
  // A sub's bid: one price per trade, and what it includes (typed in here when they phoned or emailed it).
  const sub = bid.kind === "SUB";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/projects/${project.id}/bids#bids`} className={buttonClasses("ghost", "sm")}>
          <ArrowLeft className="h-3.5 w-3.5" /> Bids
        </Link>
        <h2 className="text-lg font-semibold text-slate-900">
          Bid #{bid.number} — {bid.vendorName}
        </h2>
        <span className="text-sm text-slate-500">
          sent {fmtDate(bid.sentAt)}
          {bid.afterLock ? " · re-bid" : ""} · {priced} of {bid.lines.length} priced · {money(total)} as sent
        </span>
        <span className="ml-auto flex gap-2">
          {sub ? null : (
            <a href={`/projects/${project.id}/bids/${bid.id}/excel`} className={buttonClasses("secondary", "sm")}>
              <Download className="h-3.5 w-3.5" /> Excel file
            </a>
          )}
          {bid.returnFileId || bid.status === "RECEIVED" ? (
            <Link href={`/projects/${project.id}/bids/${bid.id}/reply`} className={buttonClasses("secondary", "sm")}>
              <Eye className="h-3.5 w-3.5" /> What they sent
            </Link>
          ) : null}
        </span>
      </div>
      {saved ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">Prices saved.</p> : null}
      {attached ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          The vendor&apos;s quote is on the bid, shown beside the prices. Enter the prices and save.
        </p>
      ) : null}
      <p className="text-sm text-slate-600">
        Quantities are as sent. Enter prices the vendor gave you by phone or on paper; leave a price blank if it was not quoted. If the vendor quoted a different product on a line, enter it under <b>Substitute</b> ; the price applies to that product. Compare and take bids on the Bids page.
      </p>
      <div className={beside ? "grid items-start gap-4 xl:grid-cols-2" : ""}>
        <form action={saveBidPrices}>
          <input type="hidden" name="projectId" value={project.id} />
          <input type="hidden" name="bidId" value={bid.id} />
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2">Item</th>
                  <th className="px-4 py-2 text-right">Qty</th>
                  <th className="px-4 py-2">Unit</th>
                  <th className="px-4 py-2 text-right">Unit price</th>
                  <th className="px-4 py-2 text-right">Total</th>
                  <th className="px-4 py-2">Substitute / notes</th>
                </tr>
              </thead>
              {codes.map(([key, label]) => (
                <tbody key={key} className="divide-y divide-slate-100">
                  <tr className="bg-slate-50/70">
                    <td colSpan={6} className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {label}
                    </td>
                  </tr>
                  {bid.lines
                    .filter((l) => inSection(l, key))
                    .map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-1.5 text-slate-900">
                          {l.name}
                          {l.sku ? <span className="block text-xs text-slate-500">{l.sku}</span> : null}
                        </td>
                        <td className="px-4 py-1.5 text-right tabular-nums">{isLadderLine(l) ? "" : num(asSent(l).quantity)}</td>
                        <td className="px-4 py-1.5 text-slate-600">{asSent(l).unit}</td>
                        <td className="px-4 py-1.5 text-right">
                          {/* A beam: per beam (as it shows) or per lf. */}
                          {asSent(l).len ? (
                            <select
                              name={`basis_${l.id}`}
                              defaultValue="beam"
                              className="input mr-1 !w-auto !px-1 !py-1 text-xs"
                              aria-label={`Price ${l.name} per beam or per lf`}
                            >
                              <option value="beam">per beam</option>
                              <option value="lf">per lf</option>
                            </select>
                          ) : null}
                          <input
                            name={`price_${l.id}`}
                            inputMode="decimal"
                            defaultValue={asSent(l).unitPrice ?? ""}
                            className="input !w-28 text-right tabular-nums"
                            aria-label={`Unit price for ${l.name}`}
                            placeholder="—"
                          />
                        </td>
                        <td className="px-4 py-1.5 text-right tabular-nums text-slate-700">
                          {l.unitPrice != null && !isLadderLine(l) ? money(l.unitPrice * l.quantity) : ""}
                        </td>
                        <td className="px-4 py-1.5 text-xs text-slate-600">
                          {sub ? null : (
                            <input
                              name={`sub_${l.id}`}
                              defaultValue={l.substitute ?? ""}
                              className={cn("input min-w-48 text-xs", l.substitute && "border-amber-300 bg-amber-50/60")}
                              placeholder={
                                l.materialItemId && jobSubs.get(l.materialItemId)
                                  ? `e.g. ${jobSubs.get(l.materialItemId)}`
                                  : "Substitute (what they quoted instead)"
                              }
                              aria-label={`Substitute for ${l.name}`}
                            />
                          )}
                          {l.materialItemId && jobSubs.get(l.materialItemId) ? (
                            <span className="mt-0.5 block text-[11px] text-amber-800">
                              This job orders {jobSubs.get(l.materialItemId)} instead (Material list)
                            </span>
                          ) : null}
                          {sub ? (
                            <textarea
                              name={`note_${l.id}`}
                              rows={2}
                              defaultValue={l.note ?? ""}
                              className="input min-w-56 text-xs"
                              placeholder="Inclusions and exclusions"
                              aria-label={`What's included for ${l.name}`}
                            />
                          ) : l.note ? (
                            <span className="mt-0.5 block">{l.note}</span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </Card>
          <div className="mt-3">
            <SubmitButton>Save prices</SubmitButton>
          </div>
        </form>
        {beside ? (
          <div className="xl:sticky xl:top-4">
            <FilePreview fileId={beside.id} mimeType={beside.mimeType} name={beside.name} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
