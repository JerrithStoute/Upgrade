import "server-only";
import { householdName, signatureLines } from "./client-people";
import { db } from "./db";
import { getBrand } from "./company-brand";
import { documentColors } from "./brand-style";
import { companyClock } from "./company-zone";
import { coverUrl } from "./project-cover";
import { fmtDate } from "./utils";
import { allowanceExtras, parseMarkupTable, tableExtras, tableTaxLabel, tableTaxRate } from "./markup";
import { goodThroughDay, parseProposalOptions, photoCaption, parseSpecView, type DocPhoto, type ProposalSpec } from "./proposal-options";

/**
 * Everything a proposal is made from — one place, so the proposal you see and print and the
 * one your client opens in their portal are the same document.
 * (Who may see it is the caller's job: the team's page, or the client's own job.)
 */
export async function loadProposal(projectId: string, estimateId: string) {
  const [estimate, project, company, selections, brand] = await Promise.all([
    db.estimate.findFirst({
      where: { id: estimateId, projectId },
      include: {
        items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
        specs: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      },
    }),
    db.project.findUnique({ where: { id: projectId }, include: { client: { include: { people: { orderBy: { sort: "asc" } } } } } }),
    db.company.findFirst(),
    db.selection.findMany({ where: { projectId }, include: { options: true } }),
    getBrand(),
  ]);
  if (!estimate || !project) return null;
  // The pictures on the proposal: this job's own, only ones your client may see, pictures only.
  const photoIds = [...new Set(estimate.specs.flatMap((sp) => sp.photos))];
  const photoFiles = photoIds.length
    ? await db.fileAsset.findMany({ where: { id: { in: photoIds }, projectId, clientVisible: true, mimeType: { startsWith: "image/" } }, select: { id: true, name: true } })
    : [];
  const photoById = new Map(photoFiles.map((f) => [f.id, { id: f.id, url: `/api/files/${f.id}`, caption: photoCaption(f.name) }]));
  const photosOf = (ids: string[]): DocPhoto[] => ids.flatMap((id) => photoById.get(id) ?? []);
  const selById = new Map(selections.map((s) => [s.id, s]));
  /** What the client chose for a selection category: the choice, "DECLINED", or null (still TBD). */
  const choiceOf = (selectionId: string | null) => {
    const sel = selectionId ? selById.get(selectionId) : undefined;
    if (!sel) return null;
    if (sel.status === "DECLINED") return "DECLINED" as const;
    const opt = sel.chosenOptionId ? sel.options.find((o) => o.id === sel.chosenOptionId) : undefined;
    return opt ? { name: opt.name, price: opt.price } : null;
  };

  const markup = parseMarkupTable(estimate.markupTable, estimate.defaultMarkup);
  // Spec items with their cost lines; what shows (and how it adds up) is decided by the options.
  const specs: ProposalSpec[] = estimate.specs.map((sp) => ({
    id: sp.id,
    name: sp.name,
    category: sp.category,
    specText: sp.specText,
    isAllowance: sp.isAllowance,
    kind: sp.kind,
    allowanceProfit: sp.allowanceProfit ?? company?.allowanceProfit ?? false,
    choice: choiceOf(sp.selectionId),
    allowanceExtra: allowanceExtras(
      markup,
      estimate.items.filter((i) => i.specId === sp.id),
    ),
    view: parseSpecView(sp.proposalView),
    photos: photosOf(sp.photos),
    lines: estimate.items
      .filter((i) => i.specId === sp.id)
      .map((i) => ({
        id: i.id,
        description: i.description,
        quantity: i.quantity,
        unit: i.unit,
        unitCost: i.unitCost,
        markupPct: i.markupPct,
        taxPct: i.taxPct,
        costType: i.costType,
        isOptional: i.isOptional,
      })),
  }));
  const options = parseProposalOptions(estimate.proposalOptions ?? company?.proposalOptions);
  // The Markup, Margin & Tax table: overhead goes into what the client pays; the sales tax is in the lines.
  const tableAmounts = tableExtras(markup, estimate.items);
  const client = project.client;
  const companyName = company?.name ?? "Your Company";
  const clientName = client ? householdName(client) : null;
  const date = fmtDate(estimate.sentAt ?? estimate.updatedAt);
  const pricedOn = fmtDate(estimate.sentAt ?? estimate.updatedAt, "yyyy-MM-dd");
  const through = goodThroughDay(pricedOn, options.validDays);
  const { dateTime } = await companyClock();
  const colors = documentColors(brand.color);
  const decided = estimate.decidedAt ?? estimate.approvedAt;
  // The client's signature lines: one per signer in the household, each with its own date stamp (client-people.ts).
  const sigs = await db.clientSignature.findMany({ where: { estimateId }, orderBy: { signedAt: "asc" } });
  const approved = estimate.status === "APPROVED";
  const clientSigners: ClientSignLine[] = !client
    ? []
    : approved && !sigs.length
      ? // Approved before signatures were kept one by one (or marked approved by you): the one line it had.
        [{ name: householdName(client), typed: estimate.signedBy, when: estimate.signedBy ? dateTime(decided) : null }]
      : approved
        ? // The people who signed it, as they were then (whoever is on the client now).
          sigs.map((sg) => ({ name: sg.signerName, typed: sg.typed, when: dateTime(sg.signedAt) }))
        : signatureLines(client, sigs).lines.map((l) => ({ name: l.person.name, typed: l.signature?.typed ?? null, when: l.signature ? dateTime(l.signature.signedAt) : null }));

  return {
    estimate,
    project,
    specs,
    options,
    isCustom: !!estimate.proposalOptions,
    extras: { overhead: tableAmounts.overheadTotal, taxLabel: tableTaxLabel(markup), taxPct: tableTaxRate(markup) },
    pricedOn,
    companyName,
    clientName,
    cover: {
      url: coverUrl(project),
      projectName: project.name,
      address: [project.address, cityLine(project)].filter(Boolean).join(", "),
      clientName,
      date,
      logoUrl: brand.logoUrl,
    },
    intro: estimate.notes,
    terms: estimate.terms,
    /** Your standard introduction and terms (Settings → Proposals) — the builder's page offers them. */
    standard: { intro: company?.proposalIntro ?? null, terms: company?.proposalTerms ?? null },
    head: {
      logoUrl: brand.logoUrl,
      companyName,
      accent: colors.accent,
      tint: colors.tint,
      number: `${project.number}-${estimate.version}`,
      issued: date,
      goodThrough: through ? fmtDate(new Date(`${through}T12:00:00`)) : null,
      status: estimate.status,
      decidedOn: decided ? fmtDate(decided) : null,
      from: [company?.address, cityLine(company), company?.phone, company?.email, company?.licenseNumber ? `License ${company.licenseNumber}` : null].filter((x): x is string => !!x),
      forName: clientName,
      forLines: client
        ? [client.company, client.address, cityLine(client), client.phone, client.email].filter((x): x is string => !!x)
        : [],
      project: project.name,
      projectLines: [[project.address, cityLine(project)].filter(Boolean).join(", "), `Job #${project.number}`].filter(Boolean),
      footer: [companyName, company?.phone, company?.website].filter((x): x is string => !!x).join(" · "),
      clientSigners,
      // The company's line, signed by an admin after the client approves (builder-sign-actions.ts).
      builderSigned: estimate.builderSignedBy && estimate.builderSignedAt ? { typed: estimate.builderSignedBy, when: dateTime(estimate.builderSignedAt) } : null,
    } satisfies DocHead,
    /** The client's approval (typed signature) or decline, once they've answered. */
    decision:
      estimate.status === "APPROVED" && estimate.signedBy
        ? ({ kind: "APPROVED", name: estimate.signedBy, when: dateTime(decided) } as const)
        : estimate.status === "DECLINED"
          ? ({ kind: "DECLINED", when: decided ? dateTime(decided) : null, note: estimate.decisionNote } as const)
          : null,
  };
}

/** The top of the proposal: who it's from and for, its number, dates and where it stands. */
export type DocHead = {
  logoUrl: string | null;
  companyName: string;
  accent: string;
  tint: string;
  number: string;
  issued: string;
  goodThrough: string | null;
  status: string;
  decidedOn: string | null;
  from: string[];
  forName: string | null;
  forLines: string[];
  project: string;
  projectLines: string[];
  footer: string;
  /** The client's signature lines (one per signer); empty = one plain line with the client's name. */
  clientSigners?: ClientSignLine[];
  /** The builder's signature on the company's line, once an admin has signed (after the client). */
  builderSigned?: { typed: string; when: string | null } | null;
};

/** One client signer's line: their name, and — once signed — what they typed and when. */
export type ClientSignLine = { name: string; typed: string | null; when: string | null };

const cityLine = (c: { city: string | null; state: string | null; zip: string | null } | null | undefined) =>
  c ? [[c.city, c.state].filter(Boolean).join(", "), c.zip].filter(Boolean).join(" ") : "";

type Place = { address: string | null; city: string | null; state: string | null; zip: string | null };

/**
 * The top of what the client gets (a proposal, a price change sheet): your logo big on the left,
 * your address on the right with the RE: block under it, and `line` (date, what it is) last.
 */
export function letterheadFrom(o: {
  brand: { logoUrl: string | null };
  company: (Place & { phone: string | null; email: string | null; licenseNumber: string | null }) | null;
  companyName: string;
  clientName: string | null;
  project: Place & { name: string };
  line: string;
}) {
  const { brand, company, companyName, clientName, project } = o;
  return (
    <header className="flex flex-wrap items-start justify-between gap-8 break-inside-avoid">
      <div className="min-w-0">
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoUrl} alt={companyName} className="max-h-44 max-w-[22rem] object-contain" />
        ) : (
          <h1 className="text-3xl font-bold tracking-tight">{companyName}</h1>
        )}
      </div>
      <div className="text-right text-sm leading-relaxed text-slate-700">
        {brand.logoUrl ? null : <p className="font-medium text-slate-900">{companyName}</p>}
        {company?.address ? <p>{company.address}</p> : null}
        {cityLine(company) ? <p>{cityLine(company)}</p> : null}
        {company?.phone ? <p>{company.phone}</p> : null}
        {company?.email ? <p>{company.email}</p> : null}
        {company?.licenseNumber ? <p>License {company.licenseNumber}</p> : null}
        <div className="mt-6 inline-grid grid-cols-[auto_auto] gap-x-4 text-left">
          <span className="font-semibold text-slate-500">RE:</span>
          <div>
            {clientName ? <p>{clientName}</p> : null}
            <p>{project.address || project.name}</p>
            {cityLine(project) ? <p>{cityLine(project)}</p> : null}
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">{o.line}</p>
      </div>
    </header>
  );
}

/** The letterhead for one of a job's documents, looked up. */
export async function jobLetterhead(projectId: string, line: string) {
  const [project, company, brand] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id: projectId }, include: { client: true } }),
    db.company.findFirst(),
    getBrand(),
  ]);
  const clientName = project.client ? `${project.client.firstName} ${project.client.lastName}`.trim() : null;
  return { clientName, header: letterheadFrom({ brand, company, companyName: company?.name ?? "Your Company", clientName, project, line }) };
}
