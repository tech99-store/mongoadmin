"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Braces, ChevronsDownUp, ChevronsUpDown, Copy, ListTree, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { DocumentTree } from "./document-tree";
import { useCellPeek } from "./cell-peek";
import { FoldProvider, JsonView, type FoldCommand } from "./json-view";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Document } from "bson";
import { cn } from "@/lib/utils";
import { inlinePreview, isContainer, kindOf, preview, toShell, TYPE_CLASS, type BsonKind } from "./bson-format";

const NUMERIC: BsonKind[] = ["Int32", "Double", "Long", "Decimal128"];

/** Spreadsheet view. Columns = union of top-level fields on the page; rows are virtualized. */
const DEFAULT_W = 160;
const PANEL_MIN = 360;
const MIN_W = 72;

export function DocumentTable({ docs, onOpen, storageKey }: { docs: Document[]; onOpen: (d: Document) => void; storageKey?: string }) {
  // Column widths: dragged by the user, remembered per collection in this browser.
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try { return storageKey ? JSON.parse(localStorage.getItem(storageKey) ?? "{}") : {}; } catch { return {}; }
  });
  // Always update from the latest state, so quick successive changes never overwrite each other.
  const updateWidths = (fn: (w: Record<string, number>) => Record<string, number>) => {
    setWidths((prev) => {
      const next = fn(prev);
      try { if (storageKey) localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  function startResize(e: React.PointerEvent, col: string) {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLTableCellElement;
    const table = th.closest("table")!;
    const colEl = table.querySelectorAll("col")[th.cellIndex] as HTMLElement | undefined;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const startTable = table.getBoundingClientRect().width;
    let latestW = startW;
    let frame = 0;
    // Drag updates the DOM directly (once per frame); the table re-renders once, on release.
    const move = (ev: PointerEvent) => {
      latestW = Math.max(MIN_W, Math.round(startW + ev.clientX - startX));
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (colEl) colEl.style.width = `${latestW}px`;
        table.style.width = `${startTable + latestW - startW}px`;
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      updateWidths((prev) => ({ ...prev, [col]: latestW }));
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  const resetWidth = (col: string) =>
    updateWidths((prev) => {
      const next = { ...prev };
      delete next[col];
      return next;
    });
  // Columns in first-seen order, each with its most common type (shown under the name, like Compass).
  const columns = useMemo(() => {
    const order: string[] = ["_id"];
    const types = new Map<string, Map<BsonKind, number>>();
    for (const d of docs) {
      for (const [k, v] of Object.entries(d)) {
        if (!types.has(k)) { types.set(k, new Map()); if (k !== "_id") order.push(k); }
        const m = types.get(k)!;
        const t = kindOf(v);
        m.set(t, (m.get(t) ?? 0) + 1);
      }
    }
    return order.map((name) => {
      const m = types.get(name) ?? new Map();
      const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
      return { name, type: sorted.length > 1 ? "Mixed" : (sorted[0]?.[0] ?? "—"), numeric: sorted.length === 1 && NUMERIC.includes(sorted[0][0]) };
    });
  }, [docs]);

  const [open, setOpen] = useState<{ row: number; field: string; value: unknown } | null>(null);
  const [panelFold, setPanelFold] = useState<FoldCommand>({ mode: "expand", n: 0 });
  const [panelMode, setPanelModeState] = useState<"tree" | "raw">(() => {
    try { return localStorage.getItem("ma-panel-mode") === "raw" ? "raw" : "tree"; } catch { return "tree"; }
  });
  const setPanelMode = (m: "tree" | "raw") => {
    setPanelModeState(m);
    try { localStorage.setItem("ma-panel-mode", m); } catch {}
  };
  // Sensible default width per value type; a width the user dragged always wins.
  const typeWidth: Record<string, number> = { ObjectId: 210, UUID: 290, Date: 200, Timestamp: 200, Int32: 100, Double: 110, Long: 130, Decimal128: 130, Boolean: 90 };
  const typeOf = useMemo(() => new Map(columns.map((c) => [c.name, c.type])), [columns]);
  const colWidth = (name: string) => (widths[name] !== undefined ? Math.max(MIN_W, widths[name]) : undefined) ?? typeWidth[typeOf.get(name) ?? ""] ?? DEFAULT_W;
  // Sum of fixed widths; the table is at least this wide and at least 100% of the panel (last column fills the rest).
  const tableWidth = 40 + columns.reduce((sum, c) => sum + colWidth(c.name), 0);
  const peek = useCellPeek();
  // Side panel width: draggable from its left edge, min = default, max = 75% of the area, remembered.
  const rootRef = useRef<HTMLDivElement>(null);
  const [panelW, setPanelW] = useState<number>(() => {
    try { return Math.max(PANEL_MIN, Number(localStorage.getItem("ma-panel-w")) || PANEL_MIN); } catch { return PANEL_MIN; }
  });
  const savePanelW = (w: number) => {
    setPanelW(w);
    try { localStorage.setItem("ma-panel-w", String(w)); } catch {}
  };
  function startPanelResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelW;
    const max = Math.max(PANEL_MIN, (rootRef.current?.clientWidth ?? 1200) * 0.75);
    const aside = (e.currentTarget as HTMLElement).parentElement!;
    let w = startW;
    let frame = 0;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(max, Math.max(PANEL_MIN, startW + (startX - ev.clientX))));
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; aside.style.width = `${w}px`; });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      savePanelW(w);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  const parent = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({ count: docs.length, getScrollElement: () => parent.current, estimateSize: () => 28, overscan: 20 });
  const items = rows.getVirtualItems();
  // Wide documents: body rows render only the columns in view (header and <colgroup> stay complete,
  // so widths and sticky headers are unchanged). Small tables render everything.
  const wide = columns.length > 30;
  const cols = useVirtualizer({
    horizontal: true,
    count: columns.length,
    getScrollElement: () => parent.current,
    estimateSize: (i) => colWidth(columns[i].name),
    paddingStart: 40,
    overscan: 4,
    enabled: wide,
  });
  useEffect(() => { cols.measure(); }, [widths, columns]); // eslint-disable-line react-hooks/exhaustive-deps
  const vcols = cols.getVirtualItems();
  const firstCol = wide && vcols.length ? vcols[0].index : 0;
  const lastCol = wide && vcols.length ? vcols.at(-1)!.index : columns.length - 1;

  return (
    <div ref={rootRef} className="flex h-full min-w-0">
    <div ref={parent} className="scrollbar-thin h-full min-w-0 flex-1 overflow-auto bg-panel">
      <table className="min-w-full table-fixed border-separate border-spacing-0 text-[12px]" style={{ width: tableWidth }}>
        <colgroup>
          <col style={{ width: 40 }} />
          {columns.map((c, i) => <col key={c.name} style={{ width: i === columns.length - 1 ? undefined : colWidth(c.name) }} />)}
        </colgroup>
        <thead className="sticky top-0 z-10">
          <tr className="bg-bg-subtle">
            <th className="group/reset sticky left-0 z-30 h-8 w-10 border-b border-r bg-bg-subtle px-0 text-[10.5px] font-medium text-fg-subtle">
              {Object.keys(widths).length > 0 ? (
                <button
                  onClick={() => updateWidths(() => ({}))}
                  title="Reset all column widths"
                  className="flex h-full w-full items-center justify-center hover:text-accent"
                >
                  <span className="group-hover/reset:hidden">#</span>
                  <RotateCcw className="hidden h-3.5 w-3.5 group-hover/reset:block" />
                </button>
              ) : (
                <span className="block pr-2 text-right">#</span>
              )}
            </th>
            {columns.map((c) => (
              <th key={c.name} className="relative h-8 border-b border-r px-3 text-left font-normal">
                {/* One fixed-height wrapping row: if the type label doesn't fully fit, it wraps to a hidden
                    second line instead of being cut to "Stri". The name always keeps the first line. */}
                <span className="flex h-[18px] flex-wrap items-baseline gap-x-1.5 overflow-hidden leading-[18px]" title={`${c.name} · ${c.type}`}>
                  <span className="max-w-full truncate text-[12px] font-semibold text-fg">{c.name}</span>
                  <span className="whitespace-nowrap text-[10px] font-medium text-fg-subtle">{c.type}</span>
                </span>
                <span
                  role="separator"
                  aria-orientation="vertical"
                  title="Drag to resize · double-click to reset"
                  onPointerDown={(e) => startResize(e, c.name)}
                  onDoubleClick={() => resetWidth(c.name)}
                  className="absolute -right-[5px] top-0 z-20 h-full w-[10px] cursor-col-resize after:absolute after:left-[4px] after:top-1.5 after:h-[calc(100%-12px)] after:w-px after:bg-transparent hover:after:w-[2px] hover:after:bg-accent"
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {items.length > 0 && <tr style={{ height: items[0].start }} />}
          {items.map((vr) => {
            const d = docs[vr.index];
            return (
              <tr key={vr.key} className="group h-7 cursor-default" onDoubleClick={() => onOpen(d)}>
                <td className="sticky left-0 border-b border-r bg-panel px-2 text-right text-[11px] text-fg-subtle group-hover:bg-bg-muted">{vr.index + 1}</td>
                {firstCol > 0 && <td colSpan={firstCol} className="border-b" />}
                {columns.slice(firstCol, lastCol + 1).map((c) => {
                  const has = c.name in d;
                  const v = (d as Record<string, unknown>)[c.name];
                  const k = has ? kindOf(v) : null;
                  return (
                    <td
                      key={c.name}
                      {...(k ? peek.bind(c.name, v) : {})}
                      onClick={k ? () => { peek.clear(); setPanelFold({ mode: "expand", n: Date.now() }); setOpen({ row: vr.index, field: c.name, value: v }); } : undefined}
                      className={cn(
                        "truncate overflow-hidden border-b px-3",
                        k && "cursor-pointer",
                        open?.row === vr.index && open.field === c.name
                          ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent)]"
                          : "group-hover:bg-bg-muted hover:!bg-accent-soft/60",
                        c.numeric && "tabular-nums",
                        k ? (k === "ObjectId" ? "text-fg-muted" : k === "Array" || k === "Object" ? "text-fg-muted" : TYPE_CLASS[k]) : "",
                      )}
                    >
                      {!k ? (
                        <span className="text-border-strong">·</span>
                      ) : isContainer(v) ? (
                        inlinePreview(v, 400)
                      ) : k === "ObjectId" ? (
                        (v as { toHexString(): string }).toHexString()
                      ) : (
                        preview(v)
                      )}
                    </td>
                  );
                })}
                {lastCol < columns.length - 1 && <td colSpan={columns.length - 1 - lastCol} className="border-b" />}
              </tr>
            );
          })}
          {items.length > 0 && <tr style={{ height: rows.getTotalSize() - items.at(-1)!.end }} />}
        </tbody>
      </table>
      {peek.node}
    </div>
    {open && (
      <aside style={{ width: panelW }} className="relative flex shrink-0 flex-col border-l bg-panel">
        <span
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize · double-click to reset"
          onPointerDown={startPanelResize}
          onDoubleClick={() => savePanelW(PANEL_MIN)}
          className="absolute -left-[5px] top-0 z-20 h-full w-[10px] cursor-col-resize after:absolute after:left-[4px] after:top-0 after:h-full after:w-[2px] after:bg-transparent hover:after:bg-accent"
        />
        <div className="flex h-10 items-center gap-1 border-b bg-bg-subtle px-3">
          <span className="min-w-0 flex-1 truncate text-[12px]">
            <span className="text-fg-subtle">Row {open.row + 1} › </span>
            <b className="font-mono">{open.field}</b>
            <span className="ml-1.5 text-[11px] text-fg-subtle">{kindOf(open.value)}</span>
          </span>
          {isContainer(open.value) && <div className="flex items-center rounded-md bg-bg-muted p-0.5">
            {([["tree", "Tree view", <ListTree key="t" className="h-3.5 w-3.5" />], ["raw", "Raw JSON", <Braces key="r" className="h-3.5 w-3.5" />]] as const).map(([m, label, icon]) => (
              <button
                key={m}
                title={label}
                aria-label={label}
                onClick={() => setPanelMode(m)}
                className={cn("flex h-6 w-6 items-center justify-center rounded transition-colors", panelMode === m ? "bg-panel text-fg shadow-sm" : "text-fg-subtle hover:text-fg")}
              >
                {icon}
              </button>
            ))}
          </div>}
          {panelMode === "raw" && isContainer(open.value) && (
            <>
              <button title="Expand all" onClick={() => setPanelFold({ mode: "expand", n: Date.now() })} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><ChevronsUpDown className="h-3.5 w-3.5" /></button>
              <button title="Collapse all" onClick={() => setPanelFold({ mode: "collapse", n: Date.now() })} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><ChevronsDownUp className="h-3.5 w-3.5" /></button>
            </>
          )}
          <button title="Copy value" onClick={() => { void navigator.clipboard.writeText(toShell(open.value)); toast.success("Copied"); }} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><Copy className="h-3.5 w-3.5" /></button>
          <button title="Close" onClick={() => setOpen(null)} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><X className="h-3.5 w-3.5" /></button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-auto p-3">
          {!isContainer(open.value) ? (
            <div className={cn("whitespace-pre-wrap break-all font-mono text-[13px] leading-5", TYPE_CLASS[kindOf(open.value)] ?? "text-fg")}>
              {kindOf(open.value) === "String" ? JSON.stringify(open.value) : toShell(open.value)}
            </div>
          ) : panelMode === "tree" ? (
            <DocumentTree value={open.value as Record<string, unknown>} expandAll />
          ) : (
            <FoldProvider command={panelFold}><JsonView value={open.value} collapseRoot /></FoldProvider>
          )}
        </div>
      </aside>
    )}
    </div>
  );
}
