import "server-only";
import path from "path";
import archiver from "archiver";
import { Readable } from "stream";
import { db } from "./db";
import { readUploadStream } from "./uploads";
import { toCsv } from "./company-export";
import { coTotal } from "./change-orders-server";
import { jobBudget } from "./job-budget";
import { invoiceTotals } from "./portal";
import { fmtDate, fmtDateTime, linePrice, lineCost, money } from "./utils";

/**
 * One job, everything on it, as a ZIP an admin can download (the job's ⋯ → Download job data):
 * "Job data - <job>.html" (a readable page: the job and client, estimate, selections, change orders,
 * invoices and payments, costs, schedule, daily logs, to-dos and messages), a spreadsheet (CSV) of each
 * list, and the job's files in their folders. For keeping, handing over, or moving to another program.
 * Never in it: anyone's pay rate or time-clock hours (see pay-admin-only).
 */

const safe = (s: string) =>
  s
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/[. ]+$/, "")
    .trim()
    .slice(0, 120) || "_";
const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br>");
const day = (d: Date | null | undefined) => (d ? fmtDate(d) : "");
const table = (head: string[], rows: (string | number | null | undefined)[][], right: number[] = []) =>
  rows.length
    ? `<table>${head.some(Boolean) ? `<tr>${head.map((h, i) => `<th${right.includes(i) ? ' class="r"' : ""}>${esc(h)}</th>`).join("")}</tr>` : ""}${rows
        .map((r) => `<tr>${r.map((c, i) => `<td${right.includes(i) ? ' class="r"' : ""}>${esc(c)}</td>`).join("")}</tr>`)
        .join("")}</table>`
    : `<p class="none">None.</p>`;

export async function jobExport(projectId: string) {
  const at = new Date();
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId }, include: { client: true, manager: { select: { name: true } } } });
  const [company, estimates, selections, cos, invoices, expenses, tasks, logs, todos, threads, files] = await Promise.all([
    db.company.findFirst({ select: { name: true } }),
    db.estimate.findMany({
      where: { projectId },
      orderBy: { version: "asc" },
      include: { specs: { orderBy: { sortOrder: "asc" } }, items: { orderBy: [{ sortOrder: "asc" }], include: { costCode: { select: { code: true, name: true } } } } },
    }),
    db.selection.findMany({
      where: { projectId },
      orderBy: [{ category: "asc" }, { title: "asc" }],
      include: { options: { orderBy: { sortOrder: "asc" } }, comments: { orderBy: { createdAt: "asc" } } },
    }),
    db.changeOrder.findMany({ where: { projectId }, orderBy: { number: "asc" }, include: { items: { orderBy: { sortOrder: "asc" } } } }),
    db.invoice.findMany({ where: { projectId }, orderBy: { number: "asc" }, include: { items: { orderBy: { sortOrder: "asc" } }, payments: { orderBy: { date: "asc" } } } }),
    db.expense.findMany({ where: { projectId }, orderBy: { date: "asc" }, include: { costCode: { select: { code: true, name: true } } } }),
    db.scheduleTask.findMany({ where: { projectId }, orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }], include: { assignee: { select: { name: true } }, vendor: { select: { name: true } } } }),
    db.dailyLog.findMany({ where: { projectId }, orderBy: { date: "asc" }, include: { author: { select: { name: true } } } }),
    db.todo.findMany({ where: { projectId }, orderBy: { createdAt: "asc" }, include: { assignee: { select: { name: true } } } }),
    db.messageThread.findMany({ where: { projectId }, orderBy: { createdAt: "asc" }, include: { messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } } } }),
    db.fileAsset.findMany({ where: { projectId }, orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } }),
  ]);
  const budget = await jobBudget(p);
  const client = p.client;
  const title = `#${p.number} ${p.name}`;

  // The files: in their folders, each with its own name.
  const used = new Set<string>();
  const fileName = (folder: string, name: string) => {
    const ext = path.extname(name);
    const base = safe(name.slice(0, name.length - ext.length) || "file");
    let full = `Files/${safe(folder || "Documents")}/${base}${ext}`;
    for (let n = 2; used.has(full.toLowerCase()); n++) full = `Files/${safe(folder || "Documents")}/${base} (${n})${ext}`;
    used.add(full.toLowerCase());
    return full;
  };
  const fileRows = files.map((f) => ({ f, as: fileName(f.folder, f.name) }));

  // The readable page.
  const s: string[] = [];
  const section = (id: string, name: string, body: string) => s.push(`<h2 id="${id}">${esc(name)}</h2>${body}`);
  section(
    "job",
    "Job",
    table(
      ["", ""],
      [
        ["Job", title],
        ["Status", p.status.replace(/_/g, " ").toLowerCase()],
        ["Address", [p.address, p.city, p.state, p.zip].filter(Boolean).join(", ")],
        ["Project manager", p.manager?.name ?? ""],
        ["Start", day(p.startDate)],
        ["Target finish", day(p.targetEndDate)],
        ["Finished", day(p.actualEndDate)],
        ["Contract", money(budget.contract)],
        ["Description", p.description ?? ""],
      ].filter((r) => r[1]),
    ),
  );
  section(
    "client",
    "Client",
    client
      ? table(
          ["", ""],
          [
            ["Name", [client.firstName, client.lastName].filter(Boolean).join(" ")],
            ["Company", client.company ?? ""],
            ["Email", client.email ?? ""],
            ["Phone", client.phone ?? ""],
            ["Address", [client.address, client.city, client.state, client.zip].filter(Boolean).join(", ")],
            ["Notes", client.notes ?? ""],
          ].filter((r) => r[1]),
        )
      : `<p class="none">No client.</p>`,
  );
  section(
    "estimate",
    "Estimates",
    estimates.length
      ? estimates
          .map((e) => {
            const lines = (specId: string | null) => e.items.filter((i) => i.specId === specId);
            const block = (name: string, text: string | null, items: typeof e.items) =>
              `<h4>${esc(name)}</h4>${text ? `<p>${esc(text)}</p>` : ""}${table(
                ["Item", "Cost code", "Qty", "Unit", "Unit cost", "Markup %", "Price"],
                items.map((i) => [i.description, i.costCode ? `${i.costCode.code ?? ""} ${i.costCode.name}`.trim() : "", i.quantity, i.unit, money(i.unitCost), i.markupPct, money(linePrice(i))]),
                [2, 4, 5, 6],
              )}`;
            const loose = lines(null);
            const price = e.items.filter((i) => !i.isOptional).reduce((n, i) => n + linePrice(i), 0);
            return (
              `<h3>${esc(e.name)} (version ${e.version}): ${esc(e.status.toLowerCase())}${e.approvedAt ? `, approved ${day(e.approvedAt)}` : ""}</h3>` +
              `<p>Lines: ${money(price)}${e.basePrice !== null ? ` · Price quoted: ${money(e.basePrice)}` : ""}</p>` +
              e.specs.map((sp) => block(`${sp.category}: ${sp.name}`, sp.specText, lines(sp.id))).join("") +
              (loose.length ? block("Other lines", null, loose) : "")
            );
          })
          .join("")
      : `<p class="none">No estimate.</p>`,
  );
  section(
    "selections",
    "Selections",
    selections.length
      ? selections
          .map((x) => {
            const chosen = x.options.find((o) => o.id === x.chosenOptionId);
            return (
              `<h4>${esc(x.category)}: ${esc(x.title)}</h4><p>Status: ${esc(x.status.toLowerCase())} · Allowance: ${money(x.allowance)}${chosen ? ` · Choice: ${esc(chosen.name)} (${money(chosen.price)})` : ""}${x.dueDate ? ` · Requested by ${day(x.dueDate)}` : ""}</p>` +
              (x.description ? `<p>${esc(x.description)}</p>` : "") +
              (x.options.length ? table(["Option", "Vendor / model", "Price"], x.options.map((o) => [o.name, [o.vendor, o.modelNumber].filter(Boolean).join(" "), money(o.price)]), [2]) : "") +
              (x.comments.length ? table(["Date", "By", "Comment"], x.comments.map((c) => [fmtDateTime(c.createdAt), c.authorName + (c.internal ? " (team only)" : ""), c.body])) : "")
            );
          })
          .join("")
      : `<p class="none">No selections.</p>`,
  );
  section(
    "change-orders",
    "Change orders",
    cos.length
      ? cos
          .map(
            (c) =>
              `<h4>CO #${c.number} ${esc(c.title)}: ${esc(c.status.toLowerCase())} · ${money(coTotal(c))}</h4><p>${[
                c.sentAt ? `Sent ${day(c.sentAt)}` : "",
                c.clientApprovedAt ? `Approved by the client ${day(c.clientApprovedAt)}` : "",
                c.decidedBy ? `Decided by ${c.decidedBy}${c.decidedAt ? ` ${day(c.decidedAt)}` : ""}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}</p>` +
              (c.description ? `<p>${esc(c.description)}</p>` : "") +
              table(
                ["Line", "Qty", "Unit", "Unit cost", "Markup %"],
                c.items.map((i) => [i.choiceName ? `${i.description}: ${i.choiceName}` : i.description, i.quantity, i.unit, money(i.unitCost), i.markupPct]),
                [1, 3, 4],
              ),
          )
          .join("")
      : `<p class="none">No change orders.</p>`,
  );
  section(
    "invoices",
    "Invoices and payments",
    table(
      ["Invoice", "Date", "Status", "Total", "Paid", "Balance"],
      invoices.map((i) => {
        const t = invoiceTotals(i);
        return [`#${i.number} ${i.title}`, day(i.issueDate), i.status.toLowerCase(), money(t.total), money(t.paid), money(t.balance)];
      }),
      [3, 4, 5],
    ) +
      table(
        ["Payment date", "Invoice", "Method", "Reference", "Amount"],
        invoices.flatMap((i) => i.payments.map((pm) => [day(pm.date), `#${i.number}`, pm.method, pm.reference ?? "", money(pm.amount)])),
        [4],
      ),
  );
  section(
    "costs",
    "Costs",
    table(
      ["Date", "Vendor", "Description", "Cost code", "Status", "Amount"],
      expenses.map((e) => [day(e.date), e.vendor, e.description ?? "", e.costCode ? `${e.costCode.code ?? ""} ${e.costCode.name}`.trim() : "", e.status.toLowerCase(), money(e.amount)]),
      [5],
    ),
  );
  section(
    "schedule",
    "Schedule",
    table(
      ["Phase", "Task", "Start", "Finish", "% complete", "Assigned to"],
      tasks.map((t) => [t.phase, t.name, day(t.startDate), day(t.endDate), t.percentComplete, t.assignee?.name ?? t.vendor?.name ?? ""]),
      [4],
    ),
  );
  section(
    "daily-logs",
    "Daily logs",
    table(
      ["Date", "By", "Weather", "Work completed", "Issues", "Notes"],
      logs.map((l) => [day(l.date), l.author?.name ?? "", [l.weather, l.weatherNotes].filter(Boolean).join(", "), l.workCompleted ?? "", l.issues ?? "", l.notes ?? ""]),
    ),
  );
  section(
    "todos",
    "To-dos",
    table(
      ["To-do", "Due", "Assigned to", "Status"],
      todos.map((t) => [t.title, day(t.dueDate), t.assignee?.name ?? "", t.status.toLowerCase()]),
    ),
  );
  section(
    "messages",
    "Messages",
    threads.length
      ? threads.map((t) => `<h4>${esc(t.subject)}${t.clientVisible ? "" : " (team only)"}</h4>${table(["Date", "By", "Message"], t.messages.map((m) => [fmtDateTime(m.createdAt), m.author?.name ?? "", m.body]))}`).join("")
      : `<p class="none">No messages.</p>`,
  );
  section(
    "files",
    "Files",
    table(
      ["File", "Folder", "Uploaded by", "Date", "In this download"],
      fileRows.map(({ f, as }) => [f.name, f.folder, f.uploadedBy?.name ?? "", day(f.createdAt), as]),
    ),
  );
  const toc = [
    ["job", "Job"],
    ["client", "Client"],
    ["estimate", "Estimates"],
    ["selections", "Selections"],
    ["change-orders", "Change orders"],
    ["invoices", "Invoices and payments"],
    ["costs", "Costs"],
    ["schedule", "Schedule"],
    ["daily-logs", "Daily logs"],
    ["todos", "To-dos"],
    ["messages", "Messages"],
    ["files", "Files"],
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font:14px/1.45 Arial,sans-serif;color:#1e293b;max-width:1000px;margin:24px auto;padding:0 16px}
h1{font-size:22px;margin:0}h2{font-size:18px;border-bottom:2px solid #cbd5e1;padding-bottom:4px;margin-top:32px}h3{font-size:16px}h4{font-size:14px;margin:18px 0 4px}
table{border-collapse:collapse;width:100%;margin:6px 0 12px}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f5f9}.r{text-align:right}
.none,.meta{color:#64748b}nav a{margin-right:12px}
</style></head><body><h1>${esc(title)}</h1><p class="meta">${esc(company?.name ?? "")} · Downloaded from The Builder Station ${esc(fmtDateTime(at))}</p>
<nav>${toc.map(([id, n]) => `<a href="#${id}">${n}</a>`).join("")}</nav>${s.join("\n")}</body></html>`;

  const zip = archiver("zip", { zlib: { level: 6 } });
  const base = safe(`${p.name} - job data`);
  zip.append(html, { name: `Job data - ${safe(p.name)}.html` });
  const sheet = (name: string, rows: Record<string, unknown>[]) => rows.length && zip.append(toCsv(rows), { name: `Spreadsheets/${name}.csv` });
  sheet(
    "Estimate lines",
    estimates.flatMap((e) =>
      e.items.map((i) => ({
        estimate: `${e.name} v${e.version}`,
        status: e.status,
        category: e.specs.find((x) => x.id === i.specId)?.name ?? i.group,
        item: i.description,
        costCode: i.costCode ? `${i.costCode.code ?? ""} ${i.costCode.name}`.trim() : "",
        quantity: i.quantity,
        unit: i.unit,
        unitCost: i.unitCost,
        cost: lineCost(i),
        markupPct: i.markupPct,
        price: linePrice(i),
        costType: i.costType,
        allowance: i.isAllowance,
        optional: i.isOptional,
        notes: i.notes,
      })),
    ),
  );
  sheet(
    "Selections",
    selections.map((x) => ({ category: x.category, selection: x.title, status: x.status, allowance: x.allowance, choice: x.options.find((o) => o.id === x.chosenOptionId)?.name ?? "", choicePrice: x.options.find((o) => o.id === x.chosenOptionId)?.price ?? "", requestedBy: x.dueDate })),
  );
  sheet(
    "Change orders",
    cos.flatMap((c) => c.items.map((i) => ({ number: c.number, title: c.title, status: c.status, approved: c.clientApprovedAt, line: i.description, choice: i.choiceName, quantity: i.quantity, unit: i.unit, unitCost: i.unitCost, markupPct: i.markupPct, total: coTotal(c) }))),
  );
  sheet(
    "Invoices",
    invoices.map((i) => ({ number: i.number, title: i.title, date: i.issueDate, due: i.dueDate, status: i.status, ...invoiceTotals(i) })),
  );
  sheet(
    "Payments",
    invoices.flatMap((i) => i.payments.map((pm) => ({ invoice: i.number, date: pm.date, method: pm.method, reference: pm.reference, amount: pm.amount }))),
  );
  sheet(
    "Costs",
    expenses.map((e) => ({ date: e.date, vendor: e.vendor, description: e.description, costCode: e.costCode ? `${e.costCode.code ?? ""} ${e.costCode.name}`.trim() : "", category: e.category, status: e.status, amount: e.amount })),
  );
  sheet(
    "Schedule",
    tasks.map((t) => ({ phase: t.phase, task: t.name, start: t.startDate, finish: t.endDate, percentComplete: t.percentComplete, milestone: t.isMilestone, assignedTo: t.assignee?.name ?? t.vendor?.name ?? "" })),
  );
  sheet(
    "Daily logs",
    logs.map((l) => ({ date: l.date, by: l.author?.name, weather: l.weather, crew: l.crewCount, workCompleted: l.workCompleted, issues: l.issues, notes: l.notes })),
  );
  sheet(
    "Messages",
    threads.flatMap((t) => t.messages.map((m) => ({ conversation: t.subject, date: m.createdAt, by: m.author?.name ?? "", message: m.body }))),
  );

  const missing: string[] = [];
  (async () => {
    for (const { f, as } of fileRows) {
      try {
        const { body } = await readUploadStream(f.storagePath);
        const done = new Promise((resolve) => zip.once("entry", resolve));
        zip.append(Readable.fromWeb(body as import("stream/web").ReadableStream<Uint8Array>), { name: as });
        await done;
      } catch {
        missing.push(as);
      }
    }
    if (missing.length) zip.append(`These files were listed but could not be found:\r\n${missing.join("\r\n")}`, { name: "Files/MISSING.txt" });
    await zip.finalize();
  })().catch((err) => zip.destroy(err));

  return { zip, filename: `${base} - ${at.toISOString().slice(0, 10)}.zip` };
}
