"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Code2, Copy, LayoutList, Play, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "bson";
import { api, collPath } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { Empty, ErrorBox, Spinner } from "@/components/ui/misc";
import { Select } from "@/components/ui/input";
import { cn, num } from "@/lib/utils";
import { can, type Role } from "@/features/shell/use-me";
import { FoldProvider, JsonView, type FoldCommand } from "@/features/documents/json-view";
import { ExplainDialog } from "@/features/explain/explain-dialog";

const STAGES: Record<string, string> = {
  $match: "{\n  field: 'value'\n}",
  $project: "{\n  field: 1\n}",
  $group: "{\n  _id: '$field',\n  count: { $sum: 1 }\n}",
  $sort: "{\n  field: -1\n}",
  $limit: "10",
  $skip: "0",
  $unwind: "'$arrayField'",
  $lookup: "{\n  from: 'otherCollection',\n  localField: 'field',\n  foreignField: '_id',\n  as: 'joined'\n}",
  $addFields: "{\n  newField: '$field'\n}",
  $set: "{\n  newField: '$field'\n}",
  $unset: "'field'",
  $count: "'total'",
  $facet: "{\n  byField: [{ $sortByCount: '$field' }]\n}",
  $bucket: "{\n  groupBy: '$field',\n  boundaries: [0, 10, 100],\n  default: 'other'\n}",
  $sortByCount: "'$field'",
  $sample: "{\n  size: 10\n}",
  $replaceRoot: "{\n  newRoot: '$field'\n}",
  $geoNear: "{\n  near: { type: 'Point', coordinates: [0, 0] },\n  distanceField: 'dist'\n}",
  $out: "'outputCollection'",
  $merge: "{\n  into: 'outputCollection'\n}",
};

const STAGE_HELP: Record<string, string> = {
  $match: "Filter documents", $project: "Pick or reshape fields", $group: "Group and aggregate", $sort: "Sort documents",
  $limit: "Keep the first N", $skip: "Skip the first N", $unwind: "One document per array item", $lookup: "Join another collection",
  $addFields: "Add computed fields", $set: "Add computed fields", $unset: "Remove fields", $count: "Count documents",
  $facet: "Run several pipelines at once", $bucket: "Group into ranges", $sortByCount: "Group, count and sort", $sample: "Random sample",
  $replaceRoot: "Promote a sub-document", $geoNear: "Sort by distance", $out: "Write results to a collection", $merge: "Merge results into a collection",
};

/** Compact result card: top-level fields, nested values collapsed. */
const COLLAPSED_FOLD: FoldCommand = { mode: "collapse", n: 1 };
function DocCard({ doc }: { doc: Document }) {
  return (
    <div className="rounded-md border bg-panel py-1 pl-1 pr-2">
      <FoldProvider command={COLLAPSED_FOLD}><JsonView value={doc} bare /></FoldProvider>
    </div>
  );
}

interface Stage { id: number; op: string; body: string; enabled: boolean }
let nextId = 1;
const newStage = (op = "$match"): Stage => ({ id: nextId++, op, body: STAGES[op] ?? "{}", enabled: true });

function pipelineText(stages: Stage[], upto?: number) {
  return `[\n${stages.filter((s, i) => s.enabled && (upto === undefined || i <= upto)).map((s) => `  { ${s.op}: ${s.body.replace(/\n/g, "\n  ")} }`).join(",\n")}\n]`;
}

export function AggregationsPanel({ cid, db, coll, role }: { cid: string; db: string; coll: string; role: Role | null }) {
  const storeKey = `ma-pipe:${cid}:${db}:${coll}`;
  const [mode, setMode] = useState<"builder" | "text">("builder");
  const [stages, setStages] = useState<Stage[]>(() => [newStage("$match")]);
  const [text, setText] = useState("[\n  { $match: {} }\n]");
  const [result, setResult] = useState<{ docs: Document[]; ms: number; wrote?: boolean } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [explain, setExplain] = useState(false);
  const [saved, setSaved] = useState<{ name: string; text: string }[]>([]);
  const base = collPath(cid, db, coll);

  useEffect(() => {
    try { setSaved(JSON.parse(localStorage.getItem(storeKey) ?? "[]")); } catch {}
  }, [storeKey]);

  const fullText = mode === "builder" ? pipelineText(stages) : text;
  const hasWrite = /\$(out|merge)\b/.test(fullText);

  const run = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ docs: Document[]; ms: unknown; wrote?: boolean }>(`${base}/aggregate`, { body: { pipeline: fullText, limit: 100 } });
      setResult({ docs: r.docs, ms: num(r.ms), wrote: r.wrote });
      if (r.wrote) toast.success("Pipeline ran and wrote its output");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }, [base, fullText]);

  const [saveName, setSaveName] = useState<string | null>(null);
  function save() {
    const name = saveName?.trim();
    if (!name) return;
    const next = [{ name, text: fullText }, ...saved.filter((s) => s.name !== name)];
    setSaved(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch {}
    setSaveName(null);
    toast.success("Pipeline saved");
  }

  const move = (i: number, d: -1 | 1) => setStages((s) => { const n = [...s]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
        <div className="flex rounded-md bg-bg-muted p-0.5">
          {([["builder", "Stages", <LayoutList key="s" className="h-3.5 w-3.5" />], ["text", "Text", <Code2 key="t" className="h-3.5 w-3.5" />]] as const).map(([m, label, icon]) => (
            <button
              key={m}
              onClick={() => { if (m === "text") setText(pipelineText(stages)); setMode(m); }}
              className={cn("flex h-6 items-center gap-1.5 rounded px-2.5 text-[12px] transition-colors", mode === m ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}
            >
              {icon}{label}
            </button>
          ))}
        </div>
        {mode === "builder" && <span className="text-[12px] text-fg-muted"><b className="text-fg">{stages.length}</b> {stages.length === 1 ? "stage" : "stages"}{stages.some((x) => !x.enabled) && ` · ${stages.filter((x) => !x.enabled).length} disabled`}</span>}
        {saved.length > 0 && (
          <Select className="h-7 w-48 text-xs" value="" onChange={(e) => { const s = saved.find((x) => x.name === e.target.value); if (s) { setText(s.text); setMode("text"); } }}>
            <option value="">Open saved pipeline…</option>
            {saved.map((s) => <option key={s.name}>{s.name}</option>)}
          </Select>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <Button onClick={() => { void navigator.clipboard.writeText(`db.getCollection(${JSON.stringify(coll)}).aggregate(${fullText});`); toast.success("Copied as mongosh code"); }}><Copy className="h-3.5 w-3.5" />Export to code</Button>
          {saveName === null ? (
            <Button onClick={() => setSaveName("")}><Save className="h-3.5 w-3.5" />Save</Button>
          ) : (
            <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <input autoFocus value={saveName} onChange={(e) => setSaveName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSaveName(null)} placeholder="Pipeline name" className="h-7 w-40 rounded-md border border-border-strong bg-panel px-2 text-xs outline-none focus:border-accent" />
              <Button type="submit" variant="primary" disabled={!saveName.trim()}>Save</Button>
            </form>
          )}
          <Button onClick={() => setExplain(true)}>Explain</Button>
          <Button variant="primary" loading={busy} onClick={run} disabled={hasWrite && !can(role, "editor")} title={hasWrite && !can(role, "editor") ? "$out/$merge need the editor role" : undefined}>
            <Play className="h-3.5 w-3.5" />Run
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="scrollbar-thin min-w-0 flex-1 overflow-auto bg-bg-subtle p-3">
          {mode === "text" ? (
            <div className="ma-editor overflow-hidden rounded-md border border-border-strong bg-panel focus-within:border-accent"><CodeEditor value={text} onChange={setText} onRun={run} minHeight="300px" /></div>
          ) : (
            <div className="space-y-2.5">
              {stages.map((s, i) => (
                <StageCard key={s.id} cid={cid} db={db} coll={coll} stages={stages} index={i} stage={s}
                  onChange={(patch) => setStages((all) => all.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))}
                  onRemove={() => setStages((all) => all.filter((x) => x.id !== s.id))}
                  onMove={(d) => move(i, d)} />
              ))}
              <button
                onClick={() => setStages((s) => [...s, newStage("$project")])}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border-strong text-[12.5px] text-fg-muted transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent"
              >
                <Plus className="h-3.5 w-3.5" />Add stage
              </button>
            </div>
          )}
        </div>
        <div className="flex w-[40%] min-w-80 flex-col border-l bg-panel">
          <div className="flex h-9 shrink-0 items-center gap-2 border-b bg-bg-subtle px-3 text-[12px]">
            <span className="font-semibold">Output</span>
            {result && <span className="text-fg-muted"><b className="text-fg">{result.docs.length}</b> {result.docs.length === 1 ? "document" : "documents"}{result.docs.length === 100 ? " (first 100)" : ""} · {result.ms} ms</span>}
          </div>
          <div className="scrollbar-thin flex-1 space-y-1.5 overflow-auto bg-bg-subtle p-3">
            <ErrorBox error={err} />
            {busy && <Spinner />}
            {!result && !busy && !err && <Empty title="Run the pipeline to see results">Each stage also shows a live preview of its output.</Empty>}
            {result && result.docs.length === 0 && <Empty title="The pipeline returned no documents" />}
            {result?.docs.map((d, i) => <DocCard key={i} doc={d} />)}
          </div>
        </div>
      </div>
      {explain && <ExplainDialog scope={{ cid, db, coll }} kind="aggregate" pipeline={fullText} onClose={() => setExplain(false)} />}
    </div>
  );
}

/** One stage with its own debounced live preview of the output up to this stage (like Compass). */
function StageCard({ cid, db, coll, stages, index, stage, onChange, onRemove, onMove }: { cid: string; db: string; coll: string; stages: Stage[]; index: number; stage: Stage; onChange: (p: Partial<Stage>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void }) {
  const [preview, setPreview] = useState<{ docs: Document[]; ms: number } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const upto = useMemo(() => pipelineText(stages, index), [stages, index]);
  const isWrite = stage.op === "$out" || stage.op === "$merge";

  useEffect(() => {
    if (!stage.enabled || isWrite) { setPreview(null); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ docs: Document[]; ms: unknown }>(`${collPath(cid, db, coll)}/aggregate`, { body: { pipeline: upto, uptoStage: stages.filter((s) => s.enabled).indexOf(stage), previewLimit: 10 } });
        setPreview({ docs: r.docs, ms: num(r.ms) });
        setErr(null);
      } catch (e) {
        setErr(e);
        setPreview(null);
      } finally {
        setLoading(false);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [upto, cid, db, coll, stage, stages, isWrite]);

  return (
    <div className={cn("group overflow-hidden rounded-md border bg-panel", !stage.enabled && "opacity-55")}>
      <div className="flex h-9 items-center gap-2 border-b px-2.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10.5px] font-semibold text-accent">{index + 1}</span>
        <select
          value={stage.op}
          onChange={(e) => onChange({ op: e.target.value, body: STAGES[e.target.value] ?? "{}" })}
          className="h-6 cursor-pointer rounded bg-bg-muted px-1.5 font-mono text-[12px] font-semibold text-fg outline-none hover:bg-border focus:ring-2 focus:ring-accent/20"
        >
          {Object.keys(STAGES).map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="hidden truncate text-[11px] text-fg-subtle md:inline">{STAGE_HELP[stage.op] ?? ""}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            <Button size="icon-xs" variant="ghost" title="Move up" onClick={() => onMove(-1)} disabled={index === 0}><ArrowUp className="h-3 w-3" /></Button>
            <Button size="icon-xs" variant="ghost" title="Move down" onClick={() => onMove(1)} disabled={index === stages.length - 1}><ArrowDown className="h-3 w-3" /></Button>
            <Button size="icon-xs" variant="ghost" title="Delete stage" onClick={onRemove}><Trash2 className="h-3 w-3" /></Button>
          </div>
          <label className="ml-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-fg-muted" title={stage.enabled ? "Disable this stage" : "Enable this stage"}>
            <span className={cn("relative h-4 w-7 rounded-full transition-colors", stage.enabled ? "bg-accent" : "bg-border-strong")}>
              <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all", stage.enabled ? "left-3.5" : "left-0.5")} />
              <input type="checkbox" className="sr-only" checked={stage.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
            </span>
          </label>
        </div>
      </div>
      <div className="grid grid-cols-2">
        <div className="ma-editor border-r"><CodeEditor value={stage.body} onChange={(v) => onChange({ body: v })} minHeight="120px" maxHeight="280px" /></div>
        <div className="flex max-h-[280px] min-h-[120px] flex-col bg-bg-subtle">
          <div className="flex h-7 shrink-0 items-center gap-1.5 border-b px-2.5 text-[11px] text-fg-muted">
            <span className="font-medium text-fg">Output</span>
            {preview && !isWrite && <span>· {preview.docs.length} {preview.docs.length === 1 ? "doc" : "docs"} (sample) · {preview.ms} ms</span>}
            {loading && <Spinner className="ml-auto h-3 w-3" />}
          </div>
          <div className="scrollbar-thin flex-1 space-y-1.5 overflow-auto p-2">
            {isWrite ? (
              <p className="text-[11px] text-fg-muted">{stage.op} writes data, so it has no preview. It runs only when you press Run.</p>
            ) : !stage.enabled ? (
              <p className="text-[11px] text-fg-muted">Stage is disabled — it is skipped when the pipeline runs.</p>
            ) : err ? (
              <ErrorBox error={err} />
            ) : preview && preview.docs.length === 0 ? (
              <p className="pt-6 text-center text-[11.5px] text-fg-muted">No documents after this stage.<br /><span className="text-fg-subtle">Check the filter above.</span></p>
            ) : (
              preview?.docs.map((d, i) => <DocCard key={i} doc={d} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
