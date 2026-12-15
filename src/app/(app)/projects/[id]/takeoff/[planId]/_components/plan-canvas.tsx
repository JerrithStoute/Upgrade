"use client";

import { pdfErrorMessage } from "@/lib/pdf-error";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import type { FillMask } from "@/lib/picture-lines";
import { extractSegments, extractTextBoxes, extractTextItems, isPicturePage, pageText, pictureLines, type DoorSwing, type FillShape, type TextBox } from "./pdf-vectors";
import { scaleFromDimensions, type ScaleClues } from "@/lib/scale-recommend";

const ASSETS = "/api/pdfjs";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs() {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/build/pdf.worker.min.mjs`;
    return pdfjs;
  });
  return pdfjsPromise;
}

/**
 * One loaded document per URL, shared by every canvas showing it (the viewer, or
 * several sheets on the print page), so a big plan set downloads once.
 */
const docs = new Map<string, { promise: Promise<PDFDocumentProxy>; users: number; destroy: () => void }>();

function acquireDoc(url: string) {
  let entry = docs.get(url);
  if (!entry) {
    let destroy = () => {};
    const promise = loadPdfJs().then((pdfjs) => {
      const task = pdfjs.getDocument({
        url,
        wasmUrl: `${ASSETS}/wasm/`,
        cMapUrl: `${ASSETS}/cmaps/`,
        standardFontDataUrl: `${ASSETS}/standard_fonts/`,
        iccUrl: `${ASSETS}/iccs/`,
      });
      destroy = () => void task.destroy();
      return task.promise;
    });
    entry = { promise, users: 0, destroy: () => destroy() };
    docs.set(url, entry);
  }
  entry.users++;
  const held = entry;
  return {
    promise: held.promise,
    release() {
      held.users--;
      // Keep it briefly in case the same plan opens again (e.g. sheet → print page).
      window.setTimeout(() => {
        if (held.users <= 0 && docs.get(url) === held) {
          docs.delete(url);
          held.destroy();
        }
      }, 30_000);
    },
  };
}

/** Largest canvas we'll render: keeps memory sane on huge sheets at high zoom. */
const MAX_SIDE = 8192;
const MAX_PIXELS = 40_000_000;

/**
 * Renders one page of a PDF (or an image) at the current zoom. Page units are
 * PDF points at 100% (or image pixels); `onSize` reports the page size in them.
 * `onVectors` receives the page's line segments (for snapping) and its filled shapes; `onText`, where its own text is
 * (so print labels can stay off it). With `fill`, the
 * page stretches to its container's width (print), rendered at `zoom` resolution.
 */
export function PlanCanvas({
  pictureTrace,
  url,
  kind,
  pageNumber,
  zoom,
  onSize,
  onPageCount,
  onVectors,
  onScaleClues,
  onRendered,
  onText,
  fill = false,
}: {
  /** A sheet that's a picture of a plan gets its lines traced (for the plan-reading AI's rooms to square up to). */
  pictureTrace?: boolean;
  url: string;
  kind: string;
  pageNumber: number;
  zoom: number;
  onSize: (w: number, h: number) => void;
  onPageCount?: (n: number) => void;
  /** (`page`: the PDF page itself, for the local room AI to draw its own picture of it.) */
  /** `picture`: the sheet's drawing is a picture — `segments` are its lines traced from it (room AI only). */
  onVectors?: (segments: Float32Array, fills: FillShape[], swings: DoorSwing[], page?: PDFPageProxy, picture?: boolean, pictureAll?: Float32Array, pictureFill?: FillMask) => void;
  /** Clues to the sheet's scale (door swings, a scale note in its text), for the recommended scale. */
  onScaleClues?: (clues: ScaleClues) => void;
  onRendered?: () => void;
  onText?: (boxes: TextBox[]) => void;
  fill?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const callbacks = useRef({ onSize, onPageCount, onVectors, onRendered, onText, onScaleClues });
  useEffect(() => {
    callbacks.current = { onSize, onPageCount, onVectors, onRendered, onText, onScaleClues };
  });

  // Load (or share) the document.
  useEffect(() => {
    if (kind !== "PDF") return;
    let cancelled = false;
    const held = acquireDoc(url);
    held.promise.then(
      (loaded) => {
        if (cancelled) return;
        setDoc(loaded);
        callbacks.current.onPageCount?.(loaded.numPages);
      },
      (e) => {
        if (!cancelled) {
          setStatus("error");
          setError(pdfErrorMessage(e));
        }
      },
    );
    return () => {
      cancelled = true;
      held.release();
    };
  }, [url, kind]);

  // Page size (zoom-independent), then its line work for snapping.
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    const n = Math.min(Math.max(1, pageNumber), doc.numPages);
    doc.getPage(n).then(
      (p) => {
        if (cancelled) return;
        const vp = p.getViewport({ scale: 1 });
        setPage(p);
        setSize({ w: vp.width, h: vp.height });
        callbacks.current.onSize(vp.width, vp.height);
        if (callbacks.current.onVectors || callbacks.current.onScaleClues) {
          const arcRadii: number[] = [];
          const fills: FillShape[] = [];
          const swings: DoorSwing[] = [];
          const images: number[][] = [];
          loadPdfJs()
            .then((pdfjs) => extractSegments(pdfjs, p, arcRadii, fills, swings, images))
            .then(async (segments) => {
              if (cancelled) return;
              // A sheet whose drawing is a picture (240 Wren, 2026-12-07): its lines traced from the picture, for the
              // room AI's rooms to square up to — local AI only (online, the sheet is read as it is).
              if (pictureTrace && isPicturePage(vp.width, vp.height, images, segments.length / 4)) {
                const traced: DoorSwing[] = [], all: number[] = [];
                // (Where the drawing is gray — a wall's poché: Find walls tells a stud wall from its brick by it.)
                const fill: FillMask = { W: Math.ceil(vp.width), H: Math.ceil(vp.height), mask: new Uint8Array(Math.ceil(vp.width) * Math.ceil(vp.height)) };
                const lines = await pictureLines(p, (w, h) => {
                  const canvas = document.createElement("canvas");
                  [canvas.width, canvas.height] = [w, h];
                  return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true })! };
                  // (Its walls only — drawn thick; not its doors, windows, dimensions or the sheet's own text lines:
                  // a room squares up to its walls. 2026-12-07, the user's fixes on 240 Wren.)
                }, traced, true, 3, all, fill).catch(() => null);
                if (cancelled) return;
                if (lines) callbacks.current.onVectors?.(lines, [], traced, p, true, new Float32Array(all), fill);
                else callbacks.current.onVectors?.(segments, fills, swings, p);
              } else callbacks.current.onVectors?.(segments, fills, swings, p);
              if (callbacks.current.onScaleClues) {
                const text = await pageText(p).catch(() => "");
                // (The written dimensions measured against their lines: what the page's scale really is.)
                const items = await loadPdfJs()
                  .then((pdfjs) => extractTextItems(pdfjs, p))
                  .catch(() => []);
                const dimensionsUpf = scaleFromDimensions(items, segments);
                if (!cancelled) callbacks.current.onScaleClues?.({ arcRadii, text, dimensionsUpf });
              }
            })
            .catch(() => !cancelled && callbacks.current.onVectors?.(new Float32Array(), [], []));
        }
        if (callbacks.current.onText) {
          loadPdfJs()
            .then((pdfjs) => extractTextBoxes(pdfjs, p))
            .then((boxes) => !cancelled && callbacks.current.onText?.(boxes))
            .catch(() => !cancelled && callbacks.current.onText?.([]));
        }
      },
      (e) => {
        if (!cancelled) {
          setStatus("error");
          setError(pdfErrorMessage(e, "This page could not be opened."));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [doc, pageNumber]);

  // Render (debounced while zooming). The canvas is CSS-scaled in between.
  useEffect(() => {
    if (!page || !size || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let task: RenderTask | null = null;
    const timer = window.setTimeout(() => {
      const dpr = window.devicePixelRatio || 1;
      let scale = Math.max(0.5, zoom * dpr);
      scale = Math.min(scale, MAX_SIDE / size.w, MAX_SIDE / size.h, Math.sqrt(MAX_PIXELS / (size.w * size.h)));
      const vp = page.getViewport({ scale });
      const off = document.createElement("canvas");
      off.width = Math.floor(vp.width);
      off.height = Math.floor(vp.height);
      // Print mode draws without animation frames (works in a background tab) and uses print annotations.
      task = page.render({ canvas: off, viewport: vp, intent: fill ? "print" : "display" });
      task.promise.then(
        () => {
          canvas.width = off.width;
          canvas.height = off.height;
          canvas.getContext("2d")?.drawImage(off, 0, 0);
          setStatus("ready");
          callbacks.current.onRendered?.();
        },
        () => {
          /* cancelled or failed; a later render replaces it */
        },
      );
    }, 120);
    return () => {
      window.clearTimeout(timer);
      task?.cancel();
    };
  }, [page, size, zoom, fill]);

  // `fill`: pinned to the parent's box (which has the page's exact proportions), so an
  // overlay pinned to the same box lines up whether or not the image has finished drawing.
  const style: React.CSSProperties | undefined = fill
    ? { position: "absolute", inset: 0, width: "100%", height: "100%" }
    : size
      ? { width: size.w * zoom, height: size.h * zoom }
      : undefined;

  if (kind !== "PDF") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt="Plan sheet"
        draggable={false}
        className="block max-w-none select-none bg-white"
        style={style}
        onLoad={(e) => {
          const img = e.currentTarget;
          setSize({ w: img.naturalWidth, h: img.naturalHeight });
          onSize(img.naturalWidth, img.naturalHeight);
          onVectors?.(new Float32Array(), [], []);
          onRendered?.();
        }}
      />
    );
  }

  return (
    <>
      {/* data-plan: the company can dim plan sheets on screen (brand-style.ts). */}
      <canvas ref={canvasRef} data-plan="" className="block bg-white" style={style ?? { width: 0, height: 0 }} />
      {status !== "ready" ? (
        <div className="absolute inset-0 grid min-h-64 min-w-64 place-items-center text-sm text-slate-500">
          {status === "error" ? <span className="text-rose-700">{error}</span> : "Loading plan…"}
        </div>
      ) : null}
    </>
  );
}

/** Biggest picture auto-count reads (pixels): enough detail for small symbols, kind to memory. */
const SEARCH_PIXELS = 20_000_000;

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the plan image"));
    img.src = url;
  });
}

/**
 * A grayscale picture of one sheet for auto-count, at `scale` pixels per page unit
 * (lowered if the sheet would be too big). Returns the scale actually used.
 */
export async function renderSheetGray(url: string, kind: string, pageNumber: number, scale: number) {
  const canvas = document.createElement("canvas");
  let used = scale;
  if (kind === "PDF") {
    const held = acquireDoc(url);
    try {
      const doc = await held.promise;
      const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
      const base = page.getViewport({ scale: 1 });
      used = Math.min(scale, MAX_SIDE / base.width, MAX_SIDE / base.height, Math.sqrt(SEARCH_PIXELS / (base.width * base.height)));
      const vp = page.getViewport({ scale: used });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      await page.render({ canvas, viewport: vp, intent: "print" }).promise;
    } finally {
      held.release();
    }
  } else {
    const img = await loadImage(url);
    used = Math.min(scale, MAX_SIDE / img.naturalWidth, MAX_SIDE / img.naturalHeight, Math.sqrt(SEARCH_PIXELS / (img.naturalWidth * img.naturalHeight)));
    canvas.width = Math.floor(img.naturalWidth * used);
    canvas.height = Math.floor(img.naturalHeight * used);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < gray.length; i++) {
    const a = data[i * 4 + 3];
    // Transparent = paper.
    gray[i] = a < 128 ? 255 : Math.round(data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11);
  }
  return { gray: { w: canvas.width, h: canvas.height, data: gray }, scale: used, canvas };
}

/** A PDF sheet's line work (segments, page units) and its text with where each piece is, for auto-count. */
export async function sheetLinesAndText(url: string, pageNumber: number) {
  const held = acquireDoc(url);
  try {
    const [pdfjs, doc] = await Promise.all([loadPdfJs(), held.promise]);
    const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
    const [segments, text] = await Promise.all([extractSegments(pdfjs, page), extractTextItems(pdfjs, page)]);
    return { segments, text };
  } finally {
    held.release();
  }
}

/**
 * Part of a PDF sheet (`box`, page units) drawn sharp for auto-count's second look, grayscale, at
 * `scale` pixels per page unit. Off the page is paper.
 */
export async function renderPatchGray(url: string, pageNumber: number, scale: number, box: { x: number; y: number; w: number; h: number }) {
  const held = acquireDoc(url);
  try {
    const doc = await held.promise;
    const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
    const canvas = document.createElement("canvas");
    const w = Math.max(1, Math.round(box.w * scale));
    const h = Math.max(1, Math.round(box.h * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const vp = page.getViewport({ scale, offsetX: -box.x * scale, offsetY: -box.y * scale });
    await page.render({ canvas, viewport: vp, intent: "print" }).promise;
    const { data } = ctx.getImageData(0, 0, w, h);
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = Math.round(data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11);
    // Let the browser have the canvas memory back now.
    canvas.width = canvas.height = 0;
    return { w, h, data: gray };
  } finally {
    held.release();
  }
}
