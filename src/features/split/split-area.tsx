"use client";
import { Fragment, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Maximize2, X } from "lucide-react";
import { enc } from "@/lib/api";
import { CollectionView, type CollectionTab } from "@/features/collection/collection-view";
import { useSplit, type SplitPane } from "./split-store";

/**
 * Main page plus any collections opened side by side.
 * Panes share the width equally; below ~380px each, the row scrolls sideways instead of squashing.
 */
export function SplitArea({ children }: { children: ReactNode }) {
  const { panes, closeAll } = useSplit();
  const n = panes.length + 1;
  // Width share of each pane (flex-grow). Reset to equal when panes are added or removed.
  const [weights, setWeights] = useState<number[]>([]);
  const w = weights.length === n ? weights : Array(n).fill(1);
  const row = useRef<HTMLDivElement>(null);

  function startDrag(i: number, e: React.PointerEvent) {
    e.preventDefault();
    const sections = Array.from(row.current?.children ?? []).filter((el) => el.tagName === "SECTION") as HTMLElement[];
    const a = sections[i], b = sections[i + 1];
    if (!a || !b) return;
    const startX = e.clientX, wa = a.offsetWidth, wb = b.offsetWidth, sum = w[i] + w[i + 1];
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const move = (ev: PointerEvent) => {
      const dx = Math.max(MIN - wa, Math.min(wb - MIN, ev.clientX - startX));
      const na = ((wa + dx) / (wa + wb)) * sum;
      setWeights(() => { const next = [...w]; next[i] = na; next[i + 1] = sum - na; return next; });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  if (panes.length === 0) return <>{children}</>;
  const style = (i: number) => ({ flex: `${w[i]} 1 0px`, minWidth: MIN });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b bg-bg-subtle px-3 text-[11px] text-fg-muted">
        <span>Side by side · {n} panes</span>
        <span className="text-fg-subtle">· drag the dividers to resize, double-click to even out</span>
        <button onClick={closeAll} className="ml-auto rounded px-1.5 py-0.5 hover:bg-bg-muted hover:text-fg">Close all</button>
      </div>
      <div ref={row} className="scrollbar-thin flex min-h-0 flex-1 overflow-x-auto">
        <section className="flex flex-col overflow-hidden" style={style(0)}>{children}</section>
        {panes.map((p, i) => (
          <Fragment key={p.id}>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize panes"
              onPointerDown={(e) => startDrag(i, e)}
              onDoubleClick={() => setWeights(Array(n).fill(1))}
              className="group relative z-10 -mx-[3px] w-[7px] shrink-0 cursor-col-resize"
            >
              {/* thin line: border colour at rest, accent while hovering / dragging */}
              <span className="absolute inset-y-0 left-[3px] w-px bg-border transition-colors delay-75 group-hover:bg-accent group-active:bg-accent" />
              {/* small grip in the middle */}
              <span className="absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border-strong opacity-0 transition-opacity group-hover:bg-accent group-hover:opacity-100 group-active:opacity-100" />
            </div>
            <section className="flex flex-col overflow-hidden" style={style(i + 1)}><Pane pane={p} /></section>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

const MIN = 320;

function Pane({ pane }: { pane: SplitPane }) {
  const { close } = useSplit();
  const [tab, setTab] = useState<CollectionTab>("documents");
  const href = `/c/${pane.cid}/${enc(pane.db)}/${enc(pane.coll)}`;
  return (
    <>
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
    </>
  );
}
