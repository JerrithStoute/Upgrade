import "server-only";
import { db } from "./db";
import { currentCompanyId } from "./tenant";
import type { EstimateItem, EstimateSpec } from "@prisma/client";
import { withLengthSubstitutions } from "./length-subs";
import { parseMarkupTable, tableTaxPct } from "./markup";
import { guessCostType, rollupTakeoff } from "./estimate-sheet";
import { divisionCategories } from "./estimate-categories";
import { detailChanges, mergeNote, parseAutoNote, parseSnapshot, toSnapshot, type ChangeLine, type SnapRow } from "./takeoff-changes";
import {
  usesTakeoffWaste,
  addMetrics,
  assemblyQuantity,
  emptyMetrics,
  framingBoards,
  isMemberType,
  measurementMetrics,
  metricUnit,
  parseArcs,
  parseHoles,
  parsePoints,
  polylineLength,
  withMemberSize,
  withWaste,
  type Pt,
  DEFAULT_OPENING_OPTIONS,
  DEFAULT_DOOR_OPTIONS,
  DEFAULT_WINDOW_OPTIONS,
  doorTakeoff,
  windowTakeoff,
  isCountType,
  arcPath,
  DEFAULT_WALL_OPTIONS,
  autoMetricPrefix,
  openingTakeoff,
  parseOptions,
  wallNetworks,
  wallTakeoff,
  wasteBoards,
  roundOncePerItem,
  withWasteBoards,
  itemNameKey,
  lumberItemName,
  lumberMetric,
  parseStockLengths,
  DEFAULT_STOCK_LENGTHS,
  type LengthPrices,
  type PackMode,
  type AutoLine,
  type BoardPattern,
  type MetricKey,
  type Metrics,
} from "./takeoff";
import { pickSize, spanSpec } from "./span-tables";
import { bayKeys, boardCost, joistPieces, sizePieces, wholeIsCheaper, type MemberPiece } from "./joist-pieces";
import { parseSections } from "./joist-sections";
import { stalePrices } from "./stale-prices";

/**
 * Conditions with their measurements (and each measurement's sheet scale) and assembly items,
 * plus, for joists/rafters, the price of each board length (for packing by cost).
 */
export async function loadConditions(projectId: string) {
  const [found, lengthSubs] = await Promise.all([
    findConditions(projectId),
    db.jobSubstitution.findMany({
      where: { projectId, fromLen: { not: null } },
    }),
  ]);
  // A length substituted on this job ("2x6 × 26'" → 28'): its takeoffs don't use that length.
  const conditions = withLengthSubstitutions(found, lengthSubs);
  return withSizeBands(await withLengthPrices(conditions));
}

/** Joist pieces of an area that are ordered under another size, given to that size's takeoff: the sheet they're on and their lengths. */
export type BandExtra = {
  sheet: Awaited<ReturnType<typeof findConditions>>[number]["measurements"][number]["sheet"];
  angle: number;
  pitch: number | null;
  lengths: number[];
};

/**
 * Joists/rafters broken where they're held up (joist-pieces.ts): a joist crossing a wall or beam
 * traced on its sheet is ordered as a piece on each side, lapped over it. On a span table each
 * piece gets the size its own span calls for, and is counted in that size's takeoff of the family
 * (one takeoff per size: "Joists 2x8", "Joists 2x10") — the area sits in the takeoff of its
 * biggest size. Shapes you sized yourself keep their size (still broken at the walls). Your calls on
 * single bays (joist-sections.ts) go on top: a bay's size, and walls the joists run through.
 * `bandSplit.own`: a shape's pieces that stay in its takeoff (lengths, by measurement id);
 * `bandSplit.extra`: pieces other areas give this takeoff; `bandSplit.pieces`: every piece of a
 * shape and the takeoff it's under, for the plan to draw and label.
 */
function withSizeBands<
  T extends Awaited<ReturnType<typeof findConditions>>[number] & {
    lengthPrices?: LengthPrices | null;
  },
>(conditions: T[]) {
  const empty = {
    own: new Map<string, number[]>(),
    extra: [] as BandExtra[],
    pieces: new Map<string, MemberPiece[][]>(),
  };
  if (!conditions.some((c) => c.type === "FRAMING")) return conditions.map((c) => ({ ...c, bandSplit: empty }));

  // What holds joists up, sheet by sheet: the walls and beams traced on it (and which each piece is part of).
  const supports = new Map<string, [Pt, Pt][]>();
  const supportKeys = new Map<string, string[]>();
  for (const c of conditions) {
    if (c.type !== "WALL" && c.type !== "BEAM") continue;
    for (const m of c.measurements) {
      if (m.isDeduction) continue;
      const path = arcPath(parsePoints(m.points), parseArcs(m.points), false);
      const list = supports.get(m.sheetId) ?? [];
      const keys = supportKeys.get(m.sheetId) ?? [];
      for (let i = 1; i < path.length; i++) {
        list.push([path[i - 1], path[i]]);
        keys.push(m.id);
      }
      supports.set(m.sheetId, list);
      supportKeys.set(m.sheetId, keys);
    }
  }
  if (!supports.size) return conditions.map((c) => ({ ...c, bandSplit: empty }));

  // Families: each size's takeoff, by size (span-table families, and sizes you picked for single bays).
  const families = new Map<string, T[]>();
  for (const c of conditions) if (c.type === "FRAMING") families.set(c.sizeGroup ?? c.id, [...(families.get(c.sizeGroup ?? c.id) ?? []), c]);

  const own = new Map<string, number[]>();
  const extra = new Map<string, BandExtra[]>();
  const pieces = new Map<string, MemberPiece[][]>();
  for (const c of conditions) {
    if (c.type !== "FRAMING") continue;
    const calc = withMemberSize(c, c.memberSizeRef);
    const family = families.get(c.sizeGroup ?? c.id) ?? [];
    const bySize = new Map(family.filter((f) => f.memberSize).map((f) => [itemNameKey(f.memberSize!), f]));
    const table = c.spanTable ? spanSpec(c.spanTable) : null;
    for (const m of c.measurements) {
      const upf = m.sheet.unitsPerFoot;
      const held = supports.get(m.sheetId);
      if (!upf || m.isDeduction || !held?.length) continue;
      const shape = {
        points: parsePoints(m.points),
        arcs: parseArcs(m.points),
        angle: m.angle,
        pitch: m.pitch,
      };
      const mine = parseSections(m.sections);
      const { pieces: split, whole } = joistPieces(calc, shape, upf, held, {
        keys: supportKeys.get(m.sheetId),
        through: mine.through,
      });
      const sizeFor = (span: number) => (table && !m.sizeLocked ? pickSize(table, span, c.spacing).size : null);
      const auto = table && !m.sizeLocked ? sizePieces(split, (span) => sizeFor(span)) : null;
      // What the table calls for, then your size for a bay over it.
      const tableSizes = table ? sizePieces(split, (span) => pickSize(table, span, c.spacing).size) : null;
      // Each piece's bay (a run of joists between the same walls, at the same table size), and your size for it.
      const bays = bayKeys(split, tableSizes);
      const picked: (string | null)[][] = bays.map((row) => row.map((k) => mine.sizes[k] ?? null));
      const anyPicked = picked.some((row) => row.some((x) => x));
      const sizes: (string | null)[][] | null = auto || anyPicked ? split.map((row, i) => row.map((_, j) => picked[i][j] ?? auto?.[i][j] ?? c.memberSize ?? null)) : null;
      // Packing by cheapest: a joist that crosses a wall is one continuous board when that costs less
      // than the pieces broken on it (at real prices only — joist-pieces.ts).
      if (c.packMode === "CHEAPEST") {
        const takeoffOf = (size: string | null) => (size ? bySize.get(itemNameKey(size)) : undefined) ?? c;
        const priced = (f: (typeof conditions)[number]) => ({
          stockLengths: f.stockLengths,
          soldAs: f.memberSizeRef?.soldAs,
          lengthPrices: f.lengthPrices,
        });
        split.forEach((row, i) => {
          // A joist with a bay you sized yourself, or broken on a wall you said to break on, stays as you set it.
          if (row.length < 2 || picked[i].some((x) => x) || row.slice(0, -1).some((p) => mine.breaks.includes(p.to))) return;
          const wholeSize = table && !m.sizeLocked ? sizeFor(whole[i].spanFt) : null;
          const costs = row.map((p, j) => boardCost(p.lengthFt, priced(takeoffOf(sizes ? sizes[i][j] : null))));
          if (!wholeIsCheaper(costs, boardCost(whole[i].lengthFt, priced(takeoffOf(wholeSize))))) return;
          // One board over the walls it crossed: they show as walls it runs through (Break splits it there again).
          const over = [...new Set([...row.flatMap((p) => p.over ?? []), ...row.slice(0, -1).map((p) => p.to)])];
          split[i] = [
            {
              a: 0,
              b: 1,
              spanFt: whole[i].spanFt,
              lengthFt: whole[i].lengthFt,
              from: row[0].from,
              to: row[row.length - 1].to,
              over,
            },
          ];
          picked[i] = [null];
          bays[i] = [bays[i][0]];
          if (tableSizes) tableSizes[i] = [wholeSize];
          if (sizes) sizes[i] = [wholeSize];
        });
      }
      const owners: string[][] = sizes
        ? sizes.map((row) => row.map((size) => (size ? bySize.get(itemNameKey(size))?.id : undefined) ?? c.id))
        : split.map((row) => row.map(() => c.id));
      // Whole joists, all this size: nothing to change.
      if (split.every((row) => row.length === 1) && owners.every((row) => row[0] === c.id)) continue;
      const kept: number[] = [];
      const away = new Map<string, number[]>();
      split.forEach((row, i) =>
        row.forEach((p, j) => {
          const to = owners[i][j];
          if (to === c.id) kept.push(p.lengthFt);
          else away.set(to, [...(away.get(to) ?? []), p.lengthFt]);
        }),
      );
      own.set(m.id, kept);
      pieces.set(
        m.id,
        split.map((row, i) =>
          row.map((p, j) => ({
            a: p.a,
            b: p.b,
            owner: owners[i][j],
            length: p.lengthFt,
            section: bays[i][j],
            span: p.spanFt,
            tableSize: tableSizes?.[i][j] ?? null,
            picked: !!picked[i][j],
            ...(p.over ? { over: p.over } : {}),
          })),
        ),
      );
      for (const [to, ls] of away) extra.set(to, [...(extra.get(to) ?? []), { sheet: m.sheet, angle: m.angle, pitch: m.pitch, lengths: ls }]);
    }
  }
  return conditions.map((c) => ({
    ...c,
    bandSplit: { own, extra: extra.get(c.id) ?? [], pieces },
  }));
}

/**
 * Each stock-length joist/rafter condition's board prices, by length: this job's price
 * when its line has one, else the bid you took for it (its price list covers lengths the job
 * doesn't use yet), else the Item List's ("2x6 × 20'"). Unpriced lengths are left out.
 */
async function withLengthPrices<T extends Awaited<ReturnType<typeof findConditions>>[number]>(conditions: T[]) {
  const lengthsOf = (c: T) => {
    const stock = parseStockLengths(c.stockLengths) ?? DEFAULT_STOCK_LENGTHS;
    return c.packLength && c.packLength > 0 && !stock.includes(c.packLength) ? [...stock, c.packLength] : stock;
  };
  const priced = conditions.filter((c) => c.type === "FRAMING" && (c.memberSizeRef?.soldAs ?? "STOCK") === "STOCK");
  const keys = new Set(priced.flatMap((c) => lengthsOf(c).map((l) => itemNameKey(lumberItemName(c.memberSize, c.name, l)))));
  const list = keys.size
    ? await db.materialItem.findMany({
        where: { nameKey: { in: Array.from(keys) } },
        select: { nameKey: true, unitCost: true },
      })
    : [];
  const listPrice = new Map(list.map((i) => [i.nameKey, i.unitCost]));
  // Prices from the bids taken on this job, by item name.
  const projectId = priced[0]?.projectId;
  const awarded = projectId
    ? await db.bidAward.findMany({
        where: { projectId, bid: { kind: "MATERIAL" } },
        select: {
          bid: {
            select: {
              lines: {
                where: { unitPrice: { not: null }, substitute: null },
                select: { name: true, unitPrice: true },
              },
            },
          },
        },
      })
    : [];
  const bidPrice = new Map<string, number>();
  for (const a of awarded) for (const l of a.bid.lines) if (l.unitPrice! > 0 && keys.has(itemNameKey(l.name))) bidPrice.set(itemNameKey(l.name), l.unitPrice!);
  return conditions.map((c) => {
    if (!priced.includes(c)) return { ...c, lengthPrices: null as LengthPrices | null };
    const prices: LengthPrices = {};
    for (const l of lengthsOf(c)) {
      const job = c.items.find((i) => i.metric === lumberMetric(l))?.unitCost ?? 0;
      const k = itemNameKey(lumberItemName(c.memberSize, c.name, l));
      const p = job > 0 ? job : (bidPrice.get(k) ?? listPrice.get(k) ?? 0);
      if (p > 0) prices[l] = p;
    }
    return { ...c, lengthPrices: prices as LengthPrices | null };
  });
}

function findConditions(projectId: string) {
  return db.takeoffCondition.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      costCode: { select: { id: true, code: true, name: true } },
      memberSizeRef: {
        select: {
          id: true,
          name: true,
          kind: true,
          widthIn: true,
          depthIn: true,
          boardFeet: true,
          soldAs: true,
        },
      },
      spanTable: true,
      items: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: {
          costCode: { select: { code: true, name: true, division: true } },
          materialItem: {
            select: {
              id: true,
              name: true,
              category: true,
              sku: true,
              vendor: true,
              unitCost: true,
            },
          },
        },
      },
      measurements: {
        include: {
          sheet: {
            select: {
              id: true,
              name: true,
              pageNumber: true,
              unitsPerFoot: true,
              plan: { select: { id: true, name: true } },
            },
          },
          materialItem: {
            select: { id: true, name: true, widthIn: true, heightIn: true },
          },
        },
      },
    },
  });
}

export type LoadedCondition = Awaited<ReturnType<typeof loadConditions>>[number];

export type ConditionTotals = {
  metrics: Metrics;
  quantity: number; // primary metric, before waste
  quantityWithWaste: number;
  unit: string;
  bySheet: {
    sheetId: string;
    label: string;
    planId: string;
    pageNumber: number;
    metrics: Metrics;
    unscaled: boolean;
  }[];
  cutList: [number, number][]; // boards to order, waste included: [stock length, count]
  neededList: [number, number][]; // the packed boards before waste
  waste: { length: number; count: number } | null; // joists/rafters: the waste boards in cutList
  pack: {
    mode: PackMode;
    noPrices?: boolean;
    cost: number | null;
    estimated: number[];
  } | null; // joists/rafters: how it was packed
  memberCuts: number[]; // joists/rafters: every member's length (ft), for comparing packings
  wall: Record<string, number>; // walls & openings: material quantities by "wall:<key>" / "opening:<key>"
  wallLines: AutoLine[];
  unassignedDoors: number; // Doors / windows: markers with nothing picked yet
  boards: BoardPattern[]; // what each stock board is cut into (stock-length sizes)
  unscaledShapes: number;
};

/** A door's size, when the item picked on its marker has one. */
function doorSize(item: { widthIn: number | null; heightIn: number | null } | null, cased: boolean | null = null) {
  return item?.widthIn && item.heightIn ? { widthIn: item.widthIn, heightIn: item.heightIn, cased } : null;
}

/** Totals for one condition across every sheet. */
// A loaded condition's totals, kept with it: one page asks for them two or three times (the totals panel,
// the Material list, the estimate lines), and packing a big roof's boards is the slow part. A condition is
// never changed after it's loaded — a change is saved, and the next page loads it fresh.
const totalsOf = new WeakMap<LoadedCondition, ConditionTotals>();

export function conditionTotals(c: LoadedCondition): ConditionTotals {
  let t = totalsOf.get(c);
  if (!t) totalsOf.set(c, (t = computeTotals(c)));
  return t;
}

function computeTotals(c: LoadedCondition): ConditionTotals {
  const calc = withMemberSize(c, c.memberSizeRef);
  let metrics = emptyMetrics();
  const bySheet = new Map<string, ConditionTotals["bySheet"][number]>();
  let unscaledShapes = 0;
  const shapes = c.measurements.map((m) => ({
    m: {
      points: parsePoints(m.points),
      arcs: parseArcs(m.points),
      holes: parseHoles(m.points),
      isDeduction: m.isDeduction,
      angle: m.angle,
      pitch: m.pitch,
      pitch2: m.pitch2,
      height: m.height,
      door: doorSize(m.materialItem, m.cased),
      // Span-table joists: only the ones this takeoff's size is for (the rest are in their size's takeoff).
      memberLengths: c.bandSplit?.own.get(m.id) ?? null,
    },
    unitsPerFoot: m.sheet.unitsPerFoot,
    sheet: m.sheet,
  }));
  // …and the joists other areas of the family hand to this size.
  for (const x of c.bandSplit?.extra ?? [])
    shapes.push({
      m: {
        points: [],
        arcs: [],
        holes: [],
        isDeduction: false,
        angle: x.angle,
        pitch: x.pitch,
        pitch2: null,
        height: null,
        door: null,
        memberLengths: x.lengths,
      },
      unitsPerFoot: x.sheet.unitsPerFoot,
      sheet: x.sheet,
    });
  for (const s of shapes) {
    if (!s.unitsPerFoot && !isCountType(c.type)) unscaledShapes++;
    const mm = measurementMetrics(calc, s.m, s.unitsPerFoot);
    metrics = addMetrics(metrics, mm);
    const row = bySheet.get(s.sheet.id) ?? {
      sheetId: s.sheet.id,
      label: `${s.sheet.plan.name} · ${s.sheet.name}`,
      planId: s.sheet.plan.id,
      pageNumber: s.sheet.pageNumber,
      metrics: emptyMetrics(),
      unscaled: !s.unitsPerFoot && !isCountType(c.type),
    };
    row.metrics = addMetrics(row.metrics, mm);
    bySheet.set(s.sheet.id, row);
  }
  // Lumber is ordered as packed boards (short pieces share a board), so the
  // ordered length and board feet come from the packing, not shape by shape.
  const lumber = isMemberType(c.type) ? framingBoards(calc, shapes) : null;
  if (lumber && lumber.boards.length) {
    const orderedLf = lumber.cutList.reduce((sum, [len, n]) => sum + len * n, 0);
    const bfPerLf = metrics.stock_lf > 0 ? metrics.board_feet / metrics.stock_lf : 0;
    metrics = {
      ...metrics,
      stock_lf: orderedLf,
      board_feet: orderedLf * bfPerLf,
    };
    // Each sheet the same way: its own shapes packed (not a board per member).
    for (const row of bySheet.values()) {
      const packed = framingBoards(
        calc,
        shapes.filter((s) => s.sheet.id === row.sheetId),
      );
      const sheetLf = packed.cutList.reduce((sum, [len, n]) => sum + len * n, 0);
      const sheetBfPerLf = row.metrics.stock_lf > 0 ? row.metrics.board_feet / row.metrics.stock_lf : bfPerLf;
      row.metrics = {
        ...row.metrics,
        stock_lf: sheetLf,
        board_feet: sheetLf * sheetBfPerLf,
      };
    }
  }
  // Walls and openings: materials from the traced lines and the condition's options.
  const wallLines: AutoLine[] = [];
  let unassignedDoors = 0;
  const scaled = c.measurements.filter((m) => m.sheet.unitsPerFoot && !m.isDeduction);
  if (c.type === "WALL") {
    // One measurement per wall (Find walls) or a traced run — walls meeting at corners frame as one.
    const runs = wallNetworks(
      scaled.map((m) => ({
        sheetId: m.sheet.id,
        points: parsePoints(m.points),
        arcs: parseArcs(m.points),
        unitsPerFoot: m.sheet.unitsPerFoot!,
      })),
    );
    wallLines.push(
      ...wallTakeoff(
        {
          studSize: c.memberSize ?? "",
          spacing: c.spacing,
          heightFt: c.height,
        },
        parseOptions(c.options, DEFAULT_WALL_OPTIONS),
        runs,
      ).lines,
    );
  } else if (c.type === "WINDOW") {
    const windows = c.measurements.map((m) => {
      const size = doorSize(m.materialItem);
      return {
        name: size ? m.materialItem!.name : null,
        widthIn: size?.widthIn ?? 0,
        heightIn: size?.heightIn ?? 0,
        cased: m.cased !== false,
      };
    });
    const t = windowTakeoff(windows, parseOptions(c.options, DEFAULT_WINDOW_OPTIONS));
    wallLines.push(...t.lines);
    unassignedDoors = t.unassigned;
  } else if (c.type === "DOOR") {
    // Doors don't need a scale: each marker is a door, sized by the door picked on it.
    const doors = c.measurements.map((m) => {
      const size = doorSize(m.materialItem);
      return {
        name: size ? m.materialItem!.name : null,
        widthIn: size?.widthIn ?? 0,
        heightIn: size?.heightIn ?? 0,
      };
    });
    const t = doorTakeoff(doors, parseOptions(c.options, DEFAULT_DOOR_OPTIONS));
    wallLines.push(...t.lines);
    unassignedDoors = t.unassigned;
  } else if (c.type === "OPENING") {
    const widths = scaled.map((m) => polylineLength(arcPath(parsePoints(m.points), parseArcs(m.points), false)) / m.sheet.unitsPerFoot!);
    wallLines.push(...openingTakeoff({ size: c.memberSize, stockLengths: c.stockLengths }, parseOptions(c.options, DEFAULT_OPENING_OPTIONS), widths).lines);
  }
  // What to order: the packed boards plus waste. Joists/rafters: waste % of the feet,
  // as whole boards of the most-used length. Hips & valleys (a board each): each length
  // rounded up, as before. Lineal-foot sizes take waste on their one lf line.
  const needed = lumber?.cutList ?? [];
  const soldAs = c.memberSizeRef?.soldAs ?? "STOCK";
  const waste = c.type === "FRAMING" && soldAs !== "LF" ? wasteBoards(needed, c.wastePct) : null;
  const order: [number, number][] =
    (c.type === "HIP_VALLEY" || c.type === "BEAM") && soldAs !== "LF"
      ? needed.map(([len, n]) => [len, Math.ceil(withWaste(n, c.wastePct) - 1e-9)])
      : withWasteBoards(needed, waste);
  const quantity = metrics[c.metric as MetricKey] ?? 0;
  const orderLf = order.reduce((sum, [len, n]) => sum + len * n, 0);
  const neededLf = needed.reduce((sum, [len, n]) => sum + len * n, 0);
  // Ordered lumber "with waste" is what you actually order.
  const quantityWithWaste =
    isMemberType(c.type) && soldAs !== "LF" && neededLf > 0 && (c.metric === "stock_lf" || c.metric === "board_feet")
      ? quantity * (orderLf / neededLf)
      : withWaste(quantity, usesTakeoffWaste(c.type) ? c.wastePct : 0);
  return {
    metrics,
    quantity,
    quantityWithWaste,
    unit: metricUnit(c.metric),
    bySheet: Array.from(bySheet.values()),
    cutList: order,
    neededList: needed,
    waste,
    pack:
      lumber && c.type === "FRAMING"
        ? {
            mode: lumber.mode,
            noPrices: "noPrices" in lumber ? lumber.noPrices : undefined,
            cost: lumber.cost,
            estimated: lumber.estimated,
          }
        : null,
    memberCuts: c.type === "FRAMING" ? (lumber?.lengths ?? []) : [],
    wall: Object.fromEntries(wallLines.map((l) => [`${autoMetricPrefix(c.type)}${l.key}`, l.qty])),
    wallLines,
    unassignedDoors,
    boards: lumber?.boards ?? [],
    unscaledShapes,
  };
}

/** Framing lines name their lumber size unless the condition name already does. */
function withSize(c: LoadedCondition) {
  const size = isMemberType(c.type) ? c.memberSize?.trim() : null;
  return size && !c.name.toLowerCase().includes(size.toLowerCase()) ? `${c.name} (${size})` : c.name;
}

/** "Copy exactly": a takeoff line's price key — its description and unit, as an estimate's takeoff snapshot keeps them. */
export const heldKey = (description: string, unit: string) => `${description}|${unit}`;

export function parseHeldPrices(json: string | null | undefined) {
  if (!json) return new Map<string, number>();
  try {
    const v = JSON.parse(json) as Record<string, number>;
    return new Map(Object.entries(v).filter(([, n]) => typeof n === "number"));
  } catch {
    return new Map<string, number>();
  }
}

/** The job's takeoffs with a draft's held prices on their items (anything it doesn't hold keeps today's price). */
export function withHeldPrices(conditions: LoadedCondition[], held: Map<string, number>): LoadedCondition[] {
  if (!held.size) return conditions;
  return conditions.map((c) => ({
    ...c,
    items: c.items.map((i) => {
      const price = held.get(heldKey(`${withSize(c)} — ${i.description}`, i.unit));
      return price === undefined ? i : { ...i, unitCost: price };
    }),
  }));
}

export type EstimateLine = {
  conditionId: string;
  itemId: string | null;
  costCodeId: string | null;
  group: string;
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
  /** Items bought in whole units: which item it is (so takeoffs sharing it round up once) and the exact amount. */
  roundKey?: string;
  raw?: number;
};

/** Every takeoff's estimate lines for the job, items shared by several takeoffs rounded up once. */
export function jobEstimateLines(conditions: LoadedCondition[]) {
  return roundOncePerItem(conditions.flatMap((c) => conditionEstimateLines(c, conditionTotals(c))));
}

/**
 * The estimate lines a condition produces. With assembly items, each item is a
 * line; otherwise the condition itself is one line (its main quantity + waste).
 */
export function conditionEstimateLines(c: LoadedCondition, totals: ConditionTotals): EstimateLine[] {
  // Reference only (Heated & cooled, to check the plan): measured, never priced.
  if (c.referenceOnly) return [];
  const round = (n: number) => Math.round(n * 100) / 100;
  // No items: a measurement only — it's priced by adding an item.
  if (c.items.length === 0) return [];
  return c.items.map((i) => ({
    conditionId: c.id,
    itemId: i.id,
    costCodeId: i.costCodeId,
    group: c.group,
    description: `${withSize(c)} — ${i.description}`,
    quantity: round(assemblyQuantity(i, totals.metrics, totals.cutList, totals.wall)),
    unit: i.unit,
    unitCost: i.unitCost,
    ...(i.roundUp
      ? {
          roundKey: `${i.materialItemId ?? `name:${itemNameKey(i.description)}`}|${i.unit}`,
          raw: assemblyQuantity({ ...i, roundUp: false }, totals.metrics, totals.cutList, totals.wall),
        }
      : {}),
  }));
}

export type TakeoffDetailRow = {
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
};

/** The takeoff items behind each takeoff total on the estimate, by its key ("code:<id>"): only that cost code's items. */
export async function takeoffDetail(projectId: string, heldPrices?: string | null) {
  const out: Record<string, TakeoffDetailRow[]> = {};
  for (const l of jobEstimateLines(withHeldPrices(await loadConditions(projectId), parseHeldPrices(heldPrices)))) {
    if (!(l.quantity > 0)) continue;
    const key = l.costCodeId ? `code:${l.costCodeId}` : `group:${l.group.trim().toLowerCase()}`;
    (out[key] ??= []).push({
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitCost: l.unitCost,
    });
  }
  return out;
}

/** Lines the takeoff made itself ("From takeoff — 2102 Foundation Material"), as opposed to your own line it fills. */
const madeByTakeoff = (description: string) => description.startsWith("From takeoff");

/**
 * Writes the takeoff into a draft estimate as one line per cost code — e.g. all
 * the framing lumber, sheathing and nails become "From takeoff — 3120 Framing
 * Package" at their total cost. When the estimate already has your own line with that
 * cost code, that line takes the total instead. The items behind it show in its dropdown.
 *
 * Sending again updates that line's cost (its spec item, profit %, cost type and
 * notes are yours and stay). A new line goes into your spec item that already uses
 * its cost code, else where older takeoff lines were, else the item named after the
 * code's division ("3100 Framing"), made in General if it isn't there yet. Lines typed straight into the estimate are never touched.
 *
 * `quiet`: a brand-new estimate filling in — no "what changed" note (there's no bid to compare with).
 */
export async function syncTakeoffToEstimate(projectId: string, estimateId: string, opts: { quiet?: boolean } = {}) {
  const est = await db.estimate.findFirst({
    where: { id: estimateId, projectId },
    include: { items: true, specs: true },
  });
  if (!est) throw new Error("Select an estimate");
  if (est.status !== "DRAFT") throw new Error("Only draft estimates can be updated");
  if (est.lockedAt) throw new Error("This estimate is locked. Unlock it to update it from the takeoff.");

  const [conditions, codes, filing] = await Promise.all([
    // A draft copied "exactly" keeps the takeoff prices of the version it came from.
    loadConditions(projectId).then((c) => withHeldPrices(c, parseHeldPrices(est.heldPrices))),
    db.costCode.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        division: true,
        costType: true,
      },
    }),
    divisionCategories(),
  ]);
  const codeById = new Map(codes.map((c) => [c.id, c]));
  // Nothing measured yet (a wall with no length drawn): nothing to send — no $0 placeholder line.
  // Items shared by several takeoffs are rounded up once (jobEstimateLines).
  const lines = jobEstimateLines(conditions).filter((l) => l.quantity > 0);
  // The items behind each takeoff line, for "what changed" next time.
  const snapByKey = new Map<string, SnapRow[]>();
  for (const l of lines) {
    if (!(l.quantity > 0)) continue;
    const key = l.costCodeId && codeById.has(l.costCodeId) ? `code:${l.costCodeId}` : `group:${l.group.trim().toLowerCase()}`;
    snapByKey.set(key, [...(snapByKey.get(key) ?? []), ...toSnapshot([l])]);
  }
  const rollups = rollupTakeoff(lines, (id) => {
    const c = codeById.get(id);
    return c
      ? {
          label: c.code ? `${c.code} ${c.name}` : c.name,
          name: c.name,
          division: c.division,
          category: filing.map[c.division] ?? "General",
        }
      : undefined;
  });

  // A new line's type: its cost code's (no code: guessed from the takeoff group's name).
  const typeOf = (r: { costCodeId: string | null; name: string }) => (r.costCodeId ? codeById.get(r.costCodeId)?.costType : undefined) ?? guessCostType(r.name);
  const existing = new Map(est.items.filter((i) => i.takeoffRollup).map((i) => [i.takeoffRollup!, i]));
  // Lines you stopped updating: the takeoff leaves their cost codes alone on this estimate.
  const stopped = new Set(est.items.flatMap((i) => (i.takeoffStopped ? [i.takeoffStopped] : [])));
  // Item-by-item takeoff lines from before: replaced by the rolled-up lines.
  const oldLines = est.items.filter((i) => i.takeoffConditionId && !i.takeoffRollup);
  let sortOrder = Math.max(-1, ...est.items.map((i) => i.sortOrder), ...est.specs.map((a) => a.sortOrder)) + 1;
  let created = 0;
  let updated = 0;
  const changes: ChangeLine[] = [];
  const cents = (n: number) => Math.round(n * 100) / 100;

  await db.$transaction(
    async (tx) => {
      const specs = [...est.specs];
      const specFor = async (r: (typeof rollups)[number]) => {
        const sameKey = (i: (typeof est.items)[number]) => (r.costCodeId ? i.costCodeId === r.costCodeId : i.group.trim().toLowerCase() === r.category.trim().toLowerCase());
        // Your own item with this cost code first, then where the older takeoff lines were.
        const yours = r.costCodeId ? est.items.find((i) => i.specId && i.costCodeId === r.costCodeId && !i.takeoffConditionId && !i.takeoffRollup) : undefined;
        if (yours?.specId) return yours.specId;
        const fromOld = oldLines.find((i) => i.specId && sameKey(i));
        if (fromOld?.specId) return fromOld.specId;
        const byName = specs.find((s) => s.name.trim().toLowerCase() === r.name.trim().toLowerCase());
        if (byName) return byName.id;
        const spec = await tx.estimateSpec.create({
          data: {
            estimateId,
            name: r.name,
            category: r.category,
            sortOrder: sortOrder++,
          },
        });
        specs.push(spec);
        return spec.id;
      };

      // Your own line with the cost code ("2102 Foundation Material") takes the takeoff's total —
      // no second "From takeoff" line beside it. Its name, profit % and notes stay yours.
      const taken = new Set<string>();
      const ownLine = (codeId: string | null) =>
        codeId
          ? est.items
              .filter((i) => i.costCodeId === codeId && i.specId && !i.takeoffConditionId && !i.takeoffRollup && !i.takeoffStopped && !taken.has(i.id))
              .sort((a, b) => a.sortOrder - b.sortOrder)[0]
          : undefined;
      const fill = {
        quantity: 1,
        unit: "ls",
        qtyFormula: null,
        costFormula: null,
      };

      for (const r of rollups) {
        if (stopped.has(r.key)) continue;
        const snap = snapByKey.get(r.key) ?? [];
        const snapshot = JSON.stringify(snap);
        const data = {
          costCodeId: r.costCodeId,
          description: r.description,
          quantity: 1,
          unit: "ls",
          unitCost: r.cost,
          takeoffSnapshot: snapshot,
        };
        const match = existing.get(r.key);
        const own = !match || madeByTakeoff(match.description) ? ownLine(r.costCodeId) : undefined;
        // What this line was before (an older separate takeoff line counts too).
        const was = match ?? own;
        const before = was ? cents(was.quantity * was.unitCost) : 0;
        const note = (name: string) => {
          if (Math.abs(before - r.cost) >= 0.005 || (was && was.takeoffSnapshot && was.takeoffSnapshot !== snapshot))
            changes.push({
              key: r.key,
              name,
              from: before,
              to: r.cost,
              details: detailChanges(parseSnapshot(match?.takeoffSnapshot), snap),
            });
        };
        if (own) {
          taken.add(own.id);
          // An older separate takeoff line for it goes (it's left in `existing`, so it's removed below).
          await tx.estimateItem.update({
            where: { id: own.id },
            data: {
              ...fill,
              unitCost: r.cost,
              takeoffRollup: r.key,
              takeoffSnapshot: snapshot,
            },
          });
          note(own.description);
          updated++;
        } else if (match) {
          existing.delete(r.key);
          // Nothing moved: leave the line alone (the estimate updates itself often).
          const same =
            Math.abs(match.quantity * match.unitCost - r.cost) < 0.005 &&
            match.quantity === 1 &&
            match.takeoffSnapshot === snapshot &&
            (!madeByTakeoff(match.description) || match.description === r.description);
          if (!same) {
            await tx.estimateItem.update({
              where: { id: match.id },
              data: madeByTakeoff(match.description) ? data : { ...fill, unitCost: r.cost, takeoffSnapshot: snapshot },
            });
            note(madeByTakeoff(match.description) ? r.description.replace(/^From takeoff — /, "") : match.description);
            updated++;
          }
        } else {
          const specId = await specFor(r);
          const spec = specs.find((s) => s.id === specId);
          await tx.estimateItem.create({
            data: {
              ...data,
              estimateId,
              specId,
              group: spec?.category ?? r.category,
              isAllowance: spec?.isAllowance ?? false,
              markupPct: est.defaultMarkup,
              costType: typeOf(r),
              // Taxed when the estimate's tax rows cover its cost type.
              taxPct: tableTaxPct(parseMarkupTable(est.markupTable, est.defaultMarkup), typeOf(r)),
              takeoffRollup: r.key,
              sortOrder: sortOrder++,
            },
          });
          if (r.cost > 0)
            changes.push({
              key: r.key,
              name: `${r.description.replace(/^From takeoff — /, "")} (new line)`,
              from: 0,
              to: r.cost,
              details: [],
            });
          created++;
        }
      }

      // Takeoff lines that no longer apply, and the old item-by-item ones. Your own lines stay (at $0, no longer tied).
      const left = Array.from(existing.values());
      for (const i of left) {
        // A separate takeoff line your own line just took over isn't a change (the own line's note covers it).
        if (i.takeoffRollup && rollups.some((r) => r.key === i.takeoffRollup)) continue;
        if (i.quantity * i.unitCost >= 0.005)
          changes.push({
            key: i.takeoffRollup ?? i.id,
            name: `${i.description.replace(/^From takeoff — /, "")} (no longer in the takeoff)`,
            from: cents(i.quantity * i.unitCost),
            to: 0,
            details: [],
          });
      }
      for (const i of left.filter((i) => !madeByTakeoff(i.description))) {
        await tx.estimateItem.update({
          where: { id: i.id },
          data: { unitCost: 0, takeoffRollup: null, takeoffSnapshot: null },
        });
      }
      const gone = [...left.filter((i) => madeByTakeoff(i.description)), ...oldLines].map((i) => i.id);
      if (gone.length) await tx.estimateItem.deleteMany({ where: { id: { in: gone } } });
      // Spec items that only ever held those old takeoff lines (made by an earlier send) go too.
      const emptied = est.specs.filter((s) => {
        const had = est.items.filter((i) => i.specId === s.id);
        return had.length > 0 && had.every((i) => gone.includes(i.id)) && !s.specText && !s.selectionId;
      });
      for (const s of emptied) {
        if ((await tx.estimateItem.count({ where: { specId: s.id } })) === 0) await tx.estimateSpec.delete({ where: { id: s.id } });
      }
      // "What changed" — piles up until the estimate is saved.
      if (changes.length && !opts.quiet) {
        const merged = mergeNote(parseAutoNote(est.autoNote), changes, new Date());
        // The first change since the last save keeps a copy of the estimate as it was saved,
        // so "Put back what I bid" can restore it exactly.
        const base = merged ? (est.autoNote ? est.autoBase : estimateBase(est)) : null;
        // Written without touching the estimate's "updated" time: the open sheet is keyed on it,
        // and a new key would throw away edits you haven't saved yet.
        const json = merged ? JSON.stringify(merged) : null;
        await tx.$executeRaw`UPDATE "Estimate" SET "autoNote" = ${json}, "autoBase" = ${base} WHERE "id" = ${est.id} AND "companyId" = ${await currentCompanyId()}`;
      }
    },
    { timeout: 30000 },
  );

  return { estimate: est, created, updated, changes };
}

/**
 * A draft that has the takeoff on it updates itself whenever it's opened: new prices
 * (an unlocked job follows the Item List) and new quantities. Locked estimates, and
 * sent or approved ones, never change.
 */
export async function refreshDraftFromTakeoff(projectId: string, estimateId: string) {
  const est = await db.estimate.findFirst({
    where: { id: estimateId, projectId },
    select: {
      status: true,
      lockedAt: true,
      items: {
        where: {
          OR: [{ takeoffRollup: { not: null } }, { takeoffConditionId: { not: null } }],
        },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!est || est.status !== "DRAFT" || est.lockedAt) return null;
  // A draft without the takeoff on it yet picks it up too — once the job has a takeoff.
  if (!est.items.length && !(await db.takeoffCondition.count({ where: { projectId } }))) return null;
  // The job's lumber lines: worked out again only if something they come from changed.
  const { syncAutoItemsIfChanged } = await import("./walls");
  await syncAutoItemsIfChanged(projectId);
  return syncTakeoffToEstimate(projectId, estimateId);
}

/** A new draft estimate starts with the job's takeoff on it (nothing to compare with yet, so no note). */
export async function fillFromTakeoff(projectId: string, estimateId: string) {
  if (!(await db.takeoffCondition.count({ where: { projectId } }))) return null;
  const { syncAutoItems } = await import("./walls");
  await syncAutoItems(projectId);
  return syncTakeoffToEstimate(projectId, estimateId, { quiet: true });
}

// --- "Put back what I bid" ---------------------------------------------------------------

type EstimateRows = { items: EstimateItem[]; specs: EstimateSpec[] };

/** The estimate's lines and spec items as saved — kept when the takeoff first changes them. */
function estimateBase(est: EstimateRows) {
  return JSON.stringify({ items: est.items, specs: est.specs });
}

function parseBase(json: string | null | undefined): EstimateRows | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as EstimateRows;
    return v && Array.isArray(v.items) && Array.isArray(v.specs) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Locks a draft after the takeoff changed it. Put back (`keep` false): the estimate goes
 * back exactly to how it was last saved (quantities, prices, lines the takeoff added or
 * removed) first, so a bid you already gave doesn't move. Keep: the changes stay.
 */
export async function lockAfterAutoChanges(projectId: string, estimateId: string, keep: boolean) {
  const est = await db.estimate.findFirst({
    where: { id: estimateId, projectId },
    include: {
      items: { select: { id: true } },
      specs: { select: { id: true } },
    },
  });
  if (!est) throw new Error("Estimate not found");
  if (est.status !== "DRAFT") throw new Error("Only draft estimates update automatically");
  const base = keep ? null : parseBase(est.autoBase);
  if (!keep && !base) throw new Error("No saved copy is available to restore. These changes were made before this option existed.");

  await db.$transaction(
    async (tx) => {
      if (base) {
        // Things deleted since (an Item List item, a takeoff, a cost code): the line keeps everything else.
        const ids = (vals: (string | null)[]) => Array.from(new Set(vals.filter((v): v is string => !!v)));
        const has = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
        const [codes, mats, conds, tItems, sels] = await Promise.all([
          tx.costCode
            .findMany({
              where: { id: { in: ids(base.items.map((i) => i.costCodeId)) } },
              select: { id: true },
            })
            .then(has),
          tx.materialItem
            .findMany({
              where: {
                id: { in: ids(base.items.map((i) => i.materialItemId)) },
              },
              select: { id: true },
            })
            .then(has),
          tx.takeoffCondition
            .findMany({
              where: {
                id: { in: ids(base.items.map((i) => i.takeoffConditionId)) },
              },
              select: { id: true },
            })
            .then(has),
          tx.takeoffAssemblyItem
            .findMany({
              where: {
                id: { in: ids(base.items.map((i) => i.takeoffItemId)) },
              },
              select: { id: true },
            })
            .then(has),
          tx.selection
            .findMany({
              where: { id: { in: ids(base.specs.map((s) => s.selectionId)) } },
              select: { id: true },
            })
            .then(has),
        ]);
        const ok = (set: Set<string>, id: string | null) => (id && set.has(id) ? id : null);
        const specIds = new Set(base.specs.map((s) => s.id));
        const itemIds = new Set(base.items.map((i) => i.id));

        for (const { id, ...s } of base.specs) {
          const data = {
            ...s,
            estimateId,
            requestedBy: s.requestedBy ? new Date(s.requestedBy) : null,
            createdAt: new Date(s.createdAt),
            selectionId: ok(sels, s.selectionId),
          };
          await tx.estimateSpec.upsert({
            where: { id },
            update: data,
            create: { ...data, id },
          });
        }
        const goneItems = est.items.filter((i) => !itemIds.has(i.id)).map((i) => i.id);
        if (goneItems.length)
          await tx.estimateItem.deleteMany({
            where: { id: { in: goneItems } },
          });
        for (const { id, ...i } of base.items) {
          const data = {
            ...i,
            estimateId,
            specId: i.specId && specIds.has(i.specId) ? i.specId : null,
            costCodeId: ok(codes, i.costCodeId),
            materialItemId: ok(mats, i.materialItemId),
            takeoffConditionId: ok(conds, i.takeoffConditionId),
            takeoffItemId: ok(tItems, i.takeoffItemId),
          };
          await tx.estimateItem.upsert({
            where: { id },
            update: data,
            create: { ...data, id },
          });
        }
        const goneSpecs = est.specs.filter((s) => !specIds.has(s.id)).map((s) => s.id);
        if (goneSpecs.length)
          await tx.estimateSpec.deleteMany({
            where: { id: { in: goneSpecs } },
          });
      }
      // A normal update (new "updated" time): the sheet reloads with what's saved now.
      await tx.estimate.update({
        where: { id: estimateId },
        data: {
          lockedAt: est.lockedAt ?? new Date(),
          autoNote: null,
          autoBase: null,
        },
      });
    },
    { timeout: 60000 },
  );
  return { estimate: est, restored: !!base };
}

export type PriceCheck = {
  unpriced: { name: string; quantity: number; unit: string }[];
  /** Item List prices on this job past their cost code's recheck time: name and when it was checked. */
  stale: string[];
};

/** Before a proposal goes out: takeoff items with no price (they'd go in at $0), and prices due for a recheck. */
export async function takeoffPriceCheck(projectId: string): Promise<PriceCheck> {
  const unpriced: PriceCheck["unpriced"] = [];
  // Lines that follow the Item List's price (not "this job only"): the ones a stale list price reaches.
  const following = new Map<string, string>();
  for (const c of await loadConditions(projectId)) {
    const totals = conditionTotals(c);
    for (const l of conditionEstimateLines(c, totals))
      if (l.quantity > 0 && !(l.unitCost > 0))
        unpriced.push({
          name: l.description,
          quantity: l.quantity,
          unit: l.unit,
        });
    for (const i of c.items)
      if (!i.pricePinned && i.materialItem && !following.has(i.materialItem.id) && assemblyQuantity(i, totals.metrics, totals.cutList, totals.wall) > 0)
        following.set(i.materialItem.id, i.materialItem.name);
  }
  const stale = await stalePrices([...following.keys()]);
  return {
    unpriced,
    stale: [...stale].map(([id, note]) => `${following.get(id)} — ${note}`),
  };
}
