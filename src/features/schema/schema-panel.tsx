"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Play } from "lucide-react";
import { api, collPath } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { Empty, ErrorBox, Spinner } from "@/components/ui/misc";
import { cn, formatNumber, num } from "@/lib/utils";
import { preview } from "@/features/documents/bson-format";

interface SType { name: string; bsonType?: string; probability: unknown; count: unknown; values?: unknown[]; fields?: SField[]; types?: SType[]; lengths?: unknown[] }
interface SField { name: string; path: string[]; probability: unknown; count: unknown; types: SType[]; type: string | string[] }

const TYPE_COLOR: Record<string, string> = {
  String: "bg-emerald-500", Number: "bg-blue-500", Int32: "bg-blue-500", Double: "bg-sky-500", Long: "bg-indigo-500", Decimal128: "bg-indigo-400",
  Date: "bg-amber-500", ObjectId: "bg-purple-500", Boolean: "bg-fuchsia-500", Document: "bg-teal-500", Array: "bg-cyan-600",
  Null: "bg-gray-400", Undefined: "bg-gray-300", Binary: "bg-violet-400", UUID: "bg-violet-500",
};

/** Compass-style schema analysis on a $sample, using mongodb-schema on the server. */
export function SchemaPanel({ cid, db, coll }: { cid: string; db: string; coll: string }) {
  const [filter, setFilter] = useState("");
  const [size, setSize] = useState(1000);
  const [run, setRun] = useState<{ filter: string; size: number } | null>(null);
  const q = useQuery({
    queryKey: ["schema", cid, db, coll, run],
    queryFn: () => api<{ schema: { count: unknown; fields: SField[] }; sampled: unknown; ms: unknown }>(`${collPath(cid, db, coll)}/schema`, { query: { filter: run!.filter, size: run!.size } }),
    enabled: !!run,
    staleTime: Infinity,
  });
  const go = () => setRun({ filter, size });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 border-b bg-bg px-3 py-2">
        <div className="flex h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-md border border-border-strong bg-panel focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
          <span className="flex select-none items-center border-r bg-bg-subtle px-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Filter</span>
          <CodeEditor className="ma-oneline min-w-0 flex-1" value={filter} onChange={setFilter} onRun={go} oneLine placeholder="{ }  ·  empty = whole collection  ·  Enter to analyze" />
        </div>
        <div className="flex h-8 items-center rounded-md border border-border-strong bg-panel p-0.5" title="How many random documents to sample">
          <span className="px-2 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Sample</span>
          {[100, 1000, 5000, 10000].map((n) => (
            <button
              key={n}
              onClick={() => setSize(n)}
              className={cn("h-6 rounded px-2 text-[12px] tabular-nums transition-colors", size === n ? "bg-accent-soft font-medium text-accent" : "text-fg-muted hover:text-fg")}
            >
              {n >= 1000 ? `${n / 1000}k` : n}
            </button>
          ))}
        </div>
        <Button size="md" variant="primary" onClick={go} loading={q.isFetching}><Play className="h-3.5 w-3.5" />Analyze</Button>
      </div>
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        <ErrorBox error={q.error} />
        {!run && <Empty title="Analyze the schema">See every field, its types and how often it appears — from a random sample, so it is fast on any size.</Empty>}
        {q.isFetching && <div className="flex justify-center p-10"><Spinner /></div>}
        {q.data && !q.isFetching && (
          <>
            <p className="mb-3 text-xs text-fg-muted">
              Analyzed <b className="text-fg">{formatNumber(num(q.data.schema.count))}</b> documents · {q.data.schema.fields.length} top-level fields · {num(q.data.ms)} ms
            </p>
            <div className="space-y-2">{q.data.schema.fields.map((f) => <FieldRow key={f.name} f={f} total={num(q.data!.schema.count)} />)}</div>
          </>
        )}
      </div>
    </div>
  );
}

function FieldRow({ f, total, depth = 0 }: { f: SField; total: number; depth?: number }) {
  const [open, setOpen] = useState(false);
  const types = [...f.types].sort((a, b) => num(b.probability) - num(a.probability));
  const nested = types.flatMap((t) => (t.name === "Document" ? t.fields ?? [] : t.name === "Array" ? (t.types ?? []).flatMap((x) => (x.name === "Document" ? x.fields ?? [] : [])) : []));
  const [selected, setSelected] = useState(types[0]?.name);
  const sel = types.find((t) => t.name === selected) ?? types[0];
  const presence = num(f.probability);
  return (
    <div className={cn("rounded-lg border bg-panel", depth > 0 && "ml-6")}>
      <div className="grid grid-cols-[minmax(180px,260px)_1fr] gap-4 p-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            {nested.length > 0 ? (
              <button onClick={() => setOpen((o) => !o)} className="text-fg-subtle">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button>
            ) : <span className="w-3.5" />}
            <span className="truncate font-mono text-[13px] font-semibold" title={f.path.join(".")}>{f.name}</span>
          </div>
          <p className="mt-1 pl-[18px] text-[11px] text-fg-muted">
            In <b className={cn(presence < 1 ? "text-warn" : "text-fg")}>{(presence * 100).toFixed(presence < 1 && presence > 0.99 ? 1 : 0)}%</b> of documents
          </p>
        </div>
        <div className="min-w-0">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-bg-muted">
            {types.map((t) => (
              <button key={t.name} onClick={() => setSelected(t.name)} title={`${t.name}: ${(num(t.probability) * 100).toFixed(1)}%`} style={{ width: `${num(t.probability) * 100}%` }} className={cn(TYPE_COLOR[t.name] ?? "bg-gray-500", selected === t.name ? "" : "opacity-60")} />
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px]">
            {types.map((t) => (
              <button key={t.name} onClick={() => setSelected(t.name)} className={cn("flex items-center gap-1", selected === t.name ? "font-semibold text-fg" : "text-fg-muted")}>
                <span className={cn("h-2 w-2 rounded-full", TYPE_COLOR[t.name] ?? "bg-gray-500")} />{t.name} {(num(t.probability) * 100).toFixed(0)}%
              </button>
            ))}
          </div>
          {sel && <TypeDetail t={sel} total={total} />}
        </div>
      </div>
      {open && <div className="space-y-2 border-t p-2">{dedupe(nested).map((n) => <FieldRow key={n.name} f={n} total={total} depth={depth + 1} />)}</div>}
    </div>
  );
}

function dedupe(fields: SField[]) {
  const m = new Map<string, SField>();
  for (const f of fields) if (!m.has(f.name)) m.set(f.name, f);
  return [...m.values()];
}

function TypeDetail({ t }: { t: SType; total: number }) {
  const values = (t.values ?? []).slice(0, 50);
  if (t.name === "Array") return <p className="mt-2 text-[11px] text-fg-muted">Array lengths: min {Math.min(...(t.lengths ?? [0]).map(num))}, max {Math.max(...(t.lengths ?? [0]).map(num))}</p>;
  if (t.name === "Document" || values.length === 0) return null;
  if (["Number", "Int32", "Double", "Long", "Decimal128"].includes(t.name)) {
    const nums = values.map(num).filter((n) => Number.isFinite(n));
    if (!nums.length) return null;
    const min = Math.min(...nums), max = Math.max(...nums);
    const buckets = new Array(12).fill(0);
    for (const n of nums) buckets[Math.min(11, Math.floor(((n - min) / (max - min || 1)) * 12))]++;
    const peak = Math.max(...buckets);
    return (
      <div className="mt-2">
        <div className="flex h-12 items-end gap-0.5">{buckets.map((b, i) => <div key={i} className="flex-1 rounded-t bg-accent/70" style={{ height: `${(b / peak) * 100}%` }} title={`${b}`} />)}</div>
        <p className="mt-1 flex justify-between text-[10px] text-fg-subtle"><span>min {formatNumber(min)}</span><span>max {formatNumber(max)}</span></p>
      </div>
    );
  }
  // Strings, dates, ids...: most common sample values.
  const counts = new Map<string, number>();
  for (const v of values) { const k = preview(v); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {top.map(([v, c]) => <span key={v} className="max-w-[240px] truncate rounded bg-bg-muted px-1.5 py-0.5 font-mono text-[10.5px]" title={`${v} (${c})`}>{v}{c > 1 && <span className="text-fg-subtle"> ×{c}</span>}</span>)}
    </div>
  );
}
