import "server-only";
import { db } from "./db";
import { appUrl, sendMail, simpleEmail, type MailSection } from "./mail";
import { poTotal } from "./purchasing";
import { teamRecipients } from "./notify-recipients";
import { fmtDate, money } from "./utils";
import { pushToEmails, type PushKind } from "./push";
import { ensureSignInSlug, withBuilder } from "./customer-brand";
import { currentCompanyId } from "./tenant";

/**
 * Emails the program sends as things happen in purchasing: a PO to its vendor, and word
 * back to the team when the vendor answers, bills it or sends paperwork — those only as the builder
 * chose (Settings → Email notifications, notify-rules.ts).
 *
 * One rule for all of them: an email that can't be sent never stops the work — the PO is
 * still marked sent, the bill still uploaded. The failure goes in the server log.
 * They're "from" the company by name (never "via The Builder Station": its clients and subs see only
 * the builder), and a reply goes to a real person. With `push`, the same
 * people's phones buzz too, if they've turned notifications on (push.ts).
 */

type Person = { id?: string; name: string; email: string };

async function companyInfo() {
  const c = await db.company.findFirst({ select: { name: true, email: true } });
  return { name: c?.name ?? "Your builder", email: c?.email?.trim() || undefined };
}
const company = async () => (await companyInfo()).name;

/** The company's own email: its name on top and in the From line. Returns who it reached. */
export async function sendCompanyMail(
  to: string[],
  mail: {
    subject: string;
    heading: string;
    lines: string[];
    sections?: MailSection[];
    button?: { label: string; url: string };
    after?: string[];
    replyTo?: string;
    push?: PushKind;
    /** To a client or sub: the button carries their builder, so a phone that's never signed in shows the builder's own sign-in page. */
    customer?: boolean;
    /** Someone sent it with a button: from their own mailbox, if connected (mailbox.ts). Their user id. */
    sendAs?: string;
  },
) {
  // A reply goes to whoever sent it — else the company's own address, never our no-reply one.
  const { name: brand, email: office } = await companyInfo();
  if (mail.customer && mail.button) mail = { ...mail, button: { ...mail.button, url: withBuilder(mail.button.url, await ensureSignInSlug(await currentCompanyId())) } };
  const reached: string[] = [];
  for (const address of [...new Set(to.map((t) => t.trim().toLowerCase()).filter(Boolean))]) {
    try {
      await sendMail({ ...simpleEmail({ ...mail, to: address, brand, fromName: brand, replyTo: mail.replyTo ?? office }), sendAs: mail.sendAs });
      reached.push(address);
    } catch (e) {
      console.error(`[email] "${mail.subject}" to ${address} failed:`, e instanceof Error ? e.message : e);
    }
  }
  if (mail.push) await pushToEmails(to, mail.push, { title: mail.subject, body: mail.lines[0] ?? "", url: mail.button?.url ?? "/" });
  return reached;
}

/** Where a vendor's email goes: the address on their page, and anyone of theirs with a portal sign-in. */
export async function vendorContacts(vendorId: string | null) {
  if (!vendorId) return { emails: [] as string[], portal: false };
  const [vendor, users] = await Promise.all([
    db.vendor.findUnique({ where: { id: vendorId }, select: { email: true } }),
    db.user.findMany({ where: { vendorId, role: "VENDOR", active: true }, select: { email: true } }),
  ]);
  const emails = [...new Set([vendor?.email ?? "", ...users.map((u) => u.email)].map((e) => e.trim().toLowerCase()).filter(Boolean))];
  return { emails, portal: users.length > 0 };
}

/** "Mark sent": the PO goes to the vendor. Returns the addresses it reached (none: no email on file). */
export async function emailPoToVendor(poId: string, sender: Person) {
  const po = await db.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: true, project: { select: { name: true } } } });
  if (!po) return [];
  const { emails, portal } = await vendorContacts(po.vendorId);
  if (!emails.length) return [];
  const brand = await company();
  return sendCompanyMail(emails, {
    subject: `Purchase order PO-${po.number} from ${brand}`,
    heading: `PO-${po.number}: ${po.title}`,
    lines: [
      `${sender.name} at ${brand} sent you a purchase order for ${po.project.name}.`,
      `Total: ${money(poTotal(po.lines))}${po.deliveryDate ? ` · Needed by ${fmtDate(po.deliveryDate)}` : ""}`,
    ],
    button: portal ? { label: "View and answer", url: appUrl(`/vendor/pos/${po.id}`) } : undefined,
    after: [
      portal
        ? "Sign in to accept or decline it, and to send your bill when the work is done."
        : `Reply to this email to accept it or to ask questions. Replies go to ${sender.name}.`,
    ],
    replyTo: sender.email,
    sendAs: sender.id,
    push: "POS",
    customer: true,
  });
}

/** The vendor accepted or declined in their portal: whoever sent the PO hears. */
export async function emailPoAnswered(poId: string, by: string) {
  const po = await db.purchaseOrder.findUnique({ where: { id: poId }, include: { project: { select: { id: true, name: true, managerId: true } } } });
  if (!po || (po.status !== "ACCEPTED" && po.status !== "DECLINED")) return [];
  const to = await teamRecipients("poAnswered", { sender: [po.sentById ?? po.createdById], manager: [po.project.managerId] });
  const word = po.status === "ACCEPTED" ? "accepted" : "declined";
  return sendCompanyMail(
    to,
    {
      subject: `${po.vendorName} ${word} PO-${po.number}`,
      heading: `PO-${po.number} ${word}`,
      lines: [`${by} at ${po.vendorName} ${word} "${po.title}" for ${po.project.name}.`, ...(po.responseNote ? [`Their note: "${po.responseNote}"`] : [])],
      button: { label: "Open the PO", url: appUrl(`/projects/${po.project.id}/purchasing/po/${po.id}`) },
      push: "VENDOR_ANSWERS",
    },
  );
}

/** The vendor uploaded a bill: whoever sent the PO and the job's manager hear. */
export async function emailBillUploaded(poId: string, amount: number) {
  const po = await db.purchaseOrder.findUnique({ where: { id: poId }, include: { project: { select: { id: true, name: true, managerId: true } } } });
  if (!po) return [];
  const to = await teamRecipients("billUploaded", { sender: [po.sentById ?? po.createdById], manager: [po.project.managerId] });
  return sendCompanyMail(
    to,
    {
      subject: `Bill from ${po.vendorName} for ${po.project.name}`,
      heading: `${po.vendorName} sent a bill`,
      lines: [`${money(amount)} on PO-${po.number} ("${po.title}") for ${po.project.name}.`, "It is awaiting approval."],
      button: { label: "Review the bill", url: appUrl(`/projects/${po.project.id}/purchasing/po/${po.id}`) },
      push: "VENDOR_ANSWERS",
    },
  );
}

/** The vendor uploaded paperwork in their portal (it counts once someone looks it over). */
export async function emailPaperworkUploaded(vendorId: string, what: string, expiresAt: Date | null) {
  const [vendor, to] = await Promise.all([db.vendor.findUnique({ where: { id: vendorId }, select: { name: true } }), teamRecipients("paperworkUploaded")]);
  if (!vendor) return [];
  return sendCompanyMail(
    to,
    {
      subject: `${vendor.name} sent their ${what}`,
      heading: "Paperwork to look over",
      lines: [`${vendor.name} uploaded their ${what}${expiresAt ? `, good until ${fmtDate(expiresAt)}` : ""}.`, "It counts once you have reviewed it."],
      button: { label: "Open their page", url: appUrl(`/vendors/${vendorId}`) },
      push: "VENDOR_ANSWERS",
    },
  );
}

/**
 * A vendor typed their prices online (the link in the bid's email): whoever emailed the bid and the job's
 * manager hear — the admins, if neither.
 */
export async function emailBidAnswered(bidId: string, o: { priced: number; items: number; total: number; message: string | null; file?: string | null }) {
  const bid = await db.bid.findUnique({ where: { id: bidId }, include: { project: { select: { id: true, number: true, name: true, managerId: true } } } });
  if (!bid) return [];
  const sentBy = await db.activity.findFirst({
    where: { projectId: bid.projectId, type: "bid.emailed", description: { startsWith: `Emailed bid #${bid.number} (` } },
    orderBy: { createdAt: "desc" },
    select: { userId: true },
  });
  const to = await teamRecipients("bidAnswered", { sender: [sentBy?.userId], manager: [bid.project.managerId] });
  return sendCompanyMail(
    to,
    {
      subject:
        bid.kind === "SUB" && o.priced
          ? `${bid.vendorName} sent their bid #${bid.number} for ${bid.project.name}: ${money(o.total)}`
          : o.priced
            ? `${bid.vendorName} priced bid #${bid.number} for ${bid.project.name}`
            : `${bid.vendorName} sent their quote for bid #${bid.number}`,
      heading: o.priced ? `${bid.vendorName} sent their ${bid.kind === "SUB" ? "bid" : "prices"}` : `${bid.vendorName} sent their quote`,
      lines: [
        bid.kind === "SUB" && o.priced
          ? `Bid #${bid.number} for Job #${bid.project.number} ${bid.project.name}: ${money(o.total)}${o.items > 1 ? ` for ${o.priced} of ${o.items} trades` : ""}${o.file ? ", with their quote attached" : ""}.`
          : o.priced
            ? `Bid #${bid.number} for Job #${bid.project.number} ${bid.project.name}: ${o.priced} of ${o.items} items priced${o.total ? `, ${money(o.total)} for what's priced` : ""}${o.file ? ", with their quote attached" : ""}.`
            : `Bid #${bid.number} for Job #${bid.project.number} ${bid.project.name}: they attached their quote (${o.file}) without entering prices. Enter the prices on the bid's Prices page, where their quote is shown alongside.`,
        ...(o.message ? [`Their note: "${o.message}"`] : []),
        ...(o.priced ? ["The prices are already on the bid. Compare and take bids on the Bids page."] : []),
      ],
      button: { label: "See what they sent", url: appUrl(`/projects/${bid.project.id}/bids/${bid.id}/reply`) },
      push: "VENDOR_ANSWERS",
    },
  );
}
