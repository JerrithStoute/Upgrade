/**
 * CoConstruct's "Download Project Data" ZIP: its "Project Data - <job>.html" page, read into plain data.
 * Plain functions (no database) — tested in project-data.test.ts.
 *
 * The page is an archive of the job: Clients, Published Schedule, Specs & Selections (each with its
 * choice, lock, allowance, spec text and change log — the log says which change order it went on),
 * Payment Summary, Change Orders (status, dates, lines, approvals), Messages, Photos and Project Files.
 * The budget is not in it, and neither are the estimate's lines (those are the ZIP's Excel file).
 */

export type CcPerson = { name: string; email: string | null; phone: string | null };
export type CcTask = {
  id: number;
  name: string;
  /** The phase it's under (its parent row), or its own name for a top-level task with nothing under it. */
  phase: string;
  /** A phase row (it has tasks under it). */
  isPhase: boolean;
  start: string; // yyyy-mm-dd
  end: string;
  days: number;
  percent: number;
  assignee: string | null;
  /** "9", "9FS+1d", "30FS-3d", "3,7" → the tasks it waits on, with a lag in days. */
  waitsOn: { id: number; lag: number }[];
};
export type CcSelectionInfo = {
  division: string;
  name: string;
  /** "Option #1", "Declined", "" (none yet); null for a specification (no choice to make). */
  choice: string | null;
  locked: boolean | null;
  allowance: number | null;
  price: number | null;
  spec: string | null;
  clientInfo: string | null;
  /** The change order it's on (CoConstruct's "Approval Document"); null when none. */
  changeOrder: string | null;
  comments: { when: string; by: string; body: string; shared: string }[];
};
export type CcChangeOrderInfo = {
  title: string;
  /** "Approved - Paid", "Approved - Not billed", "Declined", "Voided", "Pending"… */
  status: string;
  approved: boolean;
  documentDate: string | null; // yyyy-mm-dd
  /** The day the client approved it (their last approval), else the document date. */
  approvedOn: string | null;
  text: string | null;
  lines: { category: string; selection: string; choice: string; price: number; allowance: number; difference: number }[];
  total: number;
};
export type CcMessage = { when: string; by: string; body: string; shared: string };
export type CcFileInfo = { description: string; filename: string; by: string; when: string };
export type CcProjectData = {
  job: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  clients: CcPerson[];
  scheduleStart: string | null;
  tasks: CcTask[];
  selections: CcSelectionInfo[];
  changeOrders: CcChangeOrderInfo[];
  payments: { date: string; amount: number }[];
  basePrice: number | null;
  messages: CcMessage[];
  photos: CcFileInfo[];
  files: CcFileInfo[];
};

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–" };
const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, e) => ENT[e.toLowerCase()] ?? m);
/** An HTML piece as plain text: <br> as new lines, tags out, spaces tidied. */
export function text(html: string) {
  return decode(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|li|div|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const money = (s: string | undefined | null) => {
  const t = (s ?? "").replace(/[$,\s]/g, "");
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-");
  const n = Number(t.replace(/[()-]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};
/** "8/13/2026", "8/13/26 4:30 PM", "2/2/2027 Tue" → "2026-08-13". */
export function isoDay(s: string | null | undefined) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s ?? "");
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
/** "8/13/26 4:30 PM" → a Date (local time). */
export function when(s: string) {
  const day = isoDay(s);
  if (!day) return null;
  const t = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(s);
  let h = t ? Number(t[1]) % 12 : 12;
  if (t && /pm/i.test(t[3])) h += 12;
  return new Date(`${day}T${String(h).padStart(2, "0")}:${t ? t[2] : "00"}:00`);
}

/** A section's HTML: from its anchor to the next section's. */
function section(html: string, anchor: string) {
  const start = html.search(new RegExp(`<a name=['"]?${anchor}['"]?>`, "i"));
  if (start < 0) return "";
  const rest = html.slice(start + 10);
  const next = rest.search(/<span class=['"]?SectionHeading['"]?>/i);
  return next < 0 ? rest : rest.slice(0, next);
}
/** The rows of the tables in a piece of HTML, each as its cells' HTML. Header rows (<th>) are left out. */
function rows(html: string) {
  return html
    .split(/<\/tr>/i)
    .filter((r) => !/<th[\s>]/i.test(r))
    .map(cellsOf)
    .filter((c) => c.length);
}
const cellsOf = (row: string) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);

function people(html: string): CcPerson[] {
  return rows(section(html, "Clients"))
    .map((c) => {
      const phone = text(c[2] ?? "").replace(/^\w+:\s*/, "");
      return { name: text(c[0] ?? ""), email: text(c[1] ?? "") || null, phone: phone || null };
    })
    .filter((p) => p.name);
}

function schedule(html: string) {
  const sec = section(html, "Schedule");
  const startM = /Project Start\s*([^<]+)/i.exec(sec);
  const raw = sec
    .split(/<\/tr>/i)
    .map((r) => ({ r, c: cellsOf(r) }))
    .filter((x) => x.c.length >= 8 && /^\s*(?:<strong>)?(?:&nbsp;|\s)*\d+/i.test(x.c[0]));
  const list = raw.map(({ c }) => {
    const idCell = c[0].replace(/<\/?strong>/gi, "");
    const depth = (idCell.match(/&nbsp;/gi) ?? []).length;
    const id = Number(text(idCell));
    const waitsOn = text(c[2])
      .split(/[,;]/)
      .map((p) => /^(\d+)\s*(?:FS)?\s*([+-]\s*\d+)?\s*d?$/i.exec(p.trim()))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ id: Number(m[1]), lag: m[2] ? Number(m[2].replace(/\s/g, "")) : 0 }));
    return {
      id,
      depth,
      name: text(c[1]),
      start: isoDay(text(c[3])) ?? "",
      days: Number(/(\d+)/.exec(text(c[4]))?.[1] ?? 0),
      end: isoDay(text(c[5])) ?? "",
      assignee: text(c[6]) || null,
      percent: Number(/(\d+)/.exec(text(c[7]))?.[1] ?? 0),
      waitsOn,
    };
  });
  const tasks: CcTask[] = [];
  let phase = "";
  for (const [i, t] of list.entries()) {
    const next = list[i + 1];
    const isPhase = t.depth === 0 && !!next && next.depth > t.depth;
    if (t.depth === 0) phase = t.name;
    tasks.push({ id: t.id, name: t.name, phase: t.depth === 0 ? t.name : phase, isPhase, start: t.start, end: t.end, days: t.days, percent: t.percent, assignee: t.assignee, waitsOn: t.waitsOn });
  }
  return { start: startM ? isoDay(startM[1]) : null, tasks: tasks.filter((t) => t.start && t.end) };
}

/** The text after a bold label ("Choice:", "Allowance:"), up to the next tag; undefined when the label isn't there. */
function label(block: string, name: string) {
  const m = new RegExp(`<span class=["']?label["']?>\\s*${name}:?\\s*</span>([^<]*)`, "i").exec(block);
  return m ? decode(m[1]).trim() : undefined;
}
/** A long label's text ("Specification:" … up to the next label). */
function longLabel(block: string, name: string) {
  const m = new RegExp(`<span class=["']?label["']?>\\s*${name}:?\\s*</span>([\\s\\S]*?)(?=<span class=["']?(?:label|SubSectionHeading)["']?>|$)`, "i").exec(block);
  if (!m) return null;
  return text(m[1]) || null;
}
const SYSTEM_COMMENT = /see change log for details\.?$/i;

function selections(html: string): CcSelectionInfo[] {
  const sec = section(html, "Selections");
  const parts = sec.split(/<span class=['"]?ItemHeading['"]?>/i).slice(1);
  return parts.map((p) => {
    const title = text(p.slice(0, p.indexOf("<")));
    const dash = title.indexOf(" - ");
    const choice = label(p, "Choice");
    const locked = label(p, "Locked");
    // The change log: the last "Approval Document" change says which change order it's on.
    const log = /Change Log:[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i.exec(p)?.[1] ?? "";
    let changeOrder: string | null = null;
    for (const c of log.split(/<\/tr>/i).map(cellsOf))
      if (c.length >= 5 && /approval document/i.test(text(c[2]))) {
        const to = text(c[4]);
        changeOrder = to && !/^unassigned$/i.test(to) ? to : null;
      }
    const commentsHtml = /Comments:[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i.exec(p)?.[1] ?? "";
    const comments = commentsHtml
      .split(/<\/tr>/i)
      .map(cellsOf)
      .filter((c) => c.length >= 3)
      .map((c) => ({ when: text(c[0]), by: text(c[1]), body: text(c[2]), shared: text(c[3] ?? "") }))
      .filter((c) => c.body && !SYSTEM_COMMENT.test(c.body));
    return {
      division: dash > 0 ? title.slice(0, dash).trim() : "",
      name: dash > 0 ? title.slice(dash + 3).trim() : title,
      choice: choice === undefined ? null : choice,
      locked: locked === undefined ? null : /^yes/i.test(locked),
      allowance: money(label(p, "Allowance")),
      price: money(label(p, "Price")),
      spec: longLabel(p, "Specification"),
      clientInfo: longLabel(p, "Client Information"),
      changeOrder,
      comments,
    };
  });
}

function changeOrders(html: string): CcChangeOrderInfo[] {
  const sec = section(html, "ApprovalDocuments");
  return sec
    .split(/<span class=['"]?SubSectionHeading['"]?>/i)
    .slice(1)
    .map((b) => {
      const title = text(b.slice(0, b.indexOf("<")));
      const status = text(/Status:<\/strong>\s*([^<]*)/i.exec(b)?.[1] ?? "");
      const documentDate = isoDay(/Document Date:<\/strong>\s*([^<]*)/i.exec(b)?.[1]);
      const lines = [...b.matchAll(/<TR CLASS=["']?TableText["']?>([\s\S]*?)<\/TR>/gi)]
        .map((m) => cellsOf(m[1].replace(/<\/TD>\s*<\/TD>/gi, "</TD>")))
        .filter((c) => c.length >= 6)
        .map((c) => ({ category: text(c[0]), selection: text(c[1]), choice: text(c[2]), price: money(text(c[3])) ?? 0, allowance: money(text(c[4])) ?? 0, difference: money(text(c[5])) ?? 0 }));
      const approvals = /Approvals<\/span>[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i.exec(b)?.[1] ?? "";
      let approvedOn: string | null = null;
      for (const c of approvals.split(/<\/tr>/i).map(cellsOf))
        if (c.length >= 3 && /purchaser/i.test(text(c[2])) && /approved/i.test(text(c[0]))) {
          const d = isoDay(text(c[0]));
          if (d && (!approvedOn || d > approvedOn)) approvedOn = d;
        }
      // Its wording: the paragraph above the lines (CoConstruct repeats it under the totals).
      const para = /<\/table><p>([\s\S]*?)<\/p>/i.exec(b)?.[1];
      return {
        title,
        status,
        approved: /^approved/i.test(status),
        documentDate,
        approvedOn: approvedOn ?? (/^approved/i.test(status) ? documentDate : null),
        text: para ? text(para) || null : null,
        lines,
        total: Math.round(lines.reduce((n, l) => n + l.difference, 0) * 100) / 100,
      };
    });
}

function payments(html: string) {
  return rows(section(html, "PaymentSummary"))
    .map((c) => ({ date: isoDay(text(c[0] ?? "")), amount: money(text(c[1] ?? "")) }))
    .filter((p): p is { date: string; amount: number } => !!p.date && p.amount !== null);
}

function fileList(html: string, anchor: string): CcFileInfo[] {
  return rows(section(html, anchor))
    .filter((c) => c.length >= 4)
    .map((c) => ({ description: text(c[0]), filename: text(c[1]), by: text(c[2]), when: text(c[3]) }))
    .filter((f) => f.filename);
}

export function parseProjectData(html: string): CcProjectData {
  if (!/Archive for/i.test(html) || !/name=['"]?Selections/i.test(html)) throw new Error("This is not a CoConstruct Project Data file.");
  const job = text(/class=['"]?MainHeading['"]?>([^<]*)/i.exec(html)?.[1] ?? "").replace(/^Archive for\s*/i, "");
  // The address: the lines between the heading and the table of contents.
  const head = html.slice(html.search(/Generated on/i), html.search(/Table of Contents/i));
  const lines = text(head.replace(/^[^<]*<\/span>/, "")).split("\n").map((l) => l.trim()).filter((l) => l && !/^generated on/i.test(l));
  const csz = lines.length ? /^(.*?),\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/.exec(lines[lines.length - 1]) : null;
  const sched = schedule(html);
  const base = /Base Price<\/TD>\s*<TD[^>]*>([^<]*)/i.exec(section(html, "Expenses"))?.[1];
  return {
    job,
    address: (csz ? lines.slice(0, -1) : lines).join(", ") || null,
    city: csz?.[1] ?? null,
    state: csz?.[2] ?? null,
    zip: csz?.[3] ?? null,
    clients: people(html),
    scheduleStart: sched.start,
    tasks: sched.tasks,
    selections: selections(html),
    changeOrders: changeOrders(html),
    payments: payments(html),
    basePrice: money(base),
    messages: rows(section(html, "Messages"))
      .filter((c) => c.length >= 3)
      .map((c) => ({ when: text(c[0]), by: text(c[1]), body: text(c[2]), shared: text(c[3] ?? "") }))
      .filter((m) => m.body),
    photos: fileList(html, "Photos"),
    files: fileList(html, "Files"),
  };
}
