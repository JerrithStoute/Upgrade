import "server-only";
import { db } from "./db";
import { getBrand } from "./company-brand";
import { approvedEstimateTotal } from "./projects";
import { changeOrderTotals, effectOnContract, parseApprovals, parseDocOptions, parseIds } from "./change-orders";
import { companyClock } from "@/lib/company-zone";
import { documentColors } from "./brand-style";
import { photoCaption } from "./proposal-options";
import { householdName, signatureLines } from "./client-people";

/** Everything the printed change order shows: your letterhead, the client and job, lines, totals, effect on contract, signatures. */
export async function loadChangeOrderDoc(projectId: string, coId: string) {
  const [co, company, brand, others, base, contract, files] = await Promise.all([
    db.changeOrder.findFirst({
      where: { id: coId, projectId },
      include: {
        items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
        project: { include: { client: { include: { people: { orderBy: { sort: "asc" } } } } } },
        signatures: { orderBy: { signedAt: "asc" } },
      },
    }),
    db.company.findFirst(),
    getBrand(),
    db.changeOrder.findMany({ where: { projectId, status: "APPROVED", id: { not: coId } }, include: { items: true } }),
    approvedEstimateTotal(projectId),
    // The contract date: when the estimate was approved.
    db.estimate.findFirst({ where: { projectId, status: "APPROVED" }, orderBy: { approvedAt: "desc" }, select: { approvedAt: true } }),
    db.fileAsset.findMany({ where: { changeOrderId: coId, clientVisible: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, mimeType: true } }),
  ]);
  if (!co) return null;
  const approverIds = parseIds(co.approverIds);
  const approvers = approverIds.length ? await db.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, name: true } }) : [];
  const approvals = parseApprovals(co.teamApprovals);
  const totals = changeOrderTotals(co, co.items);
  const previous = others.reduce((n, o) => n + changeOrderTotals(o, o.items).total, 0);
  const project = co.project;
  const client = project.client;
  const cityLine = (c: { city: string | null; state: string | null; zip: string | null } | null | undefined) =>
    c ? [[c.city, c.state].filter(Boolean).join(", "), c.zip].filter(Boolean).join(" ") : "";
  // Signed / declined at: shown on the company's clock.
  const { wall } = await companyClock();
  const onWall = (d: Date | null) => (d ? wall(d) : null);
  // The client's lines: one per signer in the household, each with its own date stamp (client-people.ts).
  function clientLines() {
    const one = (name: string, at: Date | null, as: string | null) => ({ role: "Client", name, approvedAt: onWall(at), as });
    // Approved before signatures were kept one by one (or with no client on the job): the one line it had.
    if (!client || (co!.clientApprovedAt && !co!.signatures.length)) return [one(client ? householdName(client) : "Client", co!.clientApprovedAt, co!.decidedBy)];
    // Once the client has approved, the lines are the people who signed it, as they were then (whoever is on the client now).
    if (co!.clientApprovedAt) return co!.signatures.map((sg) => one(sg.signerName, sg.signedAt, sg.typed));
    return signatureLines(client, co!.signatures).lines.map((l) => one(l.person.name, l.signature?.signedAt ?? null, l.signature?.typed ?? null));
  }
  return {
    co: { ...co, decidedAt: onWall(co.decidedAt) },
    // What the client sees on the paper (the Print / PDF page's panel).
    doc: parseDocOptions(co.docOptions),
    lines: co.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      category: i.category,
      description: i.description,
      choiceName: i.choiceName,
      clientPrice: i.clientPrice ?? i.quantity * i.unitCost * (1 + i.markupPct / 100),
      allowance: i.allowance,
      amount: totals.shown(i),
    })),
    totals,
    effect: effectOnContract(base || project.contractAmount, previous, totals.total),
    company: {
      name: company?.name ?? "Your Company",
      lines: [company?.address, cityLine(company), company?.phone, company?.email, company?.licenseNumber ? `License ${company.licenseNumber}` : null].filter(
        (x): x is string => !!x,
      ),
      logoUrl: brand.logoUrl,
    },
    client: client ? householdName(client) : null,
    project: { name: project.name, number: project.number, lines: [project.address, cityLine(project)].filter((x): x is string => !!x) },
    contractDate: contract?.approvedAt ?? null,
    // Pictures print as a row of small pictures; other files as links.
    photos: files.filter((f) => f.mimeType.startsWith("image/")).map((f) => ({ id: f.id, url: `/api/files/${f.id}`, caption: photoCaption(f.name) })),
    files: files.filter((f) => !f.mimeType.startsWith("image/")).map((f) => ({ id: f.id, name: f.name })),
    previousCount: others.length,
    colors: documentColors(brand.color),
    clientLines: client ? [client.company, client.address, cityLine(client), client.phone, client.email].filter((x): x is string => !!x) : [],
    footer: [company?.name ?? "Your Company", company?.phone, company?.website].filter((x): x is string => !!x).join(" · "),
    // The company's line, signed by an admin after the client approves (builder-sign-actions.ts).
    builderSigned: co.builderSignedBy && co.builderSignedAt ? { typed: co.builderSignedBy, at: wall(co.builderSignedAt) } : null,
    // Your team first, then the client.
    signers: [
      ...approvers.map((a) => ({ role: "Builder", name: a.name, approvedAt: approvals[a.id] ? wall(new Date(approvals[a.id])) : null, as: null as string | null })),
      ...(co.clientApproval ? clientLines() : []),
    ],
  };
}
export type ChangeOrderDoc = NonNullable<Awaited<ReturnType<typeof loadChangeOrderDoc>>>;
