"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, History, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { loadHistory, saveFavorite, type HistoryItem, type QueryState } from "./use-documents";

/** Compass-style query bar: filter + expandable project/sort/collation/skip/limit. Enter runs. */
export function QueryBar({
  value,
  onRun,
  onExplain,
  scope,
}: {
  value: QueryState;
  onRun: (q: QueryState) => void;
  onExplain?: (q: QueryState) => void;
  scope: { cid: string; db: string; coll: string };

}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(!!(value.project || value.sort || value.collation || value.skip));
  const [hist, setHist] = useState(false);
  useEffect(() => { setDraft(value); }, [value]);

  const set = <K extends keyof QueryState>(k: K, v: QueryState[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const run = useCallback(() => onRun(draft), [draft, onRun]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);

  return (
    <div className="border-b bg-bg px-3 py-2">
      {/* Narrow panes: filter gets its own row and the buttons drop below it. */}
      <div className="flex flex-wrap items-center gap-1.5 @[720px]:flex-nowrap">
        <button onClick={() => setHist(true)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-bg-muted hover:text-fg" title="Query history & favourites">
          <History className="h-4 w-4" />
        </button>
        <div className="flex h-8 min-w-0 flex-1 basis-[calc(100%-2.5rem)] items-stretch overflow-hidden rounded-md border border-border-strong bg-panel transition-shadow focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15 @[720px]:basis-0">
          <span className="flex select-none items-center border-r bg-bg-subtle px-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Filter</span>
          <CodeEditor
            className="ma-oneline min-w-0 flex-1"
            value={draft.filter}
            onChange={(v) => set("filter", v)}
            onRun={run}
            oneLine
            placeholder="{ field: 'value' }  ·  Enter to run"
          />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-[38px] @[720px]:pl-0">
        <Button size="md" variant="ghost" onClick={() => setOpen((o) => !o)}>
          Options {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </Button>
        {onExplain && <Button size="md" onClick={() => onExplain(draft)}>Explain</Button>}
        <Button size="md" onClick={() => onRun({ ...value, filter: "", project: "", sort: "", collation: "", skip: 0 })}>Reset</Button>
        <Button size="md" variant="primary" className={cn("px-4", dirty && "ring-2 ring-accent/30")} onClick={run}>Find</Button>
        </div>
      </div>
      {open && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 pl-[38px] @[900px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_100px_100px]">
          <Opt label="Project"><CodeEditor value={draft.project} onChange={(v) => set("project", v)} onRun={run} oneLine placeholder="{ field: 1 }" /></Opt>
          <Opt label="Sort"><CodeEditor value={draft.sort} onChange={(v) => set("sort", v)} onRun={run} oneLine placeholder="{ field: -1 }" /></Opt>
          <Opt label="Collation"><CodeEditor value={draft.collation} onChange={(v) => set("collation", v)} onRun={run} oneLine placeholder="{ locale: 'en' }" /></Opt>
          <Opt label="Skip"><input className="h-full w-full bg-transparent px-2 font-mono text-[12px] outline-none" inputMode="numeric" value={draft.skip || ""} placeholder="0" onChange={(e) => set("skip", Number(e.target.value.replace(/\D/g, "")) || 0)} onKeyDown={(e) => e.key === "Enter" && run()} /></Opt>
          <Opt label="Limit"><input className="h-full w-full bg-transparent px-2 font-mono text-[12px] outline-none" inputMode="numeric" value={draft.limit} onChange={(e) => set("limit", Math.min(Number(e.target.value.replace(/\D/g, "")) || 20, 1000))} onKeyDown={(e) => e.key === "Enter" && run()} /></Opt>
        </div>
      )}
      <HistoryDialog open={hist} onClose={() => setHist(false)} scope={scope} current={draft} onPick={(h) => { setHist(false); onRun({ ...value, ...h, skip: 0 }); }} />
    </div>
  );
}

function Opt({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-8 min-w-0 items-stretch overflow-hidden rounded-md border border-border-strong bg-panel transition-shadow focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
      <span className="flex select-none items-center border-r bg-bg-subtle px-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">{label}</span>
      <div className="ma-oneline min-w-0 flex-1">{children}</div>
    </div>
  );
}

function HistoryDialog({ open, onClose, scope, current, onPick }: { open: boolean; onClose: () => void; scope: { cid: string; db: string; coll: string }; current: QueryState; onPick: (h: Partial<QueryState>) => void }) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [name, setName] = useState("");
  useEffect(() => { if (open) setItems(loadHistory(scope.cid, scope.db, scope.coll)); }, [open, scope]);
  const favs = items.filter((i) => i.fav);
  const recent = items.filter((i) => !i.fav);
  const Row = ({ h }: { h: HistoryItem }) => (
    <button onClick={() => onPick(h)} className="block w-full rounded border px-3 py-2 text-left font-mono text-[11px] hover:border-accent">
      {h.fav && <p className="mb-1 font-sans text-xs font-semibold">{h.fav}</p>}
      {h.filter && <p><span className="text-fg-subtle">filter </span>{h.filter}</p>}
      {h.sort && <p><span className="text-fg-subtle">sort </span>{h.sort}</p>}
      {h.project && <p><span className="text-fg-subtle">project </span>{h.project}</p>}
      <p className="mt-1 font-sans text-[10px] text-fg-subtle">{new Date(h.at).toLocaleString()}</p>
    </button>
  );
  return (
    <Dialog open={open} onClose={onClose} title="Queries" width="max-w-xl">
      <div className="mb-4 flex gap-2">
        <Input placeholder="Save current query as…" value={name} onChange={(e) => setName(e.target.value)} />
        <Button disabled={!name} onClick={() => { saveFavorite(scope.cid, scope.db, scope.coll, current, name); setName(""); setItems(loadHistory(scope.cid, scope.db, scope.coll)); }}>
          <Star className="h-3.5 w-3.5" />Save
        </Button>
      </div>
      {favs.length > 0 && <h3 className="mb-2 text-xs font-semibold">Favourites</h3>}
      <div className="mb-4 space-y-1.5">{favs.map((h, i) => <Row key={`f${i}`} h={h} />)}</div>
      <h3 className="mb-2 text-xs font-semibold">Recent</h3>
      <div className="space-y-1.5">{recent.length ? recent.map((h, i) => <Row key={i} h={h} />) : <p className="text-xs text-fg-muted">No queries yet.</p>}</div>
    </Dialog>
  );
}
