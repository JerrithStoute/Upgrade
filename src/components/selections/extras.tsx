"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImagePlus, Paperclip, X } from "lucide-react";
import { cn, fmtDateTime } from "@/lib/utils";
import { buttonClasses } from "@/components/ui";
import { usePhotoCheck } from "@/components/photos/photo-picker";
import { MarkUpPhoto } from "@/components/photos/mark-up-photo";

type Result = { ok: true } | { ok: false; error: string };
export type CardComment = { id: string; author: string; body: string; internal: boolean; at: Date; mine: boolean };
export type CardLog = { id: string; who: string; what: string; at: Date };
/** `seen`: for a client, when they opened it; for your team, "Sarah viewed Oct 6, 2:14 PM" (clients only). */
export type CardFile = { id: string; name: string; isImage: boolean; mine: boolean; seen?: string | null; /** The picture's address (it changes when the photo's marked up). */ src?: string; markable?: boolean };

/**
 * "Did the client see it?" A client gets Open to review / ✓ Viewed (and the link counts
 * as opening it); your team sees ✓ Client viewed (when, on hover) / Not viewed by client.
 */
function SeenMark({ seen, client }: { seen: string | null | undefined; client: boolean }) {
  if (client)
    return seen ? <span className="text-[10px] font-semibold text-emerald-700">✓ Viewed</span> : <span className="text-[10px] font-semibold text-amber-700">Open to review</span>;
  return seen ? (
    <span className="text-[10px] font-medium text-emerald-700" title={seen}>
      ✓ Client viewed
    </span>
  ) : (
    <span className="text-[10px] text-slate-400">Not viewed by client</span>
  );
}
/** What can go in a files box — said right there, so nobody has to ask. */
export function FileTypesNote({ className, viewOnly }: { className?: string; /** Only opening files here (the client's Files page): just how they open. */ viewOnly?: boolean }) {
  if (viewOnly)
    return (
      <p className={cn("text-[11px] leading-snug text-slate-400", className)}>
        PDFs and images (JPG, PNG, GIF, WebP) open in the browser. Word, Excel and other files download to your computer.
      </p>
    );
  return (
    <p
      className={cn("text-[11px] leading-snug text-slate-500", className)}
      title="PDFs, photos, Word, Excel, CSV or text files, CAD drawings (DWG, DXF) or ZIP. PDFs and images (JPG, PNG, GIF, WebP) open in the browser; other files download. iPhone photos (HEIC) are converted to JPG when added from an iPhone; HEIC files uploaded from a PC download instead. To save iPhone photos as JPG, go to Settings › Camera › Formats › Most Compatible."
    >
      Up to 25 MB: PDFs, photos, documents, drawings.
    </p>
  );
}

/** The link to a file: a client's counts as opening it (`?open=1`). */
const fileHref = (id: string, track?: unknown) => `/api/files/${id}${track ? "?open=1" : ""}`;

function useRun() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  return { busy, err, run };
}

/**
 * "Last comment" with View / Add comments and (for your team) View change log —
 * like the box on your CoConstruct selections.
 */
export function CommentsBox({
  comments,
  log,
  onPost,
  team,
}: {
  comments: CardComment[];
  /** Your team only; the client has no change log. */
  log?: CardLog[];
  onPost: (body: string, internal: boolean) => Promise<Result>;
  /** Your team: can mark a comment "team only". */
  team?: boolean;
}) {
  const [open, setOpen] = useState<"comments" | "log" | null>(null);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const { busy, err, run } = useRun();
  const last = comments.at(-1);
  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <p className="mb-1 font-semibold text-slate-900">Last comment</p>
      {last ? (
        <>
          <p className="text-xs text-slate-500">
            {last.author} · {fmtDateTime(last.at)}
            {last.internal ? " · team only" : ""}
          </p>
          <p className="line-clamp-3 whitespace-pre-line text-slate-700">{last.body}</p>
        </>
      ) : (
        <p className="text-slate-400">No comments yet.</p>
      )}
      <p className="mt-2 flex flex-wrap gap-3 text-xs">
        <button type="button" className="tap font-medium text-blue-700 hover:underline" onClick={() => setOpen(open === "comments" ? null : "comments")}>
          View / add comments{comments.length ? ` (${comments.length})` : ""}
        </button>
        {log ? (
          <button type="button" className="tap font-medium text-blue-700 hover:underline" onClick={() => setOpen(open === "log" ? null : "log")}>
            View change log{log.length ? ` (${log.length})` : ""}
          </button>
        ) : null}
      </p>

      {open === "comments" ? (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {comments.map((m) => (
              <li key={m.id} className={cn("rounded-lg px-3 py-2", m.internal ? "bg-amber-50" : m.mine ? "bg-blue-50" : "bg-slate-50")}>
                <p className="text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">{m.author}</span> · {fmtDateTime(m.at)}
                  {m.internal ? " · team only" : ""}
                </p>
                <p className="whitespace-pre-line text-slate-800">{m.body}</p>
              </li>
            ))}
          </ul>
          <textarea className="input" rows={2} placeholder="Write a comment…" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Comment" />
          <div className="flex items-center gap-2">
            {team ? (
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Team only (the client won&apos;t see it)
              </label>
            ) : null}
            <span className="ml-auto text-xs text-rose-700">{err}</span>
            <button
              type="button"
              className={buttonClasses("primary", "sm")}
              disabled={busy || !body.trim()}
              onClick={() =>
                run(
                  () => onPost(body, internal),
                  () => {
                    setBody("");
                    setInternal(false);
                  },
                )
              }
            >
              {busy ? "Posting…" : "Post"}
            </button>
          </div>
        </div>
      ) : null}

      {open === "log" && log ? (
        <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto border-t border-slate-100 pt-3 text-xs">
          {log.length === 0 ? <li className="text-slate-400">Nothing changed yet.</li> : null}
          {log.map((l) => (
            <li key={l.id}>
              <span className="text-slate-500">{fmtDateTime(l.at)}</span> · <span className="font-medium text-slate-700">{l.who}</span>: {l.what}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A selection's files and pictures, with Add files and remove (×) where allowed. */
export function FilesBox({
  files,
  onAdd,
  onRemove,
  canRemove,
  track,
  showSeen,
  markUp,
}: {
  files: CardFile[];
  onAdd: (fd: FormData) => Promise<Result>;
  onRemove: (fileId: string) => Promise<Result>;
  canRemove: (f: CardFile) => boolean;
  /** The client's view: opening a file records it. */
  track?: (fileId: string) => void;
  /** Your team's view of a selection: whether the client opened each file. */
  showSeen?: boolean;
  /** Your team's view: a pencil on each photo to mark it up. */
  markUp?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { busy, err, run } = useRun();
  // (Photos among them: shown first, to mark up — then added.)
  const photos = usePhotoCheck();
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    const ready = await photos.check(list);
    if (!ready?.length) return;
    const fd = new FormData();
    for (const f of ready) fd.append("files", f);
    run(() => onAdd(fd));
  };
  return (
    <div
      className={cn("rounded-lg border p-3 text-sm transition-colors", over ? "border-blue-400 bg-blue-50" : "border-slate-200")}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">Files</p>
        <button type="button" className="tap inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline" onClick={() => input.current?.click()} disabled={busy}>
          <Paperclip className="h-3.5 w-3.5" /> {busy ? "Adding…" : "Add files"}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = e.target.files;
            void upload(list).finally(() => (e.target.value = ""));
          }}
        />
        {photos.element}
      </div>
      {files.length === 0 ? <p className="text-slate-500">No files. Drag files here or click Add files.</p> : null}
      <FileTypesNote className="mb-1.5" />
      <ul className="flex flex-wrap gap-2">
        {files.map((f) => (
          <li key={f.id} className="group relative">
            <span className="relative block">
              <a href={fileHref(f.id, track && !f.mine)} target="_blank" rel="noopener" title={f.name} className="block" onClick={() => track && !f.mine && track(f.id)}>
                {f.isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.src ?? `/api/files/${f.id}`} alt={f.name} className="h-16 w-16 rounded-md object-cover ring-1 ring-slate-200" />
                ) : (
                  <span className="flex h-16 w-28 flex-col items-center justify-center gap-1 rounded-md bg-slate-50 px-1 text-center text-[10px] text-slate-600 ring-1 ring-slate-200">
                    <FileText className="h-4 w-4 text-slate-400" />
                    <span className="line-clamp-2 break-all">{f.name}</span>
                  </span>
                )}
              </a>
              {markUp && f.markable ? <MarkUpPhoto id={f.id} name={f.name} chip className="h-5 w-5 [&_svg]:h-3 [&_svg]:w-3" /> : null}
            </span>
            {(track || showSeen) && !f.mine ? (
              <span className="mt-0.5 block text-center leading-none">
                <SeenMark seen={f.seen} client={!!track} />
              </span>
            ) : null}
            {canRemove(f) ? (
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                className="absolute -right-1.5 -top-1.5 hidden rounded-full bg-white p-0.5 text-slate-500 shadow ring-1 ring-slate-200 hover:text-rose-700 group-hover:block"
                onClick={() => window.confirm(`Remove "${f.name}"?`) && run(() => onRemove(f.id))}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {err ? <p className="mt-1 text-xs text-rose-700">{err}</p> : null}
    </div>
  );
}

/** A choice's picture; your team can add or replace it. */
export function ChoicePicture({
  pictureId,
  onUpload,
  seen,
  track,
  small,
  onClip,
  more = [],
  onMakeMain,
  onRemove,
}: {
  pictureId: string | null;
  /** Its other pictures (the main one is `pictureId`), shown small under it. */
  more?: string[];
  /** Your team: make one of the others the main picture, or take a picture off. */
  onMakeMain?: (fileId: string) => Promise<Result>;
  onRemove?: (fileId: string) => Promise<Result>;
  onUpload?: (fd: FormData) => Promise<Result>;
  /** Clip the picture out of one of the job's PDFs (the clipper opens). */
  onClip?: () => void;
  /** A smaller thumbnail (the client's compact list). */
  small?: boolean;
  /** See CardFile.seen; leave out to show nothing. */
  seen?: string | null;
  /** The client's view: opening it full size records it. */
  track?: (fileId: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { busy, err, run } = useRun();
  const [menu, setMenu] = useState(false);
  if (!pictureId && !onUpload) return null;
  // With a clipper: a small menu (Clip from a PDF / Upload a picture); without, straight to the file picker.
  const add = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onClip) setMenu((m) => !m);
    else input.current?.click();
  };
  return (
    <span className="group/pic relative block shrink-0">
      {pictureId ? (
        <a
          href={fileHref(pictureId, track)}
          target="_blank"
          rel="noopener"
          title={track ? "Open the picture full size" : undefined}
          onClick={(e) => {
            e.stopPropagation();
            track?.(pictureId);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/files/${pictureId}`} alt="" className={cn("rounded-md object-cover ring-1 ring-slate-200", small ? "h-10 w-10" : "h-16 w-16")} />
        </a>
      ) : (
        <button
          type="button"
          title="Add a picture"
          className="flex h-16 w-16 items-center justify-center rounded-md border-2 border-dashed border-slate-200 text-slate-300 hover:border-blue-300 hover:text-blue-600"
          onClick={add}
          disabled={busy}
        >
          <ImagePlus className="h-5 w-5" />
        </button>
      )}
      {pictureId && onUpload ? (
        <button
          type="button"
          title="Add another picture"
          className="absolute left-1/2 top-[3.4rem] -translate-x-1/2 rounded bg-white px-1 text-[10px] text-blue-700 shadow ring-1 ring-slate-200"
          onClick={add}
        >
          + Add
        </button>
      ) : null}
      {pictureId && onRemove ? (
        <button
          type="button"
          title="Remove this picture"
          aria-label="Remove this picture"
          className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-rose-600 group-hover/pic:flex"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.confirm("Remove this picture from the choice?")) run(() => onRemove(pictureId));
          }}
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
      {more.length ? (
        <span className="mt-2 flex w-16 flex-wrap gap-1">
          {more.map((id) => (
            <span key={id} className="group/more relative">
              <a href={fileHref(id, track)} target="_blank" rel="noopener" onClick={(e) => (e.stopPropagation(), track?.(id))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${id}`} alt="" className="h-[1.85rem] w-[1.85rem] rounded object-cover ring-1 ring-slate-200" />
              </a>
              {onMakeMain || onRemove ? (
                <span className="absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 gap-0.5 rounded bg-white p-0.5 shadow ring-1 ring-slate-200 group-hover/more:flex">
                  {onMakeMain ? (
                    <button
                      type="button"
                      title="Set as main picture"
                      className="whitespace-nowrap rounded px-1 text-[10px] text-blue-700 hover:bg-blue-50"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        run(() => onMakeMain(id));
                      }}
                    >
                      Main
                    </button>
                  ) : null}
                  {onRemove ? (
                    <button
                      type="button"
                      title="Remove this picture"
                      aria-label="Remove this picture"
                      className="rounded px-0.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (window.confirm("Remove this picture from the choice?")) run(() => onRemove(id));
                      }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  ) : null}
                </span>
              ) : null}
            </span>
          ))}
        </span>
      ) : null}
      {menu && onClip ? (
        <span className="absolute left-0 top-full z-20 mt-1 block w-48 rounded-md bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200" onMouseLeave={() => setMenu(false)}>
          <button
            type="button"
            className="block w-full px-3 py-1.5 text-left hover:bg-slate-50"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenu(false);
              onClip();
            }}
          >
            Clip from a PDF
          </button>
          <button
            type="button"
            className="block w-full px-3 py-1.5 text-left hover:bg-slate-50"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenu(false);
              input.current?.click();
            }}
          >
            Upload pictures
          </button>
          <span className="block border-t border-slate-100 px-3 pb-0.5 pt-1.5 text-[11px] leading-snug text-slate-500">You can also copy a picture and press Ctrl+V while pointing at the choice.</span>
        </span>
      ) : null}
      {onUpload ? (
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (!picked.length) return;
            // Several at once: each is added in turn.
            run(async () => {
              for (const f of picked) {
                const fd = new FormData();
                fd.set("file", f);
                const r = await onUpload(fd);
                if (!r.ok) return r;
              }
              return { ok: true };
            });
          }}
        />
      ) : null}
      {pictureId && seen !== undefined ? (
        <span className="mt-0.5 block text-center leading-none">
          <SeenMark seen={seen} client={!!track} />
        </span>
      ) : null}
      {err ? <span className="absolute left-0 top-full w-40 text-[10px] text-rose-700">{err}</span> : null}
    </span>
  );
}

/**
 * A choice's documents — spec sheets, quotes (PDFs and the like). Your team adds them
 * (📎 or drop them on the choice) and can remove them; the client sees and opens them.
 */
export function ChoiceFiles({
  files,
  onAdd,
  onRemove,
  track,
  showSeen,
}: {
  files: { id: string; name: string; seen?: string | null }[];
  onAdd?: (fd: FormData) => Promise<Result>;
  onRemove?: (fileId: string) => Promise<Result>;
  /** The client's view: opening a file records it. */
  track?: (fileId: string) => void;
  /** Your team's view: whether the client opened each. */
  showSeen?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { busy, err, run } = useRun();
  if (!files.length && !onAdd) return null;
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {files.map((f) => (
        <span key={f.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 py-0.5 pl-1.5 pr-1 text-xs text-slate-700 ring-1 ring-inset ring-slate-200">
          <FileText className="h-3.5 w-3.5 shrink-0 text-rose-600" />
          <a href={fileHref(f.id, track)} target="_blank" rel="noopener" className="truncate hover:text-blue-700 hover:underline" title={f.name} onClick={() => track?.(f.id)}>
            {f.name}
          </a>
          {track || showSeen ? <SeenMark seen={f.seen} client={!!track} /> : null}
          {onRemove ? (
            <button
              type="button"
              disabled={busy}
              className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              aria-label={`Remove ${f.name}`}
              onClick={(e) => {
                e.preventDefault();
                if (window.confirm(`Remove "${f.name}" from this choice?`)) run(() => onRemove(f.id));
              }}
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </span>
      ))}
      {onAdd ? (
        <>
          <button
            type="button"
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-blue-700"
            title="Add a PDF, spec sheet or quote (or drag it onto the choice)"
            onClick={(e) => {
              e.preventDefault();
              input.current?.click();
            }}
          >
            <Paperclip className="h-3.5 w-3.5" /> {busy ? "Adding…" : "Add file"}
          </button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (!list.length) return;
              const fd = new FormData();
              for (const f of list) fd.append("files", f);
              run(() => onAdd(fd));
            }}
          />
        </>
      ) : null}
      {err ? <span className="text-xs text-rose-700">{err}</span> : null}
    </span>
  );
}
