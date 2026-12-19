import "server-only";
import { db } from "../db";
import { runAsCompany } from "../tenant";
import { newJobScheduleOn, nextProjectNumber } from "../projects";
import { newChangeOrder } from "../billing-flow";
import { startingTable } from "../markup";
import { allowanceAmount } from "../proposal-options";
import { deleteUpload, saveUpload } from "../uploads";
import { createHash } from "crypto";
import { choiceOf, cents, estimateLines, plainName, type CcCategory, type CcEstimate, type CcItem, type CcPlan } from "./estimate";
import { when, type CcChangeOrderInfo, type CcProjectData, type CcSelectionInfo } from "./project-data";
import { ccHousehold, changeOrderNamed } from "./zip-plan";
import type { CcZipFile } from "./zip";

/**
 * The Station's "Bring in a CoConstruct job": a job running in CoConstruct, made in one
 * builder's account the way it stands today — so they can carry on here.
 *
 * Made: the client (by name), the job (Contracted), the estimate (approved, at the price quoted —
 * its lines are the budget), its selections (open, chosen, or final), an approved change order for
 * each of CoConstruct's change orders, the final choices' over/under on a "Selections" change order
 * (approved, or a draft to approve yourself), the other choices' over/under on a draft "Selections"
 * change order, and the PDFs in the job's Files (team only). Cost codes are the builder's, matched
 * by code; a code they don't have is added.
 *
 * With CoConstruct's whole ZIP (CcZipExtra) also: the clients' emails and phones, each category's spec text
 * and client notes, the selections' comments, the change orders' wording, the messages (one team-only
 * conversation), the files and photos (team only, exact copies skipped), and the schedule (when asked).
 *
 * Never: invoices, payments or bills — those already sit in QuickBooks (CoConstruct sent them) and
 * come from there. Nothing is emailed to anyone.
 */

export type CcJob = {
  name: string;
  clientFirst: string;
  clientLast: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  /** The usual profit % (the estimate's default). */
  markupPct: number;
  /** The final choices' change order: approved (counts in the contract now) or a draft. */
  finalApproved: boolean;
  email?: string | null;
  phone?: string | null;
  clientNotes?: string | null;
};

/** What CoConstruct's whole ZIP adds. */
export type CcZipExtra = {
  pd: CcProjectData;
  /** Each estimate category's Specs & Selections item, by row. */
  match: Map<number, CcSelectionInfo>;
  files: CcZipFile[];
  /** Bring in CoConstruct's schedule; and whether the job's schedule is on. */
  schedule: boolean;
  scheduleOn: boolean;
};

const IMAGE = /\.(jpe?g|png|gif|webp|heic|heif)$/i;

const REASON = "Imported from CoConstruct";
const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date());

export async function importCoConstructJob(companyId: string, est: CcEstimate, plan: CcPlan, job: CcJob, files: File[], extra?: CcZipExtra) {
  return runAsCompany(companyId, async () => {
    const byRow = new Map(plan.categories.map((p) => [p.row, p]));
    const cats = est.categories.map((c) => ({ c, p: byRow.get(c.row) })).filter((x): x is { c: CcCategory; p: NonNullable<typeof x.p> } => !!x.p && x.p.role !== "SKIP");

    // Cost codes by code; any missing are added (under the division CoConstruct had them in).
    const codes = new Map<string, string>();
    // Each code's type: its lines take it (a code added here takes the type CoConstruct had).
    const typeOfCode = new Map<string, string>();
    for (const cc of await db.costCode.findMany({
      select: { id: true, code: true, costType: true },
    }))
      if (cc.code) {
        codes.set(cc.code.trim(), cc.id);
        typeOfCode.set(cc.code.trim(), cc.costType);
      }
    const codeOf = async (i: CcItem, division: string) => {
      if (!i.code) return null;
      const have = codes.get(i.code);
      if (have) return have;
      const made = await db.costCode.create({
        data: {
          code: i.code,
          name: i.codeName || i.code,
          division: plainName(division) || "Other",
          costType: i.costType,
        },
      });
      codes.set(i.code, made.id);
      typeOfCode.set(i.code, i.costType);
      return made.id;
    };

    // Two or more clients in CoConstruct (husband and wife…): a household — the first named is the main contact,
    // the others its people, each with their own email and signature line; the name is the one on the screen.
    const household = ccHousehold(extra?.pd.clients ?? [], job.clientFirst);
    const main = household[0];
    const client = await db.client.create({
      data: {
        firstName: main ? main.firstName : job.clientFirst.trim() || "Client",
        lastName: main ? main.lastName || job.clientLast.trim() : job.clientLast.trim(),
        name: main ? `${job.clientFirst} ${job.clientLast}`.replace(/\s+/g, " ").trim() || null : null,
        email: (main ? main.email : null) ?? (job.email?.trim() || null),
        phone: (main ? main.phone : null) ?? (job.phone?.trim() || null),
        notes: job.clientNotes?.trim() || null,
        address: job.address || null,
        city: job.city || null,
        state: job.state || null,
        zip: job.zip || null,
        source: "CoConstruct",
      },
    });
    for (const [i, p] of household.slice(1).entries())
      await db.clientPerson.create({
        data: {
          clientId: client.id,
          firstName: p.firstName,
          lastName: p.lastName || client.lastName,
          email: p.email,
          phone: p.phone,
          sort: i + 1,
        },
      });
    const project = await db.project.create({
      data: {
        number: await nextProjectNumber(),
        scheduleOn: extra ? extra.scheduleOn : await newJobScheduleOn(),
        name: job.name.trim(),
        status: "CONTRACTED",
        type: "NEW_HOME",
        clientId: client.id,
        address: job.address || null,
        city: job.city || null,
        state: job.state || null,
        zip: job.zip || null,
        contractAmount: plan.basePrice ?? 0,
      },
    });
    const saved: string[] = [];
    try {
      const now = new Date();
      const estimate = await db.estimate.create({
        data: {
          projectId: project.id,
          name: "Estimate",
          version: 1,
          status: "APPROVED",
          defaultMarkup: job.markupPct,
          markupTable: JSON.stringify(startingTable(job.markupPct)),
          basePrice: plan.basePrice,
          sentAt: now,
          approvedAt: now,
          notes: null,
        },
      });

      // The estimate: Division → Category → Items, and a selection for each category that is one.
      const finals: {
        sel: string;
        title: string;
        category: string;
        choice: string;
        price: number;
        allowance: number;
        code: string | null;
      }[] = [];
      const chosen: typeof finals = [];
      let sort = 0;
      for (const { c, p } of cats.filter((x) => x.p.role === "ESTIMATE")) {
        const division = plainName(c.division);
        const isAllowance = c.isAllowance && p.selection;
        const info = extra?.match.get(c.row);
        const spec = await db.estimateSpec.create({
          data: {
            estimateId: estimate.id,
            name: c.name,
            category: division,
            kind: p.selection ? "SELECTION" : "SPECIFICATION",
            isAllowance,
            specText: info?.spec ?? null,
            clientNotes: info?.clientInfo && info.clientInfo !== info.spec ? info.clientInfo : null,
            sortOrder: sort++,
          },
        });
        const lines = estimateLines(c, p);
        const rows = [];
        for (const [k, i] of lines.entries())
          rows.push({
            estimateId: estimate.id,
            specId: spec.id,
            group: division,
            description: i.description || "Item",
            quantity: i.quantity,
            unit: i.unit,
            unitCost: i.unitCost,
            markupPct: i.markupPct,
            costType: (i.code && typeOfCode.get(i.code.trim())) || i.costType,
            costCodeId: await codeOf(i, c.division),
            isAllowance,
            notes: i.notes,
            sortOrder: k,
          });
        if (rows.length) await db.estimateItem.createMany({ data: rows });
        if (!p.selection) continue;

        // Its allowance figured the way the selections page does (with or without profit, per the company).
        const company = await db.company.findFirst({
          select: { allowanceProfit: true },
        });
        const allowance = isAllowance
          ? allowanceAmount(
              rows.map((r) => ({ ...r, isOptional: false })),
              company?.allowanceProfit ?? false,
            )
          : 0;
        const ch = choiceOf(c, p);
        const sel = await db.selection.create({
          data: {
            projectId: project.id,
            title: c.name,
            category: division,
            allowance,
            status: !ch ? "PENDING" : p.status === "FINAL" ? "APPROVED" : "CHOSEN",
            chosenAt: ch ? now : null,
            approvedAt: ch && p.status === "FINAL" ? now : null,
            description: info?.spec ?? null,
            notes: REASON,
          },
        });
        // Its comments in CoConstruct (not CoConstruct's own "see change log" notes). Shared with nobody: team only.
        if (info?.comments.length)
          await db.selectionComment.createMany({
            data: info.comments.map((m) => ({
              selectionId: sel.id,
              authorName: m.by || "CoConstruct",
              body: m.body,
              internal: !m.shared,
              createdAt: when(m.when) ?? now,
            })),
          });
        await db.estimateSpec.update({
          where: { id: spec.id },
          data: { selectionId: sel.id },
        });
        if (ch) {
          const first = ch.name.split("\n")[0];
          const opt = await db.selectionOption.create({
            data: {
              selectionId: sel.id,
              name: first.length > 120 ? `${first.slice(0, 117)}…` : first,
              description: ch.name,
              price: ch.price,
              cost: ch.price,
            },
          });
          await db.selection.update({
            where: { id: sel.id },
            data: { chosenOptionId: opt.id },
          });
          const diff = cents(ch.price - allowance);
          if (diff)
            (p.status === "FINAL" ? finals : chosen).push({
              sel: sel.id,
              title: c.name,
              category: division,
              choice: opt.name,
              price: ch.price,
              allowance,
              code: rows[0]?.costCodeId ?? null,
            });
        }
      }

      // CoConstruct's change orders, approved, each with its lines (their profit in the lines).
      const approve = (id: string, when: Date) =>
        db.changeOrder.update({
          where: { id },
          data: {
            status: "APPROVED",
            sentAt: when,
            clientApproval: true,
            clientApprovedAt: when,
            decidedAt: when,
            decidedBy: `${job.clientFirst} ${job.clientLast}`.trim(),
          },
        });
      const plain = { profitMode: "NONE", profitValue: 0, taxPct: 0 };
      // A category's lines on a change order (their profit in the lines).
      const categoryLines = async (coId: string, c: CcCategory, skip: number[]) => {
        for (const [k, i] of c.items.filter((x) => !skip.includes(x.row)).entries())
          await db.changeOrderItem.create({
            data: {
              changeOrderId: coId,
              kind: "LINE",
              description: i.description || "Item",
              quantity: i.quantity,
              unit: i.unit,
              unitCost: i.unitCost,
              markupPct: i.markupPct,
              clientPrice: i.price,
              costCodeId: await codeOf(i, c.division),
              sortOrder: k,
              taxed: false,
            },
          });
      };
      // CoConstruct's own lines on a change order (one price each) — when no estimate category has them.
      const ccLines = async (coId: string, cc: CcChangeOrderInfo) => {
        for (const [k, l] of cc.lines.entries())
          await db.changeOrderItem.create({
            data: {
              changeOrderId: coId,
              kind: "LINE",
              description: [l.selection, l.choice].filter(Boolean).join(": ") || l.category || "Item",
              quantity: 1,
              unit: "ls",
              unitCost: l.difference,
              markupPct: 0,
              clientPrice: l.difference,
              sortOrder: k,
              taxed: false,
            },
          });
      };
      const made: { date: string; make: () => Promise<void> }[] = [];
      for (const { c, p } of cats.filter((x) => x.p.role === "CO"))
        made.push({
          date: p.coDate,
          make: async () => {
            const cc = extra ? changeOrderNamed(extra.pd, extra.match.get(c.row)?.changeOrder ?? null) : null;
            const co = await newChangeOrder(project.id, {
              title: p.coTitle.trim() || plainName(c.name),
              reason: REASON,
              description: cc?.text || c.choice,
            });
            await db.changeOrder.update({ where: { id: co.id }, data: plain });
            if (!c.items.length && cc) await ccLines(co.id, cc);
            else await categoryLines(co.id, c, p.skip);
            await approve(co.id, day(p.coDate));
          },
        });
      // Declined and voided ones come over too, for the record — they never count in the contract or budget.
      // Their lines from the estimate category that was on them, else from CoConstruct's change order itself.
      for (const cc of extra?.pd.changeOrders ?? []) {
        const status = cc.approved ? null : /declin/i.test(cc.status) ? "DECLINED" : /void/i.test(cc.status) ? "VOID" : null;
        if (!status || !extra) continue;
        const cat = est.categories.find((c) => changeOrderNamed(extra.pd, extra.match.get(c.row)?.changeOrder ?? null) === cc);
        const date = cc.documentDate ?? cc.approvedOn ?? "";
        made.push({
          date,
          make: async () => {
            const co = await newChangeOrder(project.id, {
              title: cc.title.trim() || "Change order",
              reason: `${REASON} — ${cc.status}`,
              description: cc.text,
            });
            await db.changeOrder.update({ where: { id: co.id }, data: plain });
            if (cat?.items.length) await categoryLines(co.id, cat, []);
            else await ccLines(co.id, cc);
            const when = day(date);
            await db.changeOrder.update({
              where: { id: co.id },
              data: {
                status,
                sentAt: when,
                decidedAt: when,
                decidedBy: status === "DECLINED" ? `${job.clientFirst} ${job.clientLast}`.trim() : null,
              },
            });
          },
        });
      }
      // Numbered in CoConstruct's order (by date), undated ones last.
      made.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
      for (const m of made) await m.make();

      // The choices' over/under: final ones on one change order, the rest on the draft the app keeps in step.
      const selectionsCo = async (list: typeof finals, approved: boolean, auto: boolean) => {
        if (!list.length) return;
        const co = await newChangeOrder(project.id, {
          title: "Selections",
          reason: approved ? `${REASON} — final choices` : "Client selections",
          autoSelections: auto,
        });
        await db.changeOrder.update({ where: { id: co.id }, data: plain });
        for (const [k, s] of list.entries())
          await db.changeOrderItem.create({
            data: {
              changeOrderId: co.id,
              kind: "SELECTION",
              selectionId: s.sel,
              category: s.category,
              description: s.title,
              choiceName: s.choice,
              clientPrice: s.price,
              allowance: s.allowance,
              quantity: 1,
              unit: "ls",
              unitCost: cents(s.price - s.allowance),
              markupPct: 0,
              costCodeId: s.code,
              taxed: false,
              sortOrder: k,
            },
          });
        if (approved) await approve(co.id, now);
      };
      await selectionsCo(finals, job.finalApproved, !job.finalApproved && !chosen.length);
      await selectionsCo(chosen, false, true);

      // The PDFs: in the job's Files, for the team.
      for (const f of files) {
        const meta = await saveUpload(f, project.id);
        saved.push(meta.storagePath);
        await db.fileAsset.create({
          data: {
            projectId: project.id,
            ...meta,
            folder: "Documents",
            clientVisible: false,
          },
        });
      }
      if (extra) await bringInZipExtras(project.id, extra, saved, now);
    } catch (err) {
      // A bring-in that fails part-way leaves no half job behind.
      await db.project.delete({ where: { id: project.id } }).catch(() => {});
      await db.client.delete({ where: { id: client.id } }).catch(() => {});
      for (const key of saved) await deleteUpload(key).catch(() => {});
      throw err;
    }
    return { id: project.id, number: project.number, name: project.name };
  });
}

/** The ZIP's messages, files and photos, and schedule, on the new job. */
async function bringInZipExtras(projectId: string, extra: CcZipExtra, saved: string[], now: Date) {
  const { pd } = extra;
  // The team, by name: a message or task by "Jessica Stoute" is hers here too.
  const team = await db.user.findMany({
    where: { role: { in: ["ADMIN", "STAFF"] } },
    select: { id: true, name: true },
  });
  const person = (name: string | null) => (name ? (team.find((u) => u.name.trim().toLowerCase() === name.trim().toLowerCase())?.id ?? null) : null);

  // The messages: one conversation, oldest first, for the team (open it to the client from Messages).
  if (pd.messages.length) {
    const list = pd.messages.map((m) => ({ ...m, at: when(m.when) ?? now })).sort((a, b) => a.at.getTime() - b.at.getTime());
    const thread = await db.messageThread.create({
      data: {
        projectId,
        subject: "Messages from CoConstruct",
        clientVisible: false,
        createdAt: list[0].at,
        lastMessageAt: list[list.length - 1].at,
      },
    });
    await db.message.createMany({
      data: list.map((m) => {
        const authorId = person(m.by);
        return {
          threadId: thread.id,
          authorId,
          body: authorId || !m.by ? m.body : `${m.by}: ${m.body}`,
          createdAt: m.at,
        };
      }),
    });
  }

  // The files: photos to Photos, the rest to Documents; an exact copy of one already brought in is skipped.
  const photos = new Set(pd.photos.map((f) => f.filename.toLowerCase()));
  const seen = new Set<string>();
  for (const f of extra.files) {
    const bytes = await f.read();
    const hash = createHash("sha1").update(bytes).digest("hex");
    if (seen.has(hash)) continue;
    seen.add(hash);
    const meta = await saveUpload(new File([new Uint8Array(bytes)], f.name), projectId);
    saved.push(meta.storagePath);
    const folder = photos.has(f.name.toLowerCase()) || IMAGE.test(f.name) ? "Photos" : "Documents";
    await db.fileAsset.create({
      data: { projectId, ...meta, folder, clientVisible: false },
    });
  }

  // The schedule: CoConstruct's tasks (its phase rows become phases), dates as they stand, and what each waits on.
  if (extra.schedule) {
    const day = (s: string) => new Date(`${s}T12:00:00`);
    const ids = new Map<number, string>();
    let sort = 0;
    for (const t of pd.tasks.filter((x) => !x.isPhase)) {
      const made = await db.scheduleTask.create({
        data: {
          projectId,
          name: t.name.slice(0, 200) || "Task",
          phase: t.phase || "General",
          startDate: day(t.start),
          endDate: day(t.end < t.start ? t.start : t.end),
          percentComplete: Math.max(0, Math.min(100, t.percent)),
          isMilestone: t.days === 0,
          assigneeId: person(t.assignee),
          sortOrder: sort++,
        },
      });
      ids.set(t.id, made.id);
    }
    const links: { taskId: string; predecessorId: string; lagDays: number }[] = [];
    for (const t of pd.tasks) {
      const taskId = ids.get(t.id);
      if (!taskId) continue;
      for (const w of t.waitsOn) {
        const predecessorId = ids.get(w.id);
        if (predecessorId && predecessorId !== taskId && !links.some((l) => l.taskId === taskId && l.predecessorId === predecessorId))
          links.push({ taskId, predecessorId, lagDays: Math.max(0, w.lag) });
      }
    }
    if (links.length) await db.taskLink.createMany({ data: links });
  }
}
