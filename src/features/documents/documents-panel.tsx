"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useQueryClient } from "@tanstack/react-query";
import { Braces, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, List, Plus, RefreshCw, Table2, Trash2, Upload, Wand2 } from "lucide-react";
import type { Document } from "bson";
import { Button } from "@/components/ui/button";
import { Empty, ErrorBox, SegTabs, Spinner } from "@/components/ui/misc";
import { cn, formatNumber, num } from "@/lib/utils";
import { can, type Role } from "@/features/shell/use-me";
import { ExplainDialog } from "@/features/explain/explain-dialog";
import { ExportDialog, ImportDialog } from "@/features/transfer/transfer-dialogs";
import { QueryBar } from "./query-bar";
import { FoldProvider, type FoldCommand } from "./json-view";
import { DocumentCard } from "./document-card";
import { DocumentTable } from "./document-table";
import { BulkDialog, InsertDialog } from "./write-dialogs";
import { EMPTY_QUERY, pushHistory, useDocuments, type QueryState } from "./use-documents";

type View = "list" | "json" | "table";

export function DocumentsPanel({ cid, db, coll, role, readonly }: { cid: string; db: string; coll: string; role: Role | null; readonly: boolean }) {
  // Stable references so memoized document cards don't re-render on every panel update.
  const scope = useMemo(() => ({ cid, db, coll }), [cid, db, coll]);
  const [q, setQ] = useState<QueryState>(EMPTY_QUERY);
  const [page, setPage] = useState(0);
  const [view, setViewState] = useState<View>("list");
  const [fold, setFold] = useState<FoldCommand>({ mode: "expand", n: 0 });
  // Remember the chosen view (list / json / table) in this browser.
  useEffect(() => {
    try { const v = localStorage.getItem("ma-doc-view"); if (v === "list" || v === "json" || v === "table") setViewState(v); } catch {}
  }, []);
  const setView = useCallback((v: View) => {
    setViewState(v);
    try { localStorage.setItem("ma-doc-view", v); } catch {}
  }, []);
  const [insert, setInsert] = useState<string | null>(null);
  const [bulk, setBulk] = useState<"update" | "delete" | null>(null);
  const [explain, setExplain] = useState<QueryState | null>(null);
  const [exp, setExp] = useState(false);
  const [imp, setImp] = useState(false);
  const qc = useQueryClient();
  const [exact, setExact] = useState(false);
  useEffect(() => setExact(false), [q.filter]);
  const { docs, count, skip } = useDocuments(cid, db, coll, q, page, exact);
  const canEdit = can(role, "editor") && !readonly;

  const run = useCallback((next: QueryState) => {
    // A new query gets a new cache key and fetches by itself; only re-running the same query
    // needs an explicit refetch (invalidating always also re-fetched the old query for nothing).
    const same = JSON.stringify(next) === JSON.stringify(q) && page === 0;
    setQ(next);
    setPage(0);
    pushHistory(cid, db, coll, next);
    if (same) void qc.invalidateQueries({ queryKey: ["docs", cid, db, coll, next, 0] });
  }, [cid, db, coll, qc, q, page]);
  const onClone = useCallback((t: string) => setInsert(t), []);

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["docs", cid, db, coll] });
    void qc.invalidateQueries({ queryKey: ["count", cid, db, coll] });
    void qc.invalidateQueries({ queryKey: ["collstats", cid, db, coll] });
  }, [cid, db, coll, qc]);

  const list = docs.data?.docs ?? [];
  const partial = useMemo(() => new Set(docs.data?.partial ?? []), [docs.data]);
  const total = count.data?.count ?? null;
  const from = list.length ? skip + 1 : 0;
  const to = skip + list.length;
  const capped = !!count.data?.capped;
  const hasNext = total === null || capped ? list.length === q.limit : to < total;

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <QueryBar value={q} onRun={run} onExplain={setExplain} scope={scope} />

      <div className="ma-scroll-x flex h-10 shrink-0 items-center gap-1.5 overflow-x-auto overflow-y-hidden border-b bg-bg px-3 [&>*]:shrink-0">
        {canEdit && (
          <>
            <Button variant="primary" title="Add data" onClick={() => setInsert("{\n  \n}")}><Plus className="h-3.5 w-3.5" /><span className="hidden @[760px]:inline">Add data</span></Button>
            <Button title="Import" onClick={() => setImp(true)}><Upload className="h-3.5 w-3.5" /><span className="hidden @[760px]:inline">Import</span></Button>
          </>
        )}
        <Button title="Export" onClick={() => setExp(true)}><Download className="h-3.5 w-3.5" /><span className="hidden @[760px]:inline">Export</span></Button>
        {canEdit && (
          <>
            <Button title="Update many" onClick={() => setBulk("update")}><Wand2 className="h-3.5 w-3.5" /><span className="hidden @[760px]:inline">Update</span></Button>
            <Button variant="danger-outline" title="Delete many" onClick={() => setBulk("delete")}><Trash2 className="h-3.5 w-3.5" /><span className="hidden @[760px]:inline">Delete</span></Button>
          </>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-fg-muted">
          {docs.data && <span className="hidden whitespace-nowrap text-[11px] tabular-nums text-fg-subtle @[600px]:inline">{num(docs.data.ms)} ms</span>}
          <Button size="icon" variant="ghost" title="Refresh" onClick={refresh}><RefreshCw className={cn("h-3.5 w-3.5", docs.isFetching && "animate-spin")} /></Button>
          <div className="flex h-7 items-center rounded-md border border-border-strong">
            <span className="whitespace-nowrap px-2.5 text-[12px] tabular-nums text-fg">
              {formatNumber(from)}–{formatNumber(to)} <span className="text-fg-subtle">of</span>{" "}
              {count.isLoading ? "…" : total === null ? (count.data?.timedOut ? "many" : "?") : capped ? (
                <button onClick={() => setExact(true)} title="More than 10,000 match. Click to count them all (can be slow on big collections)." className="underline decoration-dotted underline-offset-2 hover:text-accent">{formatNumber(total)}+</button>
              ) : `${count.data?.estimated ? "~" : ""}${formatNumber(total)}`}
              {exact && count.isFetching && " …"}
            </span>
            <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} title="Previous page" className="flex h-full w-7 items-center justify-center border-l text-fg-muted hover:bg-bg-muted disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            <button disabled={!hasNext} onClick={() => setPage((p) => p + 1)} title="Next page" className="flex h-full w-7 items-center justify-center border-l text-fg-muted hover:bg-bg-muted disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </div>
          {view === "json" && (
            <div className="flex h-7 items-center rounded-md border border-border-strong">
              <button title="Expand all documents" onClick={() => setFold({ mode: "expand", n: Date.now() })} className="flex h-full w-7 items-center justify-center text-fg-muted hover:bg-bg-muted hover:text-fg"><ChevronsUpDown className="h-3.5 w-3.5" /></button>
              <button title="Collapse all documents" onClick={() => setFold({ mode: "collapse", n: Date.now() })} className="flex h-full w-7 items-center justify-center border-l text-fg-muted hover:bg-bg-muted hover:text-fg"><ChevronsDownUp className="h-3.5 w-3.5" /></button>
            </div>
          )}
          <SegTabs<View>
            value={view}
            onChange={setView}
            items={[
              { value: "list", label: <List className="h-3.5 w-3.5" /> },
              { value: "json", label: <Braces className="h-3.5 w-3.5" /> },
              { value: "table", label: <Table2 className="h-3.5 w-3.5" /> },
            ]}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 bg-bg-subtle">
        {docs.error ? (
          <div className="p-4"><ErrorBox error={docs.error} /></div>
        ) : docs.isLoading ? (
          <div className="flex justify-center p-10"><Spinner /></div>
        ) : list.length === 0 ? (
          <Empty title={q.filter ? "No documents match this filter" : "This collection has no documents"}>
            {canEdit && !q.filter && <Button className="mt-2" variant="primary" onClick={() => setInsert("{\n  \n}")}><Plus className="h-3.5 w-3.5" />Insert document</Button>}
          </Empty>
        ) : view === "table" ? (
          <DocumentTable docs={list} onOpen={() => setView("list")} storageKey={`ma-colw:${cid}:${db}:${coll}`} />
        ) : (
          <FoldProvider command={fold}>
            <VirtualList docs={list} render={(d, i) => <DocumentCard doc={d} partial={partial.has(i)} scope={scope} canEdit={canEdit} mode={view} onChanged={refresh} onClone={onClone} />} />
          </FoldProvider>
        )}
      </div>

      {insert !== null && <InsertDialog scope={scope} initial={insert} onClose={() => setInsert(null)} onDone={refresh} />}
      {bulk && <BulkDialog scope={scope} op={bulk} filter={q.filter} onClose={() => setBulk(null)} onDone={refresh} />}
      {explain && <ExplainDialog scope={scope} kind="find" query={explain} onClose={() => setExplain(null)} />}
      {exp && <ExportDialog scope={scope} query={q} total={total} onClose={() => setExp(false)} />}
      {imp && <ImportDialog scope={scope} onClose={() => setImp(false)} onDone={refresh} />}
    </div>
  );
}

/** Variable-height virtualized list: only on-screen documents are rendered. */
function VirtualList({ docs, render }: { docs: Document[]; render: (d: Document, i: number) => React.ReactNode }) {
  const parent = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: docs.length, getScrollElement: () => parent.current, estimateSize: () => 150, overscan: 4, gap: 6 });
  return (
    <div ref={parent} className="scrollbar-thin h-full overflow-auto px-3 py-2.5">
      <div style={{ height: v.getTotalSize(), position: "relative" }}>
        {v.getVirtualItems().map((it) => (
          <div key={it.key} data-index={it.index} ref={v.measureElement} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${it.start}px)` }}>
            {render(docs[it.index], it.index)}
          </div>
        ))}
      </div>
    </div>
  );
}
