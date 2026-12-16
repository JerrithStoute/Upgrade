"use client";

import { actionMessage } from "@/lib/action-message";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Hand,
  Minus,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  Spline,
  Pencil,
  RotateCw,
  Ruler,
  RulerDimensionLine,
  Scaling,
  TriangleAlert,
  Trash2,
  ZoomIn,
  ZoomOut,
  Tag,
  Magnet,
  Printer,
  ClipboardList,
  Sigma,
  Undo2,
  Redo2,
  ScanSearch,
  ChevronDown,
  GripVertical,
  WandSparkles,
  DoorOpen,
  PaintBucket,
  Scissors,
  Merge as Combine,
  Plus,
  Eraser,
  Search,
  Library,
  ListChecks,
  X,
} from "lucide-react";
import { Button, buttonClasses } from "@/components/ui";
import { LibraryPicker, type LibrarySaveData } from "./library-picker";
import { recommendScale, type ScaleRecommendation } from "@/lib/scale-recommend";
import { cn, money, num } from "@/lib/utils";
import {
  CONDITION_TYPE_LABELS,
  PDF_UNITS_PER_INCH,
  PRESET_SCALES,
  DEFAULT_STOCK_LENGTHS,
  parseMemberSize,
  centroid,
  dist,
  feetInches,
  firstEdgeAngle,
  framingMembers,
  hipLength,
  beamLabel,
  beamOptions,
  inchesText,
  isCountType,
  isUnitType,
  doorSizeCode,
  arcPath,
  polygonArea,
  shapePath,
  memberThickness,
  parseStockLengths,
  stockPieces,
  measurementMetrics,
  metricUnit,
  polylineLength,
  type ConditionType,
  type MetricKey,
  type Pt,
} from "@/lib/takeoff";
import { PlanCanvas, renderPatchGray, renderSheetGray, sheetLinesAndText } from "./plan-canvas";
import type { DoorSwing, FillShape } from "./pdf-vectors";
import { AutoCountPanel, FoundMarkers, autoCountPlan, newAutoCount, type AutoCount } from "./auto-count";
import { drawnStud } from "./wall-find";
import { WALL_DETECT_VERSION, findWalls, kindFromName } from "@/lib/wall-detect";
import { cutArea, cutLine, mergeAreas, withoutExisting } from "@/lib/deduct";

/** Total length of runs (plan units). */
const runsLf = (runs: Pt[][]) => runs.reduce((s, r) => s + r.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0), 0);
import { ROOM_DETECT_VERSION, houseOutsideMap, splitOutlineAlong, type RoomFindResult } from "@/lib/room-detect";
import { addPoint, breakAt as breakLine, breakOff, deletePiece, pieceAt, nearestEdge as edgeNear, removePoint, type Line } from "@/lib/line-pieces";
import { looksLikeFloorPlan } from "@/lib/room-detect/sheet-kind";
import { RoomFinder } from "./room-find";
import { RoomAi } from "./room-ai";
import { aiFence, hybridRoom } from "@/lib/room-ai";
import { closingLines, findStairs, glassLines, offGlass, squareUp, type FillMask } from "@/lib/picture-lines";
import { aiWallAt, keepAi2x6, runsFt } from "@/lib/room-ai/walls";
import type { PDFPageProxy } from "pdfjs-dist";
import { areaJoists, bayAt, bayOutline, breakAt, joistGroupText, memberAt, pieceLine, throughAt } from "./joist-labels";
import type { MemberPiece } from "@/lib/joist-pieces";
import { searchSheet } from "./symbol-search";
import { RevisionOverlay, type DiffMap } from "./revision-overlay";
import { BringForwardPanel, ComparePanel, type RevisionInfo } from "./revision-panels";
import { NO_ALIGN, alignAngle, alignFromPairs, alignScale, applyAlign, composeAlign, pairSheets, parseAlign, type Align } from "@/lib/revisions";
import { middleOf, parseUpperFloor, pickFloor, placedWalls, placement, snapPlacement, type UpperFloor } from "@/lib/upper-floor";
import { UpperFloorButton, UpperFloorLayer, UpperFloorPlacing } from "./upper-floor";
import {
  clutterText,
  cropGray,
  cutPatch,
  eraseClutter,
  leavingLines,
  lookPatches,
  LOOK_FROM,
  planTiles,
  sampleWords,
  sharpSample,
  sharpScale,
  symbolBox,
  verifyMatch,
  type Box,
  type Clutter,
} from "@/lib/symbol-match";
import { findDimensions } from "@/lib/room-detect";
import { OPENING_DETECT_VERSION, findOpening } from "@/lib/opening-detect";
import { buildSnapIndex, findSnap, type SnapHit } from "./snap";
import { ConditionDrawer, type DrawerCondition } from "./condition-drawer";
import { NewTakeoffMenu } from "./new-takeoff-menu";
import { TotalsPanel, type PanelView, type TotalsPanelData } from "./totals-panel";
import type { DoorChoice, UnitCodes } from "./door-picker";
import { UnitBidList, UnitListPanel } from "./unit-list-panel";
import type { UnitKind, UnitPart } from "@/lib/unit-parts";
import type { CodeRules } from "@/lib/code-groups";
import type { MemberSizeOption } from "../../_components/condition-form";
import type { ItemOption } from "../../_components/assembly-form";
import {
  bringTakeoffsForward,
  saveSheetAlign,
  createCountMarkers,
  deleteMeasurements,
  createMeasurement,
  logAreaFind,
  logWallFind,
  logOpeningFind,
  addJobUnit,
  setJobUnits,
  addUnitChoice,
  addUnitPart,
  removeJobUnitLine,
  type JobUnitLine,
  createShapes,
  deleteMeasurement,
  initPlanPages,
  renameSheet,
  setSheetScale,
  updateMeasurement,
  copyConditionForShape,
  discardShapeCopy,
  deleteConditionShapes,
  restoreShapes,
  reorderConditions,
  pullFromLibrary,
  saveUpperFloor,
  sheetWalls,
  setJoistSections,
} from "../../actions";
import { JoistChip, type ChipState } from "./joist-chip";

type ViewerCondition = {
  id: string;
  name: string;
  type: string;
  color: string;
  metric: string;
  unit: string;
  pitch: number;
  pitchMode: string;
  pitch2: number | null;
  height: number;
  depth: number;
  spacing: number;
  overhang: number;
  memberSize: string | null;
  stockLengths: string | null;
  /** Beams: bearing and plies (JSON). */
  options?: string | null;
  memberWidthIn: number | null;
  boardFeetPerLf: number | null;
  soldAs: string | null;
  total: number;
  sheetTotal: number;
  /** Measured for information only (not on the estimate). */
  referenceOnly: boolean;
  unassignedDoors: number; // Doors: markers with no door picked yet
  /** Shapes it has on every sheet (for "Clear takeoff"). */
  shapeCount?: number;
  /** Joists/rafters sized by a span table (its name), and the family of takeoffs it shares (one per size). */
  spanTable?: string | null;
  sizeGroup?: string | null;
};

type ViewerMeasurement = {
  id: string;
  conditionId: string;
  points: Pt[];
  isDeduction: boolean;
  angle: number;
  pitch?: number | null; // this shape's own pitch (null = the condition's)
  pitch2?: number | null;
  height?: number | null; // Linear: this line's own wall height (null = the takeoff's)
  arcs?: number[]; // indexes of arc points (the curve passes through them)
  holes?: Pt[][]; // Areas: the holes deducted out of it
  materialItemId?: string | null; // Doors: which door this marker is
  cased?: boolean | null; // Windows: cased or not (null = cased)
  sizeLocked?: boolean; // span-table joists/rafters: you picked its size yourself
  /** Joists broken at walls / split by size: each joist's pieces and the takeoff each is ordered under (joist-pieces.ts). */
  memberPieces?: MemberPiece[][];
  /** Joists: your calls on single bays (joist-sections.ts). */
  sections?: string | null;
  pending?: boolean;
};

/** Find area on a sheet it can't read (said on the click, and in the tool's help line once known). */
const UNREADABLE = "Find area can't read this plan. Use Measure.";

type Tool = "select" | "measure" | "calibrate" | "pan" | "ruler" | "autocount" | "findwalls" | "findarea" | "findopenings";

/** A takeoff in your templates (the Library), to pull onto the job. */
export type LibraryTakeoff = { id: string; name: string; type: string; color: string; template: string; templateId: string; items: number };

// "Show all job takeoffs" in the takeoff list (instead of just this page's), remembered per browser.
const SHOW_ALL_KEY = "takeoff.showAllTakeoffs";
const SHOW_ALL_EVENT = "takeoff-show-all";
function readShowAll() {
  try {
    return localStorage.getItem(SHOW_ALL_KEY) === "1";
  } catch {
    return false;
  }
}
function writeShowAll(on: boolean) {
  try {
    localStorage.setItem(SHOW_ALL_KEY, on ? "1" : "0");
  } catch {
    /* storage blocked: just this page */
  }
  window.dispatchEvent(new Event(SHOW_ALL_EVENT));
}
function subscribeShowAll(cb: () => void) {
  window.addEventListener(SHOW_ALL_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SHOW_ALL_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const NO_IDS = new Set<string>();

/** Windows: cased (trimmed) or not. */
function CasedSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="text-[10px] font-semibold uppercase text-slate-500">Trim</span>
      <div role="radiogroup" aria-label="Cased" className="inline-flex overflow-hidden rounded-md border border-slate-300 text-[11px]">
        {[
          [true, "Cased"],
          [false, "Not cased"],
        ].map(([v, label]) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v as boolean)}
            className={cn("px-2 py-1 font-medium", value === v ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50")}
          >
            {label as string}
          </button>
        ))}
      </div>
    </div>
  );
}

// Framing labels on/off, remembered per browser.
const LABELS_KEY = "takeoff.framingLabels";
const LABELS_EVENT = "takeoff-labels";
/** Labels on the plan: "joists" (what each joist area uses — the default), "all" (every takeoff), or "none". */
type LabelMode = "joists" | "all" | "none";
function readLabels(): LabelMode {
  try {
    const v = localStorage.getItem(LABELS_KEY);
    return v === "0" || v === "none" ? "none" : v === "all" ? "all" : "joists";
  } catch {
    return "joists";
  }
}
function writeLabels(mode: LabelMode) {
  try {
    localStorage.setItem(LABELS_KEY, mode);
  } catch {
    /* storage blocked — the toggle just won't be remembered */
  }
  window.dispatchEvent(new Event(LABELS_EVENT));
}
// Snapping to the plan's lines on/off, remembered per browser.
const SNAP_KEY = "takeoff.snap";
function readSnap() {
  try {
    return localStorage.getItem(SNAP_KEY) !== "0";
  } catch {
    return true;
  }
}
function writeSnap(on: boolean) {
  try {
    localStorage.setItem(SNAP_KEY, on ? "1" : "0");
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(LABELS_EVENT));
}
const SNAP_PX = 14; // how close (screen px) the pointer must be to snap

/** Everything needed to (re)create a shape — for undo / redo and copy / paste. */
type ShapeData = {
  sheetId: string;
  conditionId: string;
  points: Pt[];
  isDeduction: boolean;
  angle: number;
  pitch: number | null;
  pitch2: number | null;
  height?: number | null;
  arcs?: number[];
  holes?: Pt[][];
  materialItemId?: string | null;
  cased?: boolean | null;
};
type ShapePatch = {
  angle?: number;
  isDeduction?: boolean;
  conditionId?: string;
  pitch?: number | null;
  pitch2?: number | null;
  height?: number | null; // Linear: this line's own wall height (null = the takeoff's)
  points?: Pt[];
  arcs?: number[]; // sent with points
  holes?: Pt[][]; // sent with points: an area's holes (left out = the ones it has)
  materialItemId?: string | null; // Doors: which door
  cased?: boolean | null; // Windows
  sizeLocked?: boolean; // span-table joists/rafters: false = sized by the table again
};
type HistoryEntry =
  | { kind: "create"; id: string; data: ShapeData }
  | { kind: "delete"; id: string; data: ShapeData }
  | { kind: "update"; id: string; before: ShapePatch; after: ShapePatch }
  // Auto-count: many markers added at once, undone together.
  | {
      kind: "createMany";
      ids: string[];
      conditionId: string;
      markers: { sheetId: string; x: number; y: number }[];
      materialItemId: string | null;
      cased: boolean | null;
    }
  // Many shapes deleted (drag-selected, a cleared takeoff) or changed at once, undone together.
  | { kind: "deleteMany"; label: string; ids: string[]; data: ShapeData[] }
  // Many shapes added at once (Find walls), undone together.
  | { kind: "addMany"; label: string; ids: string[]; data: ShapeData[] }
  | { kind: "updateMany"; label: string; changes: { id: string; before: ShapePatch; after: ShapePatch }[] }
  // One shape swapped for others (an area split in two), undone together.
  | { kind: "replace"; label: string; removedIds: string[]; removed: ShapeData[]; addedIds: string[]; added: ShapeData[] };

// Totals / Material list panel: which view is open ("" = closed), remembered per browser.
const PANEL_KEY = "takeoff.panel";
function readPanel(): PanelView | "" {
  try {
    const v = localStorage.getItem(PANEL_KEY);
    return v === "totals" || v === "materials" ? v : "";
  } catch {
    return "";
  }
}
function writePanel(v: PanelView | "") {
  try {
    localStorage.setItem(PANEL_KEY, v);
  } catch {
    /* storage blocked — the panel just won't be remembered */
  }
  window.dispatchEvent(new Event(LABELS_EVENT));
}
// Takeoffs hidden on the plan, remembered per job (in this browser).
const HIDDEN_KEY = "takeoff.hidden.";
// Plan rotation (view only — measurements stay as drawn), remembered per sheet.
const ROTATION_KEY = "takeoff.rotation.";
function readRotation(sheetKey: string): number {
  try {
    const v = Number(localStorage.getItem(ROTATION_KEY + sheetKey));
    return v === 90 || v === 180 || v === 270 ? v : 0;
  } catch {
    return 0;
  }
}
function writeRotation(sheetKey: string, deg: number) {
  try {
    if (deg) localStorage.setItem(ROTATION_KEY + sheetKey, String(deg));
    else localStorage.removeItem(ROTATION_KEY + sheetKey);
  } catch {
    /* storage blocked — the rotation just won't be remembered */
  }
  window.dispatchEvent(new Event(LABELS_EVENT));
}
function subscribeLabels(cb: () => void) {
  window.addEventListener(LABELS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(LABELS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
const CLOSE_PX = 22; // screen px to snap onto the first point and close a shape — a generous target

const EDGE_PICK_PX = 12; // how close (screen px) the pointer must be to pick a wall

/** Horizontal (0) or vertical (90°), whichever is closer to `angle`. */
function nearestAxis(angle: number) {
  return Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle)) ? 0 : Math.PI / 2;
}

/** Direction of edge `i` of a closed outline. */
function edgeAngle(pts: Pt[], i: number) {
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Index of the outline edge nearest `p`, if within `max` page units. */
function nearestEdge(pts: Pt[], p: Pt, max: number): number | null {
  let best: number | null = null;
  let bestD = max;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    const d = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

function minPoints(type: string) {
  return isCountType(type) ? 1 : isLineType(type) ? 2 : 3;
}

/** Shapes that can have curved (arc) segments. */
function canArc(type: string) {
  return !isCountType(type) && type !== "OPENING";
}

/** Shapes drawn as lines (not closed outlines). */
function isLineType(type: string) {
  return type === "LINEAR" || type === "HIP_VALLEY" || type === "BEAM" || type === "WALL" || type === "OPENING";
}

/** Joists/rafters and hips/valleys take a pitch per shape; beams are level. */
function hasShapePitch(type: string) {
  return type === "FRAMING" || type === "HIP_VALLEY";
}

/** "6" → 6, "" → null (use the condition's pitch). */
/** A wall height typed in feet; blank (or 0) = use the takeoff's. */
function heightOrNull(text: string | undefined) {
  const n = Number((text ?? "").trim());
  return (text ?? "").trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

function pitchOrNull(text: string) {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function PlanViewer({
  aiOn,
  projectId,
  plan,
  plans,
  pageNumber,
  sheet,
  sheets,
  conditions,
  measurements,
  editor,
  totalsPanel,
  doors,
  windows,
  jobWindows,
  jobDoors,
  unitLists,
  unitCounts,
  codeAlert,
  countMarkers,
  revision,
  library,
  menu,
  notice,
  noticeAt,
}: {
  /** The plan-reading AI is on (the server has its models — src/lib/ai-read). */
  aiOn: boolean;
  projectId: string;
  plan: {
    id: string;
    name: string;
    kind: string;
    pageCount: number | null;
    fileUrl: string;
  };
  /** Every plan set on the job with its sheets (for the one sheet picker). */
  plans: { id: string; name: string; revision: number; replaced: boolean; sheets: { pageNumber: number; name: string; scaled: boolean; count: number }[] }[];
  pageNumber: number;
  sheet: {
    id: string;
    name: string;
    unitsPerFoot: number | null;
    scaleLabel: string | null;
    prevSheetId: string | null; // the sheet it replaces in the previous revision
    align: string | null; // how that old sheet lines up with this one
    upperFloor: string | null; // the floor above, laid over this sheet (src/lib/upper-floor.ts)
  } | null;
  sheets: {
    id: string;
    prevSheetId: string | null;
    pageNumber: number;
    name: string;
    scaled: boolean;
    unitsPerFoot: number | null;
    count: number;
  }[];
  /** Every count / door / window marker on this plan's sheets (auto-count skips spots already counted). */
  countMarkers: { sheetId: string; conditionId: string; x: number; y: number }[];
  /** Where this plan set sits among its revisions. */
  revision: RevisionInfo;
  /** Every takeoff in your templates — pulled onto the job from the takeoff search. */
  library: LibraryTakeoff[];
  /** For saving the job's takeoffs into the Library (admins): its templates, how many takeoffs. */
  menu: LibrarySaveData;
  /** A note to show on arrival (e.g. "Added 4 takeoffs from the template"). */
  notice?: string | null;
  /** When it was sent: the same note again (saved twice) shows again. */
  noticeAt?: string;
  conditions: ViewerCondition[];
  measurements: ViewerMeasurement[];
  /** The condition edit panel, when open (?cond=<id> or ?cond=new). */
  /** Totals and Material List for the side panel (refreshed after every change). */
  totalsPanel: TotalsPanelData;
  /** Doors on the Item List (category Doors, with a size) for the Doors takeoff. */
  doors: DoorChoice[];
  /** Windows on the Item List (category Windows, with a size) for the Windows takeoff. */
  windows: DoorChoice[];
  /** The job's windows: what a window is described by (Catalog → Windows), how many of each on the whole job (the bid list). */
  jobWindows: { parts: UnitPart[]; counts: Record<string, number> };
  /** The job's doors, like its windows. */
  jobDoors: { parts: UnitPart[]; counts: Record<string, number> };
  /** Each Windows / Doors takeoff's own short list to pick from (keys 1–9), by takeoff id. */
  unitLists: Record<string, JobUnitLine[]>;
  /** How many of each window / door each of those takeoffs has, by takeoff id. */
  unitCounts: Record<string, Record<string, number>>;
  /** Cost codes and the remembered "same code for all …" answers, for new doors / windows. */
  codes: UnitCodes;
  /** "3 items need a cost code" — floats over the plan's corner when there are any. */
  codeAlert?: React.ReactNode;
  editor: {
    condition: DrawerCondition | null;
    costCodes: { id: string; code: string | null; name: string }[];
    codeRules: CodeRules;
    memberSizes: MemberSizeOption[];
    items: ItemOption[];
    nextColor: string;
    /** Admins: takeoff templates a new takeoff can also go into. */
    toolbox?: { id: string; name: string }[];
    /** Catalog → Span tables, for joists / rafters sized by span. */
    spanTables?: { id: string; name: string; use: string }[];
    /** A new takeoff: the type picked from New takeoff ▾. */
    newType?: ConditionType;
    /** Just made by Change items, not saved yet (?fresh=1). */
    fresh?: boolean;
  } | null;
}) {
  const router = useRouter();
  const base = `/projects/${projectId}/takeoff`;
  const viewerHref = `${base}/${plan.id}?page=${pageNumber}`;
  const editHref = (conditionId: string) => `${viewerHref}&cond=${conditionId}`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [saving, startTransition] = useTransition();
  const savingRef = useRef(saving);
  savingRef.current = saving;
  const queuedHistory = useRef<("undo" | "redo")[]>([]);
  // After saves: the server finishes the job's lumber lines and joist sizes in the background;
  // "Saving…" stays up until that's done, then the plan refreshes with the results.
  const [catchingUp, setCatchingUp] = useState(false);
  const wasSaving = useRef(false);
  const settleRound = useRef(0);
  // Before the screen is drawn, so the tag goes straight from "Saving…" to "Updating totals…".
  useLayoutEffect(() => {
    if (saving) {
      wasSaving.current = true;
      return;
    }
    if (!wasSaving.current) return;
    wasSaving.current = false;
    const round = ++settleRound.current;
    setCatchingUp(true);
    fetch(`/api/takeoff/settled?project=${encodeURIComponent(projectId)}`, { cache: "no-store" })
      .catch(() => {})
      .finally(() => {
        if (round !== settleRound.current) return;
        router.refresh();
        setCatchingUp(false);
      });
  }, [saving, projectId, router]);
  // Leaving while a save is still on its way would lose it: the browser asks first.
  useEffect(() => {
    if (!saving) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [saving]);

  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitted, setFitted] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [activeId, setActiveId] = useState<string | null>(() => conditions.find((c) => measurements.some((m) => m.conditionId === c.id))?.id ?? null);
  const [deduct, setDeduct] = useState(false);
  const [draft, setDraft] = useState<Pt[]>([]);
  // Arcs while drawing: which draft points are arc points, and whether the next click is one.
  const [draftArcs, setDraftArcs] = useState<number[]>([]);
  const [arcNext, setArcNext] = useState(false);
  const [doorPanelMin, setDoorPanelMin] = useState(false);
  const [nextCardMin, setNextCardMin] = useState(false);
  // Windows: whether the next window placed is cased, per Windows takeoff (cased unless switched off).
  const [casedPick, setCasedPick] = useState<Record<string, boolean>>({});
  // Each Windows / Doors takeoff's list as last saved — one added shows at once; the page's copy follows.
  const [lists, setLists] = useState(unitLists);
  const [listsFrom, setListsFrom] = useState(unitLists);
  if (listsFrom !== unitLists) {
    setListsFrom(unitLists);
    setLists(unitLists);
  }
  const listOf = (conditionId: string | null | undefined) => (conditionId ? lists[conditionId] : undefined) ?? [];
  // A window / door's number on its takeoff's list, by takeoff.
  const lineNos = useMemo(() => new Map(Object.entries(lists).map(([c, ls]) => [c, new Map(ls.map((l, i) => [l.id, i + 1]))])), [lists]);
  // The bid lists: every Windows / Doors takeoff's lines together, in the takeoff list's order.
  const bidLines = (type: "WINDOW" | "DOOR") => {
    const out = new Map<string, JobUnitLine>();
    for (const c of conditions) if (c.type === type) for (const l of listOf(c.id)) if (!out.has(l.id)) out.set(l.id, l);
    return [...out.values()];
  };
  const [windowBids, setWindowBids] = useState(false);
  const [windowBidsMin, setWindowBidsMin] = useState(false);
  const setListOf = (conditionId: string, lines: JobUnitLine[]) => setLists((cur) => ({ ...cur, [conditionId]: lines }));
  const addUnit = (kind: UnitKind, conditionId: string) => async (u: { size: string; values: Record<string, string>; replace?: string | null }) => {
    const r = await addJobUnit({ projectId, conditionId, kind, ...u });
    if (r.ok) {
      setListOf(conditionId, r.lines);
      router.refresh();
    }
    return r;
  };
  const setUnits = (kind: UnitKind, conditionId: string) => async (change: { lines?: string[] }) => {
    if (change.lines) {
      const was = listOf(conditionId);
      setListOf(conditionId, change.lines.map((id) => was.find((l) => l.id === id)!).filter(Boolean));
    }
    try {
      await setJobUnits({ projectId, conditionId, kind, ...change });
    } catch (e) {
      setError(actionMessage(e, `The ${kind} list was not saved.`));
    }
  };
  // What a window / door is described by (a choice added while adding one shows at once).
  const [winParts, setWinParts] = useState(jobWindows.parts);
  const [winPartsFrom, setWinPartsFrom] = useState(jobWindows.parts);
  if (winPartsFrom !== jobWindows.parts) {
    setWinPartsFrom(jobWindows.parts);
    setWinParts(jobWindows.parts);
  }
  const [doorParts, setDoorParts] = useState(jobDoors.parts);
  const [doorPartsFrom, setDoorPartsFrom] = useState(jobDoors.parts);
  if (doorPartsFrom !== jobDoors.parts) {
    setDoorPartsFrom(jobDoors.parts);
    setDoorParts(jobDoors.parts);
  }
  const addChoice = (kind: UnitKind) => async (key: string, value: string) => {
    const r = await addUnitChoice({ kind, key, value });
    if (r.ok) (kind === "window" ? setWinParts : setDoorParts)(r.parts);
    return r;
  };
  const addPart = (kind: UnitKind) => async (name: string, as: "pick" | "yesno") => {
    const r = await addUnitPart({ kind, name, as });
    if (r.ok) (kind === "window" ? setWinParts : setDoorParts)(r.parts);
    return r;
  };
  const removeUnitLine = (kind: "door" | "window", conditionId: string) => (line: { id: string; name: string }, placed: number) => {
    const here = shapes.filter((m) => m.materialItemId === line.id && m.conditionId === conditionId && !m.pending).map((m) => m.id);
    const elsewhere = placed - here.length;
    if (
      !window.confirm(
        `Remove ${line.name} from the list, and its ${placed} ${kind}${placed === 1 ? "" : "s"} from the plan?` +
          (elsewhere > 0 ? ` (${elsewhere} on other sheets can't be undone.)` : ""),
      )
    )
      return;
    if (here.length) removeMany(here);
    startTransition(async () => {
      try {
        const r = await removeJobUnitLine({ projectId, conditionId, kind, id: line.id, except: here });
        if (r.ok) setListOf(conditionId, r.lines);
        router.refresh();
      } catch (e) {
        setError(actionMessage(e, `The ${kind} was not removed.`));
      }
    });
  };
  const [doorBids, setDoorBids] = useState(false);
  const [doorBidsMin, setDoorBidsMin] = useState(false);
  // Doors: the door the next click places, per Doors takeoff (starts as the last one used there).
  const [doorPick, setDoorPick] = useState<Record<string, string | null>>(() => {
    const last: Record<string, string | null> = {};
    for (const m of measurements) if (m.materialItemId) last[m.conditionId] = m.materialItemId;
    return last;
  });
  const resetDraft = () => {
    setDraft([]);
    setDraftArcs([]);
    setArcNext(false);
  };
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Joist bays picked inside the selected joist area (joist-sections.ts), and where the last press on a shape was (a drag isn't a click).
  const [bays, setBays] = useState<{ id: string; keys: string[] } | null>(null);
  // The bay under the pointer in the picked joist area — outlined lightly, so you see what a click picks.
  const [hoverBay, setHoverBay] = useState<string | null>(null);
  // The little control on the plan where you clicked a joist area: a bay's size, or a break (joist-chip.tsx).
  const [chip, setChip] = useState<(ChipState & { id: string }) | null>(null);
  // A picked line or area: the chip at the click on one of its edges (a wall piece: Break off, Delete,
  // + Point; an area: ✂ Split, + Point); then splitting an area — the split line's clicks so far
  // (right-click or Enter finishes it, like measuring a wall).
  const [edgeChip, setEdgeChip] = useState<{ id: string; at: Pt; edge: number } | null>(null);
  // A point of the picked shape clicked (not dragged): Remove point / Break here.
  const [pointChip, setPointChip] = useState<{ id: string; index: number } | null>(null);
  const [splitting, setSplitting] = useState<{ id: string; pts: Pt[] } | null>(null);
  // The length of the member under the mouse (a rafter, hip, beam, wall…) — a small tag that follows it.
  const [hoverTip, setHoverTip] = useState<{ text: string; at: Pt } | null>(null);
  const pressAt = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (bays && bays.id !== selectedId) setBays(null);
    if (chip && chip.id !== selectedId) setChip(null);
    if (edgeChip && edgeChip.id !== selectedId) setEdgeChip(null);
    if (pointChip && pointChip.id !== selectedId) setPointChip(null);
  }, [bays, chip, edgeChip, pointChip, selectedId]);
  // Several shapes at once (drag a box, or Shift+click). One shape picked is `selectedId` (it can be edited).
  const [multi, setMulti] = useState<string[]>([]);
  // Two areas picked with Shift+click: the Merge chip, where the second was clicked.
  const [mergeChip, setMergeChip] = useState<Pt | null>(null);
  useEffect(() => {
    if (mergeChip && multi.length !== 2) setMergeChip(null);
  }, [mergeChip, multi]);
  const [boxSel, setBoxSel] = useState<{ a: Pt; b: Pt; add: boolean } | null>(null);
  // "Clear takeoff": asking which sheets.
  const [clearing, setClearing] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // The takeoffs you hid stay hidden next time you open this job's plans (remembered in this
  // browser). Shapes wait for that to load, so they don't all flash on first.
  const [hiddenReady, setHiddenReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY + projectId) ?? "[]");
      if (Array.isArray(saved)) setHidden(new Set(saved.filter((x): x is string => typeof x === "string")));
    } catch {
      /* storage blocked: everything shows */
    }
    setHiddenReady(true);
  }, [projectId]);
  useEffect(() => {
    if (!hiddenReady) return;
    try {
      if (hidden.size) localStorage.setItem(HIDDEN_KEY + projectId, JSON.stringify([...hidden]));
      else localStorage.removeItem(HIDDEN_KEY + projectId);
    } catch {
      /* storage blocked: it just won't be remembered */
    }
  }, [hidden, hiddenReady, projectId]);
  const [pending, setPending] = useState<ViewerMeasurement[]>([]);
  const [removing, setRemoving] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [calib, setCalib] = useState<Pt[]>([]);
  // Ruler: a quick distance on the plan, not saved and not tied to a condition.
  const [ruler, setRuler] = useState<Pt[]>([]);
  const [calibFeet, setCalibFeet] = useState("");
  const [calibInches, setCalibInches] = useState("");
  const [applyToPlan, setApplyToPlan] = useState(false);
  const [sheetName, setSheetName] = useState(sheet?.name ?? "");
  // "Find a takeoff": narrows the list as you type.
  const [findText, setFindText] = useState("");
  // The takeoff search under the name box: open while you're in it; ↑ / ↓ move through it.
  const [libraryOpen, setLibraryOpen] = useState(false);
  const showAll = useSyncExternalStore(subscribeShowAll, readShowAll, () => false);
  // Takeoffs picked onto this page this visit (nothing measured with them here yet) stay in the list.
  const [pulled, setPulled] = useState<{ sheetId: string | null; ids: Set<string> }>({ sheetId: sheet?.id ?? null, ids: new Set() });
  const [shiftHeld, setShiftHeld] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  // Framing direction: a new outline waiting for its member direction, or an existing shape being re-aimed.
  const [dirFor, setDirFor] = useState<{ points: Pt[]; arcs: number[]; conditionId: string } | { id: string } | null>(null);
  // Direction hovered in the chooser (preview), and "parallel to a wall" edge picking.
  const [dirPreview, setDirPreview] = useState<number | null>(null);
  const [edgePick, setEdgePick] = useState(false);
  const labelMode = useSyncExternalStore(subscribeLabels, readLabels, () => "joists" as LabelMode);
  // Every takeoff's labels (lengths, counts…) only on "All"; joist areas say what they use unless "Off".
  const showLabels = labelMode === "all";
  const joistLabels = labelMode !== "none";
  const panel = useSyncExternalStore(subscribeLabels, readPanel, () => "" as const);
  const sheetKey = sheet?.id ?? `${plan.id}:${pageNumber}`;
  const rotation = useSyncExternalStore(
    subscribeLabels,
    () => readRotation(sheetKey),
    () => 0,
  );
  const sideways = rotation === 90 || rotation === 270;
  /** A label angle (page space) turned so the text reads upright on screen at this rotation. */
  const readable = (deg: number) => {
    let d = (((deg + rotation) % 360) + 360) % 360;
    if (d > 90 && d <= 270) d -= 180;
    return d - rotation;
  };
  const togglePanel = (v: PanelView) => writePanel(panel === v ? "" : v);
  // Pitch for the next joist/rafter outline or hip/valley line; blank = the condition's.
  const [nextPitch, setNextPitch] = useState({
    forId: activeId,
    p1: "",
    p2: "",
  });
  if (nextPitch.forId !== activeId) setNextPitch({ forId: activeId, p1: "", p2: "" });
  // Linear: wall height for the next line, per takeoff — kept until you change it (blank = the takeoff's).
  const [nextHeight, setNextHeight] = useState<Record<string, string>>({});
  // Wall height being edited on the selected line.
  const [selHeight, setSelHeight] = useState<{ id: string | null; h: string }>({ id: null, h: "" });
  // Pitch being edited on the selected shape.
  const [selPitch, setSelPitch] = useState<{
    id: string | null;
    p1: string;
    p2: string;
  }>({ id: null, p1: "", p2: "" });
  // Snapping: the page's own line work, indexed for quick lookups; Alt turns it off while held.
  const snapOn = useSyncExternalStore(subscribeLabels, readSnap, () => true);
  const [altHeld, setAltHeld] = useState(false);
  const [vectors, setVectors] = useState<Float32Array | null>(null);
  // The sheet's filled shapes: a plan that fills its walls solid marks them (for Find area).
  const [fills, setFills] = useState<FillShape[]>([]);
  // Its door swings: Find area tells a door (closed off) from an open passage by them.
  const [doorSwings, setDoorSwings] = useState<DoorSwing[]>([]);
  // The sheet's recommended scale — only marked in the scale list; the contractor picks it (or not).
  const [scaleRec, setScaleRec] = useState<ScaleRecommendation | null>(null);
  // The scale the page's written dimensions measure (page units per foot), when they agree on one.
  const [dimsUpf, setDimsUpf] = useState<number | null>(null);
  const snapIndex = useMemo(() => (vectors && vectors.length ? buildSnapIndex(vectors) : null), [vectors]);
  // Find area works in the background (room-find.ts): the page never waits on a plan. A floor plan is read
  // ahead as soon as it opens (worked out from its doors — nobody's asked), so the first click is ready;
  // a sheet that can't be read is known before anyone clicks.
  const roomFinder = useRef<RoomFinder | null>(null);
  useEffect(() => () => roomFinder.current?.dispose(), []);
  const finder = () => (roomFinder.current ??= new RoomFinder());
  // The plan-reading AI (read on the server, src/lib/ai-read — on when it has its models): Find area checks its
  // clicks against a floor plan's reading once it's here.
  const roomAi = useRef<RoomAi | null>(null);
  const pdfPage = useRef<PDFPageProxy | null>(null);
  useEffect(() => () => roomAi.current?.dispose(), []);
  const [unreadableSheet, setUnreadableSheet] = useState<Float32Array | null>(null);
  // The sheet's drawing is a picture, its lines traced (plan-canvas): Find area is the AI's room, squared to them.
  const [pictureSheet, setPictureSheet] = useState(false);
  // (A picture sheet's every traced line, hairlines too, and the stairs read from them at a scale: kept out of rooms.)
  const pictureAll = useRef<Float32Array | null>(null);
  // (And where it's gray — a wall's poché, a cell per page unit: Find walls tells a stud wall from its brick by it.)
  const pictureFill = useRef<FillMask | null>(null);
  const filledAt = (x: number, y: number) => {
    const f = pictureFill.current;
    if (!f) return false;
    const i = Math.floor(x), j = Math.floor(y);
    return i >= 0 && j >= 0 && i < f.W && j < f.H && f.mask[j * f.W + i] === 1;
  };
  const pictureStairs = useRef<{ upf: number; all: Float32Array; boxes: Pt[][] } | null>(null);
  const sheetScale = sheet?.unitsPerFoot ?? null;
  useEffect(() => {
    // (A picture sheet traced to its walls only has no door leaves left to count: read as a plan anyway.)
    if (!vectors || !vectors.length || !sheetScale || !(pictureSheet || looksLikeFloorPlan(vectors, doorSwings, sheetScale))) return;
    let live = true;
    const f = (roomFinder.current ??= new RoomFinder());
    const key = f.sheet(vectors, fills, doorSwings);
    // The plan-reading AI's reading of the sheet, done on the server (asked for here, fetched once it's ready).
    const ai = aiOn && sheet ? (roomAi.current ??= new RoomAi()).read(projectId, sheet.id, vectors, sheetScale) : Promise.resolve();
    void f.prepare(key, sheetScale).then(async (readable) => {
      if (live && !readable) setUnreadableSheet(vectors);
      // …then what's outside the house, for Find walls (a porch's back wall reads as outside) — and, with the AI on,
      // which lines are wall faces (the line-reading AI, in the background helper).
      else if (readable) {
        await ai;
        const lines = roomAi.current?.on ? roomAi.current.lines : null;
        f.loadOutside(key, sheetScale, lines ? `/api/ai/lines?v=${encodeURIComponent(lines)}` : undefined);
      }
    });
    return () => {
      live = false;
    };
  }, [vectors, fills, doorSwings, sheetScale, pictureSheet, aiOn, projectId, sheet]);
  const sheetUnreadable = !!vectors && unreadableSheet === vectors;
  // One-click openings: the line growing from the click out to each jamb (a moment, then the opening's own mark), and
  // what was just added (a quick second click on the same opening, before it shows, adds nothing).
  const [openingSnap, setOpeningSnap] = useState<{ click: Pt; a: Pt; b: Pt; key: number } | null>(null);
  useEffect(() => {
    if (!openingSnap) return;
    const t = setTimeout(() => setOpeningSnap(null), 700);
    return () => clearTimeout(t);
  }, [openingSnap]);
  const recentOpenings = useRef<{ a: Pt; b: Pt; at: number }[]>([]);
  /** An opening already taken off here (any Openings / Headers takeoff on this sheet): never counted twice. */
  const openingTaken = (a: Pt, b: Pt) => {
    const inch = (unitsPerFoot ?? 0) / 12;
    const lines = [
      ...shapes.filter((m) => !m.isDeduction && condById.get(m.conditionId)?.type === "OPENING" && m.points.length >= 2).map((m) => [m.points[0], m.points[m.points.length - 1]]),
      ...recentOpenings.current.filter((r) => Date.now() - r.at < 3000).map((r) => [r.a, r.b]),
    ];
    return lines.some(([p, q]) => {
      const L = dist(p, q);
      if (!(L > 0)) return false;
      const [ux, uy] = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
      const along = (z: Pt) => (z[0] - p[0]) * ux + (z[1] - p[1]) * uy;
      const across = (z: Pt) => Math.abs((z[0] - p[0]) * -uy + (z[1] - p[1]) * ux);
      if (across(a) > 6 * inch || across(b) > 6 * inch) return false;
      const [s0, s1] = [along(a), along(b)].sort((x, y) => x - y);
      // (Overlapping most of either one.)
      return Math.min(s1, L) - Math.max(s0, 0) > 0.5 * Math.min(s1 - s0, L);
    });
  };
  // Find walls needs what's outside the house (brick vs the wall behind it, a porch's back wall) on every sheet, not
  // only on one read ahead as a floor plan (a sheet whose doors aren't read as doors — 2026-11-25, Goines — clicked
  // blind, read brick as 12" walls and found nothing on others): read ahead once Find walls is picked, and worked out
  // right there (once a sheet) if a click comes first.
  useEffect(() => {
    if (tool !== "findwalls" || !vectors || !vectors.length || !sheetScale) return;
    const f = (roomFinder.current ??= new RoomFinder());
    f.loadOutside(f.sheet(vectors, fills, doorSwings), sheetScale);
  }, [tool, vectors, fills, doorSwings, sheetScale]);
  const outsideFor = (v: Float32Array, upf: number) => roomFinder.current?.outsideMap(v, upf) ?? houseOutsideMap(v, { unitsPerFoot: upf, fills }) ?? undefined;
  // Find walls on a picture sheet: its traced walls with the windows' glass put back (so it measures through a window),
  // and what's outside read with the openings closed (garage door, sliders) — once a sheet and scale. 245 Balsam, 2026-12-07.
  const pictureWalls = useRef<{ upf: number; base: Float32Array; segs: Float32Array; glass: number[]; outside: ReturnType<typeof houseOutsideMap> } | null>(null);
  const wallLinesFor = (v: Float32Array, upf: number) => {
    const [all, fill] = [pictureAll.current, pictureFill.current];
    if (!pictureSheet || !all || !fill) return { segs: v, glass: [] as number[], outside: outsideFor(v, upf) };
    let c = pictureWalls.current;
    if (!c || c.upf !== upf || c.base !== v) {
      const glass = glassLines(all, fill, upf);
      const segs = new Float32Array([...v, ...glass]);
      const outside = houseOutsideMap(new Float32Array([...segs, ...closingLines(fill, upf)]), { unitsPerFoot: upf });
      c = pictureWalls.current = { upf, base: v, segs, glass, outside };
    }
    return { segs: c.segs, glass: c.glass, outside: c.outside ?? undefined };
  };
  const sheetIdRef = useRef(sheet?.id);
  useEffect(() => {
    sheetIdRef.current = sheet?.id;
  });
  const [snapHit, setSnapHit] = useState<SnapHit | null>(null);
  // Editing a selected shape: dragging one point, or the whole shape.
  const [drag, setDrag] = useState<{
    id: string;
    mode: "vertex" | "move";
    index: number;
    start: Pt;
    startPoints: Pt[];
    points: Pt[];
    moved: boolean;
  } | null>(null);
  // A shape being moved: shown where it was moved to until the plan's refreshed shapes include the move
  // (`over` is the shape it was saved over; a newer one from the server means the move has arrived).
  const [overrides, setOverrides] = useState<Map<string, { points: Pt[]; arcs?: number[]; holes?: Pt[][]; over?: ViewerMeasurement }>>(new Map());
  // Undo / redo for this sheet. Re-created shapes get new ids; idMap follows them.
  const history = useRef<{ undo: HistoryEntry[]; redo: HistoryEntry[] }>({
    undo: [],
    redo: [],
  });
  const idMap = useRef(new Map<string, string>());
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const clipboard = useRef<ShapeData | null>(null);
  const pointerPage = useRef<Pt | null>(null);
  const [flash, setFlash] = useState<string | null>(notice ?? null);
  // The takeoff "Change items" just made, until its panel is saved: Cancel undoes it.
  const freshCopy = useRef<{ id: string; moved: { id: string; from: string; sizeLocked: boolean }[] } | null>(null);
  // Takeoffs whose details are open in the list.
  const [infoOpen, setInfoOpen] = useState<Set<string>>(new Set());
  // Auto-count: the search under way / under review, and the box being dragged around a sample symbol.
  const [auto, setAuto] = useState<AutoCount | null>(null);
  // Find walls: what one click found (on this sheet), to review before adding.
  // "+ New takeoff like this…" for the selected shape: the name being typed.
  // …and for several shapes picked together: the name being typed (null = not asking).
  const [newLikeMany, setNewLikeMany] = useState<string | null>(null);
  // Sheets where you chose to draw without a scale (asked once per sheet per visit).
  const [scaleSkipped, setScaleSkipped] = useState<string[]>([]);
  // Calibrating because measuring asked for a scale: back to that tool once it's set.
  const [afterCalibrate, setAfterCalibrate] = useState<Tool | null>(null);
  const [autoBox, setAutoBox] = useState<{ a: Pt; b: Pt } | null>(null);
  const autoAbort = useRef<AbortController | null>(null);
  // Revisions: comparing with the previous one, points clicked to line the sheets up, where they differ, and the bring-forward panel.
  const [compare, setCompare] = useState<{ fade: number } | null>(null);
  const [aligning, setAligning] = useState<{ old: Pt[]; now: Pt[] } | null>(null);
  const [diff, setDiff] = useState<DiffMap | null>(null);
  const [forward, setForward] = useState(false);
  // The floor above, laid over this sheet to draw its floor joists here (src/lib/upper-floor.ts):
  // where it sits (saved, or just changed), shown or not (remembered per sheet), picking / placing it.
  const savedUpper = useMemo(() => parseUpperFloor(sheet?.upperFloor), [sheet?.upperFloor]);
  const [upperLocal, setUpperLocal] = useState<{ sheetId: string; value: UpperFloor | null } | null>(null);
  const upper = upperLocal && upperLocal.sheetId === sheet?.id ? upperLocal.value : savedUpper;
  const [upperShownFor, setUpperShownFor] = useState<{ id: string | undefined; on: boolean } | null>(null);
  const upperShown = upperShownFor && upperShownFor.id === sheet?.id ? upperShownFor.on : readUpperShown(sheet?.id);
  const showUpper = (on: boolean) => {
    setUpperShownFor({ id: sheet?.id, on });
    try {
      if (sheet) localStorage.setItem(`takeoff.upper.${sheet.id}`, on ? "1" : "0");
    } catch {}
  };
  const [upperPicking, setUpperPicking] = useState(false);
  const [upperPlacing, setUpperPlacing] = useState<{
    sourceSheetId: string;
    walls: Pt[][];
    scale: number;
    turns: number;
    align: Align;
    snapped: Pt | null;
  } | null>(null);

  // The Takeoff tab opens the sheet you were last on (per job).
  useEffect(() => {
    document.cookie = `takeoff-last-${projectId}=${plan.id}:${pageNumber}; path=/; max-age=31536000; samesite=lax`;
  }, [projectId, plan.id, pageNumber]);

  // Reset per-sheet state when moving between pages (the canvas and loaded PDF stay mounted).
  const [shownPage, setShownPage] = useState(pageNumber);
  if (shownPage !== pageNumber) {
    setShownPage(pageNumber);
    resetDraft();
    setCalib([]);
    setRuler([]);
    setSelectedId(null);
    setDirFor(null);
    setDirPreview(null);
    setEdgePick(false);
    setFitted(false);
    setSheetName(sheet?.name ?? "");
    setVectors(null);
    setFills([]);
    setDoorSwings([]);
    setScaleRec(null);
    setDimsUpf(null);
    setSnapHit(null);
    setDrag(null);
    setHistoryCounts({ undo: 0, redo: 0 });
    setAligning(null);
    setDiff(null);
  }
  useEffect(() => {
    // Undo history is per sheet.
    history.current = { undo: [], redo: [] };
  }, [pageNumber]);
  // A note from a save that stayed on this page ("Saved", "Saved in your Library"): the viewer isn't remade, so it's shown here.
  useEffect(() => {
    if (notice) setFlash(notice);
  }, [notice, noticeAt]);
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2500);
    return () => window.clearTimeout(t);
  }, [flash]);

  const condById = useMemo(() => new Map(conditions.map((c) => [c.id, c])), [conditions]);
  // This floor's traced walls (the floor above snaps to them), and the floor above where it sits.
  const thisFloorWalls = useMemo(
    () => measurements.filter((m) => condById.get(m.conditionId)?.type === "WALL").map((m) => m.points as Pt[]),
    [measurements, condById],
  );
  const upperWalls = upper && upperShown ? placedWalls(upper.walls as Pt[][], upper.align) : null;
  const startUpperPlacing = (sourceSheetId: string, walls: Pt[][], scale: number, at: Pt | null) => {
    resetDraft();
    setSelectedId(null);
    setUpperPicking(false);
    setUpperPlacing({ sourceSheetId, walls, scale, turns: 0, align: placement(walls, scale, 0, at ?? pointerPage.current ?? middleOf(walls)), snapped: null });
  };
  const turnUpper = () =>
    setUpperPlacing(
      (u) => u && { ...u, turns: u.turns + 1, snapped: null, align: placement(u.walls, u.scale, u.turns + 1, applyAlign(u.align, middleOf(u.walls))) },
    );
  const saveUpper = (value: UpperFloor | null) => {
    if (!sheet) return;
    const id = sheet.id;
    setUpperLocal({ sheetId: id, value });
    startTransition(async () => {
      try {
        await saveUpperFloor(projectId, id, value);
      } catch (err) {
        setUpperLocal(null);
        setError(err instanceof Error ? err.message : "Could not save the floor above.");
      }
    });
  };
  const pickUpperSheet = (sourceId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        const r = await sheetWalls(projectId, sourceId);
        if (!r.walls.length) return setError("No walls traced on that sheet.");
        if (!r.unitsPerFoot || !unitsPerFoot) return setError("Set the scale on both sheets first.");
        startUpperPlacing(sourceId, r.walls as Pt[][], unitsPerFoot / r.unitsPerFoot, null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that sheet.");
      }
    });
  };
  const moveUpper = () => {
    if (!upper) return;
    resetDraft();
    setSelectedId(null);
    const turns = Math.round(alignAngle(upper.align) / (Math.PI / 2));
    setUpperPlacing({
      sourceSheetId: upper.sourceSheetId,
      walls: upper.walls as Pt[][],
      scale: alignScale(upper.align),
      turns,
      align: upper.align,
      snapped: null,
    });
  };

  // The takeoff list's order: a dragged takeoff shows in its new place right away; the
  // order is saved in the background. Alt + ↑ / ↓ moves the one you're on.
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const [, startReorder] = useTransition();
  const listed = useMemo(() => {
    if (!order) return conditions;
    const out = order.flatMap((id) => condById.get(id) ?? []);
    for (const c of conditions) if (!order.includes(c.id)) out.push(c);
    return out;
  }, [order, conditions, condById]);
  const reorder = (ids: string[]) => {
    setOrder(ids);
    startReorder(async () => {
      await reorderConditions({ projectId, ids });
      router.refresh();
    });
  };
  const active = activeId ? (condById.get(activeId) ?? null) : null;
  // The pitch / wall height card over the plan, for the next shape drawn with this takeoff.
  const nextCard = !!active && tool === "measure" && !editor && (hasShapePitch(active.type) || active.type === "LINEAR");
  const unitsPerFoot = sheet?.unitsPerFoot ?? null;
  // The set scale vs what the written dimensions measure: a page printed smaller or larger (110 Temporary Lane,
  // Hoffman at 95%, 2026-12-04). Only told, never changed: the contractor calibrates.
  const dimsPercent = unitsPerFoot && dimsUpf && Math.abs(dimsUpf / unitsPerFoot - 1) > 0.04 ? Math.round((dimsUpf / unitsPerFoot) * 100) : null;

  // Online, each save takes a trip to the server, and the plan's refreshed shapes arrive a little
  // later (after every save in a batch). Until they include a change, the change stays on screen
  // here: new shapes in `pending` (with their saved id once saved), deleted ones in `removing`,
  // moved ones in `overrides`. Dropping them sooner made shapes blink out and back.
  const latest = useRef(measurements);
  latest.current = measurements;
  useEffect(() => {
    const ids = new Set(measurements.map((m) => m.id));
    setPending((p) => (p.some((m) => !m.pending && ids.has(m.id)) ? p.filter((m) => m.pending || !ids.has(m.id)) : p));
    setRemoving((r) => ([...r].some((id) => !ids.has(id)) ? new Set([...r].filter((id) => ids.has(id))) : r));
    setOverrides((o) => {
      const done = [...o].filter(([id, v]) => v.over && measurements.find((m) => m.id === id) !== v.over).map(([id]) => id);
      if (!done.length) return o;
      const n = new Map(o);
      for (const id of done) n.delete(id);
      return n;
    });
  }, [measurements]);

  const shapes = useMemo(
    () =>
      [
        ...measurements.filter((m) => !removing.has(m.id)),
        ...pending.filter((m) => (m as { sheetId?: string }).sheetId === sheet?.id && !removing.has(m.id) && !measurements.some((x) => x.id === m.id)),
      ].map((m) => {
        // Show a shape where it's being dragged to, or where it was just moved while saving.
        if (drag?.id === m.id) {
          // (Moved whole: its holes go with it.)
          const dx = drag.mode === "move" ? drag.points[0][0] - drag.startPoints[0][0] : 0;
          const dy = drag.mode === "move" ? drag.points[0][1] - drag.startPoints[0][1] : 0;
          return { ...m, points: drag.points, holes: dx || dy ? m.holes?.map((h) => h.map(([x, y]) => [x + dx, y + dy] as Pt)) : m.holes };
        }
        const moved = overrides.get(m.id);
        return moved ? { ...m, points: moved.points, arcs: moved.arcs ?? m.arcs, holes: moved.holes ?? m.holes } : m;
      }),
    [measurements, pending, removing, drag, overrides, sheet?.id],
  );
  const selected = shapes.find((m) => m.id === selectedId) ?? null;

  // How many of each window / door the job has — the page's count for every sheet, with this sheet's
  // own count swapped for what's on it now (placed or deleted since the page loaded).
  const liveCounts = (type: "DOOR" | "WINDOW", server: Record<string, number>) => {
    const out = { ...server };
    const isType = (m: { conditionId: string }) => condById.get(m.conditionId)?.type === type;
    for (const m of measurements) if (m.materialItemId && isType(m)) out[m.materialItemId] = (out[m.materialItemId] ?? 0) - 1;
    for (const m of shapes) if (m.materialItemId && isType(m)) out[m.materialItemId] = (out[m.materialItemId] ?? 0) + 1;
    return out;
  };
  const winCounts = liveCounts("WINDOW", jobWindows.counts);
  const doorCounts = liveCounts("DOOR", jobDoors.counts);
  // The same for one Windows / Doors takeoff (its list's counts).
  const countsOf = (conditionId: string) => {
    const out = { ...(unitCounts[conditionId] ?? {}) };
    for (const m of measurements) if (m.materialItemId && m.conditionId === conditionId) out[m.materialItemId] = (out[m.materialItemId] ?? 0) - 1;
    for (const m of shapes) if (m.materialItemId && m.conditionId === conditionId) out[m.materialItemId] = (out[m.materialItemId] ?? 0) + 1;
    return out;
  };

  // The takeoff list: the takeoffs used on this page (plus the one you're measuring with and any
  // you just picked); "Show all" lists the whole job. A span-table family shows together.
  const onPage = useMemo(() => {
    const ids = new Set<string>();
    for (const m of shapes) {
      ids.add(m.conditionId);
      for (const row of m.memberPieces ?? []) for (const p of row) ids.add(p.owner);
    }
    const groups = new Set(conditions.flatMap((c) => (ids.has(c.id) && c.sizeGroup ? [c.sizeGroup] : [])));
    for (const c of conditions) if ((c.sizeGroup && groups.has(c.sizeGroup)) || groups.has(c.id)) ids.add(c.id);
    return ids;
  }, [shapes, conditions]);
  const pulledIds = pulled.sheetId === (sheet?.id ?? null) ? pulled.ids : NO_IDS;
  const findQ = findText.trim().toLowerCase();
  // Typing in the find box lists every takeoff on the job by that name.
  const shownList = findQ
    ? listed.filter((c) => c.name.toLowerCase().includes(findQ))
    : showAll
      ? listed
      : listed.filter((c) => onPage.has(c.id) || c.id === activeId || pulledIds.has(c.id));
  /** Puts a takeoff in this page's list and starts measuring with it. */
  const pickTakeoff = (id: string) => {
    setPulled((cur) => ({ sheetId: sheet?.id ?? null, ids: new Set([...(cur.sheetId === (sheet?.id ?? null) ? cur.ids : []), id]) }));
    setActiveId(id);
    setTool("measure");
    resetDraft();
    showTakeoff(id);
    setFindText("");
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cond-row="${id}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  // Back from making a takeoff in the New takeoff panel (the address ends #condition-<id>): it goes
  // on this page's list, picked and ready to measure.
  const madeHandled = useRef<string | null>(null);
  const pickRef = useRef(pickTakeoff);
  useEffect(() => {
    pickRef.current = pickTakeoff;
  });
  useEffect(() => {
    const made = /^#condition-([\w-]+)$/.exec(window.location.hash)?.[1];
    if (!made || madeHandled.current === made || !conditions.some((c) => c.id === made)) return;
    madeHandled.current = made;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    pickRef.current(made);
  }, [conditions]);
  /** The Library window's Add: onto the job (it stays open for more). */
  const addFromLibrary = async (l: LibraryTakeoff) => {
    try {
      const r = await pullFromLibrary({ projectId, templateConditionId: l.id });
      router.refresh();
      return r.id;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the takeoff");
      return null;
    }
  };
  /** Library → Add all: one after another, then the page catches up once. */
  const addAllFromLibrary = async (ls: LibraryTakeoff[]) => {
    const ids: string[] = [];
    for (const l of ls) {
      try {
        ids.push((await pullFromLibrary({ projectId, templateConditionId: l.id })).id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not add the takeoff");
        break;
      }
    }
    router.refresh();
    return ids;
  };
  const jobNames = useMemo(() => new Set(conditions.map((c) => c.name.trim().toLowerCase())), [conditions]);
  const picked = multi.length ? multi : selectedId ? [selectedId] : [];
  /** Picks these shapes: one is selected for editing, more are a group. */
  const selectSet = (ids: string[]) => {
    if (ids.length === 1) {
      setSelectedId(ids[0]);
      setMulti([]);
    } else {
      setSelectedId(null);
      setMulti(ids);
    }
  };
  const multiShapes = multi.length > 1 ? shapes.filter((m) => multi.includes(m.id) && !m.pending) : [];

  // --- PDF page count (first open) ---------------------------------------------
  const onPageCount = useCallback(
    (n: number) => {
      if (plan.pageCount === n && sheets.length === n) return;
      startTransition(async () => {
        try {
          await initPlanPages({ projectId, planId: plan.id, pageCount: n });
          router.refresh();
        } catch (e) {
          setError(actionMessage(e, "Could not index the plan pages"));
        }
      });
    },
    [plan.pageCount, plan.id, sheets.length, projectId, router],
  );

  // --- Zoom ------------------------------------------------------------------------
  /*
   * Smooth zoom that stays on the spot under the mouse. Every zoom (wheel, buttons, keys) sets
   * a target and the view glides there over a few frames. Right after each frame is laid out
   * (before it's drawn), the plan is scrolled so the spot under the mouse is still under it.
   * Near the plan's edges, or when it's smaller than the window, there isn't enough to scroll —
   * so gray room is added past that edge as needed, and taken away again once it's out of view.
   */
  const shownZoomRef = useRef(zoom); // the zoom on screen right now
  const glideRef = useRef(zoom); // where the glide is this frame
  const targetRef = useRef(zoom); // where the glide is heading
  const animRef = useRef<number | null>(null);
  // The spot to hold: page point (px, py), in plan pixels at zoom 1, kept at screen point (cx, cy).
  const anchorRef = useRef<{ px: number; py: number; cx: number; cy: number } | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const room = useRef({ l: 0, t: 0, r: 0, b: 0 });

  const showRoom = () => {
    const r = room.current;
    if (roomRef.current) roomRef.current.style.padding = `${r.t}px ${r.r}px ${r.b}px ${r.l}px`;
  };

  /** Stop any glide and clear the extra room (fitting the sheet, turning it, a new sheet). */
  const resetView = () => {
    if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    animRef.current = null;
    anchorRef.current = null;
    room.current = { l: 0, t: 0, r: 0, b: 0 };
    showRoom();
  };

  /** Take away extra room that's out of view — the plan doesn't move on screen. */
  const trimRoom = () => {
    const el = scrollRef.current;
    const r = room.current;
    if (!el || animRef.current !== null || panRef.current) return;
    const x = el.scrollLeft;
    const y = el.scrollTop;
    const l = Math.min(r.l, Math.floor(x));
    const t = Math.min(r.t, Math.floor(y));
    const rr = Math.min(r.r, Math.floor(el.scrollWidth - el.clientWidth - x));
    const bb = Math.min(r.b, Math.floor(el.scrollHeight - el.clientHeight - y));
    if (l <= 0 && t <= 0 && rr <= 0 && bb <= 0) return;
    r.l -= Math.max(0, l);
    r.t -= Math.max(0, t);
    r.r -= Math.max(0, rr);
    r.b -= Math.max(0, bb);
    showRoom();
    el.scrollLeft = x - Math.max(0, l);
    el.scrollTop = y - Math.max(0, t);
  };

  const fitWidth = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !size) return;
    resetView();
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (el.clientWidth - 32) / (sideways ? size.h : size.w))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resetView only touches refs
  }, [size, sideways]);

  /** Page size reported by the canvas; each newly shown sheet starts fitted to the width. */
  const onSize = (w: number, h: number) => {
    setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    if (!fitted && scrollRef.current) {
      resetView();
      setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (scrollRef.current.clientWidth - 32) / (sideways ? h : w))));
      setFitted(true);
    }
  };

  useLayoutEffect(() => {
    shownZoomRef.current = zoom;
    if (animRef.current === null) targetRef.current = glideRef.current = zoom; // fit to width, a new sheet…
    const a = anchorRef.current;
    const el = scrollRef.current;
    const svg = svgRef.current;
    if (!a || !el || !svg) return;
    const box = svg.getBoundingClientRect();
    let x = el.scrollLeft + box.left + a.px * zoom - a.cx;
    let y = el.scrollTop + box.top + a.py * zoom - a.cy;
    // Not enough to scroll? Add room past that edge.
    const r = room.current;
    let grew = false;
    if (x < 0) {
      const add = Math.ceil(-x);
      r.l += add;
      x += add;
      grew = true;
    }
    if (y < 0) {
      const add = Math.ceil(-y);
      r.t += add;
      y += add;
      grew = true;
    }
    if (grew) showRoom();
    const maxX = el.scrollWidth - el.clientWidth;
    const maxY = el.scrollHeight - el.clientHeight;
    if (x > maxX || y > maxY) {
      if (x > maxX) r.r += Math.ceil(x - maxX);
      if (y > maxY) r.b += Math.ceil(y - maxY);
      showRoom();
    }
    el.scrollLeft = x;
    el.scrollTop = y;
  }, [zoom]);

  const zoomAt = useCallback((next: number, clientX?: number, clientY?: number) => {
    const el = scrollRef.current;
    const svg = svgRef.current;
    const goal = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (!el || !svg) return setZoom(goal);
    const view = el.getBoundingClientRect();
    const cx = clientX ?? view.left + view.width / 2;
    const cy = clientY ?? view.top + view.height / 2;
    // Measured against what's on screen now (not where the glide is headed).
    const box = svg.getBoundingClientRect();
    const z = shownZoomRef.current;
    anchorRef.current = { px: (cx - box.left) / z, py: (cy - box.top) / z, cx, cy };
    targetRef.current = goal;
    if (animRef.current !== null) return; // already gliding — it heads for the new target
    glideRef.current = z;
    const step = () => {
      const cur = glideRef.current;
      const target = targetRef.current;
      // A third of the way each frame: quick, but no snap.
      const done = Math.abs(target - cur) / target < 0.003;
      const z2 = done ? target : cur + (target - cur) * 0.35;
      glideRef.current = z2;
      setZoom(z2);
      if (done) {
        animRef.current = null;
        // Once the last frame is on screen, forget the spot and tidy away unseen room.
        requestAnimationFrame(() => {
          if (animRef.current !== null) return;
          anchorRef.current = null;
          trimRoom();
        });
      } else animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    },
    [],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // The scroll wheel zooms at the pointer (Shift + wheel still scrolls sideways). Quick turns
    // add up (each from where the last was heading), and a trackpad's small steps stay small.
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const from = animRef.current !== null ? targetRef.current : shownZoomRef.current;
      zoomAt(from * Math.exp(-dy * 0.0015), e.clientX, e.clientY);
    };
    const onScroll = () => trimRoom();
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomAt, !!size]); // the plan area shows once the sheet has loaded

  // --- Pointer -> page coordinates ---------------------------------------------------
  const toPage = useCallback(
    (clientX: number, clientY: number): Pt => {
      const r = svgRef.current!.getBoundingClientRect();
      const x = clientX - r.left;
      const y = clientY - r.top;
      // The plan may be turned on screen; undo the turn to get the point on the sheet.
      const [u, v] = rotation === 90 ? [y, r.width - x] : rotation === 180 ? [r.width - x, r.height - y] : rotation === 270 ? [r.height - y, x] : [x, y];
      return [u / zoom, v / zoom];
    },
    [zoom, rotation],
  );

  /** Shift snaps to horizontal / vertical / 45° from the previous point. */
  const snap = useCallback(
    (p: Pt, prev: Pt | undefined): Pt => {
      if (!shiftHeld || !prev) return p;
      const dx = p[0] - prev[0];
      const dy = p[1] - prev[1];
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      return [prev[0] + Math.cos(angle) * len, prev[1] + Math.sin(angle) * len];
    },
    [shiftHeld],
  );

  /**
   * Snap to a takeoff point or the plan's line work near `raw`. Off while Shift (straight
   * lines) or Alt is held, or when the Snap toggle is off.
   */
  const magnet = (raw: Pt, excludeId?: string): SnapHit | null => {
    if (!snapOn || altHeld || shiftHeld) return null;
    const vertices: Pt[] = [...draft, ...calib];
    for (const m of shapes) if (m.id !== excludeId) vertices.push(...m.points);
    // The floor above's corners: a joist area drawn here follows its outline.
    if (upperWalls) for (const w of upperWalls) vertices.push(...w);
    return findSnap(snapIndex, vertices, raw, SNAP_PX / zoom);
  };

  // --- Saving & history ------------------------------------------------------------------
  const syncHistory = () =>
    setHistoryCounts({
      undo: history.current.undo.length,
      redo: history.current.redo.length,
    });
  const record = (entry: HistoryEntry) => {
    history.current.undo.push(entry);
    if (history.current.undo.length > 100) history.current.undo.shift();
    history.current.redo = [];
    syncHistory();
  };
  const resolveId = (id: string) => {
    let x = id;
    for (let i = 0; i < 50 && idMap.current.has(x); i++) x = idMap.current.get(x)!;
    return x;
  };
  const shapeData = (m: ViewerMeasurement): ShapeData | null =>
    sheet
      ? {
          sheetId: sheet.id,
          conditionId: m.conditionId,
          points: m.points,
          isDeduction: m.isDeduction,
          angle: m.angle,
          pitch: m.pitch ?? null,
          pitch2: m.pitch2 ?? null,
          height: m.height ?? null,
          arcs: m.arcs ?? [],
          holes: m.holes ?? [],
          materialItemId: m.materialItemId ?? null,
          cased: m.cased ?? null,
        }
      : null;
  /** Saves a shape (copy / paste, undo of a delete). */
  const saveShape = async (data: ShapeData) => (await createMeasurement({ projectId, ...data })).id;

  /** Measuring with a hidden takeoff turns its eye back on (so what you just drew shows). */
  const showConds = (ids: (string | null | undefined)[]) =>
    setHidden((h) => (ids.some((id) => id && h.has(id)) ? new Set([...h].filter((x) => !ids.includes(x))) : h));

  /** Saves a new shape (shown right away as pending) and records it for undo. */
  const createShape = (data: ShapeData, track = true, onSaved?: (id: string) => void) => {
    showConds([data.conditionId]);
    const tempId = `pending-${Math.random().toString(36).slice(2)}`;
    setPending((p) => [
      ...p,
      {
        id: tempId,
        ...data,
        pending: true,
      },
    ]);
    startTransition(async () => {
      try {
        const r = await createMeasurement({ projectId, ...data });
        setPending((p) => p.map((m) => (m.id === tempId ? { ...m, id: r.id, conditionId: r.conditionId ?? m.conditionId, pending: false } : m)));
        showConds([r.conditionId]);
        if (track) record({ kind: "create", id: r.id, data });
        onSaved?.(r.id);
        // Joists/rafters on a span table: say which size it got (and why).
        if (r.sizeNote) setFlash(`${r.sizedAs ? `Sized ${r.sizedAs}` : "No size for this span"} — ${r.sizeNote}`);
      } catch (e) {
        setPending((p) => p.filter((m) => m.id !== tempId));
        setError(actionMessage(e, "Could not save the measurement"));
      }
    });
  };

  // --- Saving ---------------------------------------------------------------------------
  /** What a new shape drawn on this sheet with `cond` is saved as. */
  const shapeFor = (cond: ViewerCondition, sheetId: string, points: Pt[], framingAngle?: number, arcs: number[] = []): ShapeData => ({
    sheetId,
    conditionId: cond.id,
    points,
    arcs,
    isDeduction: deduct && (cond.type === "AREA" || cond.type === "LINEAR"),
    angle: cond.type === "FRAMING" ? (framingAngle ?? firstEdgeAngle(points)) : 0,
    pitch: hasShapePitch(cond.type) && nextPitch.forId === cond.id ? pitchOrNull(nextPitch.p1) : null,
    pitch2: cond.type === "HIP_VALLEY" && nextPitch.forId === cond.id ? pitchOrNull(nextPitch.p2) : null,
    height: cond.type === "LINEAR" ? heightOrNull(nextHeight[cond.id]) : null,
    materialItemId: isUnitType(cond.type) ? (doorPick[cond.id] ?? null) : null,
    cased: cond.type === "WINDOW" ? (casedPick[cond.id] ?? true) : null,
  });

  /** Saves many new shapes in one trip (shown right away), undone together. */
  /** Walls Find walls added in the last few seconds (before they show in `shapes`): never added again. */
  const justAdded = useRef<{ sheetId: string; points: Pt[]; at: number }[]>([]);
  const createMany = (list: ShapeData[], label: string, onIds?: (ids: string[]) => void) => {
    if (!list.length) return;
    showConds(list.map((d) => d.conditionId));
    const temps = list.map((d) => ({ ...d, id: `pending-${Math.random().toString(36).slice(2)}`, pending: true }));
    setPending((p) => [...p, ...temps]);
    startTransition(async () => {
      try {
        const { ids } = await createShapes({ projectId, shapes: list });
        const real = new Map(temps.map((t, i) => [t.id, ids[i]]));
        setPending((p) => p.map((m) => (real.has(m.id) ? { ...m, id: real.get(m.id)!, pending: false } : m)));
        record({ kind: "addMany", label, ids, data: list });
        onIds?.(ids);
      } catch (e) {
        const gone = new Set(temps.map((t) => t.id));
        setPending((p) => p.filter((m) => !gone.has(m.id)));
        setError(actionMessage(e, "Could not save the shapes"));
      }
    });
  };

  /**
   * Swaps one shape for others (an area split in two, a wall piece broken off), undone together.
   * `pick`: which of the new shapes is picked afterwards (none if left out).
   */
  const replaceShape = (id: string, parts: { points: Pt[]; arcs: number[]; holes?: Pt[][] }[], label: string, done: string, pick?: number) => {
    const m = shapes.find((x) => x.id === id);
    const data = m ? shapeData(m) : null;
    if (!m || !data) return;
    replaceShapes(
      [id],
      parts.map((pt) => ({ ...data, points: pt.points, arcs: pt.arcs, holes: pt.holes ?? [] })),
      label,
      done,
      pick,
    );
  };

  /** Swaps shapes for others (a deduction cut out of the ones under it), undone together. */
  const replaceShapes = (removeIds: string[], added: ShapeData[], label: string, done: string, pick?: number) => {
    const list = removeIds.map((id) => shapes.find((x) => x.id === id)).filter((m): m is ViewerMeasurement => !!m && !m.pending);
    const removed = list.map(shapeData).filter((d): d is ShapeData => !!d);
    if (list.length !== removeIds.length || removed.length !== list.length) return;
    setEdgeChip(null);
    setPointChip(null);
    setRemoving((r) => new Set([...r, ...removeIds]));
    const temps = added.map((d) => ({ ...d, id: `pending-${Math.random().toString(36).slice(2)}`, pending: true }));
    setPending((p) => [...p, ...temps]);
    setSelectedId(null);
    startTransition(async () => {
      try {
        await deleteMeasurements({ projectId, ids: removeIds });
        const { ids } = added.length ? await createShapes({ projectId, shapes: added }) : { ids: [] as string[] };
        const real = new Map(temps.map((t, i) => [t.id, ids[i]]));
        setPending((p) => p.filter((x) => !removeIds.includes(x.id)).map((x) => (real.has(x.id) ? { ...x, id: real.get(x.id)!, pending: false } : x)));
        record({ kind: "replace", label, removedIds: removeIds, removed, addedIds: ids, added });
        if (pick !== undefined && ids[pick]) setSelectedId(ids[pick]);
        setFlash(done);
      } catch (e) {
        const gone = new Set(temps.map((t) => t.id));
        setPending((p) => p.filter((x) => !gone.has(x.id)));
        setRemoving((r) => {
          const n = new Set(r);
          for (const id of removeIds) n.delete(id);
          return n;
        });
        setError(actionMessage(e, `Could not save ${label}`));
      }
    });
  };

  /**
   * Deduct: `points` (drawn, found, or a shape of its own — `selfId`, which goes) cut out of this takeoff's
   * shapes under it on this sheet. Nothing of the deduction is kept: the areas lose that part (a hole when it's
   * all inside), the wall lines that stretch. Undo puts it all back.
   */
  const deductWith = (cond: ViewerCondition, points: Pt[], arcs: number[] = [], selfId?: string) => {
    if (!sheet) return;
    const isArea = cond.type === "AREA";
    const cut = arcPath(points, arcs, isArea);
    const under = shapes.filter((m) => m.conditionId === cond.id && m.id !== selfId && !m.isDeduction && !m.pending);
    const removeIds: string[] = [];
    const added: ShapeData[] = [];
    for (const m of under) {
      const data = shapeData(m);
      if (!data) continue;
      if (isArea) {
        const outline = arcPath(m.points, m.arcs, true);
        const left = cutArea(outline, m.holes ?? [], cut);
        if (!left) continue;
        removeIds.push(m.id);
        // Only a hole cut (its outline's the same): it keeps its own points and curves.
        const same = left.length === 1 && Math.abs(polygonArea(left[0].points) - polygonArea(outline)) <= polygonArea(outline) * 1e-6;
        for (const part of left)
          added.push(same ? { ...data, holes: part.holes } : { ...data, points: part.points, arcs: [], holes: part.holes });
      } else {
        const left = cutLine(arcPath(m.points, m.arcs, false), cut, SNAP_PX / 2 / zoom);
        if (!left) continue;
        removeIds.push(m.id);
        for (const run of left) added.push({ ...data, points: run, arcs: [], holes: [] });
      }
    }
    if (!removeIds.length) return setFlash(`Nothing of ${cond.name} under it to deduct from`);
    if (selfId) removeIds.push(selfId);
    replaceShapes(removeIds, added, "a deduction", isArea ? "Deducted. (Ctrl+Z to Undo)" : "Wall removed. (Ctrl+Z to Undo)");
  };

  /**
   * Merge: the two areas picked (Shift+click) made one where they meet (a doorway) — walls beside it stay out; a
   * hair's gap (under 2", from drawing them) is filled; not touching, they're joined through the openings in the wall
   * between (jamb to jamb), never through a wall. Holes stay. It keeps the first one's takeoff. Ctrl+Z puts both back.
   */
  const mergePicked = () => {
    const [a, b] = multi.map((id) => shapes.find((x) => x.id === id));
    setMergeChip(null);
    if (!a || !b) return;
    const data = shapeData(a);
    if (!data) return;
    const gap = unitsPerFoot ? (2 * unitsPerFoot) / 12 : SNAP_PX / zoom;
    const m = mergeAreas(
      { points: arcPath(a.points, a.arcs, true), holes: a.holes ?? [] },
      { points: arcPath(b.points, b.arcs, true), holes: b.holes ?? [] },
      gap,
      // (Not touching: joined through the doorways in the wall between — a wall up to 12" — never through the wall.)
      vectors && unitsPerFoot ? { segments: vectors, wallGap: unitsPerFoot, inch: unitsPerFoot / 12 } : undefined,
    );
    if (!m) return setError("No opening between these two areas. Merge joins rooms that touch or that connect through a doorway or opening.");
    setError(null);
    setMulti([]);
    const other = a.conditionId !== b.conditionId ? ` into ${condById.get(a.conditionId)?.name ?? "the first one's takeoff"}` : "";
    replaceShapes([a.id, b.id], [{ ...data, points: m.points, arcs: [], holes: m.holes }], "a merge", `Merged${other}. (Ctrl+Z to Undo)`, 0);
  };

  /** Splits a picked area in two along the line clicked (Find area found two rooms as one, say). */
  const splitArea = (id: string, path: Pt[]) => {
    const m = shapes.find((x) => x.id === id);
    if (!m) return setSplitting(null);
    const parts = splitOutlineAlong(m.points, path, SNAP_PX / 2 / zoom);
    if (!parts)
      return setError("Start and end the split line on the area's edges.");
    setError(null);
    setSplitting(null);
    replaceShape(
      id,
      // (A hole goes with the part it's in.)
      parts.map((pts) => ({ points: pts, arcs: [], holes: (m.holes ?? []).filter((h) => insidePoly(pts, centroid(h))) })),
      "a split",
      "Split in two. Click either part to delete or change it.",
    );
  };

  /** Whether a point is inside an outline. */
  const insidePoly = (pts: Pt[], [x, y]: Pt) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
      if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
    return c;
  };

  /** A line shape as a Line (its points and curve points). */
  const lineOf = (m: ViewerMeasurement): Line => ({ points: m.points, arcs: m.arcs ?? [] });

  /** The piece of a wall / line clicked: its own line now (picked, to change its items), the rest on each side stays. */
  const breakOffPiece = (id: string, edge: number) => {
    const m = shapes.find((x) => x.id === id);
    const r = m ? breakOff(lineOf(m), edge) : null;
    if (!r) return setFlash("Already one piece.");
    const parts = [r.before, r.piece, r.after].filter((x): x is Line => !!x);
    replaceShape(id, parts, "breaking off a piece", "Piece broken off and selected.", r.before ? 1 : 0);
  };

  /** Takes the piece of a wall / line clicked out; what's on each side stays. */
  const deleteLinePiece = (id: string, edge: number) => {
    const m = shapes.find((x) => x.id === id);
    if (!m) return;
    const left = deletePiece(lineOf(m), edge);
    if (!left.length) {
      setEdgeChip(null);
      return removeShape(id);
    }
    replaceShape(id, left, "deleting a piece", "Piece deleted");
  };

  /** Breaks a wall / line in two at one of its points. */
  const breakLineAt = (id: string, i: number) => {
    const m = shapes.find((x) => x.id === id);
    const two = m ? breakLine(lineOf(m), i) : null;
    if (!two) return setFlash("Break at a corner between the ends (not on a curve)");
    replaceShape(id, two, "a break", "Broken in two. Click either piece to change it.");
  };

  /** Takes a point out of the picked shape (it needs its fewest points left). */
  const removeShapePoint = (id: string, i: number) => {
    const m = shapes.find((x) => x.id === id);
    const c = m ? condById.get(m.conditionId) : undefined;
    setPointChip(null);
    if (!m || !c) return;
    if (m.points.length <= minPoints(c.type)) return setFlash("A shape needs at least " + minPoints(c.type) + " points");
    patchShape(id, removePoint(lineOf(m), i));
  };

  /**
   * What Merge does at point `i` of a shape, when another point sits right on it: two points of this shape
   * (one right after the other → one point; else they're made one spot and move together), or the end of
   * another line of the same takeoff on this line's end (→ one line).
   */
  const mergeAt = (m: ViewerMeasurement, i: number): { kind: "dup"; j: number } | { kind: "join"; other: ViewerMeasurement; otherEnd: number } | null => {
    const c = condById.get(m.conditionId);
    if (!c || isCountType(c.type) || m.pending) return null;
    const p = m.points[i];
    const near = (q: Pt) => dist(p, q) * zoom <= 3;
    const n = m.points.length;
    const closed = !isLineType(c.type);
    for (let j = 0; j < n; j++) {
      if (j === i || !near(m.points[j])) continue;
      // (A line's two ends on one spot already move together — nothing to merge.)
      if (!closed && ((i === 0 && j === n - 1) || (j === 0 && i === n - 1)) && dist(p, m.points[j]) === 0) continue;
      if (dist(p, m.points[j]) === 0 && Math.abs(i - j) !== 1 && !(closed && Math.abs(i - j) === n - 1)) continue;
      return { kind: "dup", j };
    }
    if (!isLineType(c.type) || (i !== 0 && i !== n - 1)) return null;
    for (const o of shapes) {
      if (o.id === m.id || o.pending || o.conditionId !== m.conditionId || o.points.length < 2) continue;
      if (near(o.points[0])) return { kind: "join", other: o, otherEnd: 0 };
      if (near(o.points[o.points.length - 1])) return { kind: "join", other: o, otherEnd: o.points.length - 1 };
    }
    return null;
  };

  /** Merge (see mergeAt). */
  const mergePoint = (id: string, i: number) => {
    const m = shapes.find((x) => x.id === id);
    const what = m ? mergeAt(m, i) : null;
    setPointChip(null);
    if (!m || !what) return;
    if (what.kind === "dup") {
      const { j } = what;
      const n = m.points.length;
      const closed = !isLineType(condById.get(m.conditionId)?.type ?? "");
      // One right after the other: one of them goes.
      if (Math.abs(i - j) === 1 || (closed && Math.abs(i - j) === n - 1)) return patchShape(id, removePoint(lineOf(m), i));
      // Apart along the shape (a corner it comes back to): the same spot, so they move as one.
      return patchShape(id, { points: m.points.map((q, k) => (k === j ? m.points[i] : q)) });
    }
    // Two lines end to end: one line, the meeting point once.
    const { other, otherEnd } = what;
    const a = i === 0 ? [...m.points].reverse() : m.points;
    const aArcs = (m.arcs ?? []).map((k) => (i === 0 ? m.points.length - 1 - k : k));
    const b = otherEnd === 0 ? other.points : [...other.points].reverse();
    const bArcs = (other.arcs ?? []).map((k) => (otherEnd === 0 ? k : other.points.length - 1 - k));
    const points = [...a, ...b.slice(1)];
    const arcs = [...aArcs, ...bArcs.filter((k) => k > 0).map((k) => k + a.length - 1)].sort((x, y) => x - y);
    const data = shapeData(m);
    if (!data) return;
    replaceShapes([m.id, other.id], [{ ...data, points, arcs, holes: [] }], "a merge", "Merged into one line. (Ctrl+Z to Undo)", 0);
  };

  /** Adds a point on the picked shape's edge, where it was clicked. */
  const addShapePoint = (id: string, edge: number, at: Pt) => {
    const m = shapes.find((x) => x.id === id);
    setEdgeChip(null);
    if (!m) return;
    patchShape(id, addPoint(lineOf(m), edge, at));
  };

  const save = useCallback(
    (cond: ViewerCondition, points: Pt[], framingAngle?: number, arcs: number[] = []) => {
      if (!sheet) return;
      // Deduct on: cut out of what's under it, not saved as a shape of its own.
      if (deduct && (cond.type === "AREA" || cond.type === "LINEAR")) return deductWith(cond, points, arcs);
      createShape(shapeFor(cond, sheet.id, points, framingAngle, arcs));
    },
    // createShape / shapeFor are recreated each render; save only needs their latest versions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deduct, projectId, sheet, nextPitch, nextHeight, doorPick, casedPick],
  );

  const finishDraft = useCallback(
    (points: Pt[], arcIdx: number[] = draftArcs) => {
      if (!active) return;
      // Drop accidental duplicate points (double-clicks), keeping arc points on their vertex.
      const keep = points.map((p, i) => i === 0 || dist(p, points[i - 1]) * zoom > 2);
      const clean = points.filter((_, i) => keep[i]);
      const newIndex = keep.map((_, i) => keep.slice(0, i + 1).filter(Boolean).length - 1);
      const arcs = arcIdx.filter((i) => keep[i] && newIndex[i] > 0).map((i) => newIndex[i]);
      resetDraft();
      if (clean.length < minPoints(active.type)) return;
      if (active.type === "FRAMING") {
        // Ask which way the members run before saving.
        setDirFor({ points: clean, arcs, conditionId: active.id });
        setDirPreview(null);
        setEdgePick(false);
        return;
      }
      save(active, clean, undefined, arcs);
    },
    [active, save, zoom, draftArcs],
  );

  const removeShape = useCallback(
    (id: string) => {
      if (id.startsWith("pending-")) return;
      const shape = shapes.find((m) => m.id === id);
      const data = shape ? shapeData(shape) : null;
      setRemoving((s) => new Set(s).add(id));
      setSelectedId(null);
      startTransition(async () => {
        try {
          await deleteMeasurement({ projectId, id });
          // Saved but not refreshed in yet: forget the on-screen copy.
          setPending((p) => p.filter((m) => m.id !== id));
          if (data) record({ kind: "delete", id, data });
        } catch (e) {
          setRemoving((s) => {
            const n = new Set(s);
            n.delete(id);
            return n;
          });
          setError(actionMessage(e, "Could not delete the measurement"));
        }
      });
    },
    // shapeData / record are recreated each render; the latest are what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, shapes],
  );

  /** Changes a saved shape and records the change for undo. `before` defaults to the shape's current values. */
  const patchShape = (id: string, patchIn: ShapePatch, before?: ShapePatch) => {
    const shape = shapes.find((m) => m.id === id);
    const patch: ShapePatch = patchIn.points && !patchIn.arcs ? { ...patchIn, arcs: shape?.arcs ?? [] } : patchIn;
    const prev: ShapePatch = before ?? {};
    if (!before && shape) {
      for (const k of Object.keys(patch) as (keyof ShapePatch)[]) {
        if (k === "pitch" || k === "pitch2" || k === "height") prev[k] = shape[k] ?? null;
        else if (k === "points") prev.points = shape.points;
        else if (k === "arcs") prev.arcs = shape.arcs ?? [];
        else if (k === "holes") prev.holes = shape.holes ?? [];
        else if (k === "materialItemId") prev.materialItemId = shape.materialItemId ?? null;
        else if (k === "cased") prev.cased = shape.cased ?? null;
        else if (k === "angle") prev.angle = shape.angle;
        else if (k === "isDeduction") prev.isDeduction = shape.isDeduction;
        else if (k === "conditionId") prev.conditionId = shape.conditionId;
        else if (k === "sizeLocked") prev.sizeLocked = !!shape.sizeLocked;
      }
    }
    if (patch.points) setOverrides((o) => new Map(o).set(id, { points: patch.points!, arcs: patch.arcs, holes: patch.holes }));
    startTransition(async () => {
      try {
        const r = await updateMeasurement({ projectId, id, ...patch });
        if (patch.points) {
          const over = latest.current.find((m) => m.id === id);
          setOverrides((o) => {
            const cur = o.get(id);
            if (!cur || !over) {
              const n = new Map(o);
              n.delete(id);
              return n;
            }
            return new Map(o).set(id, { ...cur, over });
          });
        }
        record({ kind: "update", id, before: prev, after: patch });
        if (r.sizeNote && r.conditionId !== shape?.conditionId) setFlash(`Resized: ${r.sizeNote}`);
      } catch (e) {
        if (patch.points)
          setOverrides((o) => {
            const n = new Map(o);
            n.delete(id);
            return n;
          });
        setError(actionMessage(e, "Could not update the measurement"));
      }
    });
  };

  /** Deletes many shapes at once (drag-selected); one Ctrl+Z brings them all back. */
  const removeMany = (ids: string[]) => {
    const list = shapes.filter((m) => ids.includes(m.id) && !m.pending);
    if (!list.length) return;
    const data = list.map(shapeData).filter((d): d is ShapeData => !!d);
    const gone = list.map((m) => m.id);
    setRemoving((s) => new Set([...s, ...gone]));
    setSelectedId(null);
    setMulti([]);
    startTransition(async () => {
      try {
        await deleteMeasurements({ projectId, ids: gone });
        setPending((p) => p.filter((m) => !gone.includes(m.id)));
        record({ kind: "deleteMany", label: `deleting ${gone.length} shapes`, ids: gone, data });
        setFlash(`Deleted ${gone.length} shapes. (Ctrl+Z to Undo)`);
      } catch (e) {
        setRemoving((s) => new Set([...s].filter((x) => !gone.includes(x))));
        setError(actionMessage(e, "Could not delete the shapes"));
      }
    });
  };

  /** Moves many shapes to another takeoff of the same kind; one Ctrl+Z moves them back. */
  const moveMany = (ids: string[], conditionId: string) => {
    const target = condById.get(conditionId);
    const list = shapes.filter((m) => ids.includes(m.id) && !m.pending && m.conditionId !== conditionId);
    if (!target || !list.length) return;
    startTransition(async () => {
      const changes: { id: string; before: ShapePatch; after: ShapePatch }[] = [];
      try {
        for (const m of list) {
          await updateMeasurement({ projectId, id: m.id, conditionId });
          changes.push({ id: m.id, before: { conditionId: m.conditionId }, after: { conditionId } });
        }
        setFlash(`Moved ${changes.length} shape${changes.length === 1 ? "" : "s"} to ${target.name}. (Ctrl+Z to Undo)`);
      } catch (e) {
        setError(actionMessage(e, "Could not move the shapes"));
      } finally {
        if (changes.length) record({ kind: "updateMany", label: `moving ${changes.length} shapes`, changes });
      }
    });
  };

  /** "Clear takeoff": every shape of the takeoff picked — this sheet, or every sheet. Ctrl+Z puts them back. */
  const clearTakeoff = (c: ViewerCondition, everySheet: boolean) => {
    setClearing(false);
    setSelectedId(null);
    setMulti([]);
    const here = shapes.filter((m) => m.conditionId === c.id && !m.pending).map((m) => m.id);
    setRemoving((s) => new Set([...s, ...here]));
    startTransition(async () => {
      try {
        const rows = await deleteConditionShapes({ projectId, conditionId: c.id, sheetId: everySheet ? null : (sheet?.id ?? null) });
        const gone = rows.map((r) => r.id);
        setPending((p) => p.filter((m) => !gone.includes(m.id)));
        router.refresh();
        if (!rows.length) return setFlash(`${c.name} has nothing to clear`);
        record({
          kind: "deleteMany",
          label: `clearing ${c.name}`,
          ids: rows.map((r) => r.id),
          data: rows.map((r) => ({
            sheetId: r.sheetId,
            conditionId: r.conditionId,
            points: r.points,
            arcs: r.arcs,
            holes: r.holes,
            isDeduction: r.isDeduction,
            angle: r.angle,
            pitch: r.pitch,
            pitch2: r.pitch2,
            height: r.height,
            materialItemId: r.materialItemId,
            cased: r.cased,
          })),
        });
        setFlash(`Cleared ${rows.length} measurement${rows.length === 1 ? "" : "s"} from ${c.name}. (Ctrl+Z to Undo)`);
      } catch (e) {
        setRemoving((s) => new Set([...s].filter((x) => !here.includes(x))));
        setError(actionMessage(e, "Could not clear the takeoff"));
      }
    });
  };

  // --- Auto-count -----------------------------------------------------------------------------
  const autoOn = tool === "autocount" && !!auto && !!active && auto.conditionId === active.id;
  const stopAuto = () => {
    autoAbort.current?.abort();
    autoAbort.current = null;
    setAuto(null);
    setAutoBox(null);
  };
  const startAuto = () => {
    if (!active || !isCountType(active.type)) return;
    autoAbort.current?.abort();
    setAuto(newAutoCount(active.id, auto?.allSheets ?? false));
    setTool("autocount");
    setSelectedId(null);
    showTakeoff(active.id);
  };
  /** Finds the sample (a box on `samplePage`, page units) on this sheet or every sheet. */
  const runAuto = async (conditionId: string, picked: Box, allSheets: boolean, samplePage: number) => {
    autoAbort.current?.abort();
    const ctl = new AbortController();
    autoAbort.current = ctl;
    setAuto((a) => a && { ...a, conditionId, status: "searching", progress: 0, allSheets, results: {}, rejected: [], message: undefined });
    try {
      // On a PDF, what's in the way is left out first: dimension lines, and every word but the symbol's own
      // (a tag's number). A 3080 can't be mistaken for a 2880 once it's gone, and a dimension line through
      // a tag doesn't hide it. A sheet with no scale keeps its dimensions.
      const pdf = plan.kind === "PDF";
      const vectors = new Map<number, Awaited<ReturnType<typeof sheetLinesAndText>>>();
      const linesAndText = async (page: number) => {
        if (!vectors.has(page)) vectors.set(page, await sheetLinesAndText(plan.fileUrl, page));
        return vectors.get(page)!;
      };
      const words = pdf ? sampleWords((await linesAndText(samplePage)).text, picked) : new Set<string>();
      const dimensionsOn = async (page: number) => {
        const upf = sheets.find((sh) => sh.pageNumber === page)?.unitsPerFoot;
        if (!pdf || !upf) return { lines: [], ticks: [] };
        const { segments, text } = await linesAndText(page);
        return findDimensions(segments, upf, text);
      };
      const clutterOn = async (page: number): Promise<Clutter> =>
        pdf ? { segments: (await dimensionsOn(page)).lines, text: clutterText((await linesAndText(page)).text, words) } : { segments: [], text: [] };
      const sheetClutter = await clutterOn(samplePage);
      // The sample also leaves out the dimension ticks (drawn heavy, they'd eat into a copy crossed by one
      // if left out of the whole sheet) and lines running on past the box (a leader to a tag, a wire, a
      // wall); and the box is shrunk to the symbol.
      const inSample: Clutter = pdf
        ? {
            ...sheetClutter,
            ticks: (await dimensionsOn(samplePage)).ticks,
            segments: [...sheetClutter.segments, ...leavingLines((await linesAndText(samplePage)).segments, picked)],
          }
        : sheetClutter;
      let box = picked;
      if (pdf) {
        const k0 = sharpScale(picked, 0);
        const t = symbolBox(eraseClutter(await renderPatchGray(plan.fileUrl, samplePage, k0, picked), k0, inSample, 255, picked));
        box = { x: picked.x + t.x / k0, y: picked.y + t.y / k0, w: t.w / k0, h: t.h / k0 };
      }
      if (ctl.signal.aborted) return;
      // About 48 pixels across the sample, so small symbols keep their detail.
      const want = Math.min(6, Math.max(1.5, 48 / Math.max(box.w, box.h)));
      const first = await renderSheetGray(plan.fileUrl, plan.kind, samplePage, want);
      const sc = first.scale;
      const sample = cropGray(eraseClutter(first.gray, sc, inSample), { x: box.x * sc, y: box.y * sc, w: box.w * sc, h: box.h * sc });
      const thumb = document.createElement("canvas");
      thumb.width = sample.w;
      thumb.height = sample.h;
      thumb.getContext("2d")?.drawImage(first.canvas, box.x * sc, box.y * sc, box.w * sc, box.h * sc, 0, 0, sample.w, sample.h);
      const sampleInfo = { pageNumber: samplePage, box: picked, thumb: thumb.toDataURL() };
      const pages = allSheets ? sheets.map((sh) => sh.pageNumber) : [samplePage];
      // On a PDF, every likely spot gets a second, sharp look: the sheet drawn again around it, close up,
      // where a 2680 and a 2880 don't look alike and a line through a tag doesn't hide it. (What the sample
      // leaves out is "don't care" there: neither asked for nor minded.)
      const K = sharpScale(box, sc);
      const sharp = pdf ? sharpSample(eraseClutter(await renderPatchGray(plan.fileUrl, samplePage, K, box), K, inSample, 200, box)) : null;
      // The search is most of the time; the second look the rest.
      const part = pdf ? 0.6 : 1;
      const results: AutoCount["results"] = {};
      for (const [i, page] of pages.entries()) {
        const sheetId = sheets.find((sh) => sh.pageNumber === page)?.id;
        if (!sheetId) continue;
        const pic = page === samplePage ? first : await renderSheetGray(plan.fileUrl, plan.kind, page, sc);
        if (ctl.signal.aborted) return;
        let found = await searchSheet(
          eraseClutter(pic.gray, pic.scale, page === samplePage ? sheetClutter : await clutterOn(page)),
          { ...sample, data: sample.data.slice() },
          (f) => setAuto((a) => (a && a.status === "searching" ? { ...a, progress: (i + f * part) / pages.length } : a)),
          ctl.signal,
        );
        if (sharp) {
          const looks = found.filter((m) => m.score >= LOOK_FROM);
          const patches = lookPatches(looks, pic.scale, sharp, K);
          const tiles = planTiles(patches, K);
          for (const [t, { tile, items }] of tiles.entries()) {
            const img = await renderPatchGray(plan.fileUrl, page, K, tile);
            if (ctl.signal.aborted) return;
            for (const k of items) looks[k] = { ...looks[k], score: verifyMatch(sharp, cutPatch(img, tile, patches[k], K), looks[k]).score };
            setAuto((a) => (a && a.status === "searching" ? { ...a, progress: (i + part + ((1 - part) * (t + 1)) / tiles.length) / pages.length } : a));
          }
          // Below the slider's lowest setting: not the symbol.
          found = looks.filter((m) => m.score >= 0.45);
        }
        results[page] = {
          sheetId,
          matches: found.map((m) => ({ x: m.x / pic.scale, y: m.y / pic.scale, w: m.w / pic.scale, h: m.h / pic.scale, score: m.score })),
        };
        setAuto((a) => a && { ...a, sample: sampleInfo, results: { ...results }, progress: (i + 1) / pages.length });
      }
      if (!ctl.signal.aborted) setAuto((a) => a && { ...a, status: "done", sample: sampleInfo });
    } catch (e) {
      if (ctl.signal.aborted || (e instanceof Error && e.message === "cancelled")) return;
      setAuto((a) => a && { ...a, status: "error", message: actionMessage(e, "The search failed.") });
    }
  };
  /** Markers this takeoff already has on a sheet (found symbols there aren't counted twice). */
  const markersOn = (page: number): Pt[] => {
    if (!auto) return [];
    if (page === pageNumber) return shapes.filter((m) => m.conditionId === auto.conditionId).map((m) => m.points[0]);
    const sheetId = sheets.find((sh) => sh.pageNumber === page)?.id;
    return countMarkers.filter((m) => m.conditionId === auto.conditionId && m.sheetId === sheetId).map((m) => [m.x, m.y] as Pt);
  };
  const autoPlan = auto ? autoCountPlan(auto, markersOn) : null;
  const addAuto = () => {
    const c = auto ? condById.get(auto.conditionId) : undefined;
    if (!c || !autoPlan || !autoPlan.add.length) return;
    const markers = autoPlan.add;
    const materialItemId = isUnitType(c.type) ? (doorPick[c.id] ?? null) : null;
    const cased = c.type === "WINDOW" ? (casedPick[c.id] ?? true) : null;
    stopAuto();
    setTool("measure");
    startTransition(async () => {
      try {
        const { ids } = await createCountMarkers({ projectId, conditionId: c.id, markers, materialItemId, cased });
        record({ kind: "createMany", ids, conditionId: c.id, markers, materialItemId, cased });
        setFlash(`Added ${ids.length} count${ids.length === 1 ? "" : "s"} to ${c.name}. (Ctrl+Z to Undo)`);
      } catch (e) {
        setError(actionMessage(e, "Could not add the counts"));
      }
    });
  };

  // --- Sheet picker: every plan set and its sheets (this plan's from the live sheet list) ---------
  const sheetGroups = plans.map((p) => {
    const list = p.id === plan.id ? sheets : p.sheets;
    const label = `${p.name}${p.revision > 1 || p.replaced ? ` · Rev ${p.revision}` : ""}${p.replaced ? " (replaced)" : ""}`;
    const options = list.length
      ? list.map((x) => ({
          value: `${p.id}:${x.pageNumber}`,
          planId: p.id,
          page: x.pageNumber,
          // With several plan sets, the closed picker also says which set you're in.
          label: `${plans.length > 1 ? `${p.name} › ` : ""}${x.pageNumber}. ${x.name}${x.scaled ? "" : " (no scale)"}${x.count ? ` · ${x.count}` : ""}`,
        }))
      : // Pages are counted the first time a plan set is opened.
        [{ value: `${p.id}:1`, planId: p.id, page: 1, label: `${plans.length > 1 ? `${p.name} › ` : ""}Open plan` }];
    return { planId: p.id, label, options };
  });
  const flatSheets = sheetGroups.flatMap((g) => g.options);
  const here = flatSheets.findIndex((o) => o.planId === plan.id && o.page === pageNumber);
  const prevSheet = here > 0 ? flatSheets[here - 1] : null;
  const nextSheet = here >= 0 && here < flatSheets.length - 1 ? flatSheets[here + 1] : null;

  // --- Revisions ------------------------------------------------------------------------------
  const prevRev = revision.prev;
  const superseded = !!revision.replacedBy;
  // Old sheet → new sheet, by sheet name then page number.
  const defaultPairs = useMemo(() => (prevRev ? pairSheets(prevRev.sheets, sheets) : new Map<string, string>()), [prevRev, sheets]);
  const pairId = !prevRev || !sheet ? null : (sheet.prevSheetId ?? [...defaultPairs].find(([, n]) => n === sheet.id)?.[0] ?? null);
  const pairSheet = prevRev?.sheets.find((x) => x.id === pairId) ?? null;
  const sheetAlign: Align = sheet && sheet.prevSheetId && sheet.prevSheetId === pairId ? parseAlign(sheet.align) : NO_ALIGN;
  const saveAlign = (prevSheetId: string | null, align: Align | null) => {
    if (!sheet) return;
    startTransition(async () => {
      try {
        await saveSheetAlign({ projectId, sheetId: sheet.id, prevSheetId, align });
        router.refresh();
      } catch (e) {
        setError(actionMessage(e, "Could not save"));
      }
    });
  };
  /** Points clicked on the old drawing and then the same points on the new one → line the sheets up. */
  const finishAlign = (a = aligning) => {
    setAligning(null);
    if (!a) return;
    const n = Math.min(a.old.length, a.now.length);
    if (!n) return;
    saveAlign(pairId, composeAlign(sheetAlign, alignFromPairs(a.old.slice(0, n), a.now.slice(0, n))));
    setFlash(n === 1 ? "Old sheet shifted to align" : "Sheets aligned");
  };
  // Takeoff shapes on (or inside) a change between the revisions.
  const changedShapes =
    compare && pairSheet && diff
      ? shapes.flatMap((m) => {
          const c = condById.get(m.conditionId);
          if (!c || m.pending || !m.points.length) return [];
          const pad = isCountType(c.type) ? 10 : 4;
          const xs = m.points.map((q) => q[0]);
          const ys = m.points.map((q) => q[1]);
          const box = {
            x: Math.min(...xs) - pad,
            y: Math.min(...ys) - pad,
            w: Math.max(...xs) - Math.min(...xs) + 2 * pad,
            h: Math.max(...ys) - Math.min(...ys) + 2 * pad,
          };
          return diff.changedIn(box.x, box.y, box.w, box.h) > 6 ? [{ m, c, box }] : [];
        })
      : [];

  const runHistory = (direction: "undo" | "redo") => {
    // Still saving (the last shape, or the last undo): this one waits its turn — undoing before a
    // save is back would undo the step before it, or leave the shape on screen.
    if (savingRef.current) {
      queuedHistory.current.push(direction);
      return;
    }
    const from = direction === "undo" ? history.current.undo : history.current.redo;
    const entry = from.pop();
    if (!entry) return;
    syncHistory();
    setSelectedId(null);
    setMulti([]);
    // The shapes this takes away go from the screen now (back if it fails).
    const undo = direction === "undo";
    const going = (
      entry.kind === "create" ? (undo ? [entry.id] : [])
      : entry.kind === "delete" ? (undo ? [] : [entry.id])
      : entry.kind === "createMany" || entry.kind === "addMany" ? (undo ? entry.ids : [])
      : entry.kind === "deleteMany" ? (undo ? [] : entry.ids)
      : entry.kind === "replace" ? (undo ? entry.addedIds : entry.removedIds)
      : []
    ).map(resolveId);
    if (going.length) {
      const g = new Set(going);
      setRemoving((r) => new Set([...r, ...going]));
      setPending((p) => p.filter((m) => !g.has(m.id)));
    }
    startTransition(async () => {
      try {
        if (entry.kind === "createMany") {
          if (direction === "undo") await deleteMeasurements({ projectId, ids: entry.ids.map(resolveId) });
          else {
            const { ids } = await createCountMarkers({
              projectId,
              conditionId: entry.conditionId,
              markers: entry.markers,
              materialItemId: entry.materialItemId,
              cased: entry.cased,
            });
            entry.ids.forEach((old, i) => idMap.current.set(resolveId(old), ids[i]));
          }
          (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
          setFlash(`${direction === "undo" ? "Undid" : "Redid"} auto-count`);
          return;
        }
        if (entry.kind === "addMany") {
          if (direction === "undo") await deleteMeasurements({ projectId, ids: entry.ids.map(resolveId) });
          else {
            const { ids } = await createShapes({ projectId, shapes: entry.data });
            entry.ids.forEach((old, i) => idMap.current.set(resolveId(old), ids[i]));
          }
          (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
          setFlash(`${direction === "undo" ? "Undid" : "Redid"} ${entry.label}`);
          return;
        }
        if (entry.kind === "deleteMany") {
          if (direction === "undo") {
            const { ids } = await restoreShapes({ projectId, shapes: entry.data });
            entry.ids.forEach((old, i) => ids[i] && idMap.current.set(resolveId(old), ids[i]!));
          } else await deleteMeasurements({ projectId, ids: entry.ids.map(resolveId) });
          (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
          setFlash(`${direction === "undo" ? "Undid" : "Redid"} ${entry.label}`);
          return;
        }
        if (entry.kind === "replace") {
          // Undo: the new shapes go, the old one comes back. Redo: the other way.
          const [goIds, back, backIds] =
            direction === "undo" ? [entry.addedIds, entry.removed, entry.removedIds] : [entry.removedIds, entry.added, entry.addedIds];
          await deleteMeasurements({ projectId, ids: goIds.map(resolveId) });
          const { ids } = await createShapes({ projectId, shapes: back });
          backIds.forEach((old, i) => idMap.current.set(resolveId(old), ids[i]));
          (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
          setFlash(`${direction === "undo" ? "Undid" : "Redid"} ${entry.label}`);
          return;
        }
        if (entry.kind === "updateMany") {
          for (const ch of entry.changes) await updateMeasurement({ projectId, id: resolveId(ch.id), ...(direction === "undo" ? ch.before : ch.after) });
          (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
          setFlash(`${direction === "undo" ? "Undid" : "Redid"} ${entry.label}`);
          return;
        }
        const recreate = async (data: ShapeData) => {
          const old = resolveId(entry.id);
          const id = await saveShape(data);
          idMap.current.set(old, id);
        };
        const remove = () => deleteMeasurement({ projectId, id: resolveId(entry.id) });
        if (entry.kind === "create") await (direction === "undo" ? remove() : recreate(entry.data));
        else if (entry.kind === "delete") await (direction === "undo" ? recreate(entry.data) : remove());
        else
          await updateMeasurement({
            projectId,
            id: resolveId(entry.id),
            ...(direction === "undo" ? entry.before : entry.after),
          });
        (direction === "undo" ? history.current.redo : history.current.undo).push(entry);
        setFlash(
          `${direction === "undo" ? "Undid" : "Redid"} ${entry.kind === "create" ? "adding a shape" : entry.kind === "delete" ? "a delete" : "an edit"}`,
        );
      } catch (e) {
        if (going.length)
          setRemoving((r) => {
            const n = new Set(r);
            for (const id of going) n.delete(id);
            return n;
          });
        setError(actionMessage(e, `Could not ${direction}`));
      } finally {
        syncHistory();
      }
    });
  };
  // Undos pressed while saving, one at a time once it's done.
  useEffect(() => {
    if (!saving && queuedHistory.current.length) runHistory(queuedHistory.current.shift()!);
    // runHistory is recreated each render; the latest is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving]);

  const copySelected = () => {
    if (!selected || selected.pending) return;
    clipboard.current = shapeData(selected);
    setFlash("Copied. Ctrl+V to paste.");
  };
  /** Pastes the copied shape centred on `at` (or nudged off the original). */
  const pasteAt = (at: Pt | null) => {
    const c = clipboard.current;
    if (!c || !sheet) return;
    if (!condById.has(c.conditionId)) return setError("The copied shape's takeoff no longer exists");
    const [cx, cy] = centroid(c.points);
    const to: Pt = at ?? [cx + 24 / zoom, cy + 24 / zoom];
    const dx = to[0] - cx;
    const dy = to[1] - cy;
    createShape({
      ...c,
      sheetId: sheet.id,
      points: c.points.map(([x, y]) => [x + dx, y + dy] as Pt),
      holes: c.holes?.map((h) => h.map(([x, y]) => [x + dx, y + dy] as Pt)),
    });
  };
  /**
   * "Change items": one part of a takeoff with other items (a porch ceiling in pine, not drywall).
   * Like copying a takeoff — "2x6 joists (copy)", items and all — with only this shape moved to
   * it; its panel opens next to rename it and change its items.
   */
  const changeItems = (measurementIds: string[]) =>
    startTransition(async () => {
      try {
        const r = await copyConditionForShape({ projectId, measurementIds });
        setMulti([]);
        freshCopy.current = r;
        router.push(`${editHref(r.id)}&fresh=1`, { scroll: false });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not copy the takeoff");
      }
    });

  const duplicateSelected = () => {
    if (!selected || selected.pending) return;
    clipboard.current = shapeData(selected);
    pasteAt(null);
  };

  /**
   * Finishes picking a framing direction. `null` = the default: for a new outline,
   * horizontal or vertical (whichever is closer to its first edge); for an existing
   * shape, no change.
   */
  const finishDirection = useCallback(
    (angle: number | null) => {
      if (dirFor && "points" in dirFor) {
        const cond = condById.get(dirFor.conditionId);
        if (cond) save(cond, dirFor.points, angle ?? nearestAxis(firstEdgeAngle(dirFor.points)), dirFor.arcs);
      } else if (dirFor && angle !== null) {
        patchShape(dirFor.id, { angle });
      }
      setDirFor(null);
      setDirPreview(null);
      setEdgePick(false);
    },
    // patchShape is recreated each render; the latest is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dirFor, condById, save, projectId],
  );

  // --- Keyboard ------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(e.type === "keydown");
      if (e.key === "Alt") {
        setAltHeld(e.type === "keydown");
        e.preventDefault(); // keep the browser menu from grabbing focus
      }
      if (e.target instanceof Element && e.target.closest("input, select, textarea")) return;
      if (e.key === " ") {
        setSpaceHeld(e.type === "keydown");
        e.preventDefault();
        return;
      }
      if (e.type !== "keydown") return;
      if (upperPlacing || upperPicking) {
        if (e.key === "Escape") {
          setUpperPlacing(null);
          setUpperPicking(false);
        } else if (upperPlacing && e.key.toLowerCase() === "r") turnUpper();
        return;
      }
      if (dirFor) {
        const k = e.key.toLowerCase();
        if (k === "h") finishDirection(sideways ? Math.PI / 2 : 0);
        else if (k === "v") finishDirection(sideways ? 0 : Math.PI / 2);
        else if (k === "e") setEdgePick((v) => !v);
        else if (e.key === "Enter") finishDirection(null);
        else if (e.key === "Escape") {
          setDirFor(null);
          setDirPreview(null);
          setEdgePick(false);
        }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && (k === "z" || k === "y")) {
        e.preventDefault();
        runHistory(k === "y" || e.shiftKey ? "redo" : "undo");
        return;
      }
      if (mod && k === "c" && selected) {
        copySelected();
        return;
      }
      if (mod && k === "v") {
        e.preventDefault();
        pasteAt(pointerPage.current);
        return;
      }
      if (mod && k === "d" && selected) {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (mod) return;
      if (e.key === "Escape") {
        if (tool === "autocount") {
          stopAuto();
          setTool("measure");
        }
        if (tool === "findwalls" || tool === "findarea" || tool === "findopenings") setTool("measure");
        setSplitting(null);
        setEdgeChip(null);
        setPointChip(null);
        setAligning(null);
        resetDraft();
        setCalib([]);
        setRuler([]);
        setSelectedId(null);
        setMulti([]);
        setNewLikeMany(null);
        setClearing(false);
      } else if (e.key === "Enter" && splitting) {
        if (splitting.pts.length >= 2) splitArea(splitting.id, splitting.pts);
      } else if ((e.key === "Backspace" || e.key === "Delete") && splitting) {
        // Splitting: takes back the last split click — never the area.
        e.preventDefault();
        setSplitting({ ...splitting, pts: splitting.pts.slice(0, -1) });
      } else if (e.key === "Enter" && draft.length) {
        finishDraft(draft);
      } else if ((e.key === "Backspace" || e.key === "Delete") && draft.length) {
        e.preventDefault();
        setDraftArcs((a) => a.filter((i) => i < draft.length - 1));
        setArcNext(false);
        setDraft((d) => d.slice(0, -1));
      } else if ((e.key === "Backspace" || e.key === "Delete") && multi.length > 1) {
        e.preventDefault();
        removeMany(multi);
      } else if ((e.key === "Backspace" || e.key === "Delete") && selectedId) {
        e.preventDefault();
        removeShape(selectedId);
      } else if ((e.key === "a" || e.key === "A") && tool === "measure" && active && canArc(active.type)) {
        setArcNext((v) => !v);
      } else if (e.key === "v" || e.key === "V") {
        setTool("select");
      } else if (e.key === "r" || e.key === "R") {
        setTool("ruler");
      } else if ((e.key === "m" || e.key === "M") && active) {
        setTool("measure");
        setHidden((h) => (h.has(active.id) ? new Set([...h].filter((x) => x !== active.id)) : h));
      } else if (
        e.type === "keydown" &&
        /^[1-9]$/.test(e.key) &&
        (active?.type === "WINDOW" || active?.type === "DOOR") &&
        listOf(active.id)[Number(e.key) - 1]
      ) {
        // Windows and doors: its number on the takeoff's list picks it (then click the plan).
        const id = listOf(active.id)[Number(e.key) - 1].id;
        setDoorPick((cur) => ({ ...cur, [active.id]: id }));
        if (tool !== "measure") setTool("measure");
      } else if (e.key === "d" || e.key === "D") {
        setDeduct((d) => !d);
      } else if (e.key === "+" || e.key === "=") {
        zoomAt(targetRef.current * 1.25);
      } else if (e.key === "-") {
        zoomAt(targetRef.current / 1.25);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
    // The edit helpers (runHistory, copy/paste) are recreated each render; listening with the latest is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draft,
    selectedId,
    selected,
    multi,
    finishDraft,
    removeShape,
    active,
    zoom,
    zoomAt,
    dirFor,
    finishDirection,
    tool,
    upperPlacing,
    upperPicking,
    lists,
    // (Splitting changes what Enter / Backspace do — without it here, Backspace deleted the area being split.)
    splitting,
  ]);

  // --- Framing direction chooser ---------------------------------------------------------
  // The outline being aimed, its default direction, and what the preview shows right now.
  const dirShape = dirFor
    ? "points" in dirFor
      ? {
          points: dirFor.points,
          arcs: dirFor.arcs,
          conditionId: dirFor.conditionId,
          angle: nearestAxis(firstEdgeAngle(dirFor.points)),
        }
      : (shapes.find((m) => m.id === dirFor.id) ?? null)
    : null;
  const dirCond = dirShape ? (condById.get(dirShape.conditionId) ?? null) : null;
  const hoverEdge = dirFor && edgePick && dirShape && cursor ? nearestEdge(dirShape.points, cursor, EDGE_PICK_PX / zoom) : null;
  const dirAngle = dirShape ? (hoverEdge !== null ? edgeAngle(dirShape.points, hoverEdge) : (dirPreview ?? dirShape.angle)) : 0;

  // --- Mouse ---------------------------------------------------------------------------
  // A drag-pan: where it started (to tell a drag from a click) and where the pointer was last.
  const panRef = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    right?: boolean; // started with the right button
  } | null>(null);
  const suppressClick = useRef(false);
  const suppressContext = useRef(false);
  // The last click on the plan added a point to the shape being drawn (so a second click right after it is a double-click finish).
  const lastClickAdded = useRef(false);
  const panning =tool === "pan" || spaceHeld;

  const onPointerDown = (e: React.PointerEvent) => {
    // A new press: whatever the last drag meant to swallow is over. (A right- or middle-drag pan ends
    // with no click to swallow — kept, it ate the next real click on the plan.)
    suppressClick.current = false;
    suppressContext.current = false;
    const el = scrollRef.current;
    if (!el) return;
    // Auto-count: drag a box around the sample symbol (clicks on found rings toggle them instead).
    if (tool === "autocount" && e.button === 0 && !panning && auto && auto.status !== "searching" && !(e.target as Element).closest("[data-found]")) {
      e.preventDefault();
      const p = toPage(e.clientX, e.clientY);
      setAutoBox({ a: p, b: p });
      try {
        svgRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already released */
      }
      return;
    }
    // Editing the selected shape: grab a point handle, or the shape itself.
    if (tool === "select" && e.button === 0 && !panning && !dirFor && !splitting && selected && !selected.pending) {
      const target = e.target as Element;
      const handle = target.closest("[data-handle]");
      const onShape = target.closest(`[data-shape="${selected.id}"]`);
      if (handle || onShape) {
        const start = toPage(e.clientX, e.clientY);
        // Areas and lines are reshaped by their points, never dragged whole (a missed point grab dragged the whole
        // area off). A press near a point grabs that point; anywhere else on the shape is just a click.
        const st = condById.get(selected.conditionId)?.type ?? "";
        const pointsOnly = st === "AREA" || st === "FRAMING" || isLineType(st);
        let index = handle ? Number(handle.getAttribute("data-handle")) : -1;
        if (index < 0 && pointsOnly) {
          let bd = 14 / zoom;
          selected.points.forEach((q, i) => {
            const d = Math.hypot(q[0] - start[0], q[1] - start[1]);
            if (d < bd) (bd = d), (index = i);
          });
          if (index < 0) return;
        }
        e.preventDefault();
        setDrag({
          id: selected.id,
          mode: index >= 0 ? "vertex" : "move",
          index,
          start,
          startPoints: selected.points,
          points: selected.points,
          moved: false,
        });
        // The mouse is held for the drag only once it moves (onPointerMove): a plain click still
        // reaches the shape (its chip) or the point (its chip).
        return;
      }
    }
    // Select: drag on the plan (not on a shape) to box shapes in. Shift+drag adds to the ones picked.
    if (tool === "select" && e.button === 0 && !panning && !dirFor && !splitting && e.target === svgRef.current) {
      e.preventDefault();
      const p = toPage(e.clientX, e.clientY);
      setBoxSel({ a: p, b: p, add: e.shiftKey });
      try {
        svgRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already released */
      }
      return;
    }
    // Right-drag pans too (a quick right-click without moving still finishes a shape / removes a point).
    const rightPan = e.button === 2 && !(e.target as Element).closest("[data-handle]");
    const wantsPan = e.button === 1 || rightPan || panning;
    if (!wantsPan) return;
    e.preventDefault();
    panRef.current = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      right: rightPan,
    };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pan = panRef.current;
    if (pan && scrollRef.current) {
      // (A right-click's hand shake isn't a pan: it still finishes the shape / the split.)
      if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > (pan.right ? 8 : 3)) pan.moved = true;
      // Moved by how far the pointer went since last time (not from where the drag started), so a
      // wheel zoom gliding at the same moment adds to it instead of being yanked back.
      const dx = e.clientX - pan.lastX;
      const dy = e.clientY - pan.lastY;
      pan.lastX = e.clientX;
      pan.lastY = e.clientY;
      scrollRef.current.scrollLeft -= dx;
      scrollRef.current.scrollTop -= dy;
      // A zoom still gliding holds a spot of the plan on screen: that spot moves with the hand.
      const a = anchorRef.current;
      if (a) {
        a.cx += dx;
        a.cy += dy;
      }
      return;
    }
    if (!svgRef.current) return;
    const raw = toPage(e.clientX, e.clientY);
    pointerPage.current = raw;
    if (upperPlacing) {
      // The floor above follows the pointer, and snaps to this floor's walls when it's close (Alt: no snap).
      const al = placement(upperPlacing.walls, upperPlacing.scale, upperPlacing.turns, raw);
      // Not to its own walls (both floors on one page): only this floor's.
      const own = new Set(upperPlacing.walls.map((w) => JSON.stringify(w)));
      const below = thisFloorWalls.filter((w) => !own.has(JSON.stringify(w)));
      const s = snapOn && !altHeld ? snapPlacement(al, upperPlacing.walls, below, (SNAP_PX * 1.5) / zoom) : { align: al, snapped: null };
      setUpperPlacing({ ...upperPlacing, align: s.align, snapped: s.snapped });
      return;
    }
    if (autoBox) {
      setAutoBox({ ...autoBox, b: raw });
      return;
    }
    if (boxSel) {
      setBoxSel({ ...boxSel, b: raw });
      return;
    }
    if (drag) {
      let points: Pt[];
      if (drag.mode === "vertex") {
        const hit = magnet(raw, drag.id);
        setSnapHit(hit);
        const p = hit?.point ?? raw;
        // (Points of the shape on the same spot — merged — move as one.)
        const at = drag.startPoints[drag.index];
        points = drag.startPoints.map((q, i) => (i === drag.index || (q[0] === at[0] && q[1] === at[1]) ? p : q));
      } else {
        const dx = raw[0] - drag.start[0];
        const dy = raw[1] - drag.start[1];
        points = drag.startPoints.map(([x, y]) => [x + dx, y + dy] as Pt);
      }
      const moved = drag.moved || dist(raw, drag.start) * zoom > 3;
      if (moved && !drag.moved)
        try {
          svgRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* pointer already released */
        }
      setDrag({ ...drag, points, moved });
      return;
    }
    if (tool === "measure" || tool === "calibrate" || tool === "ruler") {
      // Near the first point of an outline: it locks on, so the last click closes the shape.
      if (closingAt(raw)) {
        setSnapHit({ point: draft[0], kind: "vertex" });
        setCursor(draft[0]);
        return;
      }
      const hit = magnet(raw);
      setSnapHit(hit);
      setCursor(hit?.point ?? raw);
    } else if (splitting) {
      // Split line clicks lock onto corners and lines like measuring does.
      const hit = magnet(raw);
      setSnapHit(hit);
      setCursor(hit?.point ?? raw);
    } else if (dirFor) setCursor(raw);
  };

  const onPointerUp = () => {
    if (autoBox) {
      const [a, b] = [autoBox.a, autoBox.b];
      const box = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
      setAutoBox(null);
      if (auto && box.w * zoom > 6 && box.h * zoom > 6) void runAuto(auto.conditionId, box, auto.allSheets, pageNumber);
      return;
    }
    if (boxSel) {
      const { a, b, add } = boxSel;
      setBoxSel(null);
      const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
      const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      // Barely moved: a click on the plan (it clears the selection).
      if ((x1 - x0) * zoom < 4 && (y1 - y0) * zoom < 4) return;
      suppressClick.current = true;
      // Shapes entirely inside the box, of the takeoffs showing.
      const inside = shapes
        .filter((m) => !m.pending && condById.has(m.conditionId) && !hidden.has(m.conditionId) && m.points.length > 0)
        .filter((m) => m.points.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1))
        .map((m) => m.id);
      selectSet(add ? Array.from(new Set([...picked, ...inside])) : inside);
      return;
    }
    if (panRef.current?.moved) suppressClick.current = true;
    // A right-drag pan shouldn't also finish the shape on release.
    if (panRef.current?.moved && panRef.current.right) suppressContext.current = true;
    const wasPanning = !!panRef.current;
    panRef.current = null;
    if (wasPanning) trimRoom();
    if (drag) {
      if (drag.moved) {
        suppressClick.current = true;
        const m = shapes.find((x) => x.id === drag.id);
        const dx = drag.points[0][0] - drag.startPoints[0][0], dy = drag.points[0][1] - drag.startPoints[0][1];
        // Moved whole, an area's holes go with it.
        if (drag.mode === "move" && m?.holes?.length)
          patchShape(drag.id, { points: drag.points, holes: m.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as Pt)) }, { points: drag.startPoints, holes: m.holes });
        else patchShape(drag.id, { points: drag.points }, { points: drag.startPoints });
        setEdgeChip(null);
        setPointChip(null);
      } else if (drag.mode === "vertex") {
        // A point clicked, not dragged: its chip (Remove point / Break here).
        suppressClick.current = true;
        setEdgeChip(null);
        setPointChip({ id: drag.id, index: drag.index });
      }
      setDrag(null);
      setSnapHit(null);
    }
  };

  /** Double-click on a selected outline or line: add a point on the nearest edge. */
  const onDoubleClickShape = (e: React.MouseEvent) => {
    if (tool !== "select" || !selected || selected.pending) return;
    const c = condById.get(selected.conditionId);
    if (!c || isCountType(c.type)) return;
    const p = toPage(e.clientX, e.clientY);
    const pts = selected.points;
    const closed = !isLineType(c.type);
    let best = -1;
    let bestD = 14 / zoom;
    let at: Pt = p;
    const edges = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < edges; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const q: Pt = [a[0] + t * dx, a[1] + t * dy];
      const d = dist(p, q);
      if (d < bestD) {
        bestD = d;
        best = i;
        at = q;
      }
    }
    if (best < 0) return;
    e.stopPropagation();
    patchShape(selected.id, {
      points: [...pts.slice(0, best + 1), at, ...pts.slice(best + 1)],
      arcs: (selected.arcs ?? []).map((i) => (i > best ? i + 1 : i)),
    });
  };

  const onClick = (e: React.MouseEvent) => {
    const addedBefore = lastClickAdded.current;
    lastClickAdded.current = false;
    // No scale yet: the card in the middle of the plan asks for one before anything is drawn.
    if (needsScale) return;
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (panning) return;
    if (splitting) {
      const p = cursor ?? toPage(e.clientX, e.clientY);
      setSplitting({ ...splitting, pts: [...splitting.pts, p] });
      return;
    }
    if (upperPlacing) {
      // Double-click sets it where it is.
      if (e.detail >= 2) {
        saveUpper({ sourceSheetId: upperPlacing.sourceSheetId, walls: upperPlacing.walls, align: upperPlacing.align });
        showUpper(true);
        setUpperPlacing(null);
      }
      return;
    }
    if (upperPicking && sheet) {
      // Both floors on this page: one of the floor above's walls picks that floor (its traced walls, or Find walls).
      const p = toPage(e.clientX, e.clientY);
      let walls = pickFloor(thisFloorWalls, p, (SNAP_PX * 1.5) / zoom, unitsPerFoot ? unitsPerFoot * 0.75 : 12 / zoom);
      if (!walls && vectors?.length && unitsPerFoot) {
        const wl = wallLinesFor(vectors, unitsPerFoot);
        const r = findWalls(wl.segs, p, { unitsPerFoot, clickRadius: Math.max((SNAP_PX * 1.5) / zoom, pictureSheet ? (9 * unitsPerFoot) / 12 : 0), outside: wl.outside, doors: doorSwings, fills, ...(pictureSheet ? { toleranceIn: 1, picture: true } : {}) });
        if (r.ok) walls = r.runs as Pt[][];
      }
      if (!walls) return setError("No wall found. Click a wall of the floor above.");
      setError(null);
      startUpperPlacing(sheet.id, walls, 1, p);
      return;
    }
    if (tool === "autocount") return;
    if (aligning) {
      const p = toPage(e.clientX, e.clientY);
      const next = aligning.old.length > aligning.now.length ? { ...aligning, now: [...aligning.now, p] } : { ...aligning, old: [...aligning.old, p] };
      if (next.now.length >= 2) finishAlign(next);
      else setAligning(next);
      return;
    }
    if (dirFor) {
      // Only "parallel to a wall" uses the plan: click a highlighted edge of the outline.
      if (edgePick && dirShape && hoverEdge !== null) finishDirection(edgeAngle(dirShape.points, hoverEdge));
      return;
    }
    if (tool === "findopenings") {
      // Find openings: one click inside an opening takes it off jamb to jamb (opening-detect) — the header and studs come
      // with it from the takeoff. A click that finds no opening adds nothing (the user: clicks only count on openings, never
      // on a wall). By hand is Measure.
      if (!active || !sheet || active.type !== "OPENING") return;
      if (!unitsPerFoot) return setError("Set the sheet scale first.");
      if (e.detail >= 2) return;
      const click = toPage(e.clientX, e.clientY);
      // Saved quietly, to learn which openings the finder misses (OpeningFindLog).
      const log = { projectId, sheetId: sheet.id, conditionId: active.id, click, unitsPerFoot, version: OPENING_DETECT_VERSION };
      if (!vectors || !vectors.length) {
        void logOpeningFind({ ...log, ok: false, reason: "scanned" });
        return setError("Openings can't be detected on scanned sheets. Use Measure.");
      }
      const t0 = performance.now();
      const o = findOpening(vectors, click, { unitsPerFoot, swings: doorSwings });
      const ms = performance.now() - t0;
      if (!o) {
        void logOpeningFind({ ...log, ok: false, reason: "none", ms });
        return setFlash("No opening found. Click inside an opening.");
      }
      const found = { ...log, ok: true, a: o.a, b: o.b, widthIn: o.widthIn, ms };
      if (openingTaken(o.a, o.b)) {
        void logOpeningFind({ ...found, reason: "taken" });
        return setFlash("That opening is already measured. Nothing was added.");
      }
      recentOpenings.current = [...recentOpenings.current.filter((r) => Date.now() - r.at < 3000), { a: o.a, b: o.b, at: Date.now() }];
      setOpeningSnap({ click, a: o.a, b: o.b, key: Date.now() });
      createShape(shapeFor(active, sheet.id, [o.a, o.b]), true, (id) => void logOpeningFind({ ...found, measurementId: id }));
      return;
    }
    if (tool === "findwalls") {
      // One click on a wall: the wall finder follows the connected walls as thick (wall-detect).
      if (!active || !sheet) return;
      if (!unitsPerFoot) return setError("Set the sheet scale first.");
      if (!vectors || !vectors.length)
        return setError("Walls can't be detected on scanned sheets. Use Measure.");
      const clicked = toPage(e.clientX, e.clientY);
      const t0 = performance.now();
      const wl = wallLinesFor(vectors, unitsPerFoot);
      // (A click on a window's glass on a picture sheet: the glass reads as a thin wall of its own — it's taken as a click
      // on the wall beside the window. 245 Balsam, 2026-12-08.)
      const click = pictureSheet && wl.glass.length ? offGlass(clicked, wl.glass, unitsPerFoot, pictureFill.current ?? undefined) : clicked;
      // The wall AI (local only) reads the clicked wall's size: Find walls looks for the gap between the lines that's that
      // size (a 2x4 drawn with siding isn't read as 11"), and the size said below is the AI's — plans draw a 2x4 5½" or
      // 7⅜" thick, so the lines alone can't tell. (Plan Lab, 3,600 clicks it never saw: size right 97% vs 90%.)
      const aiMap = roomAi.current?.wallMap(vectors, unitsPerFoot);
      const aiSize = aiMap ? aiWallAt(aiMap, click[0], click[1]) : null;
      // (A picture sheet's wall is empty gray between its two faces: a click in the middle of a 10" one is 5" from
      // either — reached from anywhere on the wall. 245 Balsam, 2026-12-07.)
      // (On a picture sheet its traced walls' thickness wavers a little — a pixel or two either way — so a wall of one
      // size reads 4⅜" here and 4⅞" there: walls within 1" of the clicked one are the same size. A 2x4 and a 2x6 are 2"
      // apart. 245 Balsam, 2026-12-07: a click got a third of the outside walls at ½".)
      const wallOpts = { unitsPerFoot, clickRadius: Math.max((SNAP_PX * 1.5) / zoom, pictureSheet ? (9 * unitsPerFoot) / 12 : 0), outside: wl.outside, doors: doorSwings, fills, filled: pictureSheet && pictureFill.current ? filledAt : undefined, kind: kindFromName(active.name), wantStud: aiSize ?? undefined, aiMap, lineAi: roomFinder.current?.lineAi(vectors, unitsPerFoot), ...(pictureSheet ? { toleranceIn: 1, picture: true } : {}) };
      let r = findWalls(wl.segs, click, wallOpts);
      const sizeOf = (t: number) => aiSize ?? drawnStud(t);
      // The wall AI (local only): an inside 2x6 wall clicked → every inside wall that thickness on the sheet that the AI
      // reads as 2x6 (plumbing walls are rarely joined to each other), not just the ones joined to it.
      const wallAi = !!aiMap && r.ok && r.kind === "interior" && sizeOf(r.thicknessIn) === "2x6" ? aiMap : undefined;
      if (wallAi) {
        const every = findWalls(wl.segs, click, { ...wallOpts, everyInside: true });
        if (every.ok) {
          const runs = keepAi2x6(wallAi, every.runs, click, wallOpts.outside);
          r = { ...every, runs, lengthFt: runsFt(runs, unitsPerFoot) };
        }
      }
      // Saved quietly, to improve the wall finder from real use (WallFindLog); "+ai" when the AI helped.
      const log = { projectId, sheetId: sheet.id, conditionId: active.id, click: clicked, unitsPerFoot, version: aiMap ? `${WALL_DETECT_VERSION}+ai` : WALL_DETECT_VERSION, ms: performance.now() - t0 };
      if (!r.ok) {
        void logWallFind({ ...log, ok: false, reason: r.reason });
        return setError(
          r.reason === "no-line"
            ? "No line found. Click a wall line."
            : r.reason === "no-wall"
              ? "Not a wall line. Try another line of the wall."
              : "Set the sheet scale first.",
        );
      }
      setError(null);
      // A wall is never counted twice: what's already measured on this sheet (any wall takeoff) is left out — and
      // what a click a moment ago added, before it shows (a double-click, two quick clicks).
      const inch = unitsPerFoot / 12;
      const now = Date.now();
      justAdded.current = justAdded.current.filter((j) => now - j.at < 3000);
      const existing = [
        ...shapes.filter((m) => !m.isDeduction && condById.get(m.conditionId)?.type === "WALL").map((m) => m.points),
        ...justAdded.current.filter((j) => j.sheetId === sheet.id).map((j) => j.points),
      ];
      const runs = withoutExisting(r.runs as Pt[][], existing, (r.thicknessIn / 2 + 1.5) * inch, 6 * inch);
      // Little walls of another size it swept in (a porch's stub drawn fatter): on their own size's takeoff — this one's
      // name with the size swapped ("Ext 2x4 Wall" → "Ext 2x6 Wall") when the job has it, else this one.
      const little = (r.ok && "others" in r ? (r.others ?? []) : []).flatMap((o) => {
        const size = drawnStud(o.thicknessIn);
        const name = size ? active.name.replace(/2\s*x\s*(4|6|8|10|12)/i, size).trim().toLowerCase() : "";
        const own = (name && conditions.find((c) => c.type === "WALL" && c.id !== active.id && c.name.trim().toLowerCase() === name)) || active;
        return withoutExisting(o.runs as Pt[][], existing, (o.thicknessIn / 2 + 1.5) * inch, 6 * inch).map((run) => ({ run, cond: own }));
      });
      const found = { ...log, ok: true, kind: r.kind, thicknessIn: r.thicknessIn, lengthFt: r.lengthFt, runs: r.runs as Pt[][] };
      if (!runs.length && !little.length) {
        void logWallFind({ ...found, addedLf: 0, measurementIds: [] });
        return setFlash("Those walls are already measured. Nothing was added.");
      }
      for (const run of [...runs, ...little.map((l) => l.run)]) justAdded.current.push({ sheetId: sheet.id, points: run, at: now });
      const lf = runsLf(runs) / unitsPerFoot;
      const skipped = r.lengthFt - lf > 0.5 ? ` (${num(r.lengthFt - lf)} lf already measured, skipped)` : "";
      // Added right away — each wall on its own, undone together (Ctrl+Z); click one + Delete to drop it.
      createMany(
        [...runs.map((run) => shapeFor(active, sheet.id, run)), ...little.map((l) => shapeFor(l.cond, sheet.id, l.run))],
        `adding ${runs.length + little.length} walls`,
        (ids) => void logWallFind({ ...found, addedLf: lf, measurementIds: ids }),
      );
      // Drawn a different size than this takeoff (2x6 walls, a 2x4 takeoff): said, so it can be undone.
      const drawnAs = sizeOf(r.thicknessIn);
      const takeoffStud = active.memberSize?.match(/2\s*x\s*(4|6|8|10|12)/i)?.[1];
      const mismatch =
        drawnAs && takeoffStud && drawnAs !== `2x${takeoffStud}` ? `. Drawn as ${drawnAs}; takeoff is ${active.memberSize}.` : "";
      const otherTo = [...new Set(little.map((l) => l.cond.name))];
      const plusLittle = little.length ? `, ${little.length} short wall${little.length === 1 ? "" : "s"} to ${otherTo.join(", ")}` : "";
      setFlash(`Added ${runs.length} ${r.kind} wall${runs.length === 1 ? "" : "s"} · ${num(lf)} lf${skipped}${plusLittle}${mismatch || "."} (Ctrl+Z to Undo)`);
      return;
    }
    if (tool === "findarea") {
      // One click in a room: its floor, to the inside of the walls, added right away (room-detect).
      if (!active || !sheet) return;
      if (!unitsPerFoot) return setError("Set the sheet scale first.");
      if (!vectors || !vectors.length)
        return setError("Areas can't be detected on scanned sheets. Use Measure.");
      const click = toPage(e.clientX, e.clientY);
      const t0 = performance.now();
      const forSheet = sheet.id;
      const cond = active;
      const isDeduction = deduct;
      // (Worked out in the background; "Finding…" only if it takes a moment.)
      const finding = "Finding the room…";
      const slow = window.setTimeout(() => setFlash(finding), 400);
      // (A picture sheet with the AI's reading there: the rules aren't asked — their room isn't used.)
      const pictureAi = pictureSheet && !!roomAi.current?.map(vectors, unitsPerFoot);
      void (pictureAi ? Promise.resolve<RoomFindResult>({ ok: false, reason: "open" }) : finder().find(finder().sheet(vectors, fills, doorSwings), click, unitsPerFoot))
        .then(async (found) => {
          window.clearTimeout(slow);
          setFlash((f) => (f === finding ? null : f));
          // The room AI (local only): Find area found nothing, or ran past the room → the AI's room / Find area cut back.
          let r = found, aiWhy = "";
          const aiMap = roomAi.current?.map(vectors, unitsPerFoot);
          const others = () =>
            shapes.filter((m) => !m.isDeduction && condById.get(m.conditionId)?.type === "AREA" && m.points.length >= 3).map((m) => m.points);
          if (aiMap && pictureSheet) {
            // A picture sheet (240 Wren, 2026-12-07): the rules can't read traced lines well — the AI picks the room,
            // squared up to the traced walls (hybridRoom with no Find area room).
            // (Its stairs kept out, as areas already there: the user's rule, 240 Wren 2026-12-07.)
            const all = pictureAll.current;
            if (all && (pictureStairs.current?.all !== all || pictureStairs.current.upf !== unitsPerFoot))
              pictureStairs.current = { upf: unitsPerFoot, all, boxes: findStairs(all, unitsPerFoot) };
            const stairs = all ? pictureStairs.current!.boxes : [];
            const h = hybridRoom(aiMap, click, null, vectors, [...others(), ...stairs], true);
            // (Squared up: corners cut at jambs, the AI's own edge across an opening — the user's fixes, 240 Wren.)
            const sq = h ? squareUp(h.outline as [number, number][], vectors, unitsPerFoot) : null;
            r = sq ? { ok: true, outline: sq, areaSf: polygonArea(sq) / (unitsPerFoot * unitsPerFoot) } : { ok: false, reason: "open" };
            aiWhy = "picture";
          } else if (aiMap && (found.ok || found.reason === "open" || found.reason === "unreadable")) {
            // (Areas already on this sheet: the AI's room stops at them.)
            const others = shapes.filter((m) => !m.isDeduction && condById.get(m.conditionId)?.type === "AREA" && m.points.length >= 3).map((m) => m.points);
            const h = hybridRoom(aiMap, click, found.ok ? found.outline : null, vectors, others);
            if (h && h.why !== "find") {
              r = { ok: true, outline: h.outline, areaSf: h.areaSf };
              aiWhy = h.why;
            }
            // The AI picks the room, the plan's lines draw it: Find area again, fenced in to the AI's room — its walls,
            // door closings and wall faces make the edges (Plan Lab 2026-11-21: way-off rooms 50 → 28 of 58).
            const fc = aiFence(aiMap, click, found.ok ? found.outline : null, others);
            if (fc) {
              const fenced = await finder().find(finder().sheet(vectors, fills, doorSwings), click, unitsPerFoot, fc.fence);
              if (fenced.ok) {
                r = fenced;
                aiWhy = `fence-${fc.why}`;
              }
            }
          }
          // (Moved on to another sheet meanwhile: nothing's added to the wrong one.)
          if (sheetIdRef.current !== forSheet) return;
          // Saved quietly, to improve the room finder from real use (AreaFindLog).
          const log = {
            projectId,
            sheetId: forSheet,
            conditionId: cond.id,
            click,
            unitsPerFoot,
            version: aiWhy ? `${ROOM_DETECT_VERSION}+ai-${aiWhy}` : ROOM_DETECT_VERSION,
            ms: performance.now() - t0,
            isDeduction,
          };
          if (!r.ok) {
            if (r.reason === "unreadable") setUnreadableSheet(vectors);
            void logAreaFind({ ...log, ok: false, reason: r.reason });
            return setError(
              r.reason === "in-wall"
                ? "That point is on a wall. Click inside the room."
                : r.reason === "open"
                  ? "No enclosed room found."
                  : r.reason === "too-small"
                    ? "Nothing to measure there. Click inside the room."
                    : r.reason === "unreadable"
                      ? UNREADABLE
                      : "Set the sheet scale first.",
            );
          }
          setError(null);
          if (isDeduction && cond.type === "AREA") {
            void logAreaFind({ ...log, ok: true, areaSf: r.areaSf, outline: r.outline });
            return deductWith(cond, r.outline);
          }
          // Never measured twice: what this takeoff already has on the sheet is left out of the room.
          let pieces: { points: Pt[]; holes: Pt[][] }[] = [{ points: r.outline, holes: [] }];
          let cut = false;
          for (const m of shapes) {
            if (m.isDeduction || m.conditionId !== cond.id || m.points.length < 3) continue;
            const next: typeof pieces = [];
            for (const p of pieces) {
              const c = cutArea(p.points, p.holes, m.points);
              if (c) cut = true;
              next.push(...(c ?? [p]));
            }
            pieces = next;
          }
          if (cut) {
            const sf = (p: { points: Pt[]; holes: Pt[][] }) =>
              (polygonArea(p.points) - p.holes.reduce((s, h) => s + polygonArea(h), 0)) / (unitsPerFoot * unitsPerFoot);
            // (Slivers along the shared walls aren't rooms.)
            pieces = pieces.filter((p) => sf(p) >= 2);
            void logAreaFind({ ...log, ok: true, areaSf: r.areaSf, outline: r.outline });
            if (!pieces.length) return setFlash(`Room already measured in ${cond.name}.`);
            const added = pieces.reduce((s, p) => s + sf(p), 0);
            createMany(
              pieces.map((p) => ({ ...shapeFor(cond, forSheet, p.points), holes: p.holes })),
              "adding an area",
            );
            return setFlash(`Added ${num(added)} sf (${num(r.areaSf - added)} sf already in ${cond.name} excluded). (Ctrl+Z to Undo)`);
          }
          createShape(
            shapeFor(cond, forSheet, r.outline),
            true,
            (id) => void logAreaFind({ ...log, ok: true, areaSf: r.areaSf, outline: r.outline, measurementId: id }),
          );
          setFlash(`${isDeduction ? "Deducted" : "Added"} ${num(r.areaSf)} sf. (Ctrl+Z to Undo)`);
        });
      return;
    }
    if (tool === "select") {
      if (e.target === svgRef.current) {
        setSelectedId(null);
        setMulti([]);
      }
      return;
    }
    const pointer = toPage(e.clientX, e.clientY);
    const raw = magnet(pointer)?.point ?? pointer;

    if (tool === "calibrate") {
      if (calib.length >= 2) setCalib([raw]);
      else setCalib((c) => [...c, snap(raw, c[c.length - 1])]);
      return;
    }

    if (tool === "ruler") {
      if (!unitsPerFoot) return setError("Set the sheet scale first.");
      // Two clicks pull a measurement; the next click starts a new one.
      setRuler((r) => (r.length === 1 ? [r[0], snap(raw, r[0])] : [raw]));
      return;
    }

    if (!active || !sheet) return;
    if (isCountType(active.type)) {
      save(active, [raw]);
      return;
    }
    if (!unitsPerFoot) {
      setError("Set the sheet scale first.");
      return;
    }
    // Second click of a double-click finishes the shape (the first click already added the point).
    // Only when it did: clicking again fast because the first one didn't take adds the point instead.
    if (e.detail >= 2 && addedBefore) {
      finishDraft(draft);
      return;
    }
    // A third click right after a double-click finish isn't a new shape's first point.
    if (e.detail >= 3) return;
    if (closingAt(pointer) || closingAt(raw)) {
      // A wall run that comes back to its first corner closes the building; an outline closes on its first point.
      finishDraft(active.type === "WALL" ? [...draft, draft[0]] : draft);
      return;
    }
    // Arc: this click is a point the curve passes through; the next click is where it ends.
    if (arcNext && draft.length >= 1 && !draftArcs.includes(draft.length - 1)) {
      setDraftArcs((a) => [...a, draft.length]);
      setArcNext(false);
      setDraft((d) => [...d, raw]);
      lastClickAdded.current = true;
      return;
    }
    // An opening is one line across it: the second click saves it.
    if (active.type === "OPENING" && draft.length === 1) {
      finishDraft([draft[0], snap(raw, draft[0])]);
      return;
    }
    setDraft((d) => [...d, snap(raw, d[d.length - 1])]);
    lastClickAdded.current = true;
  };

  /** The pointer is on the first point of an outline (or a wall run) being drawn: the next click closes it. */
  const closingAt = (p: Pt) =>
    tool === "measure" && !!active && (!isLineType(active.type) || active.type === "WALL") && draft.length >= 3 && dist(p, draft[0]) * zoom <= CLOSE_PX;
  const willClose = !!cursor && closingAt(cursor);

  // --- Scale ------------------------------------------------------------------------------
  const applyScale = (upf: number, label: string, thenTool: Tool = "select") => {
    if (!sheet) return;
    startTransition(async () => {
      try {
        await setSheetScale({
          projectId,
          sheetId: sheet.id,
          unitsPerFoot: upf,
          scaleLabel: label,
          applyToPlan,
        });
        setCalib([]);
        setAfterCalibrate(null);
        setTool(thenTool);
      } catch (e) {
        setError(actionMessage(e, "Could not set the scale"));
      }
    });
  };

  const calibLength = (Number(calibFeet) || 0) + (Number(calibInches) || 0) / 12;
  // Measuring (or finding walls) on a sheet with no scale: stop and ask first — nothing drawn would
  // get a length or area. Counts, doors and windows don't need one. "Draw anyway" lets you go on.
  const needsScale =
    !!sheet &&
    !unitsPerFoot &&
    !!active &&
    !isCountType(active.type) &&
    (tool === "measure" || tool === "findwalls" || tool === "findarea" || tool === "findopenings") &&
    !scaleSkipped.includes(sheet.id);
  const presetValue =
    PRESET_SCALES.find((s) => sheet?.unitsPerFoot && Math.abs(s.paperInchesPerFoot * PDF_UNITS_PER_INCH - sheet.unitsPerFoot) < 1e-6)?.label ?? "";

  // --- Live readout -----------------------------------------------------------------------
  const preview = draft.length && cursor ? [...draft, draftArcs.includes(draft.length - 1) ? cursor : snap(cursor, draft[draft.length - 1])] : draft;
  const previewPath = active ? arcPath(preview, draftArcs, !isLineType(active.type)) : preview;
  let readout: string | null = null;
  if (tool === "measure" && active && !isCountType(active.type) && unitsPerFoot && preview.length >= 2) {
    if (preview.length >= minPoints(active.type)) {
      const shape = {
        points: preview,
        arcs: draftArcs,
        isDeduction: false,
        angle: firstEdgeAngle(preview),
        pitch: hasShapePitch(active.type) ? pitchOrNull(nextPitch.p1) : null,
        pitch2: active.type === "HIP_VALLEY" ? pitchOrNull(nextPitch.p2) : null,
        height: active.type === "LINEAR" ? heightOrNull(nextHeight[active.id]) : null,
      };
      const m = measurementMetrics(active, shape, unitsPerFoot);
      const wallHeight = active.type === "LINEAR" ? (shape.height ?? active.height) : 0;
      readout =
        active.type === "WALL"
          ? `${feetInches(m.length)} · ${num(m.wall_area)} sf of wall`
          : active.type === "OPENING"
            ? `${inchesText(m.length * 12)} opening`
            : active.type === "HIP_VALLEY"
              ? `${feetInches(m.member_lf)} true length`
              : active.type === "BEAM"
                ? `${feetInches(m.members ? m.member_lf / m.members : 0)} beam, bearing included${m.members > 1 ? ` · ×${m.members} plies` : ""}`
                : wallHeight > 0
                  ? `${feetInches(m.length)} · ${num(m.wall_area)} sf at ${num(wallHeight, 2)}' high`
                  : `${num(m[active.metric as MetricKey] ?? 0)} ${metricUnit(active.metric)}`;
    } else {
      readout = feetInches(polylineLength(previewPath) / unitsPerFoot);
    }
  } else if (tool === "ruler" && unitsPerFoot && ruler.length) {
    const end = ruler[1] ?? (cursor ? snap(cursor, ruler[0]) : null);
    if (end) readout = feetInches(dist(ruler[0], end) / unitsPerFoot);
  } else if (tool === "calibrate" && calib.length === 1 && cursor) {
    readout = unitsPerFoot ? feetInches(dist(calib[0], cursor) / unitsPerFoot) : `${num(dist(calib[0], cursor), 0)} units`;
  }

  const shapeQuantity = (m: ViewerMeasurement) => {
    const c = condById.get(m.conditionId);
    if (!c) return null;
    const metrics = measurementMetrics(c, m, unitsPerFoot);
    return {
      value: metrics[c.metric as MetricKey] ?? 0,
      unit: metricUnit(c.metric),
      metrics,
    };
  };

  const doorById = new Map([...doors, ...windows].map((d) => [d.id, d]));
  const unitKind = (type: string) => (type === "WINDOW" ? ("window" as const) : ("door" as const));
  const showTakeoff = (id: string) =>
    setHidden((h) => {
      if (!h.has(id)) return h;
      const n = new Set(h);
      n.delete(id);
      return n;
    });
  const allHidden = conditions.length > 0 && conditions.every((c) => hidden.has(c.id));

  // --- Rendering helpers --------------------------------------------------------------------
  const px = (n: number) => n / zoom; // screen px → page units
  const stroke = { vectorEffect: "non-scaling-stroke" as const };
  const cursorClass = panning
    ? "cursor-grab"
    : dirFor
      ? edgePick && hoverEdge !== null
        ? "cursor-pointer"
        : "cursor-default"
      : tool === "measure" || tool === "calibrate" || tool === "ruler" || tool === "autocount" || tool === "findwalls" || tool === "findarea" || tool === "findopenings"
        ? "cursor-crosshair"
        : "cursor-default";

  /** Double-headed arrow showing which way framing members run. */
  const directionArrow = (at: Pt, angle: number, color: string, length = 44) => {
    const half = px(length) / 2;
    const head = px(8);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const a: Pt = [at[0] - dx * half, at[1] - dy * half];
    const b: Pt = [at[0] + dx * half, at[1] + dy * half];
    const tip = (p: Pt, s: number) =>
      [
        [p[0] - s * dx * head + dy * head * 0.6, p[1] - s * dy * head - dx * head * 0.6],
        p,
        [p[0] - s * dx * head - dy * head * 0.6, p[1] - s * dy * head + dx * head * 0.6],
      ]
        .map((q) => q.join(","))
        .join(" ");
    return (
      <g pointerEvents="none">
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="white" strokeWidth={5} strokeLinecap="round" {...stroke} />
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={2.5} strokeLinecap="round" {...stroke} />
        <polyline points={tip(b, 1)} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" {...stroke} />
        <polyline points={tip(a, -1)} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" {...stroke} />
      </g>
    );
  };

  /**
   * A joist area's labels: what it uses, to order — one per run of joists of a size, over those
   * joists, edged in that size's color: "2x8: (10) 14' (3) 18'".
   */
  const joistLabel = (c: ViewerCondition, m: ViewerMeasurement, upf: number) => {
    const groups = areaJoists(c, m, upf, condById).filter((g) => !hidden.has(g.conditionId));
    if (!groups.length) return null;
    // Each over its own joists, running along them.
    const deg = readable((m.angle * 180) / Math.PI);
    return (
      <g pointerEvents="none">
        {groups.map((g, i) => (
          <g key={i}>{planTag(joistGroupText(g), g.at[0], g.at[1], deg, g.color)}</g>
        ))}
      </g>
    );
  };

  /**
   * A label on the plan: dark text on a white tag with a thin edge in the takeoff's color — small,
   * and easy to read over plan lines and colored fills. `fill` gives the tag that color instead
   * (white text), for labels that stand for one size.
   */
  const planTag = (text: string, x: number, y: number, deg: number, color: string, fill = false, size = 10) => {
    const fs = px(size);
    const w = text.length * fs * 0.56 + px(8);
    return (
      <g pointerEvents="none" transform={deg ? `rotate(${deg} ${x} ${y})` : undefined}>
        <rect
          x={x - w / 2}
          y={y - fs * 0.92}
          width={w}
          height={fs * 1.3}
          rx={px(2)}
          fill={fill ? color : "white"}
          fillOpacity={fill ? 0.95 : 0.92}
          stroke={color}
          strokeWidth={1.25}
          {...stroke}
        />
        <text x={x} y={y} textAnchor="middle" fontSize={fs} fontWeight={600} fill={fill ? "white" : "#0f172a"}>
          {text}
        </text>
      </g>
    );
  };

  /** Label along a wall run: "Ext 2x6 · 42'-6"". */
  const wallLabel = (c: ViewerCondition, m: ViewerMeasurement, upf: number) => {
    // On the longest straight piece; on a curved wall, at the middle of the curve.
    const path = shapePath(c.type, m);
    const total = polylineLength(path);
    let best = 0;
    for (let i = 1; i < path.length - 1; i++) if (dist(path[i], path[i + 1]) > dist(path[best], path[best + 1])) best = i;
    if (path.length > 2 && dist(path[best], path[best + 1]) < total * 0.2) best = Math.floor((path.length - 2) / 2);
    const a = path[best];
    const b = path[best + 1] ?? a;
    const x = (a[0] + b[0]) / 2;
    const y = (a[1] + b[1]) / 2;
    const deg = readable((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
    // Just the length: the takeoff is its color (and the list on the left), so the name only crowds the plan.
    return planTag(feetInches(total / upf), x, y + px(11), deg, c.color, false, 9);
  };

  /** Label along a hip / valley / ridge: "2x10 · 8/12 & 12/12 · 18'-4" → 20'". */
  const hipLabel = (c: ViewerCondition, m: ViewerMeasurement, upf: number) => {
    const { length } = hipLength(c, m, upf);
    const stock = parseStockLengths(c.stockLengths);
    const maxStock = stock?.length ? stock[stock.length - 1] : null;
    const own = m.pitch != null || m.pitch2 != null;
    const p1 = m.pitch ?? c.pitch;
    const p2 = m.pitch2 ?? (m.pitch != null ? m.pitch : (c.pitch2 ?? c.pitch));
    const pitchTag = own ? ` · ${num(p1, 2)}/12${p2 !== p1 ? ` & ${num(p2, 2)}/12` : ""}` : "";
    const text = `${c.memberSize?.trim() || c.name}${pitchTag} · ${feetInches(length)}${maxStock && length > maxStock + 1e-9 ? " (spliced)" : ""}`;
    return alongLabel(c, m, text);
  };

  /** A label riding along a line's longest segment. */
  const alongLabel = (c: ViewerCondition, m: ViewerMeasurement, text: string) => {
    // Middle of the longest segment, text running along it.
    let best = 0;
    for (let i = 1; i < m.points.length; i++) if (dist(m.points[i - 1], m.points[i]) > dist(m.points[best], m.points[best + 1] ?? m.points[best])) best = i - 1;
    const a = m.points[best];
    const b = m.points[best + 1] ?? a;
    const x = (a[0] + b[0]) / 2;
    const y = (a[1] + b[1]) / 2;
    const deg = readable((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
    return planTag(text, x, y - px(10), deg, c.color, false, 9);
  };

  if (dirShape && dirCond && unitsPerFoot) {
    const dm = measurementMetrics(dirCond, { points: dirShape.points, arcs: dirShape.arcs, isDeduction: false, angle: dirAngle }, unitsPerFoot);
    readout = `${num(dm.members, 0)} members · ${num(dm.member_lf)} lf`;
  }

  // The sheet's walls and beams, by id (a wall the joists run through is found by where you click).
  const supportWalls = new Map(
    measurements
      .filter((x) => {
        const t = condById.get(x.conditionId)?.type;
        return t === "WALL" || t === "BEAM";
      })
      .map((x) => [x.id, x.points] as [string, Pt[]]),
  );
  /**
   * A click on a joist area's break (joists lapped over a wall) or on a wall its joists run through:
   * the little control for it, right there. True when it was one.
   */
  const joistBreakClick = (id: string, p: Pt) => {
    const m = measurements.find((x) => x.id === id);
    const c = m ? condById.get(m.conditionId) : undefined;
    if (!m || !c || c.type !== "FRAMING" || !unitsPerFoot || m.pending) return false;
    const brk = breakAt(c, m, p, unitsPerFoot);
    const thru = brk ? null : throughAt(c, m, p, unitsPerFoot, supportWalls);
    if (!brk && !thru) return false;
    setBays(null);
    if (brk) {
      const max = Math.min(
        ...brk.owners.map((o) => {
          const oc = condById.get(o) ?? c;
          return (oc.soldAs ?? "STOCK") === "STOCK" ? Math.max(...(parseStockLengths(oc.stockLengths) ?? DEFAULT_STOCK_LENGTHS)) : Infinity;
        }),
      );
      setChip({ id, kind: "break", at: brk.at, wall: brk.wall, tooLong: brk.joinedFt > max + 1e-6 ? { needs: brk.joinedFt, max } : null });
    } else if (thru) setChip({ id, kind: "through", at: thru.at, wall: thru.wall });
    return true;
  };
  /** Your call on a joist area's bays (joist-sections.ts), saved. */
  const saveJoists = (id: string, change: { sections?: string[]; size?: string | null; wall?: string; through?: boolean }) =>
    startTransition(async () => {
      try {
        await setJoistSections({ projectId, id, ...change });
        // Running through (or breaking again) remakes the bays: pick again after.
        if (change.wall) {
          setBays(null);
          setChip(null);
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not change the joists");
      }
    });
  const renderChip = () => {
    if (!chip) return null;
    const m = measurements.find((x) => x.id === chip.id);
    const c = m ? condById.get(m.conditionId) : undefined;
    if (!m || !c) return null;
    const keys = chip.kind === "size" && bays?.id === m.id ? bays.keys : [];
    const inBay = (m.memberPieces ?? []).flat().filter((p) => p.section && keys.includes(p.section));
    const owners = [...new Set(inBay.map((p) => p.owner))].map((id) => condById.get(id) ?? c);
    const current = owners.length === 1 ? (owners[0].memberSize ?? owners[0].name) : "Mixed";
    const tableSizes = [...new Set(inBay.map((p) => p.tableSize).filter((x): x is string => !!x))];
    const group = c.sizeGroup ?? c.id;
    const depth = (x: string) => parseMemberSize(x)?.w ?? 99;
    const named = [
      ...conditions.filter((x) => x.type === "FRAMING" && (x.sizeGroup ?? x.id) === group).map((x) => x.memberSize),
      ...tableSizes,
      ...(editor?.memberSizes ?? []).map((x) => x.name),
    ].filter((x): x is string => !!x?.trim());
    const choices = [...new Set(named)].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
    const at = choices.indexOf(current);
    // Walls this bay's joists run through as one board — the chip's Break splits them there again.
    const overWalls = [...new Set(inBay.flatMap((p) => p.over ?? []))];
    // A step that lands on what the table calls for goes back to the table.
    const step = (d: number) => {
      const next = choices[at + d];
      if (next) saveJoists(m.id, { sections: keys, size: tableSizes.length === 1 && tableSizes[0] === next ? null : next });
    };
    return (
      <JoistChip
        chip={chip}
        zoom={zoom}
        rotation={rotation}
        busy={saving}
        size={current}
        picked={inBay.some((p) => p.picked)}
        canDown={at > 0}
        canUp={at >= 0 && at < choices.length - 1}
        onDown={() => step(-1)}
        onUp={() => step(1)}
        onReset={() => saveJoists(m.id, { sections: keys, size: null })}
        onRunThrough={() => chip.kind === "break" && saveJoists(m.id, { wall: chip.wall, through: true })}
        onBreak={() => chip.kind === "through" && saveJoists(m.id, { wall: chip.wall, through: false })}
        onSplit={
          overWalls.length
            ? () =>
                startTransition(async () => {
                  try {
                    for (const wall of overWalls) await setJoistSections({ projectId, id: m.id, wall, through: false });
                    setBays(null);
                    setChip(null);
                    router.refresh();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not break the joists");
                  }
                })
            : undefined
        }
      />
    );
  };

  /** What the hover tag says: one member's length (a joist or rafter, a hip or valley, a beam, a wall run, a line). */
  const lengthTip = (c: ViewerCondition, m: ViewerMeasurement, at: Pt): string | null => {
    if (!unitsPerFoot || m.points.length < 2) return null;
    const run = polylineLength(m.points) / unitsPerFoot;
    if (c.type === "FRAMING") {
      const piece = memberAt(c, m, at, unitsPerFoot);
      if (!piece) return null;
      const o = condById.get(piece.owner) ?? c;
      const kind = (m.pitch ?? c.pitch) > 0 ? "rafter" : "joist";
      const boards = stockPieces(piece.length, parseStockLengths(o.stockLengths), o.soldAs);
      const from =
        boards.length === 1 && Math.abs(boards[0] - piece.length) > 1e-6
          ? ` · from a ${Number.isInteger(boards[0]) ? `${boards[0]}'` : feetInches(boards[0])}`
          : boards.length > 1
            ? ` · ${boards.length} boards`
            : "";
      return `${o.memberSize?.trim() || o.name} ${kind} · ${feetInches(piece.length)}${from}`;
    }
    if (c.type === "HIP_VALLEY") return `${c.memberSize?.trim() || c.name} · ${feetInches(hipLength(c, m, unitsPerFoot).length)} true length`;
    if (c.type === "BEAM") return beamLabel(c, m, unitsPerFoot);
    if (c.type === "OPENING") return `${c.name} · ${inchesText(run * 12)} wide`;
    if (c.type === "WALL" || c.type === "LINEAR") return `${c.name} · ${feetInches(run)}`;
    return null;
  };

  const renderShape = (m: ViewerMeasurement) => {
    const c = condById.get(m.conditionId);
    if (!c || !hiddenReady) return null;
    // A joist area whose joists are ordered under several size takeoffs shows while any of them does.
    const ownShowing = !hidden.has(c.id);
    if (!ownShowing && !m.memberPieces?.some((row) => row.some((p) => !hidden.has(p.owner)))) return null;
    const isSel = m.id === selectedId || multi.includes(m.id);
    const color = c.color;
    const common = {
      "data-shape": m.id,
      onPointerDown: (e: React.PointerEvent) => {
        pressAt.current = [e.clientX, e.clientY];
      },
      onPointerMove:
        tool === "select" && unitsPerFoot && !drag
          ? (e: React.PointerEvent) => {
              const at = toPage(e.clientX, e.clientY);
              if (c.type === "FRAMING" && m.id === selectedId) {
                const key = bayAt(c, m, at, unitsPerFoot);
                if (key !== hoverBay) setHoverBay(key);
              }
              const text = lengthTip(c, m, at);
              setHoverTip(text ? { text, at } : null);
            }
          : undefined,
      onPointerLeave: () => {
        if (hoverBay) setHoverBay(null);
        setHoverTip(null);
      },
      onClick: (e: React.MouseEvent) => {
        if (splitting && !panning) {
          e.stopPropagation();
          const p = cursor ?? toPage(e.clientX, e.clientY);
          setSplitting({ ...splitting, pts: [...splitting.pts, p] });
          return;
        }
        if (tool !== "select" || panning || dirFor) return;
        e.stopPropagation();
        const still0 = !pressAt.current || Math.hypot(e.clientX - pressAt.current[0], e.clientY - pressAt.current[1]) < 5;
        if (still0 && !e.shiftKey && selectedId && selectedId !== m.id && joistBreakClick(selectedId, toPage(e.clientX, e.clientY))) return;
        // A click on a joist area picks it and the bay under the click (Shift adds more bays) —
        // to change just that bay. A drag (moving the area) isn't a click.
        const still = !pressAt.current || Math.hypot(e.clientX - pressAt.current[0], e.clientY - pressAt.current[1]) < 5;
        if (c.type === "FRAMING" && still && unitsPerFoot && !m.pending && (m.id === selectedId || !e.shiftKey)) {
          const p = toPage(e.clientX, e.clientY);
          // On a break (joists lapped over a wall): run them through? On a wall they run through: break again?
          if (!e.shiftKey && joistBreakClick(m.id, p)) {
            setMulti([]);
            setSelectedId(m.id);
            return;
          }
          const key = bayAt(c, m, p, unitsPerFoot);
          if (key) {
            setMulti([]);
            setSelectedId(m.id);
            setBays((prev) =>
              e.shiftKey && prev?.id === m.id
                ? { id: m.id, keys: prev.keys.includes(key) ? prev.keys.filter((k) => k !== key) : [...prev.keys, key] }
                : { id: m.id, keys: [key] },
            );
            setChip({ id: m.id, kind: "size", at: p });
            return;
          }
        }
        // Shift+click adds it to (or takes it out of) the shapes picked.
        if (e.shiftKey) {
          const next = picked.includes(m.id) ? picked.filter((x) => x !== m.id) : [...picked, m.id];
          selectSet(next);
          // Two areas side by side: Merge, right at the click.
          const two = next.length === 2 ? next.map((id) => shapes.find((x) => x.id === id)) : [];
          const areas = two.length === 2 && two.every((x) => x && !x.pending && !x.isDeduction && condById.get(x.conditionId)?.type === "AREA");
          setMergeChip(areas ? toPage(e.clientX, e.clientY) : null);
          return;
        }
        setMulti([]);
        setSelectedId(m.id);
        // A line or an area: the chip for the edge (wall piece) clicked, right where it was clicked.
        setPointChip(null);
        if (still && !m.pending && (isLineType(c.type) || c.type === "AREA")) {
          const p = toPage(e.clientX, e.clientY);
          const hit = edgeNear(m.points, p, !isLineType(c.type), 14 / zoom);
          // An area: Split anywhere in it (+ Point too, on an edge). A line: its piece.
          setEdgeChip(hit || c.type === "AREA" ? { id: m.id, at: p, edge: hit ? hit.edge : -1 } : null);
        } else setEdgeChip(null);
      },
      onDoubleClick: (e: React.MouseEvent) => {
        // Double-click a wall the picked joist area's joists run through (the wall may be drawn on top): broken there again.
        const area = selectedId ? measurements.find((x) => x.id === selectedId) : undefined;
        const ac = area ? condById.get(area.conditionId) : undefined;
        const thru = area && ac?.type === "FRAMING" && unitsPerFoot ? throughAt(ac, area, toPage(e.clientX, e.clientY), unitsPerFoot, supportWalls) : null;
        if (thru && area) {
          e.stopPropagation();
          saveJoists(area.id, { wall: thru.wall, through: false });
          return;
        }
        if (isSel) onDoubleClickShape(e);
      },
      style: {
        // Joist areas are clicked for their bays and breaks: a plain pointer, not the move cross.
        cursor: tool === "select" ? (isSel && c.type !== "FRAMING" && c.type !== "AREA" && !isLineType(c.type) ? "move" : "pointer") : undefined,
      },
      opacity: m.pending ? 0.5 : 1,
    };
    if (c.type === "COUNT") {
      return (
        <g key={m.id} {...common}>
          {m.points.map((p, i) => (
            <circle key={i} cx={p[0]} cy={p[1]} r={px(isSel ? 9 : 7)} fill={color} fillOpacity={0.85} stroke="white" strokeWidth={2} {...stroke} />
          ))}
        </g>
      );
    }
    if (isUnitType(c.type)) {
      const door = doorById.get(m.materialItemId ?? "") ?? null;
      const [x, y] = m.points[0] ?? [0, 0];
      return (
        <g key={m.id} {...common}>
          <rect
            x={x - px(isSel ? 9 : 7)}
            y={y - px(isSel ? 9 : 7)}
            width={px(isSel ? 18 : 14)}
            height={px(isSel ? 18 : 14)}
            rx={px(2)}
            // None picked yet: solid red with a "?" (a white box on a white plan didn't show).
            fill={!door ? "#dc2626" : m.cased !== false ? color : "white"}
            fillOpacity={0.9}
            stroke={door && m.cased === false ? color : "white"}
            strokeWidth={2}
            {...stroke}
          />
          {!door ? (
            <text
              x={x}
              y={y}
              dy={px(3.5)}
              transform={rotation ? `rotate(${-rotation} ${x} ${y})` : undefined}
              textAnchor="middle"
              fontSize={px(isSel ? 11 : 9.5)}
              fontWeight={700}
              fill="white"
              pointerEvents="none"
            >
              ?
            </text>
          ) : lineNos.get(c.id)?.get(door.id) ? (
            // Its number on its takeoff's window / door list.
            <text
              x={x}
              y={y}
              dy={px(3.5)}
              transform={rotation ? `rotate(${-rotation} ${x} ${y})` : undefined}
              textAnchor="middle"
              fontSize={px(isSel ? 11 : 9.5)}
              fontWeight={700}
              fill={m.cased === false ? color : "white"}
              pointerEvents="none"
            >
              {lineNos.get(c.id)?.get(door!.id)}
            </text>
          ) : c.type === "WINDOW" && door ? (
            <line
              x1={x - px(isSel ? 9 : 7)}
              y1={y}
              x2={x + px(isSel ? 9 : 7)}
              y2={y}
              stroke={m.cased === false ? color : "white"}
              strokeWidth={2}
              {...stroke}
            />
          ) : null}
          {showLabels ? (
            <text
              x={x}
              y={y}
              dy={-px(12)}
              transform={rotation ? `rotate(${-rotation} ${x} ${y})` : undefined}
              textAnchor="middle"
              fontSize={px(10)}
              fontWeight={700}
              fill={door ? color : "#dc2626"}
              stroke="white"
              strokeWidth={px(3)}
              paintOrder="stroke"
              pointerEvents="none"
            >
              {door ? doorSizeCode(door.widthIn, door.heightIn) : "?"}
            </text>
          ) : null}
        </g>
      );
    }
    const d = shapePath(c.type, m)
      .map((p) => p.join(","))
      .join(" ");
    if (c.type === "WALL") {
      return (
        <g key={m.id} {...common}>
          <polyline points={d} fill="none" stroke="transparent" strokeWidth={16} {...stroke} />
          <polyline
            points={d}
            fill="none"
            stroke={color}
            strokeOpacity={0.85}
            strokeWidth={isSel ? 5 : 3}
            strokeLinejoin="miter"
            strokeLinecap="square"
            {...stroke}
          />
          {showLabels && unitsPerFoot && m.points.length >= 2 ? wallLabel(c, m, unitsPerFoot) : null}
        </g>
      );
    }
    if (c.type === "OPENING") {
      // A header line across the opening, with end ticks and its width.
      const [a, b] = [m.points[0], m.points[m.points.length - 1]];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const tick = px(isSel ? 9 : 7);
      const nx = -Math.sin(ang) * tick;
      const ny = Math.cos(ang) * tick;
      const deg = readable((ang * 180) / Math.PI);
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return (
        <g key={m.id} {...common}>
          <polyline points={d} fill="none" stroke="transparent" strokeWidth={14} {...stroke} />
          <polyline points={d} fill="none" stroke={color} strokeWidth={isSel ? 6 : 4} strokeLinecap="butt" {...stroke} />
          {[a, b].map((p, i) => (
            <line key={i} x1={p[0] - nx} y1={p[1] - ny} x2={p[0] + nx} y2={p[1] + ny} stroke={color} strokeWidth={2.5} {...stroke} />
          ))}
          {showLabels && unitsPerFoot ? (
            <text
              x={mid[0]}
              y={mid[1]}
              dy={-px(9)}
              transform={`rotate(${deg} ${mid[0]} ${mid[1]})`}
              textAnchor="middle"
              fontSize={px(10)}
              fontWeight={700}
              fill={color}
              stroke="white"
              strokeWidth={px(3)}
              paintOrder="stroke"
              pointerEvents="none"
            >
              {inchesText((polylineLength(m.points) / unitsPerFoot) * 12)}
            </text>
          ) : null}
        </g>
      );
    }
    if (c.type === "HIP_VALLEY" || c.type === "BEAM") {
      return (
        <g key={m.id} {...common}>
          <polyline points={d} fill="none" stroke="transparent" strokeWidth={14} {...stroke} />
          <polyline points={d} fill="none" stroke={color} strokeWidth={isSel ? 6 : 4} strokeLinejoin="round" strokeLinecap="round" {...stroke} />
          {m.points.map((p, i) =>
            i === 0 || i === m.points.length - 1 ? (
              <circle key={i} cx={p[0]} cy={p[1]} r={px(3.5)} fill="white" stroke={color} strokeWidth={2} {...stroke} />
            ) : null,
          )}
          {showLabels && unitsPerFoot && m.points.length >= 2
            ? c.type === "BEAM"
              ? alongLabel(c, m, beamLabel(c, m, unitsPerFoot))
              : hipLabel(c, m, unitsPerFoot)
            : null}
        </g>
      );
    }
    if (c.type === "LINEAR") {
      return (
        <g key={m.id} {...common}>
          <polyline points={d} fill="none" stroke="transparent" strokeWidth={12} {...stroke} />
          <polyline
            points={d}
            fill="none"
            stroke={color}
            strokeWidth={isSel ? 5 : 3}
            strokeDasharray={m.isDeduction ? "6 4" : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
            {...stroke}
          />
          {showLabels && m.height != null && m.points.length >= 2 ? alongLabel(c, m, `${num(m.height, 2)}' high`) : null}
        </g>
      );
    }
    const members =
      c.type === "FRAMING" && unitsPerFoot
        ? framingMembers(shapePath(c.type, m), m.angle, (c.spacing / 12) * unitsPerFoot, memberThickness(c.memberSize, unitsPerFoot, c.memberWidthIn))
        : [];
    // Joists broken at walls (and split by size): each piece drawn on its own, in the color of the
    // size takeoff it's ordered under — hidden with that takeoff.
    const split = m.memberPieces && m.memberPieces.length === members.length ? m.memberPieces : null;
    const owners = split?.some((row) => row.some((p) => p.owner !== c.id)) ? split : null;
    // Split by size: the area isn't one size, so it isn't filled in one color — each size shades
    // the strip its pieces cover (a joist-spacing-wide band under each piece), hidden with it.
    const band = owners && unitsPerFoot ? (c.spacing / 12) * unitsPerFoot : 0;
    const shownOwner = (id: string) => {
      const o = condById.get(id) ?? c;
      return o && !hidden.has(o.id) ? o : null;
    };
    // Each joist's pieces as lines, a hair apart where they meet over a wall so the break shows.
    const gap = unitsPerFoot ? unitsPerFoot / 8 : 0;
    const pieceLines = members.flatMap((mem, i) =>
      (split?.[i] ?? [{ a: 0, b: 1, owner: c.id, length: 0 }]).map((p, j, row) => {
        const [a, b] = pieceLine(mem, p);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ux = (b[0] - a[0]) / len;
        const uy = (b[1] - a[1]) / len;
        const s0 = j > 0 ? gap / 2 : 0;
        const s1 = j < row.length - 1 ? gap / 2 : 0;
        return { key: `${i}.${j}`, owner: p.owner, section: p.section, a: [a[0] + ux * s0, a[1] + uy * s0] as Pt, b: [b[0] - ux * s1, b[1] - uy * s1] as Pt };
      }),
    );
    return (
      <g key={m.id} {...common}>
        {owners ? (
          <polygon
            points={d}
            fill="transparent"
            stroke={color}
            strokeOpacity={ownShowing ? 0.9 : 0.35}
            strokeWidth={ownShowing ? (isSel ? 4 : 1.5) : 1}
            strokeDasharray={ownShowing ? undefined : "4 4"}
            strokeLinejoin="round"
            {...stroke}
          />
        ) : ownShowing && m.holes?.length ? (
          // Holes deducted out of it: not shaded, outlined like its edge.
          <path
            d={[shapePath(c.type, m), ...m.holes].map((r) => `M${r.map((q) => q.join(" ")).join("L")}Z`).join("")}
            fillRule="evenodd"
            fill={color}
            fillOpacity={0.28}
            stroke={color}
            strokeWidth={isSel ? 4 : 2}
            strokeLinejoin="round"
            {...stroke}
          />
        ) : ownShowing ? (
          <polygon
            points={d}
            fill={m.isDeduction ? "white" : color}
            fillOpacity={m.isDeduction ? 0.7 : c.type === "FRAMING" ? 0.12 : 0.28}
            stroke={color}
            strokeWidth={isSel ? 4 : 2}
            strokeDasharray={m.isDeduction ? "6 4" : undefined}
            strokeLinejoin="round"
            {...stroke}
          />
        ) : (
          // Only a size takeoff showing: a faint outline so its joists have a place.
          <polygon points={d} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="4 4" {...stroke} />
        )}
        {band ? (
          <>
            <clipPath id={`area-${m.id}`}>
              <polygon points={d} />
            </clipPath>
            <g clipPath={`url(#area-${m.id})`} pointerEvents="none">
              {pieceLines.map(({ key, owner: id, a, b }) => {
                const owner = shownOwner(id);
                return owner ? (
                  <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={owner.color} strokeOpacity={0.16} strokeWidth={band} strokeLinecap="butt" />
                ) : null;
              })}
            </g>
          </>
        ) : null}
        {pieceLines.map(({ key, owner: id, a, b }) => {
          const owner = shownOwner(id);
          if (!owner) return null;
          return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={owner.color} strokeWidth={owners ? 2 : 1.25} {...stroke} />;
        })}
        {/* The bay under the pointer (lightly) and the bays you picked (clearly), outlined. */}
        {isSel && unitsPerFoot && split
          ? [...new Set([...(bays?.id === m.id ? bays.keys : []), ...(hoverBay ? [hoverBay] : [])])].map((key) => {
              const outline = bayOutline(members, split, key, ((c.spacing / 12) * unitsPerFoot) / 2);
              if (outline.length < 3) return null;
              const picked = bays?.id === m.id && bays.keys.includes(key);
              return (
                <polygon
                  key={`bay-${key}`}
                  points={outline.map((p) => p.join(",")).join(" ")}
                  fill="#2563eb"
                  fillOpacity={picked ? 0.12 : 0.05}
                  stroke="#2563eb"
                  strokeWidth={picked ? 3 : 1.5}
                  strokeDasharray={picked ? undefined : "6 4"}
                  strokeLinejoin="round"
                  pointerEvents="none"
                  {...stroke}
                />
              );
            })
          : null}
        {c.type === "FRAMING" && m.points.length >= 3 && !(dirFor && "id" in dirFor && dirFor.id === m.id) ? (
          <>
            {ownShowing ? directionArrow(centroid(m.points), m.angle, color) : null}
            {joistLabels && unitsPerFoot && (ownShowing || owners) ? joistLabel(c, m, unitsPerFoot) : null}
          </>
        ) : null}
      </g>
    );
  };

  /** Pitch editor for the selected joist/rafter outline or hip/valley line. */
  const renderPitchEditor = (m: ViewerMeasurement, c: ViewerCondition) => {
    const editing = selPitch.id === m.id;
    const p1 = editing ? selPitch.p1 : m.pitch == null ? "" : String(m.pitch);
    const p2 = editing ? selPitch.p2 : m.pitch2 == null ? "" : String(m.pitch2);
    const hip = c.type === "HIP_VALLEY";
    return (
      <form
        className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-600"
        onSubmit={(e) => {
          e.preventDefault();
          patchShape(m.id, {
            pitch: pitchOrNull(p1),
            ...(hip ? { pitch2: pitchOrNull(p2) } : {}),
          });
          setSelPitch({ id: null, p1: "", p2: "" });
        }}
      >
        Pitch
        <input
          aria-label="Pitch for this shape"
          type="number"
          min="0"
          step="0.25"
          value={p1}
          placeholder={String(c.pitch)}
          onChange={(e) => setSelPitch({ id: m.id, p1: e.target.value, p2 })}
          className="w-12 rounded border border-slate-300 px-1 py-0.5"
        />
        {hip ? (
          <>
            &amp;
            <input
              aria-label="Side 2 pitch for this line"
              type="number"
              min="0"
              step="0.25"
              value={p2}
              placeholder={p1 || String(c.pitch2 ?? c.pitch)}
              onChange={(e) => setSelPitch({ id: m.id, p1, p2: e.target.value })}
              className="w-12 rounded border border-slate-300 px-1 py-0.5"
            />
          </>
        ) : null}
        /12
        <Button type="submit" size="sm" variant="secondary" disabled={!editing}>
          Apply
        </Button>
        {m.pitch != null || m.pitch2 != null ? (
          <button
            type="button"
            className="text-blue-700 underline"
            onClick={() => {
              patchShape(m.id, {
                pitch: null,
                ...(hip ? { pitch2: null } : {}),
              });
              setSelPitch({ id: null, p1: "", p2: "" });
            }}
          >
            Use default
          </button>
        ) : (
          <span className="text-slate-400">(default)</span>
        )}
      </form>
    );
  };

  /** Wall height editor for the selected Linear line. */
  const renderHeightEditor = (m: ViewerMeasurement, c: ViewerCondition) => {
    const editing = selHeight.id === m.id;
    const h = editing ? selHeight.h : m.height == null ? "" : String(m.height);
    return (
      <form
        className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-600"
        onSubmit={(e) => {
          e.preventDefault();
          patchShape(m.id, { height: heightOrNull(h) });
          setSelHeight({ id: null, h: "" });
        }}
      >
        Wall height
        <input
          aria-label="Wall height for this line"
          type="number"
          min="0"
          step="0.25"
          value={h}
          placeholder={c.height ? num(c.height, 2) : "8"}
          onChange={(e) => setSelHeight({ id: m.id, h: e.target.value })}
          className="w-14 rounded border border-slate-300 px-1 py-0.5"
        />
        ft
        <Button type="submit" size="sm" variant="secondary" disabled={!editing}>
          Apply
        </Button>
        {m.height != null ? (
          <button
            type="button"
            className="text-blue-700 underline"
            onClick={() => {
              patchShape(m.id, { height: null });
              setSelHeight({ id: null, h: "" });
            }}
          >
            Use default
          </button>
        ) : (
          <span className="text-slate-400">(default)</span>
        )}
      </form>
    );
  };

  const sel = selected
    ? {
        m: selected,
        c: condById.get(selected.conditionId),
        q: shapeQuantity(selected),
      }
    : null;

  return (
    <div className="-mt-2 flex h-[calc(100vh-9rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Revisions ------------------------------------------------------------------------------ */}
      {prevRev || revision.replacedBy || revision.newer ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-1.5 text-xs",
            superseded ? "border-amber-200 bg-amber-50 text-amber-900" : "border-blue-100 bg-blue-50/60 text-blue-950",
          )}
        >
          {revision.replacedBy ? (
            <>
              <strong>
                Rev {revision.revision} — replaced by Rev {revision.replacedBy.revision}.
              </strong>
              <span>Kept for comparison. Takeoffs moved to the new revision.</span>
              <Link href={`${base}/${revision.replacedBy.id}`} className="ml-auto font-semibold underline">
                Open Rev {revision.replacedBy.revision}
              </Link>
            </>
          ) : (
            <>
              <strong>Rev {revision.revision}</strong>
              {prevRev ? (
                prevRev.replaced ? (
                  <span>· takeoffs carried forward from Rev {prevRev.revision}</span>
                ) : (
                  <span>
                    · replaces Rev {prevRev.revision}, which still has {((n) => `${n} measurement${n === 1 ? "" : "s"}`)(prevRev.sheets.reduce((n, x) => n + x.count, 0))}
                  </span>
                )
              ) : null}
              {revision.newer ? (
                <span>
                  · Rev {revision.newer.revision} is uploaded —{" "}
                  <Link href={`${base}/${revision.newer.id}`} className="font-semibold underline">
                    open it
                  </Link>
                </span>
              ) : null}
              <span className="ml-auto flex items-center gap-1.5">
                {prevRev ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCompare((c) => (c ? null : { fade: 0.85 }));
                      setAligning(null);
                      setForward(false);
                    }}
                    className={cn(
                      "rounded-md px-2 py-1 font-semibold ring-1 ring-inset",
                      compare ? "bg-blue-700 text-white ring-blue-700" : "bg-white text-blue-800 ring-blue-200 hover:bg-blue-50",
                    )}
                  >
                    {compare ? "Stop comparing" : `Compare with Rev ${prevRev.revision}`}
                  </button>
                ) : null}
                {prevRev && !prevRev.replaced ? (
                  <button
                    type="button"
                    onClick={() => {
                      setForward(true);
                      setCompare(null);
                    }}
                    className="rounded-md bg-blue-700 px-2 py-1 font-semibold text-white hover:bg-blue-800"
                  >
                    Bring takeoffs forward…
                  </button>
                ) : null}
              </span>
            </>
          )}
        </div>
      ) : null}
      {/* Toolbar ---------------------------------------------------------------------------- */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <Link href={`/projects/${projectId}/plans`} className={buttonClasses("ghost", "sm")} title="All plan sets">
          <ArrowLeft className="h-3.5 w-3.5" /> Plans
        </Link>
        {/* One picker for every sheet of every plan set; the arrows step through the same list. */}
        <div className="flex items-center">
          <Link
            aria-label="Previous sheet"
            href={prevSheet ? `${base}/${prevSheet.planId}?page=${prevSheet.page}` : "#"}
            className={cn(buttonClasses("ghost", "sm"), !prevSheet && "pointer-events-none opacity-40")}
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <select
            aria-label="Sheet"
            className="input !h-8 !w-auto max-w-[22rem] !py-0 text-xs"
            value={`${plan.id}:${pageNumber}`}
            onChange={(e) => {
              const [planId, page] = e.target.value.split(":");
              router.push(`${base}/${planId}?page=${page}`);
            }}
          >
            {sheetGroups.map((g) => (
              <optgroup key={g.planId} label={g.label}>
                {g.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Link
            aria-label="Next sheet"
            href={nextSheet ? `${base}/${nextSheet.planId}?page=${nextSheet.page}` : "#"}
            className={cn(buttonClasses("ghost", "sm"), !nextSheet && "pointer-events-none opacity-40")}
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        {sheet ? (
          <form
            className="flex items-center"
            onSubmit={(e) => {
              e.preventDefault();
              const name = sheetName.trim();
              if (!name || name === sheet.name) return;
              startTransition(async () => {
                try {
                  await renameSheet({ projectId, sheetId: sheet.id, name });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not rename the sheet");
                }
              });
            }}
          >
            <Pencil className="mr-1 h-3.5 w-3.5 text-slate-400" />
            <input
              aria-label="Page name"
              title="Page name. Type over it to rename the page."
              className="w-40 rounded border border-slate-300 px-1.5 py-1 text-xs hover:border-slate-400 focus:border-blue-500 focus:outline-none"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              onBlur={(e) => e.currentTarget.form?.requestSubmit()}
            />
          </form>
        ) : null}

        <div className="mx-1 h-6 w-px bg-slate-200" />

        {/* Scale */}
        <div className="flex items-center gap-1.5">
          <Scaling className={cn("h-4 w-4", unitsPerFoot ? "text-slate-400" : "text-amber-600")} />
          {plan.kind === "PDF" ? (
            <select
              aria-label="Scale"
              className={cn("input !h-8 !w-auto !py-0 text-xs", !unitsPerFoot && "!border-amber-400")}
              value={presetValue}
              disabled={!sheet}
              onChange={(e) => {
                const preset = PRESET_SCALES.find((s) => s.label === e.target.value);
                if (preset) applyScale(preset.paperInchesPerFoot * PDF_UNITS_PER_INCH, preset.label);
              }}
            >
              <option value="">{unitsPerFoot ? (sheet?.scaleLabel ?? "Custom") : "Set scale…"}</option>
              {PRESET_SCALES.map((s) => (
                <option key={s.label} value={s.label} title={scaleRec?.label === s.label ? scaleRec.why : undefined}>
                  {scaleRec?.label === s.label ? `${s.label} — Recommended` : s.label}
                </option>
              ))}
            </select>
          ) : (
            <span className={cn("text-xs", unitsPerFoot ? "text-slate-600" : "text-amber-700")}>{unitsPerFoot ? sheet?.scaleLabel : "No scale"}</span>
          )}
          <Button
            type="button"
            size="sm"
            variant={tool === "calibrate" ? "primary" : "secondary"}
            disabled={!sheet}
            onClick={() => {
              setAfterCalibrate(null);
              setTool(tool === "calibrate" ? "select" : "calibrate");
              setCalib([]);
              resetDraft();
            }}
            title="Click two ends of a known dimension"
          >
            <Ruler className="h-3.5 w-3.5" /> Calibrate
          </Button>
          <label className="flex items-center gap-1 text-xs text-slate-600" title="Use this scale on every sheet of this plan">
            <input type="checkbox" checked={applyToPlan} onChange={(e) => setApplyToPlan(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-300" />
            all sheets
          </label>
          {dimsPercent ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
              title={`Dimensions on this page measure ${dimsPercent}% of the set scale. Calibrate on a long dimension.`}
              onClick={() => {
                setAfterCalibrate(null);
                setTool("calibrate");
                setCalib([]);
                resetDraft();
              }}
            >
              <TriangleAlert className="h-3.5 w-3.5" /> Dimensions don&apos;t match · Calibrate
            </button>
          ) : null}
        </div>

        <div className="mx-1 h-6 w-px bg-slate-200" />

        {/* Tools */}
        <div className="flex items-center gap-1">
          <ToolButton active={tool === "select"} onClick={() => setTool("select")} title="Select (V): click a shape; drag to pan">
            <MousePointer2 className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton active={tool === "pan"} onClick={() => setTool("pan")} title="Pan (hold Space)">
            <Hand className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton
            active={tool === "ruler"}
            onClick={() => {
              setTool(tool === "ruler" ? "select" : "ruler");
              setRuler([]);
              setCalib([]);
            }}
            title="Ruler (R): measure a distance without saving"
          >
            <RulerDimensionLine className="h-3.5 w-3.5" /> Ruler
          </ToolButton>
          <ToolButton
            active={tool === "measure"}
            disabled={!active || superseded}
            onClick={() => {
              setTool("measure");
              setCalib([]);
              if (active) showTakeoff(active.id);
            }}
            title="Measure (M) with the selected takeoff"
          >
            <Ruler className="h-3.5 w-3.5" /> Measure
          </ToolButton>
          {active && tool === "measure" && canArc(active.type) ? (
            <ToolButton
              active={arcNext}
              onClick={() => setArcNext((v) => !v)}
              title="Arc (A): draw a curved segment"
            >
              <Spline className="h-3.5 w-3.5" /> Arc
            </ToolButton>
          ) : null}
          {active && isCountType(active.type) && !superseded ? (
            <ToolButton
              active={tool === "autocount"}
              onClick={() => {
                if (tool === "autocount") {
                  stopAuto();
                  setTool("measure");
                } else startAuto();
              }}
              title="Auto-count: draw a box around one symbol to find every copy of it"
            >
              <ScanSearch className="h-3.5 w-3.5" /> Auto-count
            </ToolButton>
          ) : null}
          {active && (active.type === "WALL" || active.type === "LINEAR") && !superseded ? (
            <ToolButton
              active={tool === "findwalls"}
              onClick={() => {
                if (tool === "findwalls") setTool("measure");
                else {
                  setTool("findwalls");
                  setSelectedId(null);
                  resetDraft();
                  showTakeoff(active.id);
                }
              }}
              title="Find walls: click a wall to add it and connected walls"
            >
              <WandSparkles className="h-3.5 w-3.5" /> Find walls
            </ToolButton>
          ) : null}
          {active && active.type === "OPENING" && !superseded ? (
            <ToolButton
              active={tool === "findopenings"}
              onClick={() => {
                if (tool === "findopenings") setTool("measure");
                else {
                  setTool("findopenings");
                  setSelectedId(null);
                  resetDraft();
                  showTakeoff(active.id);
                }
              }}
              title="Find openings: click inside an opening to add it"
            >
              <DoorOpen className="h-3.5 w-3.5" /> Find openings
            </ToolButton>
          ) : null}
          {active && active.type === "AREA" && !superseded ? (
            <ToolButton
              active={tool === "findarea"}
              onClick={() => {
                if (tool === "findarea") setTool("measure");
                else {
                  setTool("findarea");
                  setSelectedId(null);
                  resetDraft();
                  showTakeoff(active.id);
                }
              }}
              title="Find area: click inside a room to add its area"
            >
              <PaintBucket className="h-3.5 w-3.5" /> Find area
            </ToolButton>
          ) : null}
          {active && (active.type === "AREA" || active.type === "LINEAR") ? (
            <ToolButton active={deduct} onClick={() => setDeduct((d) => !d)} title="Deduction (D): subtracts from the takeoff">
              <Minus className="h-3.5 w-3.5" /> Deduct
            </ToolButton>
          ) : null}
          {active && !superseded ? (
            <ToolButton
              active={clearing}
              onClick={() => setClearing((v) => !v)}
              title={`Delete all measurements of ${active.name}`}
            >
              <Eraser className="h-3.5 w-3.5" /> Clear takeoff
            </ToolButton>
          ) : null}
          <div className="mx-1 h-6 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => writeLabels(labelMode === "joists" ? "all" : labelMode === "all" ? "none" : "joists")}
            title="Plan labels: Joists, All or Off"
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors",
              labelMode !== "none" ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-300 bg-white text-slate-500 hover:bg-slate-50",
            )}
          >
            <Tag className="h-3.5 w-3.5" /> Labels: {labelMode === "joists" ? "Joists" : labelMode === "all" ? "All" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => writeSnap(!snapOn)}
            title={
              snapOn
                ? `Snap to plan lines and takeoff points${vectors && !vectors.length ? " (plan lines unavailable on scanned sheets)" : ""}. Hold Alt to place freely.`
                : "Snapping off"
            }
            aria-pressed={snapOn}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors",
              snapOn ? "border-orange-200 bg-orange-50 text-orange-800" : "border-slate-300 bg-white text-slate-500 hover:bg-slate-50",
            )}
          >
            <Magnet className="h-3.5 w-3.5" /> Snap {snapOn ? "on" : "off"}
          </button>
          {sheet && !superseded ? (
            <UpperFloorButton
              placed={!!upper}
              shown={upperShown}
              busy={saving}
              sheets={sheets.filter((x) => x.id !== sheet.id).map((x) => ({ id: x.id, label: `Sheet ${x.pageNumber} — ${x.name}`, count: x.count }))}
              onToggle={() => showUpper(!upperShown)}
              onPickHere={() => {
                resetDraft();
                setSelectedId(null);
                setUpperPlacing(null);
                setUpperPicking(true);
              }}
              onPickSheet={pickUpperSheet}
              onMove={moveUpper}
              onRemove={() => window.confirm("Remove the floor above from this sheet?") && saveUpper(null)}
            />
          ) : null}
          <div className="mx-1 h-6 w-px bg-slate-200" />
          <ToolButton onClick={() => runHistory("undo")} disabled={historyCounts.undo === 0} title="Undo (Ctrl+Z)">
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </ToolButton>
          <ToolButton onClick={() => runHistory("redo")} disabled={historyCounts.redo === 0} title="Redo (Ctrl+Shift+Z / Ctrl+Y)">
            <Redo2 className="h-3.5 w-3.5" /> Redo
          </ToolButton>
          <Link
            href={`${base}/${plan.id}/print?pages=${pageNumber}${hidden.size ? `&hide=${[...hidden].join(",")}` : ""}`}
            target="_blank"
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            title="Print or save this sheet with the takeoff drawn on it"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </Link>
          <div className="mx-1 h-6 w-px bg-slate-200" />
          <ToolButton
            active={panel === "totals"}
            onClick={() => togglePanel("totals")}
            title="Totals by sheet and job"
          >
            <Sigma className="h-3.5 w-3.5" /> Totals
          </ToolButton>
          <ToolButton
            active={panel === "materials"}
            onClick={() => togglePanel("materials")}
            title="Material list"
          >
            <ClipboardList className="h-3.5 w-3.5" /> Material list
          </ToolButton>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <ToolButton onClick={() => zoomAt(targetRef.current / 1.25)} title="Zoom out (−)">
            <ZoomOut className="h-3.5 w-3.5" />
          </ToolButton>
          <button type="button" className="w-12 text-center text-xs tabular-nums text-slate-600 hover:text-slate-900" onClick={() => zoomAt(1)} title="100%">
            {Math.round(zoom * 100)}%
          </button>
          <ToolButton onClick={() => zoomAt(targetRef.current * 1.25)} title="Zoom in (+)">
            <ZoomIn className="h-3.5 w-3.5" />
          </ToolButton>
          <Button type="button" variant="ghost" size="sm" onClick={fitWidth}>
            Fit
          </Button>
          <ToolButton
            onClick={() => {
              const next = (rotation + 90) % 360;
              writeRotation(sheetKey, next);
              // Fit the turned sheet to the width.
              const el = scrollRef.current;
              resetView();
              if (el && size) setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (el.clientWidth - 32) / (next % 180 ? size.h : size.w))));
            }}
            title={`Rotate view 90° (currently ${rotation}°)`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            {rotation ? <span className="text-[11px] tabular-nums">{rotation}°</span> : null}
          </ToolButton>
        </div>
      </div>

      {/* Saving: floats over the corner, so nothing on the page moves when it comes and goes. */}
      {saving || catchingUp ? (
        <div
          role="status"
          className="no-print pointer-events-none fixed bottom-[5.75rem] right-4 z-40 flex items-center gap-2 rounded-full md:bottom-[1.375rem] md:right-20 bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-white shadow-lg"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
          {saving ? "Saving…" : "Updating totals…"}
        </div>
      ) : null}

      {/* Hint / status bar */}
      <div className="flex min-h-8 flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
        {error ? (
          <span className="flex items-center gap-2 text-rose-700">
            {error}
            <button type="button" className="underline" onClick={() => setError(null)}>
              Dismiss
            </button>
          </span>
        ) : dirFor ? (
          <span>
            <strong className="font-medium text-slate-800">Member direction:</strong>{" "}
            {edgePick ? "click a wall of the outline. Members run parallel to it." : "select Horizontal (H), Vertical (V) or Parallel to a wall (E)."}{" "}
            {"points" in dirFor ? "Enter: closer of horizontal or vertical" : "Enter: keep the current direction"} · Esc: cancel.
          </span>
        ) : tool === "findwalls" ? (
          <span>
            <strong className="font-medium text-slate-800">Find walls{active ? ` · ${active.name}` : ""}:</strong> click a wall to add it and connected walls. Esc: exit.
          </span>
        ) : tool === "findopenings" ? (
          <span>
            <strong className="font-medium text-slate-800">Find openings{active ? ` · ${active.name}` : ""}:</strong> click inside an opening to add it with its header and studs. Esc: exit.
          </span>
        ) : tool === "findarea" ? (
          <span>
            <strong className="font-medium text-slate-800">Find area{active ? ` · ${active.name}` : ""}:</strong> click inside a room to add its area. Select an area and click Split to divide it. Esc: exit.
            {sheetUnreadable ? <strong className="ml-1 text-amber-700">{UNREADABLE}</strong> : null}
          </span>
        ) : tool === "autocount" ? (
          <span>
            <strong className="font-medium text-slate-800">Auto-count{active ? ` · ${active.name}` : ""}:</strong> drag a box around one symbol, then click Add. Click a match to exclude it. Esc: cancel.
          </span>
        ) : tool === "ruler" ? (
          <span>
            <strong className="font-medium text-slate-800">Ruler:</strong> click two points to measure. Shift: straight · Esc: clear.
            {!unitsPerFoot ? <strong className="ml-1 text-amber-700">Set the scale first.</strong> : null}
          </span>
        ) : tool === "calibrate" ? (
          <span>
            <strong className="font-medium text-slate-800">Calibrate:</strong>{" "}
            {calib.length === 0
              ? "Step 1 of 3: click one end of a known dimension. Longer is more accurate."
              : calib.length === 1
                ? "Step 2 of 3: click the other end."
                : "Step 3 of 3: enter the dimension, then click Set scale."}
          </span>
        ) : tool === "measure" && active ? (
          <span>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: active.color }} />
            <strong className="font-medium text-slate-800">{active.name}</strong>
            {deduct && (active.type === "AREA" || active.type === "LINEAR") ? <strong className="ml-1 text-rose-700">(deduction)</strong> : null} —{" "}
            {isUnitType(active.type)
              ? `click to place the selected ${unitKind(active.type)}. Select a marker to change it.`
              : active.type === "COUNT"
                ? "click each item."
                : active.type === "WALL"
                  ? "click each wall corner. Right-click or Enter to finish."
                  : active.type === "OPENING"
                    ? "click each side of the opening. Line length = opening width."
                    : active.type === "HIP_VALLEY"
                      ? "click the wall corner, then the ridge end. Right-click or Enter to finish."
                      : active.type === "BEAM"
                        ? "click each bearing end. Right-click or Enter to finish."
                        : active.type === "LINEAR"
                          ? "click points along the line. Right-click or Enter to finish."
                          : "click the corners. Click the first point, right-click or Enter to close."}{" "}
            {arcNext ? (
              <strong className="mr-1 text-amber-700">Arc: click a point on the curve, then where it ends.</strong>
            ) : draftArcs.includes(draft.length - 1) && draft.length > 0 ? (
              <strong className="mr-1 text-amber-700">Arc: click where the curve ends.</strong>
            ) : null}
            {!isCountType(active.type) ? `Shift: straight${canArc(active.type) ? " · A = arc" : ""} · Backspace: undo point · Esc: cancel.` : null}
            {active.type === "FRAMING" ? " Set the member direction after closing." : null}
            {!unitsPerFoot && !isCountType(active.type) ? <strong className="ml-1 text-amber-700">Set the scale first.</strong> : null}
          </span>
        ) : (
          <span>
            {unitsPerFoot ? null : (
              <strong className="mr-2 text-amber-700">
                This sheet has no scale. Select one or calibrate.
                {scaleRec ? ` Suggested: ${scaleRec.label}. ${scaleRec.why}` : null}
              </strong>
            )}
            {tool === "select" && selected
              ? "Drag a point to move · Double-click an edge to add a point · Double-click a point to curve · Right-click a point to remove · Ctrl+C/V/D: copy, paste, duplicate"
              : tool === "select"
                ? "Click to select · Drag a box to select several (Shift adds) · Delete: remove · Right-drag or Space: pan"
                : "Select a takeoff, then click Measure. Scroll: zoom · Right-drag or Space: pan"}
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Conditions panel ------------------------------------------------------------------- */}
        <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200">
          {/* Find a takeoff (narrows the list as you type) and New takeoff ▾ (pick its type); under them, your Library. */}
          <div className="space-y-2 border-b border-slate-200 bg-slate-50/60 p-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setFindText("");
                  // Enter on one match: measure with it.
                  else if (e.key === "Enter" && findQ && shownList.length === 1) pickTakeoff(shownList[0].id);
                }}
                placeholder="Find…"
                aria-label="Find a takeoff"
                autoComplete="off"
                className="input !h-8 !py-1 !pl-7 text-xs"
              />
              </div>
              <NewTakeoffMenu hrefFor={(t) => `${editHref("new")}&ctype=${t}`} />
            </div>
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="flex w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs text-slate-800 hover:border-blue-300 hover:bg-blue-50"
            title="Takeoffs saved in your templates, with their items."
          >
            <Library className="h-3.5 w-3.5 text-blue-700" />
            <span className="flex-1">Add from your Library</span>
            {library.length ? <span className="text-slate-400">{library.length}</span> : null}
          </button>
          </div>
          {libraryOpen ? (
            <LibraryPicker
              library={library}
              jobNames={jobNames}
              onAdd={addFromLibrary}
              onAddAll={addAllFromLibrary}
              save={{ ...menu, projectId, here: `${base}/${plan.id}?page=${pageNumber}` }}
              onDone={(lastId) => {
                setLibraryOpen(false);
                if (lastId) pickTakeoff(lastId);
              }}
            />
          ) : null}
          <div className="flex items-center gap-2 py-2 pl-3 pr-2">
            <p className="label !mb-0 flex-1">{findQ ? "Found" : showAll ? "All takeoffs" : "On this page"}</p>
            {conditions.length && !findQ ? (
              <button
                type="button"
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                title={showAll ? "List just the takeoffs used on this page" : "List every takeoff on this job"}
                onClick={() => writeShowAll(!showAll)}
              >
                {showAll ? "Just this page" : `Show all (${conditions.length})`}
              </button>
            ) : null}
            {conditions.length ? (
              // One click for a clean plan: hide every condition (or show them all again).
              <button
                type="button"
                aria-label={allHidden ? "Show all takeoffs" : "Hide all takeoffs"}
                title={allHidden ? "Show all takeoffs" : "Hide all takeoffs"}
                className={cn("rounded p-1 hover:bg-slate-100", allHidden ? "text-blue-700" : "text-slate-400 hover:text-slate-700")}
                onClick={() => {
                  if (allHidden) setHidden(new Set());
                  else {
                    setHidden(new Set(conditions.map((c) => c.id)));
                    setSelectedId(null);
                  }
                }}
              >
                {allHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            ) : null}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {conditions.length === 0 ? (
              <li className="px-3 py-2 text-xs text-slate-500">No takeoffs. Create one or add from the Library.</li>
            ) : null}
            {conditions.length > 0 && shownList.length === 0 ? (
              <li className="px-3 py-2 text-xs text-slate-500">
                {findQ ? "No takeoffs match that name. Click New takeoff to create one." : "Nothing measured on this page."}
              </li>
            ) : null}
            {shownList.map((c) => {
              const isActive = c.id === activeId;
              const isHidden = hidden.has(c.id);
              const info = infoOpen.has(c.id) ? totalsPanel.conditions.find((t) => t.id === c.id) : undefined;
              const kind = [
                CONDITION_TYPE_LABELS[c.type as ConditionType] ?? c.type,
                // The span-table takeoff you draw with: its areas go to the takeoff of their size.
                c.spanTable && !c.memberSize ? `· span table: ${c.spanTable}` : "",
                c.pitch > 0 ? ` · ${num(c.pitch, 2)}/12` : "",
                c.type === "BEAM"
                  ? (() => {
                      const b = beamOptions(c.options);
                      return `${c.memberSize ? ` · ${c.memberSize}` : ""}${b.plies > 1 ? ` ×${b.plies}` : ""} · ${num(b.bearingIn, 2)}" bearing`;
                    })()
                  : "",
                c.type === "HIP_VALLEY" ? (!(c.pitch > 0) || c.pitch2 === 0 ? " · level" : c.pitch2 != null && c.pitch2 !== c.pitch ? ` & ${num(c.pitch2, 2)}/12` : "") : "",
              ].join("");
              // The ⌄ ✎ 👁 buttons: on the line you're over or measuring with (always on a touchscreen); a hidden one keeps its eye.
              const quiet = isActive ? "" : "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";
              return (
                <li
                  key={c.id}
                  className={cn("relative", dragId === c.id && "opacity-40")}
                  onDragOver={(e) => {
                    if (!dragId || dragId === c.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const r = e.currentTarget.getBoundingClientRect();
                    const after = e.clientY > r.top + r.height / 2;
                    if (dropAt?.id !== c.id || dropAt.after !== after) setDropAt({ id: c.id, after });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!dragId || !dropAt) return;
                    const ids = listed.map((x) => x.id).filter((id) => id !== dragId);
                    const at = ids.indexOf(dropAt.id) + (dropAt.after ? 1 : 0);
                    ids.splice(at, 0, dragId);
                    setDragId(null);
                    setDropAt(null);
                    reorder(ids);
                  }}
                >
                  {dropAt?.id === c.id ? (
                    <span className={cn("pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded bg-blue-600", dropAt.after ? "-bottom-px" : "-top-px")} />
                  ) : null}
                  {/* Drag handle — in the row's left padding, so nothing shifts when it shows. */}
                  <span
                    draggable
                    title="Drag to reorder (or Alt + ↑ / ↓)"
                    aria-hidden
                    onDragStart={(e) => {
                      setDragId(c.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", c.id);
                      const row = e.currentTarget.parentElement;
                      if (row) e.dataTransfer.setDragImage(row, 24, 18);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropAt(null);
                    }}
                    className="absolute left-0.5 top-0.5 z-10 flex h-6 w-3 cursor-grab items-center justify-center text-slate-400 opacity-0 transition-opacity hover:text-slate-700 active:cursor-grabbing [li:hover>&]:opacity-100"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>
                  <div
                    role="button"
                    tabIndex={0}
                    data-cond-row={c.id}
                    onClick={() => {
                      setActiveId(c.id);
                      setTool("measure");
                      resetDraft();
                      // Measuring a takeoff shows it, so you can see what's already measured.
                      showTakeoff(c.id);
                      if (c.type !== "AREA" && c.type !== "LINEAR") setDeduct(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                        e.preventDefault();
                        // Swaps with the next one up / down in the list as you see it.
                        const seen = shownList.map((x) => x.id);
                        const j = seen.indexOf(c.id) + (e.key === "ArrowUp" ? -1 : 1);
                        if (j < 0 || j >= seen.length) return;
                        const ids = listed.map((x) => x.id);
                        const a = ids.indexOf(c.id);
                        const b = ids.indexOf(seen[j]);
                        [ids[a], ids[b]] = [ids[b], ids[a]];
                        reorder(ids);
                        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cond-row="${c.id}"]`)?.focus());
                        return;
                      }
                      if (e.key === "Enter") {
                        setActiveId(c.id);
                        setTool("measure");
                        showTakeoff(c.id);
                      }
                    }}
                    title={`${c.name} — ${kind}\nThis sheet ${num(c.sheetTotal)} · Job ${num(c.total)} ${c.unit}`}
                    className={cn(
                      "group/row flex cursor-pointer items-center gap-2 border-l-4 py-1 pl-3 pr-1.5 hover:bg-slate-50",
                      isActive ? "bg-blue-50/60" : "border-transparent",
                    )}
                    style={isActive ? { borderLeftColor: c.color } : undefined}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-sm"
                      style={{
                        background: c.color,
                        opacity: isHidden ? 0.3 : 1,
                      }}
                    />
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-slate-900">{c.name}</span>
                      {c.referenceOnly ? (
                        <span
                          className="shrink-0 rounded bg-slate-100 px-1 text-[10px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200"
                          title="Reference only: not on the estimate"
                        >
                          Ref
</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-800">
                      {num(c.sheetTotal)} <span className="text-slate-500">{c.unit}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={infoOpen.has(c.id) ? `Hide details of ${c.name}` : `Show details of ${c.name}`}
                      aria-expanded={infoOpen.has(c.id)}
                      title="Details: totals, cost and items ordered"
                      className={cn("rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700", !infoOpen.has(c.id) && quiet)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setInfoOpen((cur) => {
                          const n = new Set(cur);
                          if (n.has(c.id)) n.delete(c.id);
                          else n.add(c.id);
                          return n;
                        });
                      }}
                    >
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", infoOpen.has(c.id) && "rotate-180")} />
                    </button>
                    <Link
                      href={editHref(c.id)}
                      scroll={false}
                      aria-label={`Edit ${c.name}`}
                      title="Edit takeoff"
                      onClick={(e) => e.stopPropagation()}
                      className={cn("rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700", quiet)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      aria-label={isHidden ? `Show ${c.name}` : `Hide ${c.name}`}
                      className={cn("rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700", !isHidden && quiet)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setHidden((h) => {
                          const n = new Set(h);
                          if (n.has(c.id)) n.delete(c.id);
                          else n.add(c.id);
                          return n;
                        });
                      }}
                    >
                      {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {info ? (
                    <div className="space-y-1.5 border-b border-slate-100 bg-slate-50/70 px-3 py-2 pl-8 text-xs text-slate-600">
                      <p className="text-slate-500">{kind}</p>
                      <p>
                        This sheet{" "}
                        <strong className="tabular-nums text-slate-900">
                          {num(info.sheet)} {info.unit}
                        </strong>{" "}
                        · Job{" "}
                        <strong className="tabular-nums text-slate-900">
                          {num(info.job)} {info.unit}
                        </strong>
                        {info.wastePct > 0 ? (
                          <span className="block">
                            With {num(info.wastePct, 1)}% waste: {num(info.withWaste)} {info.unit}
                          </span>
                        ) : null}
                      </p>
                      <p>
                        Cost <strong className="tabular-nums text-slate-900">{money(info.cost)}</strong>
                        {info.unscaled ? (
                          <span className="block text-amber-700">{info.unscaled === 1 ? "Excludes 1 shape on an unscaled sheet" : `Excludes ${info.unscaled} shapes on unscaled sheets`}</span>
                        ) : null}
                      </p>
                      {info.lines.length ? (
                        <ul className="space-y-0.5 border-t border-slate-200 pt-1.5">
                          {info.lines.map((l, i) => (
                            <li key={i} className="flex gap-2">
                              <span className="min-w-0 flex-1 truncate" title={l.name}>
                                {l.name}
                              </span>
                              <span className="shrink-0 tabular-nums text-slate-800">
                                {num(l.quantity)} {l.unit}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-400">No items. Click the pencil to add.</p>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Plan ----------------------------------------------------------------------------- */}
        <div className="relative min-w-0 flex-1">
          {/* Calibrating: the length goes in a card on the plan itself, right where you're looking. */}
          {tool === "calibrate" && calib.length === 2 ? (
            <form
              className="absolute left-1/2 top-3 z-30 w-[min(92%,24rem)] -translate-x-1/2 rounded-xl border border-red-200 bg-white p-4 shadow-xl"
              onSubmit={(e) => {
                e.preventDefault();
                if (calibLength > 0) applyScale(dist(calib[0], calib[1]) / calibLength, "Calibrated", afterCalibrate ?? "select");
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setCalib([]);
                }
              }}
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-red-600" /> Length of the red line
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Enter the dimension shown on the plan.</p>
              <div className="mt-3 flex items-end gap-2">
                <label className="flex-1">
                  <span className="label">Feet</span>
                  <input
                    autoFocus
                    aria-label="Feet"
                    inputMode="decimal"
                    value={calibFeet}
                    onChange={(e) => setCalibFeet(e.target.value)}
                    className="input text-lg tabular-nums"
                    placeholder="24"
                  />
                </label>
                <label className="w-24">
                  <span className="label">Inches</span>
                  <input
                    aria-label="Inches"
                    inputMode="decimal"
                    value={calibInches}
                    onChange={(e) => setCalibInches(e.target.value)}
                    className="input text-lg tabular-nums"
                    placeholder="0"
                  />
                </label>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button type="submit" disabled={calibLength <= 0}>
                  Set scale
                </Button>
                <Button type="button" variant="ghost" onClick={() => setCalib([])}>
                  Redo the line
                </Button>
                <span className="ml-auto text-[11px] text-slate-400">Enter: set · Esc: redo</span>
              </div>
            </form>
          ) : null}
          {/* Live readout floats over the plan so the canvas never shifts under the cursor */}
          {flash ? (
            <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 text-xs">
              <span className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white shadow">{flash}</span>
            </div>
          ) : null}
          {upperPlacing || upperPicking ? (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3">
              {upperPlacing ? (
                <UpperFloorPlacing onTurn={turnUpper} onCancel={() => setUpperPlacing(null)} />
              ) : (
                <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-violet-700 px-3 py-2 text-xs text-white shadow-lg">
                  <span>
                    <b>Click one of the floor above&apos;s walls</b> on this sheet.
                  </span>
                  <button type="button" onClick={() => setUpperPicking(false)} className="rounded bg-white/15 px-2 py-1 font-semibold hover:bg-white/25">
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ) : null}
          {readout && !dirFor ? (
            <span
              className={cn(
                "pointer-events-none absolute top-3 z-30",
                panel && !editor ? (nextCard ? (nextCardMin ? "left-40" : "left-[19.5rem]") : "left-3") : sel?.c || multiShapes.length > 1 ? "right-[21.5rem]" : "right-3",
                "rounded bg-slate-900 px-2 py-0.5 text-xs font-medium tabular-nums text-white shadow",
              )}
            >
              {readout}
            </span>
          ) : null}
          <div ref={scrollRef} className="absolute inset-0 overflow-auto bg-slate-200/70 p-4 [overflow-anchor:none]">
            {/* Extra room past the plan's edges, only while a zoom needs it (see trimRoom). */}
            <div ref={roomRef} className="w-max">
              <div
                className="relative inline-block shadow-md"
                style={size ? { width: (sideways ? size.h : size.w) * zoom, height: (sideways ? size.w : size.h) * zoom } : undefined}
              >
                {/* The sheet and its takeoff, turned together (rotation is view-only). */}
                <div
                  className="absolute left-0 top-0 origin-top-left"
                  style={
                    size
                      ? {
                          width: size.w * zoom,
                          height: size.h * zoom,
                          transform:
                            rotation === 90
                              ? `translate(${size.h * zoom}px, 0) rotate(90deg)`
                              : rotation === 180
                                ? `translate(${size.w * zoom}px, ${size.h * zoom}px) rotate(180deg)`
                                : rotation === 270
                                  ? `translate(0, ${size.w * zoom}px) rotate(270deg)`
                                  : undefined,
                        }
                      : undefined
                  }
                >
                  <PlanCanvas
                    pictureTrace={aiOn}
                    url={plan.fileUrl}
                    kind={plan.kind}
                    pageNumber={pageNumber}
                    zoom={zoom}
                    onSize={onSize}
                    onPageCount={plan.kind === "PDF" ? onPageCount : undefined}
                    onVectors={(s, f, d, pg, picture, all, fill) => {
                      pdfPage.current = pg ?? null;
                      pictureAll.current = all ?? null;
                      pictureFill.current = fill ?? null;
                      setPictureSheet(!!picture);
                      setVectors(s);
                      setFills(f);
                      setDoorSwings(d);
                    }}
                    onScaleClues={
                      plan.kind === "PDF"
                        ? (c) => {
                            setScaleRec(recommendScale(c));
                            setDimsUpf(c.dimensionsUpf ?? null);
                          }
                        : undefined
                    }
                  />
                  {compare && prevRev && pairSheet && size ? (
                    <RevisionOverlay
                      oldSrc={{ url: prevRev.fileUrl, kind: prevRev.kind, page: pairSheet.pageNumber }}
                      newSrc={{ url: plan.fileUrl, kind: plan.kind, page: pageNumber }}
                      align={sheetAlign}
                      zoom={zoom}
                      size={size}
                      fade={compare.fade}
                      onDiff={setDiff}
                    />
                  ) : null}
                  {size ? (
                    <svg
                      ref={svgRef}
                      className={cn("absolute inset-0 touch-none select-none", cursorClass)}
                      width={size.w * zoom}
                      height={size.h * zoom}
                      viewBox={`0 0 ${size.w} ${size.h}`}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerLeave={() => {
                        setCursor(null);
                        if (!drag) setSnapHit(null);
                      }}
                      onClick={onClick}
                      onContextMenu={(e) => {
                        if (suppressContext.current) {
                          suppressContext.current = false;
                          e.preventDefault();
                          return;
                        }
                        // Split: a right-click finishes the line (like measuring a wall); before 2 clicks it gets out.
                        if (splitting) {
                          e.preventDefault();
                          setFlash(null);
                          if (splitting.pts.length >= 2) splitArea(splitting.id, splitting.pts);
                          else setSplitting(null);
                          return;
                        }
                        if (draft.length) {
                          e.preventDefault();
                          finishDraft(draft);
                        }
                      }}
                    >
                      {shapes.map(renderShape)}
                      {upperPlacing ? (
                        <UpperFloorLayer walls={placedWalls(upperPlacing.walls, upperPlacing.align)} zoom={zoom} placing snapped={upperPlacing.snapped} />
                      ) : upperWalls ? (
                        <UpperFloorLayer walls={upperWalls} zoom={zoom} />
                      ) : null}
                      {changedShapes.map(({ m, box }) => (
                        <rect
                          key={`chg-${m.id}`}
                          x={box.x}
                          y={box.y}
                          width={box.w}
                          height={box.h}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth={2.5 / zoom}
                          strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                          pointerEvents="none"
                        />
                      ))}
                      {aligning
                        ? [...aligning.old.map((q, i) => ({ q, c: "#dc2626", n: i + 1 })), ...aligning.now.map((q, i) => ({ q, c: "#1d4ed8", n: i + 1 }))].map(
                            ({ q, c, n }) => (
                              <g key={`${c}${n}`} pointerEvents="none">
                                <circle cx={q[0]} cy={q[1]} r={7 / zoom} fill="none" stroke={c} strokeWidth={2 / zoom} />
                                <path
                                  d={`M${q[0] - 11 / zoom} ${q[1]} H${q[0] + 11 / zoom} M${q[0]} ${q[1] - 11 / zoom} V${q[1] + 11 / zoom}`}
                                  stroke={c}
                                  strokeWidth={1.5 / zoom}
                                />
                                <text x={q[0] + 10 / zoom} y={q[1] - 10 / zoom} fontSize={12 / zoom} fontWeight={700} fill={c}>
                                  {n}
                                </text>
                              </g>
                            ),
                          )
                        : null}
                      {splitting?.pts.length && cursor ? (
                        <g pointerEvents="none">
                          <polyline
                            points={[...splitting.pts, cursor].map((q) => q.join(",")).join(" ")}
                            fill="none"
                            stroke="#0f172a"
                            strokeWidth={2 / zoom}
                            strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                          />
                          {splitting.pts.map((q, i) => (
                            <circle key={i} cx={q[0]} cy={q[1]} r={4 / zoom} fill="#0f172a" />
                          ))}
                        </g>
                      ) : null}
                      {autoOn && autoPlan ? (
                        <FoundMarkers
                          rows={autoPlan.pages.find((pg) => pg.page === pageNumber)?.rows ?? []}
                          color={active!.color}
                          zoom={zoom}
                          onToggle={(key) =>
                            setAuto((a) => a && { ...a, rejected: a.rejected.includes(key) ? a.rejected.filter((k) => k !== key) : [...a.rejected, key] })
                          }
                        />
                      ) : null}
                      {autoOn && auto.sample && auto.sample.pageNumber === pageNumber ? (
                        <rect
                          x={auto.sample.box.x}
                          y={auto.sample.box.y}
                          width={auto.sample.box.w}
                          height={auto.sample.box.h}
                          fill="none"
                          stroke="#1d4ed8"
                          strokeWidth={1.5 / zoom}
                          pointerEvents="none"
                        />
                      ) : null}
                      {boxSel ? (
                        <rect
                          x={Math.min(boxSel.a[0], boxSel.b[0])}
                          y={Math.min(boxSel.a[1], boxSel.b[1])}
                          width={Math.abs(boxSel.a[0] - boxSel.b[0])}
                          height={Math.abs(boxSel.a[1] - boxSel.b[1])}
                          fill="#3b82f6"
                          fillOpacity={0.06}
                          stroke="#2563eb"
                          strokeWidth={1 / zoom}
                          strokeDasharray={`${5 / zoom} ${3 / zoom}`}
                          pointerEvents="none"
                        />
                      ) : null}
                      {autoBox ? (
                        <rect
                          x={Math.min(autoBox.a[0], autoBox.b[0])}
                          y={Math.min(autoBox.a[1], autoBox.b[1])}
                          width={Math.abs(autoBox.a[0] - autoBox.b[0])}
                          height={Math.abs(autoBox.a[1] - autoBox.b[1])}
                          fill="#3b82f6"
                          fillOpacity={0.08}
                          stroke="#1d4ed8"
                          strokeWidth={1.5 / zoom}
                          strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                          pointerEvents="none"
                        />
                      ) : null}

                      {/* The wall piece / edge the chip is for, drawn bold. An area clicked away from its edges: none. */}
                      {tool === "select" &&
                      selected &&
                      !selected.pending &&
                      !drag &&
                      !splitting &&
                      edgeChip?.id === selected.id &&
                      edgeChip.edge >= 0 &&
                      selected.points.length > 1
                        ? (() => {
                            const c = condById.get(selected.conditionId);
                            const line = !!c && isLineType(c.type);
                            const n = selected.points.length;
                            const [s0, e0] = line ? pieceAt(lineOf(selected), edgeChip.edge) : [edgeChip.edge, edgeChip.edge + 1];
                            const pts = Array.from({ length: e0 - s0 + 1 }, (_, k) => selected.points[(s0 + k) % n]);
                            return (
                              <polyline
                                points={pts.map((q) => q.join(",")).join(" ")}
                                fill="none"
                                stroke={c?.color ?? "#0f172a"}
                                strokeWidth={px(7)}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pointerEvents="none"
                              />
                            );
                          })()
                        : null}

                      {/* Point handles on the selected shape: drag to move, double-click to curve / straighten, right-click to remove. Arc points are round. */}
                      {tool === "select" && selected && !selected.pending && !dirFor
                        ? selected.points.map((p, i) => (
                            <rect
                              key={`h${i}`}
                              data-handle={i}
                              x={p[0] - px(5)}
                              y={p[1] - px(5)}
                              width={px(10)}
                              height={px(10)}
                              rx={selected.arcs?.includes(i) ? px(5) : 0}
                              fill={selected.arcs?.includes(i) ? "#fde68a" : "white"}
                              stroke="#0f172a"
                              strokeWidth={1.5}
                              style={{ cursor: splitting ? "var(--cross-cursor)" : "grab" }}
                              onClick={(e) => {
                                // Splitting: a click on a point is a split click right on that point.
                                if (!splitting) return;
                                e.stopPropagation();
                                setSplitting({ ...splitting, pts: [...splitting.pts, selected.points[i]] });
                              }}
                              onDoubleClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const c = condById.get(selected.conditionId);
                                if (splitting || !c || !canArc(c.type)) return;
                                const arcs = selected.arcs ?? [];
                                if (arcs.includes(i)) return patchShape(selected.id, { points: selected.points, arcs: arcs.filter((j) => j !== i) });
                                const closed = !isLineType(c.type);
                                const n = selected.points.length;
                                if (i === 0 || (!closed && i === n - 1))
                                  return setFlash("End points can't be curved.");
                                if (arcs.includes(i - 1) || arcs.includes(closed ? (i + 1) % n : i + 1))
                                  return setFlash("The points on each side of an arc point must be corners.");
                                patchShape(selected.id, { points: selected.points, arcs: [...arcs, i].sort((a, b) => a - b) });
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                // Splitting: a right-click finishes the split line, like anywhere else.
                                if (splitting) {
                                  setFlash(null);
                                  return splitting.pts.length >= 2 ? splitArea(splitting.id, splitting.pts) : setSplitting(null);
                                }
                                removeShapePoint(selected.id, i);
                              }}
                              {...stroke}
                            />
                          ))
                        : null}

                      {/* Snap marker: square = line end, diamond = on a line, circle = takeoff point */}
                      {snapHit && (tool === "measure" || tool === "calibrate" || tool === "ruler" || drag?.mode === "vertex" || splitting) ? (
                        <g pointerEvents="none">
                          {snapHit.kind === "end" ? (
                            <rect
                              x={snapHit.point[0] - px(6)}
                              y={snapHit.point[1] - px(6)}
                              width={px(12)}
                              height={px(12)}
                              fill="none"
                              stroke="#f97316"
                              strokeWidth={2}
                              {...stroke}
                            />
                          ) : snapHit.kind === "line" ? (
                            <polygon
                              points={[
                                [snapHit.point[0], snapHit.point[1] - px(7)],
                                [snapHit.point[0] + px(7), snapHit.point[1]],
                                [snapHit.point[0], snapHit.point[1] + px(7)],
                                [snapHit.point[0] - px(7), snapHit.point[1]],
                              ]
                                .map((q) => q.join(","))
                                .join(" ")}
                              fill="none"
                              stroke="#f97316"
                              strokeWidth={2}
                              {...stroke}
                            />
                          ) : (
                            <circle cx={snapHit.point[0]} cy={snapHit.point[1]} r={px(7)} fill="none" stroke="#f97316" strokeWidth={2} {...stroke} />
                          )}
                        </g>
                      ) : null}

                      {/* One-click opening: grows from the click out to each jamb, then snaps there. */}
                      {openingSnap ? (
                        <g key={openingSnap.key} pointerEvents="none">
                          {[openingSnap.a, openingSnap.b].map((end, i) => (
                            <line key={i} x1={openingSnap.click[0]} y1={openingSnap.click[1]} x2={openingSnap.click[0]} y2={openingSnap.click[1]} stroke={active?.color ?? "#f97316"} strokeWidth={6} strokeLinecap="round" {...stroke}>
                              <animate attributeName="x2" from={openingSnap.click[0]} to={end[0]} dur="0.25s" fill="freeze" />
                              <animate attributeName="y2" from={openingSnap.click[1]} to={end[1]} dur="0.25s" fill="freeze" />
                              <animate attributeName="opacity" from="1" to="0" begin="0.45s" dur="0.25s" fill="freeze" />
                            </line>
                          ))}
                          {[openingSnap.a, openingSnap.b].map((end, i) => (
                            <circle key={`j${i}`} cx={end[0]} cy={end[1]} r={px(6)} fill="none" stroke={active?.color ?? "#f97316"} strokeWidth={2} opacity={0} {...stroke}>
                              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.6;1" begin="0.25s" dur="0.45s" fill="freeze" />
                            </circle>
                          ))}
                        </g>
                      ) : null}

                      {/* Shape being drawn */}
                      {tool === "measure" && active && preview.length > 0 ? (
                        <g pointerEvents="none">
                          {isLineType(active.type) ? (
                            <polyline
                              points={previewPath.map((p) => p.join(",")).join(" ")}
                              fill="none"
                              stroke={active.color}
                              strokeWidth={active.type === "HIP_VALLEY" || active.type === "BEAM" ? 4 : 3}
                              strokeDasharray={deduct ? "6 4" : undefined}
                              {...stroke}
                            />
                          ) : (
                            <polygon
                              points={previewPath.map((p) => p.join(",")).join(" ")}
                              fill={active.color}
                              fillOpacity={0.15}
                              stroke={active.color}
                              strokeWidth={2}
                              strokeDasharray="6 4"
                              {...stroke}
                            />
                          )}
                          {willClose ? (
                            // About to close: the first point rings green — click anywhere in the ring.
                            <g>
                              <circle
                                cx={draft[0][0]}
                                cy={draft[0][1]}
                                r={px(CLOSE_PX)}
                                fill="#16a34a"
                                fillOpacity={0.12}
                                stroke="#16a34a"
                                strokeWidth={1.5}
                                {...stroke}
                              />
                              <text x={draft[0][0]} y={draft[0][1] - px(CLOSE_PX + 4)} textAnchor="middle" fontSize={px(10)} fontWeight={700} fill="#15803d">
                                Click to close
                              </text>
                            </g>
                          ) : null}
                          {draft.map((p, i) => (
                            <circle
                              key={i}
                              cx={p[0]}
                              cy={p[1]}
                              r={px(i === 0 ? 5 : 3.5)}
                              fill={draftArcs.includes(i) ? active.color : "white"}
                              stroke={active.color}
                              strokeWidth={2}
                              {...stroke}
                            />
                          ))}
                        </g>
                      ) : null}

                      {/* Framing direction being picked */}
                      {dirShape && dirCond ? (
                        <g pointerEvents="none">
                          <polygon
                            points={arcPath(dirShape.points, dirShape.arcs, true)
                              .map((p) => p.join(","))
                              .join(" ")}
                            fill={dirCond.color}
                            fillOpacity={0.12}
                            stroke={dirCond.color}
                            strokeWidth={2}
                            strokeDasharray="6 4"
                            {...stroke}
                          />
                          {unitsPerFoot
                            ? framingMembers(
                                dirShape.points,
                                dirAngle,
                                (dirCond.spacing / 12) * unitsPerFoot,
                                memberThickness(dirCond.memberSize, unitsPerFoot, dirCond.memberWidthIn),
                              ).map(([a, b], i) => (
                                <line
                                  key={i}
                                  x1={a[0]}
                                  y1={a[1]}
                                  x2={b[0]}
                                  y2={b[1]}
                                  stroke={dirCond.color}
                                  strokeWidth={1.25}
                                  strokeDasharray="4 3"
                                  {...stroke}
                                />
                              ))
                            : null}
                          {hoverEdge !== null
                            ? (() => {
                                const a = dirShape.points[hoverEdge];
                                const b = dirShape.points[(hoverEdge + 1) % dirShape.points.length];
                                return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#0f172a" strokeWidth={5} strokeLinecap="round" {...stroke} />;
                              })()
                            : null}
                          {directionArrow(centroid(dirShape.points), dirAngle, dirCond.color)}
                        </g>
                      ) : null}

                      {/* Ruler */}
                      {tool === "ruler" && ruler.length > 0 && unitsPerFoot
                        ? (() => {
                            const a = ruler[0];
                            const b = ruler[1] ?? (cursor ? snap(cursor, a) : null);
                            if (!b)
                              return <circle cx={a[0]} cy={a[1]} r={px(4)} fill="#0f172a" stroke="white" strokeWidth={2} pointerEvents="none" {...stroke} />;
                            const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
                            const nx = -Math.sin(ang) * px(7);
                            const ny = Math.cos(ang) * px(7);
                            const deg = readable((ang * 180) / Math.PI);
                            const mx = (a[0] + b[0]) / 2;
                            const my = (a[1] + b[1]) / 2;
                            return (
                              <g pointerEvents="none">
                                <line
                                  x1={a[0]}
                                  y1={a[1]}
                                  x2={b[0]}
                                  y2={b[1]}
                                  stroke="#0f172a"
                                  strokeWidth={2}
                                  strokeDasharray={ruler[1] ? undefined : "6 4"}
                                  {...stroke}
                                />
                                {[a, b].map((p, i) => (
                                  <line key={i} x1={p[0] - nx} y1={p[1] - ny} x2={p[0] + nx} y2={p[1] + ny} stroke="#0f172a" strokeWidth={2} {...stroke} />
                                ))}
                                <text
                                  x={mx}
                                  y={my}
                                  dy={-px(9)}
                                  transform={`rotate(${deg} ${mx} ${my})`}
                                  textAnchor="middle"
                                  fontSize={px(13)}
                                  fontWeight={700}
                                  fill="#0f172a"
                                  stroke="white"
                                  strokeWidth={px(4)}
                                  paintOrder="stroke"
                                >
                                  {feetInches(dist(a, b) / unitsPerFoot)}
                                </text>
                              </g>
                            );
                          })()
                        : null}

                      {/* Calibration line */}
                      {tool === "calibrate" && calib.length > 0 ? (
                        <g pointerEvents="none">
                          {(() => {
                            const end = calib[1] ?? (cursor ? snap(cursor, calib[0]) : null);
                            return end ? (
                              <line
                                x1={calib[0][0]}
                                y1={calib[0][1]}
                                x2={end[0]}
                                y2={end[1]}
                                stroke="#dc2626"
                                strokeWidth={2}
                                strokeDasharray="8 4"
                                {...stroke}
                              />
                            ) : null;
                          })()}
                          {calib.map((p, i) => (
                            <circle key={i} cx={p[0]} cy={p[1]} r={px(5)} fill="#dc2626" stroke="white" strokeWidth={2} {...stroke} />
                          ))}
                        </g>
                      ) : null}

                      {/* Selected shape label */}
                      {sel?.q && sel.c && sel.m.points.length ? (
                        <g pointerEvents="none">
                          {(() => {
                            const [x, y] = sel.c.type === "LINEAR" || isCountType(sel.c.type) ? sel.m.points[0] : centroid(sel.m.points);
                            const text = `${sel.m.isDeduction ? "−" : ""}${num(Math.abs(sel.q.value))} ${sel.q.unit}`;
                            return (
                              <text
                                x={x}
                                y={y}
                                dy={px(-12)}
                                transform={rotation ? `rotate(${-rotation} ${x} ${y})` : undefined}
                                textAnchor="middle"
                                fontSize={px(13)}
                                fontWeight={600}
                                fill="#0f172a"
                                stroke="white"
                                strokeWidth={px(4)}
                                paintOrder="stroke"
                              >
                                {text}
                              </text>
                            );
                          })()}
                        </g>
                      ) : null}
                    </svg>
                  ) : null}
                  {chip && size ? renderChip() : null}
                  {mergeChip && size && tool === "select" && multiShapes.length === 2 && !drag ? (
                    <div
                      className="absolute z-20 flex rounded-md border border-slate-200 bg-white shadow-lg"
                      style={{
                        left: mergeChip[0] * zoom,
                        top: mergeChip[1] * zoom,
                        transform: `rotate(${-rotation}deg) translate(-50%, calc(-100% - 10px))`,
                        transformOrigin: "0 0",
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onContextMenu={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        title="Merge into one area"
                        onClick={mergePicked}
                      >
                        <Combine className="h-3.5 w-3.5" /> Merge
                      </button>
                    </div>
                  ) : null}
                  {(() => {
                    // The chip at a click on the picked shape: an edge (a wall piece) or one of its points.
                    if (!size || splitting || tool !== "select" || !selected || selected.pending || drag) return null;
                    const c = condById.get(selected.conditionId);
                    if (!c) return null;
                    const line = isLineType(c.type);
                    const btn =
                      "flex h-7 items-center gap-1 whitespace-nowrap px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 first:rounded-l-md last:rounded-r-md";
                    const place = (at: Pt, children: React.ReactNode) => (
                      <div
                        className="absolute z-20 flex divide-x divide-slate-200 rounded-md border border-slate-200 bg-white shadow-lg"
                        style={{
                          left: at[0] * zoom,
                          top: at[1] * zoom,
                          transform: `rotate(${-rotation}deg) translate(-50%, calc(-100% - 10px))`,
                          transformOrigin: "0 0",
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => e.stopPropagation()}
                      >
                        {children}
                    </div>
                    );
                    if (pointChip && pointChip.id === selected.id && selected.points[pointChip.index]) {
                      const i = pointChip.index;
                      const canBreak = line && i > 0 && i < selected.points.length - 1 && !(selected.arcs ?? []).includes(i);
                      const merge = mergeAt(selected, i);
                      return place(
                        selected.points[i],
                        <>
                          {merge ? (
                            <button
                              type="button"
                              className={btn}
                              title={merge.kind === "join" ? "Join lines at this point" : "The two points here as one"}
                              onClick={() => mergePoint(selected.id, i)}
                            >
                              <Combine className="h-3.5 w-3.5" /> Merge
                            </button>
                          ) : null}
                          {canBreak ? (
                            <button
                              type="button"
                              className={btn}
                              title="Split line at this point"
                              onClick={() => breakLineAt(selected.id, i)}
                            >
                              <Scissors className="h-3.5 w-3.5" /> Break here
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={btn}
                            title="Remove point"
                            onClick={() => removeShapePoint(selected.id, i)}
                          >
                            <Minus className="h-3.5 w-3.5" /> Remove point
                          </button>
                        </>,
                      );
                    }
                    if (!edgeChip || edgeChip.id !== selected.id) return null;
                    const { edge, at } = edgeChip;
                    const onlyPiece = line && (edge < 0 || !breakOff(lineOf(selected), edge));
                    return place(
                      at,
                      <>
                        {line && !onlyPiece ? (
                          <button
                            type="button"
                            className={btn}
                            title="Makes this piece a separate line and selects it. Then use Change items or select another takeoff for it."
                            onClick={() => breakOffPiece(selected.id, edge)}
                          >
                            <Scissors className="h-3.5 w-3.5" /> Break off
                          </button>
                        ) : null}
                        {line && !onlyPiece ? (
                          <button
                            type="button"
                            className={btn}
                            title="Delete this piece only"
                            onClick={() => deleteLinePiece(selected.id, edge)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete piece
                          </button>
                        ) : null}
                        {c.type === "AREA" ? (
                          <button
                            type="button"
                            className={btn}
                            title="Split this area in two"
                            onClick={() => {
                              setSplitting({ id: selected.id, pts: [] });
                              setEdgeChip(null);
                              setFlash("Split: click points across the area. Right-click: done · Esc: cancel.");
                            }}
                          >
                            <Scissors className="h-3.5 w-3.5" /> Split
                          </button>
                        ) : null}
                        {edge >= 0 ? (
                          <button
                            type="button"
                            className={btn}
                            title="Add a point"
                            onClick={() => {
                              const ends = [selected.points[edge], selected.points[(edge + 1) % selected.points.length]];
                              addShapePoint(selected.id, edge, edgeNear(ends, at, false, Infinity)?.at ?? at);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" /> Point
                          </button>
                        ) : null}
                      </>,
                    );
                  })()}
                  {hoverTip && size && !chip && !edgeChip && !pointChip ? (
                    <div
                      className="pointer-events-none absolute z-20 whitespace-nowrap rounded bg-slate-900/90 px-1.5 py-0.5 text-xs font-medium text-white shadow"
                      style={{
                        left: hoverTip.at[0] * zoom,
                        top: hoverTip.at[1] * zoom,
                        transform: `rotate(${-rotation}deg) translate(12px, -130%)`,
                        transformOrigin: "0 0",
                      }}
                    >
                      {hoverTip.text}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {editor ? (
            <ConditionDrawer
              key={editor.condition ? JSON.stringify(editor.condition.items) : `new-${editor.newType ?? ""}`}
              projectId={projectId}
              condition={editor.condition}
              costCodes={editor.costCodes}
              codeRules={editor.codeRules}
              memberSizes={editor.memberSizes}
              items={editor.items}
              nextColor={editor.nextColor}
              toolbox={editor.toolbox}
              spanTables={editor.spanTables}
              closeHref={viewerHref}
              stayHref={editor.condition ? editHref(editor.condition.id) : editHref("new")}
              onCancel={
                // Not saved yet (saving drops &fresh): Cancel puts the shapes back and deletes the copy.
                editor.condition && editor.fresh && freshCopy.current?.id === editor.condition.id
                  ? () => {
                      const copy = freshCopy.current!;
                      freshCopy.current = null;
                      startTransition(async () => {
                        try {
                          await discardShapeCopy({ projectId, copyId: copy.id, moved: copy.moved });
                          // Its undo step (moving the shapes) has nothing left to undo.
                          history.current.undo = history.current.undo.filter((h) => !(h.kind === "updateMany" && h.changes.some((c) => c.after.conditionId === copy.id)));
                          syncHistory();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not cancel the copy");
                        }
                        router.push(viewerHref, { scroll: false });
                      });
                    }
                  : undefined
              }
              newType={editor.newType}
            />
          ) : null}

          {/* "2 items need a cost code" — floats in the corner so the toolbar never shifts */}
          {codeAlert ? <div className="absolute bottom-3 left-3 z-30">{codeAlert}</div> : null}

          {compare && prevRev && !autoOn && !forward ? (
            <ComparePanel
              prevRevision={prevRev.revision}
              prevSheets={prevRev.sheets}
              pairId={pairId}
              onPair={(id) => {
                setAligning(null);
                saveAlign(id, null);
              }}
              fade={compare.fade}
              onFade={(v) => setCompare({ fade: v })}
              aligning={aligning ? { old: aligning.old.length, now: aligning.now.length } : null}
              aligned={sheetAlign !== NO_ALIGN}
              onAlign={() => {
                setAligning({ old: [], now: [] });
                setTool("select");
              }}
              onAlignDone={() => finishAlign()}
              onAlignCancel={() => setAligning(null)}
              onAlignReset={() => saveAlign(pairId, null)}
              changed={changedShapes.map(({ m, c }) => ({ id: m.id, label: c.name, color: c.color }))}
              onJump={(id) => {
                setTool("select");
                setSelectedId(id);
              }}
              onClose={() => {
                setCompare(null);
                setAligning(null);
              }}
            />
          ) : null}
          {forward && prevRev ? (
            <BringForwardPanel
              prevRevision={prevRev.revision}
              revision={revision.revision}
              prevSheets={prevRev.sheets}
              sheets={sheets.map((x) => ({ id: x.id, name: x.name }))}
              defaults={new Map(prevRev.sheets.map((o) => [o.id, sheets.find((x) => x.prevSheetId === o.id)?.id ?? defaultPairs.get(o.id) ?? ""]))}
              onMove={async (pairs, copyScale) => {
                try {
                  const { moved } = await bringTakeoffsForward({ projectId, planId: plan.id, pairs, copyScale });
                  setForward(false);
                  setFlash(`Moved ${moved} measurement${moved === 1 ? "" : "s"} to Rev ${revision.revision}`);
                  router.refresh();
                } catch (e) {
                  setError(actionMessage(e, "Could not move the takeoffs"));
                }
              }}
              onClose={() => setForward(false)}
            />
          ) : null}
          {autoOn && autoPlan && active ? (
            <AutoCountPanel
              auto={auto}
              conditionName={active.name}
              pageNumber={pageNumber}
              sheetCount={sheets.length}
              plan={autoPlan}
              assigns={isUnitType(active.type) ? { noun: unitKind(active.type), name: doorById.get(doorPick[active.id] ?? "")?.name ?? null } : undefined}
              onThreshold={(t) => setAuto((a) => a && { ...a, threshold: t })}
              onAllSheets={(on) => {
                if (auto.sample && auto.status !== "pick") void runAuto(auto.conditionId, auto.sample.box, on, auto.sample.pageNumber);
                else setAuto((a) => a && { ...a, allSheets: on });
              }}
              onAdd={addAuto}
              onRestart={() => setAuto((a) => a && { ...newAutoCount(a.conditionId, a.allSheets), threshold: a.threshold })}
              onClose={() => {
                stopAuto();
                setTool("measure");
              }}
            />
          ) : null}

          {/* Pitch (hips/valleys, joists/rafters) or wall height (linear) for the next shape: up over the plan the whole time you draw */}
          {nextCard && active ? (
            nextCardMin ? (
              <button
                type="button"
                onClick={() => setNextCardMin(false)}
                title="Show the pitch / height card"
                className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-900 shadow-lg hover:bg-blue-100"
              >
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: active.color }} />
                {hasShapePitch(active.type)
                  ? `${nextPitch.p1 || active.pitch}${active.type === "HIP_VALLEY" ? ` & ${nextPitch.p2 || nextPitch.p1 || (active.pitch2 ?? active.pitch)}` : ""}/12`
                  : `${nextHeight[active.id] || (active.height ? num(active.height, 2) : "8")}' walls`}
              </button>
            ) : (
              <div className="absolute left-3 top-3 z-10 w-72 rounded-xl border border-blue-200 bg-white p-3 shadow-lg">
                <div className="mb-2 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: active.color }} />
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{active.name}</p>
                  <button
                    type="button"
                    aria-label="Shrink the pitch card"
                    title="Shrink"
                    className="text-slate-400 hover:text-slate-700"
                    onClick={() => setNextCardMin(true)}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                </div>
                {hasShapePitch(active.type) ? (
                  <>
                    <p className="text-xs font-medium text-slate-700">
                      {active.type === "HIP_VALLEY" ? "Next line's pitch (side 1 & side 2)" : "Next outline's pitch"}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-slate-700">
                      <input
                        aria-label="Pitch for next shape"
                        type="number"
                        min="0"
                        step="0.25"
                        value={nextPitch.p1}
                        placeholder={String(active.pitch)}
                        onChange={(e) => setNextPitch({ forId: active.id, p1: e.target.value, p2: nextPitch.p2 })}
                        className="h-8 w-16 rounded-md border border-blue-300 px-2 text-sm font-semibold"
                      />
                      {active.type === "HIP_VALLEY" ? (
                        <>
                          &amp;
                          <input
                            aria-label="Side 2 pitch for next line"
                            type="number"
                            min="0"
                            step="0.25"
                            value={nextPitch.p2}
                            placeholder={nextPitch.p1 || String(active.pitch2 ?? active.pitch)}
                            onChange={(e) => setNextPitch({ forId: active.id, p1: nextPitch.p1, p2: e.target.value })}
                            className="h-8 w-16 rounded-md border border-blue-300 px-2 text-sm font-semibold"
                          />
                        </>
                      ) : null}
                      <span>/12</span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-4 text-slate-500">
                      {nextPitch.p1 || nextPitch.p2 ? (
                        <button type="button" className="text-blue-700 underline" onClick={() => setNextPitch({ forId: active.id, p1: "", p2: "" })}>
                          Back to the takeoff&apos;s pitch
                        </button>
                      ) : (
                        "Blank uses the takeoff's pitch."
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium text-slate-700">Next line&apos;s wall height</p>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-slate-700">
                      <input
                        aria-label="Wall height for next line"
                        type="number"
                        min="0"
                        step="0.25"
                        value={nextHeight[active.id] ?? ""}
                        placeholder={active.height ? num(active.height, 2) : "8"}
                        onChange={(e) => setNextHeight((cur) => ({ ...cur, [active.id]: e.target.value }))}
                        className="h-8 w-16 rounded-md border border-blue-300 px-2 text-sm font-semibold"
                      />
                      <span>ft</span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-4 text-slate-500">
                      {nextHeight[active.id] ? (
                        <button type="button" className="text-blue-700 underline" onClick={() => setNextHeight((cur) => ({ ...cur, [active.id]: "" }))}>
                          Back to the takeoff&apos;s height
                        </button>
                      ) : (
                        `Blank uses the takeoff's height${active.height ? ` (${num(active.height, 2)}')` : ""}.`
                      )}
                    </p>
                  </>
                )}
              </div>
            )
          ) : null}

          {/* Doors / windows: the one to place stays up over the plan the whole time you're counting */}
          {active && isUnitType(active.type) && tool === "measure" && !editor ? (
            doorPanelMin ? (
              <button
                type="button"
                onClick={() => setDoorPanelMin(false)}
                className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-lg hover:bg-slate-50"
              >
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: active.color }} />
                {doorById.get(doorPick[active.id] ?? "")?.name ?? `Pick a ${unitKind(active.type)}`}
              </button>
            ) : (
              <div className="absolute left-3 top-3 z-10 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                <div className="mb-2 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: active.color }} />
                  <p className="flex-1 text-sm font-semibold text-slate-900">{active.type === "WINDOW" ? "Window" : "Door"} to place</p>
                  <button
                    type="button"
                    aria-label="Shrink the door panel"
                    title="Shrink"
                    className="text-slate-400 hover:text-slate-700"
                    onClick={() => setDoorPanelMin(true)}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                </div>
                {active.type === "WINDOW" ? (
                  <>
                    <UnitListPanel
                      kind="window"
                      parts={winParts}
                      lines={listOf(active.id)}
                      counts={countsOf(active.id)}
                      value={doorPick[active.id] ?? null}
                      onPick={(id) => setDoorPick((cur) => ({ ...cur, [active.id]: id }))}
                      onAdd={addUnit("window", active.id)}
                      onSet={setUnits("window", active.id)}
                      onRemove={removeUnitLine("window", active.id)}
                      onAddChoice={addChoice("window")}
                      onAddPart={addPart("window")}
                    />
                    <button
                      type="button"
                      className="mt-2 w-full rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      onClick={() => {
                        setWindowBids(true);
                        setWindowBidsMin(false);
                      }}
                    >
                      Window bid list
                    </button>
                  </>
                ) : (
                  <>
                    <UnitListPanel
                      kind="door"
                      parts={doorParts}
                      lines={listOf(active.id)}
                      counts={countsOf(active.id)}
                      value={doorPick[active.id] ?? null}
                      onPick={(id) => setDoorPick((cur) => ({ ...cur, [active.id]: id }))}
                      onAdd={addUnit("door", active.id)}
                      onSet={setUnits("door", active.id)}
                      onRemove={removeUnitLine("door", active.id)}
                      onAddChoice={addChoice("door")}
                      onAddPart={addPart("door")}
                    />
                    <button
                      type="button"
                      className="mt-2 w-full rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      onClick={() => {
                        setDoorBids(true);
                        setDoorBidsMin(false);
                      }}
                    >
                      Door bid list
                    </button>
                  </>
                )}
                {active.type === "WINDOW" ? (
                  <CasedSwitch value={casedPick[active.id] ?? true} onChange={(v) => setCasedPick((cur) => ({ ...cur, [active.id]: v }))} />
                ) : null}
                <p className="mt-2 text-[11px] text-slate-500">
                  {`Select a ${unitKind(active.type)} (or press its number), then click the plan.`}
                </p>
                {active.unassignedDoors ? (
                  <p className="mt-1 text-[11px] text-rose-700">
                    {active.unassignedDoors === 1 ? `1 ${unitKind(active.type)} unassigned` : `${active.unassignedDoors} ${unitKind(active.type)}s unassigned`} (marked ?).
                  </p>
                ) : null}
              </div>
            )
          ) : null}

          {/* The job's window bid list: how many of each window, the way they go out for prices */}
          {windowBids && windowBidsMin ? (
            <button
              type="button"
              onClick={() => setWindowBidsMin(false)}
              className="absolute left-1/2 top-3 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-lg hover:bg-slate-50"
            >
              Window bid list · {Object.entries(winCounts).reduce((t, [id, n]) => t + (windows.some((w) => w.id === id) ? n : 0), 0)} windows
            </button>
          ) : windowBids ? (
            <div className="absolute left-1/2 top-3 z-20 w-[min(92%,28rem)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <div className="mb-2 flex items-center gap-2">
                <p className="flex-1 text-sm font-semibold text-slate-900">Window bid list</p>
                <button
                  type="button"
                  aria-label="Shrink the window bid list"
                  title="Shrink"
                  className="text-slate-400 hover:text-slate-700"
                  onClick={() => setWindowBidsMin(true)}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Close" className="text-slate-400 hover:text-slate-700" onClick={() => setWindowBids(false)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <UnitBidList
                kind="window"
                parts={winParts}
                lines={bidLines("WINDOW")}
                others={windows.filter((w) => !bidLines("WINDOW").some((l) => l.id === w.id))}
                counts={winCounts}
                bidsHref={`/projects/${projectId}/bids`}
              />
            </div>
          ) : null}

          {/* The job's door bid list: how many of each door, the way they go out for prices */}
          {doorBids && doorBidsMin ? (
            <button
              type="button"
              onClick={() => setDoorBidsMin(false)}
              className="absolute left-1/2 top-3 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-lg hover:bg-slate-50"
            >
              Door bid list · {Object.entries(doorCounts).reduce((t, [id, n]) => t + (doors.some((d) => d.id === id) ? n : 0), 0)} doors
            </button>
          ) : doorBids ? (
            <div className="absolute left-1/2 top-3 z-20 w-[min(92%,32rem)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <div className="mb-2 flex items-center gap-2">
                <p className="flex-1 text-sm font-semibold text-slate-900">Door bid list</p>
                <button
                  type="button"
                  aria-label="Shrink the door bid list"
                  title="Shrink"
                  className="text-slate-400 hover:text-slate-700"
                  onClick={() => setDoorBidsMin(true)}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Close" className="text-slate-400 hover:text-slate-700" onClick={() => setDoorBids(false)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <UnitBidList
                kind="door"
                parts={doorParts}
                lines={bidLines("DOOR")}
                others={doors.filter((d) => !bidLines("DOOR").some((l) => l.id === d.id))}
                counts={doorCounts}
                bidsHref={`/projects/${projectId}/bids`}
              />
            </div>
          ) : null}

          {/* Totals / Material list (hidden while a condition is being edited) */}
          {panel && !editor ? (
            <TotalsPanel
              data={totalsPanel}
              view={panel}
              onView={(v) => writePanel(v)}
              onClose={() => writePanel("")}
              materialsHref={`/projects/${projectId}/materials?from=takeoff`}
            />
          ) : null}

          {/* Framing direction chooser */}
          {dirFor && dirCond ? (
            <div className="absolute left-1/2 top-3 z-10 w-[min(92%,30rem)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <p className="text-sm font-medium text-slate-900">
                Which way do the {dirCond.name.toLowerCase().includes("rafter") ? "rafters" : "members"} run?
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5" onMouseLeave={() => setDirPreview(null)}>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onMouseEnter={() => setDirPreview(sideways ? Math.PI / 2 : 0)}
                  onFocus={() => setDirPreview(sideways ? Math.PI / 2 : 0)}
                  onClick={() => finishDirection(sideways ? Math.PI / 2 : 0)}
                >
                  <MoveHorizontal className="h-3.5 w-3.5" /> Horizontal <kbd className="ml-1 text-[10px] text-slate-400">H</kbd>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onMouseEnter={() => setDirPreview(sideways ? 0 : Math.PI / 2)}
                  onFocus={() => setDirPreview(sideways ? 0 : Math.PI / 2)}
                  onClick={() => finishDirection(sideways ? 0 : Math.PI / 2)}
                >
                  <MoveVertical className="h-3.5 w-3.5" /> Vertical <kbd className="ml-1 text-[10px] text-slate-400">V</kbd>
                </Button>
                <Button type="button" size="sm" variant={edgePick ? "primary" : "secondary"} onClick={() => setEdgePick((v) => !v)}>
                  <Spline className="h-3.5 w-3.5" /> Parallel to a wall{" "}
                  <kbd className={cn("ml-1 text-[10px]", edgePick ? "text-blue-200" : "text-slate-400")}>E</kbd>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDirFor(null);
                    setDirPreview(null);
                    setEdgePick(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {edgePick ? "Click a wall of the outline." : "Point to a choice to preview it on the plan."}
                {readout ? <span className="ml-1 font-medium text-slate-700">{readout}</span> : null}
              </p>
            </div>
          ) : null}

          {/* No scale on this sheet: set it before measuring */}
          {needsScale && sheet ? (
            <div className="absolute inset-0 z-20 flex items-start justify-center bg-slate-900/10 pt-16">
              <div className="w-[26rem] max-w-[calc(100%-2rem)] rounded-xl border-2 border-amber-400 bg-white p-4 shadow-2xl">
                <div className="flex items-start gap-2.5">
                  <Scaling className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">Set this sheet&apos;s scale first</p>
                    <p className="mt-0.5 text-sm text-slate-600">
                      &ldquo;{sheet.name}” has no scale. Select the printed scale or calibrate.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {plan.kind === "PDF" ? (
                    <select
                      aria-label="Pick the scale"
                      autoFocus
                      className="input !w-auto !py-1.5 text-sm"
                      value=""
                      onChange={(e) => {
                        const preset = PRESET_SCALES.find((x) => x.label === e.target.value);
                        if (!preset) return;
                        // Set it, then carry on measuring.
                        applyScale(preset.paperInchesPerFoot * PDF_UNITS_PER_INCH, preset.label, tool);
                      }}
                    >
                      <option value="">Pick the scale…</option>
                      {PRESET_SCALES.map((x) => (
                        <option key={x.label} value={x.label} title={scaleRec?.label === x.label ? scaleRec.why : undefined}>
                          {scaleRec?.label === x.label ? `${x.label} — Recommended` : x.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant={plan.kind === "PDF" ? "secondary" : "primary"}
                    onClick={() => {
                      setAfterCalibrate(tool);
                      setTool("calibrate");
                      setCalib([]);
                      resetDraft();
                    }}
                  >
                    <Ruler className="h-3.5 w-3.5" /> Calibrate
                  </Button>
                  <label className="flex items-center gap-1 text-xs text-slate-600" title="Use this scale on every sheet of this plan">
                    <input
                      type="checkbox"
                      checked={applyToPlan}
                      onChange={(e) => setApplyToPlan(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    all sheets
                  </label>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    className="text-xs text-slate-500 hover:text-slate-800 hover:underline"
                    onClick={() => setScaleSkipped((x) => [...x, sheet.id])}
                  >
                    Draw anyway, without lengths
                  </button>
                  <button type="button" className="text-xs text-slate-500 hover:text-slate-800 hover:underline" onClick={() => setTool("select")}>
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Several shapes picked (drag a box / Shift+click) */}
          {multiShapes.length > 1
            ? (() => {
                const byCond = new Map<string, number>();
                for (const m of multiShapes) byCond.set(m.conditionId, (byCond.get(m.conditionId) ?? 0) + 1);
                const types = new Set(multiShapes.map((m) => condById.get(m.conditionId)?.type));
                const type = types.size === 1 ? [...types][0] : null;
                const ids = multiShapes.map((m) => m.id);
                return (
                  <div className="absolute right-3 top-3 z-10 max-h-[calc(100%-1.5rem)] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-lg">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 font-medium text-slate-900">{multiShapes.length} shapes selected</span>
                      <button
                        type="button"
                        className="text-xs text-slate-500 hover:text-slate-800"
                        onClick={() => {
                          setMulti([]);
                          setNewLikeMany(null);
                        }}
                      >
                        Close
                      </button>
                    </div>
                    <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                      {[...byCond].map(([id, n]) => (
                        <li key={id} className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: condById.get(id)?.color }} />
                          <span className="truncate">{condById.get(id)?.name}</span>
                          <span className="ml-auto tabular-nums text-slate-500">{n}</span>
                        </li>
                      ))}
                    </ul>
                    {type ? (
                      <select
                        aria-label="Move the picked shapes to a takeoff"
                        className="input mt-2 !py-1 text-xs"
                        value=""
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "__new") setNewLikeMany("");
                          else if (v) moveMany(ids, v);
                        }}
                      >
                        <option value="">Move them all to…</option>
                        {conditions
                          .filter((c) => c.type === type)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        <option value="__new">+ New takeoff like this…</option>
                      </select>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">Shapes of different types can&apos;t be moved to one takeoff.</p>
                    )}
                    {type && newLikeMany !== null ? (
                      <form
                        className="mt-2 space-y-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = newLikeMany.trim();
                          if (!name) return;
                          const before = multiShapes.map((m) => ({ id: m.id, conditionId: m.conditionId }));
                          startTransition(async () => {
                            try {
                              const r = await copyConditionForShape({ projectId, measurementIds: ids, name });
                              // Undo moves them back (the new takeoff stays, empty).
                              record({
                                kind: "updateMany",
                                label: `moving ${before.length} shapes to ${name}`,
                                changes: before.map((b) => ({ id: b.id, before: { conditionId: b.conditionId }, after: { conditionId: r.id } })),
                              });
                              setNewLikeMany(null);
                              setMulti([]);
                              setFlash(`Created ${name} with ${before.length} shapes. (Ctrl+Z to Undo)`);
                              freshCopy.current = r;
                              // Its settings, to make it what it's for (a 10' wall, another size…).
                              router.push(`${editHref(r.id)}&fresh=1`, { scroll: false });
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Could not create the takeoff");
                            }
                          });
                        }}
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            autoFocus
                            className="input min-w-0 flex-1 !py-1 text-xs"
                            placeholder={type === "WALL" ? "Name, e.g. 2x4 Ext Wall 10ft" : "Name, e.g. Tile"}
                            value={newLikeMany}
                            onChange={(e) => setNewLikeMany(e.target.value)}
                            onKeyDown={(e) => e.key === "Escape" && setNewLikeMany(null)}
                          />
                          <Button type="submit" size="sm" disabled={!newLikeMany.trim()}>
                            Make it
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setNewLikeMany(null)}>
                            Cancel
                          </Button>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Copies {condById.get(multiShapes[0].conditionId)?.name} with its items and moves these {multiShapes.length} shapes to it.
                        </p>
                      </form>
                    ) : null}
                    <div className="mt-2 flex items-center gap-1.5">
                      {type ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="!border-blue-300 !text-blue-700 hover:!bg-blue-50"
                          onClick={() => changeItems(ids)}
                          title="Use different items for these shapes only"
                        >
                          <ListChecks className="h-3.5 w-3.5" /> Change items
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="danger" onClick={() => removeMany(ids)}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete {multiShapes.length}
                      </Button>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">
                      Shift+click: add or remove a shape · Shift+drag: add a box · Esc: clear
                    </p>
                  </div>
                );
              })()
            : null}

          {/* Clear takeoff: which sheets */}
          {clearing && active
            ? (() => {
                const here = shapes.filter((m) => m.conditionId === active.id && !m.pending).length;
                const everywhere = Math.max(active.shapeCount ?? here, here);
                return (
                  <div className="absolute left-1/2 top-3 z-20 w-96 -translate-x-1/2 rounded-xl border border-rose-200 bg-white p-3 text-sm shadow-lg">
                    <p className="font-semibold text-slate-900">Clear {active.name}?</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Deletes measurements only. The takeoff and its items are kept.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Button type="button" size="sm" variant="danger" disabled={!here} onClick={() => clearTakeoff(active, false)}>
                        On this sheet ({here})
                      </Button>
                      {everywhere > here ? (
                        <Button type="button" size="sm" variant="danger" onClick={() => clearTakeoff(active, true)}>
                          On every sheet ({everywhere})
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="ghost" onClick={() => setClearing(false)}>
                        Cancel
                      </Button>
                    </div>
                    {!here && everywhere === 0 ? <p className="mt-1 text-xs text-slate-500">Nothing measured yet.</p> : null}
                  </div>
                );
              })()
            : null}

          {/* Selected shape panel */}
          {sel?.c ? (
            <div className="absolute right-3 top-3 z-10 max-h-[calc(100%-1.5rem)] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-lg">
              {isUnitType(sel.c.type) && !sel.m.pending ? (
                <div className="mb-2 border-b border-slate-100 pb-2">
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Which {unitKind(sel.c.type)} is this?</p>
                  {sel.c.type === "WINDOW" ? (
                    <UnitListPanel
                      kind="window"
                      key={sel.m.id}
                      parts={winParts}
                      lines={listOf(sel.c.id)}
                      counts={countsOf(sel.c.id)}
                      value={sel.m.materialItemId ?? null}
                      onPick={(id) => {
                        patchShape(sel.m.id, { materialItemId: id });
                        setDoorPick((cur) => ({ ...cur, [sel.c!.id]: id }));
                      }}
                      onAdd={addUnit("window", sel.c.id)}
                      onSet={setUnits("window", sel.c.id)}
                      compact
                    />
                  ) : (
                    <UnitListPanel
                      kind="door"
                      key={sel.m.id}
                      parts={doorParts}
                      lines={listOf(sel.c.id)}
                      counts={countsOf(sel.c.id)}
                      value={sel.m.materialItemId ?? null}
                      onPick={(id) => {
                        patchShape(sel.m.id, { materialItemId: id });
                        // The next door placed on this takeoff follows the last one picked.
                        setDoorPick((cur) => ({ ...cur, [sel.c!.id]: id }));
                      }}
                      onAdd={addUnit("door", sel.c.id)}
                      onSet={setUnits("door", sel.c.id)}
                      compact
                    />
                  )}
                  {sel.c.type === "WINDOW" ? <CasedSwitch value={sel.m.cased !== false} onChange={(v) => patchShape(sel.m.id, { cased: v })} /> : null}
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: sel.c.color }} />
                <span className="text-xs text-slate-500">This is</span>
                {/* Change just this shape: move it to another takeoff of the same kind (Carpet → Tile,
                    2x4 wall → 2x6 wall), or to a new one copied from this one. */}
                <select
                  aria-label="This shape's takeoff"
                  className="input min-w-0 flex-1 !py-1 text-xs font-medium"
                  value={sel.c.id}
                  disabled={!!sel.m.pending}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "__new") return changeItems([sel.m.id]);
                    if (v !== sel.c!.id) patchShape(sel.m.id, { conditionId: v });
                  }}
                >
                  {conditions
                    .filter((c) => c.type === sel.c!.type)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  <option value="__new">+ New takeoff like this…</option>
                </select>
                <button type="button" className="text-xs text-slate-500 hover:text-slate-800" onClick={() => setSelectedId(null)}>
                  Close
                </button>
              </div>
              {sel.q ? (
                <p className="mt-1 tabular-nums text-slate-700">
                  {sel.m.isDeduction ? "Deduction: " : ""}
                  {num(Math.abs(sel.q.value))} {sel.q.unit}
                  {sel.c.type === "FRAMING" ? ` · ${num(sel.q.metrics.member_lf)} lf of members` : ""}
                  {sel.c.type === "HIP_VALLEY" ? ` · ${feetInches(sel.q.metrics.member_lf)} true length` : ""}
                  {sel.c.type === "BEAM" && sel.q.metrics.members
                    ? ` · ${feetInches(sel.q.metrics.member_lf / sel.q.metrics.members)} beam with bearing${sel.q.metrics.members > 1 ? ` · ×${sel.q.metrics.members} plies` : ""}`
                    : ""}
                </p>
              ) : null}
              {sel.c.spanTable && !sel.m.pending ? (
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  {sel.m.sizeLocked ? (
                    <>
                      Size selected manually.
                      <button type="button" className="font-medium text-blue-700 hover:underline" onClick={() => patchShape(sel.m.id, { sizeLocked: false })}>
                        Back to auto ({sel.c.spanTable})
                      </button>
                    </>
                  ) : (
                    <>
                      Sized by {sel.c.spanTable} from the longest joist span. Select a size above to override.
                    </>
                  )}
                </p>
              ) : null}
              {sel.c.type === "FRAMING" && !sel.m.pending && sel.m.memberPieces?.some((row) => row.some((p) => p.section)) ? (
                <p className="mt-1 text-[11px] text-slate-500">Click a bay to change its size · Click a break to run joists through</p>
              ) : null}
              {hasShapePitch(sel.c.type) && !sel.m.pending ? renderPitchEditor(sel.m, sel.c) : null}
              {sel.c.type === "LINEAR" && !sel.m.pending ? renderHeightEditor(sel.m, sel.c) : null}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {sel.c.type === "FRAMING" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => patchShape(sel.m.id, { angle: sel.m.angle + Math.PI / 2 })}
                    disabled={!!sel.m.pending}
                  >
                    <RotateCw className="h-3.5 w-3.5" /> Rotate 90°
                  </Button>
                ) : null}
                {sel.c.type === "FRAMING" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!!sel.m.pending}
                    onClick={() => {
                      setDirFor({ id: sel.m.id });
                      setDirPreview(null);
                      setEdgePick(false);
                    }}
                  >
                    <MoveHorizontal className="h-3.5 w-3.5" /> Set direction
                  </Button>
                ) : null}
                {sel.c.type === "AREA" || sel.c.type === "LINEAR" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    // A deduction from before (drawn as its own shape): back to an addition. Otherwise: cut out of what's under it.
                    onClick={() => (sel.m.isDeduction ? patchShape(sel.m.id, { isDeduction: false }) : sel.c && deductWith(sel.c, sel.m.points, sel.m.arcs, sel.m.id))}
                    disabled={!!sel.m.pending}
                  >
                    <Minus className="h-3.5 w-3.5" /> {sel.m.isDeduction ? "Make addition" : "Deduct it"}
                  </Button>
                ) : null}
                {/* Duplicate is Ctrl+D; this spot is for giving one part of a takeoff its own items. */}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="!border-blue-300 !text-blue-700 hover:!bg-blue-50"
                  onClick={() => changeItems([sel.m.id])}
                  disabled={!!sel.m.pending}
                >
                  <ListChecks className="h-3.5 w-3.5" /> Change items
                </Button>
                <Button type="button" size="sm" variant="danger" onClick={() => removeShape(sel.m.id)} disabled={!!sel.m.pending}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Change items for this shape only</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ToolButton({ active, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors disabled:opacity-40",
        active ? "bg-blue-700 text-white" : "text-slate-700 hover:bg-slate-100",
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Whether the floor above shows on a sheet (remembered in this browser; on unless switched off). */
function readUpperShown(sheetId: string | undefined) {
  try {
    return !sheetId || localStorage.getItem(`takeoff.upper.${sheetId}`) !== "0";
  } catch {
    return true;
  }
}
