"use client";

import { useState, useTransition, type ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { reorderTemplateConditions } from "../actions";

/**
 * The template's takeoffs, each with a drag handle on the left (or Alt + ↑ / ↓ on it) — the order jobs get them in.
 * The rows themselves are drawn by the page; this only moves them.
 */
export function TemplateOrder({ templateId, rows }: { templateId: string; rows: { id: string; name: string; node: ReactNode }[] }) {
  const [order, setOrder] = useState(() => rows.map((r) => r.id));
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const [, start] = useTransition();
  const byId = new Map(rows.map((r) => [r.id, r]));
  // New rows (added since) at the end; removed ones dropped.
  const ids = [...order.filter((id) => byId.has(id)), ...rows.map((r) => r.id).filter((id) => !order.includes(id))];

  const place = (id: string, target: string, after: boolean) => {
    if (id === target) return;
    const rest = ids.filter((x) => x !== id);
    const at = rest.indexOf(target) + (after ? 1 : 0);
    const next = [...rest.slice(0, at), id, ...rest.slice(at)];
    setOrder(next);
    start(() => reorderTemplateConditions({ templateId, ids: next }));
  };
  const endDrag = () => {
    setDragId(null);
    setDropAt(null);
  };

  return ids.map((id, i) => {
    const r = byId.get(id)!;
    return (
      <div
        key={id}
        className={cn(
          "relative",
          dragId === id && "opacity-50",
          dropAt?.id === id && (dropAt.after ? "shadow-[inset_0_-2px_0_0_#2563eb]" : "shadow-[inset_0_2px_0_0_#2563eb]"),
        )}
        onDragOver={(e) => {
          if (!dragId || dragId === id) return;
          e.preventDefault();
          const box = e.currentTarget.getBoundingClientRect();
          const after = e.clientY > box.top + box.height / 2;
          if (dropAt?.id !== id || dropAt.after !== after) setDropAt({ id, after });
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragId && dropAt) place(dragId, dropAt.id, dropAt.after);
          endDrag();
        }}
      >
        <span
          draggable
          tabIndex={0}
          role="button"
          aria-label={`Move ${r.name} — drag, or Alt + up / down`}
          title="Drag to move (or Alt + ↑ / ↓)"
          data-grip={id}
          onDragStart={(e) => {
            setDragId(id);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
            const row = e.currentTarget.parentElement;
            if (row) e.dataTransfer.setDragImage(row, 16, 16);
          }}
          onDragEnd={endDrag}
          onKeyDown={(e) => {
            if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
            e.preventDefault();
            const j = i + (e.key === "ArrowUp" ? -1 : 1);
            if (j < 0 || j >= ids.length) return;
            place(id, ids[j], e.key === "ArrowDown");
            requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-grip="${id}"]`)?.focus());
          }}
          className="absolute left-0.5 top-2.5 z-10 flex cursor-grab items-center rounded text-slate-400 hover:text-slate-700 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
        {r.node}
      </div>
    );
  });
}
