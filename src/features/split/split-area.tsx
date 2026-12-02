"use client";
import { Fragment, memo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Maximize2, X } from "lucide-react";
import { enc } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CollectionView, type CollectionTab } from "@/features/collection/collection-view";
import { useSplit, useSplitActions, type SplitPane } from "./split-store";

const MIN = 320;
/** Up to this many panes share the screen; more panes keep the same width and the row scrolls. */
const VISIBLE = 3;

/**
 * The tab's own page plus collections opened side by side.
 * 1 pane = full width, 2 = halves, 3 = thirds; a 4th+ pane is one third wide and the row scrolls.
 * Dividers resize neighbours; dragging a pane's header moves it (like editor tabs).
 */
export function SplitArea({ children }: { children: ReactNode }) {
  const { panes, mainAt, reorder } = useSplit();
  const order = [...panes.map((p) => p.id)];
  order.splice(mainAt, 0, "main");
  const n = order.length;
  const per = Math.min(n, VISIBLE);

  // Width of each pane in "slots" (1 = one of `per` equal parts). Custom sizes reset when panes change.
  const [weights, setWeights] = useState<Record<string, number>>({});
  const sig = order.join(",");
  const [sigSeen, setSigSeen] = useState(sig);
  if (sig !== sigSeen) { setSigSeen(sig); if (Object.keys(weights).length) setWeights({}); }
  const wOf = (id: string) => weights[id] ?? 1;

  const row = useRef<HTMLDivElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);

  function startResize(i: number, e: React.PointerEvent) {
    e.preventDefault();
    const sections = Array.from(row.current?.querySelectorAll<HTMLElement>(":scope > section") ?? []);
    const a = sections[i], b = sections[i + 1];
    const rowW = row.current?.clientWidth ?? 0;
    if (!a || !b || !rowW) return;
    const slot = rowW / per;
    const ida = order[i], idb = order[i + 1];
    const startX = e.clientX, wa = a.offsetWidth, wb = b.offsetWidth;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    // While dragging, widths are written straight to the DOM (once per frame); React state is set
    // only on release, so the panes' content never re-renders during the drag.
    let dx = 0, frame = 0;
    const basis = (w: number) => `calc(${w / slot} * 100% / ${per})`;
    const move = (ev: PointerEvent) => {
      // Within the visible set, resize the two neighbours; beyond it, only the left pane grows/shrinks.
      dx = n <= VISIBLE ? Math.max(MIN - wa, Math.min(wb - MIN, ev.clientX - startX)) : Math.max(MIN - wa, ev.clientX - startX);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        a.style.flexBasis = basis(wa + dx);
        if (n <= VISIBLE) b.style.flexBasis = basis(wb - dx);
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      setWeights((cur) => ({ ...cur, [ida]: (wa + dx) / slot, ...(n <= VISIBLE ? { [idb]: (wb - dx) / slot } : {}) }));
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** Dropping a pane on another swaps their places. */
  function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const next = [...order];
    const a = next.indexOf(dragId), b = next.indexOf(targetId);
    [next[a], next[b]] = [next[b], next[a]];
    reorder(next);
  }

  if (panes.length === 0) return <>{children}</>;

  const section = (id: string, content: ReactNode) => (
    <section
      key={id}
      // Only the header starts a drag, so text in the pane can still be selected.
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        e.currentTarget.draggable = !!t.closest("header") && !t.closest("button, a, input");
      }}
      onDragStart={(e) => {
        setDragId(id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        // Small chip as the drag image instead of a screenshot of the whole pane.
        const name = e.currentTarget.querySelector("header nav > span:last-child")?.textContent ?? "Pane";
        const chip = dragChip(name);
        e.dataTransfer.setDragImage(chip, 14, 14);
        setTimeout(() => chip.remove(), 0);
      }}
      onDragEnd={() => { setDragId(null); setDrop(null); }}
      onDragOver={(e) => {
        if (!dragId) return;
        e.preventDefault();
        if (drop !== id) setDrop(id);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop((d) => (d === id ? null : d)); }}
      onDrop={(e) => { e.preventDefault(); if (drop) onDrop(drop); setDragId(null); setDrop(null); }}
      className={cn("relative flex shrink-0 flex-col overflow-hidden transition-opacity [&>header]:cursor-grab", dragId === id && "opacity-50 grayscale")}
      style={{ flexBasis: `calc(${wOf(id)} * 100% / ${per})`, minWidth: MIN }}
    >
      {content}
      {/* Drop preview: the whole target pane is outlined; the two panes swap places. */}
      {drop === id && dragId !== id && (
        <span className="pointer-events-none absolute inset-1 z-20 rounded-md border-2 border-accent/60 bg-accent/10" />
      )}
    </section>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={row} className="scrollbar-thin flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
        {order.map((id, i) => {
          const pane = panes.find((p) => p.id === id);
          return (
            <Fragment key={id}>
              {i > 0 && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize panes"
                  onPointerDown={(e) => startResize(i - 1, e)}
                  onDoubleClick={() => setWeights({})}
                  className="group relative z-10 -mx-[3.5px] w-[7px] shrink-0 cursor-col-resize"
                >
                  <span className="absolute inset-y-0 left-[3px] w-px bg-border transition-colors delay-75 group-hover:bg-accent group-active:bg-accent" />
                  <span className="absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0 transition-opacity group-hover:bg-accent group-hover:opacity-100 group-active:opacity-100" />
                </div>
              )}
              {section(id, id === "main" ? children : pane ? <Pane pane={pane} /> : null)}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** Memoized: re-renders only when its own pane changes, not when siblings resize or move. */
const Pane = memo(function Pane({ pane }: { pane: SplitPane }) {
  const { close } = useSplitActions();
  const [tab, setTab] = useState<CollectionTab>("documents");
  const href = `/c/${pane.cid}/${enc(pane.db)}/${enc(pane.coll)}`;
  return (
    <CollectionView
      cid={pane.cid}
      db={pane.db}
      coll={pane.coll}
      tab={tab}
      onTab={setTab}
      compact
      headerExtra={
        <>
          <Link href={href} onClick={() => close(pane.id)} title="Open as main page" className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg"><Maximize2 className="h-3.5 w-3.5" /></Link>
          <button onClick={() => close(pane.id)} title="Close pane" className="rounded p-1 text-fg-muted hover:bg-danger-soft hover:text-danger"><X className="h-3.5 w-3.5" /></button>
        </>
      }
    />
  );
});

/** Offscreen tab-like chip (icon + name) used as the drag image while moving a pane. */
function dragChip(label: string) {
  const cs = getComputedStyle(document.documentElement);
  const v = (k: string, d: string) => cs.getPropertyValue(k).trim() || d;
  const el = document.createElement("div");
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/></svg><span></span>`;
  el.querySelector("span")!.textContent = label;
  (el.firstElementChild as SVGElement).style.color = v("--accent", "#115e59");
  Object.assign(el.style, {
    position: "fixed", top: "-200px", left: "-200px", display: "flex", alignItems: "center", gap: "6px",
    padding: "6px 12px", borderRadius: "7px", whiteSpace: "nowrap", font: "500 12.5px system-ui, sans-serif",
    background: v("--panel", "#fff"), color: v("--fg", "#0f172a"), border: `1px solid ${v("--border-strong", "#cbd5e1")}`,
    boxShadow: "0 8px 24px rgba(0,0,0,.16)",
  });
  document.body.appendChild(el);
  return el;
}
