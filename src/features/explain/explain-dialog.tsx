"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Document } from "bson";
import { api, collPath } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Badge, ErrorBox, SegTabs, Spinner } from "@/components/ui/misc";
import { formatNumber, num } from "@/lib/utils";
import { toShell } from "@/features/documents/bson-format";

type Scope = { cid: string; db: string; coll: string };

interface Stage { stage: string; inputStage?: Stage; inputStages?: Stage[]; indexName?: string; keyPattern?: Document; nReturned?: unknown; executionTimeMillisEstimate?: unknown; docsExamined?: unknown; keysExamined?: unknown; filter?: Document }

/** Visual + raw explain for find or aggregate (Compass "Explain plan"). */
export function ExplainDialog({ scope, kind, query, pipeline, onClose }: { scope: Scope; kind: "find" | "aggregate"; query?: { filter: string; project: string; sort: string; collation: string; skip: number; limit: number }; pipeline?: string; onClose: () => void }) {
  const [view, setView] = useState<"visual" | "raw">("visual");
  const r = useQuery({
    queryKey: ["explain", scope, kind, query, pipeline],
    queryFn: () =>
      api<{ explain: Document }>(`${collPath(scope.cid, scope.db, scope.coll)}/explain`, {
        body: kind === "find" ? { kind, filter: query?.filter, project: query?.project, sort: query?.sort, collation: query?.collation, skip: query?.skip, limit: query?.limit } : { kind, pipeline },
      }),
  });
  const ex = r.data?.explain;
  const stats = (ex?.executionStats ?? ex?.stages?.[0]?.$cursor?.executionStats) as Document | undefined;
  const winning = (ex?.queryPlanner?.winningPlan ?? ex?.stages?.[0]?.$cursor?.queryPlanner?.winningPlan) as Document | undefined;
  const execRoot = (stats?.executionStages ?? winning?.queryPlan ?? winning) as Stage | undefined;
  const usedIndex = execRoot ? findIndexes(execRoot) : [];
  const collscan = execRoot ? hasStage(execRoot, "COLLSCAN") : false;

  return (
    <Dialog open onClose={onClose} title="Explain plan" width="max-w-3xl">
      {r.isLoading && <Spinner />}
      <ErrorBox error={r.error} />
      {ex && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <SegTabs value={view} onChange={setView} items={[{ value: "visual", label: "Visual tree" }, { value: "raw", label: "Raw output" }]} />
            {collscan ? <Badge tone="warn">No index used (collection scan)</Badge> : usedIndex.length > 0 ? <Badge tone="accent">Index: {usedIndex.join(", ")}</Badge> : null}
          </div>
          {stats && (
            <div className="grid grid-cols-4 gap-3 rounded-lg border p-3 text-xs">
              <Metric label="Documents returned" value={formatNumber(num(stats.nReturned))} />
              <Metric label="Documents examined" value={formatNumber(num(stats.totalDocsExamined))} />
              <Metric label="Index keys examined" value={formatNumber(num(stats.totalKeysExamined))} />
              <Metric label="Execution time" value={`${num(stats.executionTimeMillis)} ms`} />
            </div>
          )}
          {view === "visual" ? (
            execRoot ? <StageNode s={execRoot} /> : <p className="text-xs text-fg-muted">No plan tree in this output — see Raw output.</p>
          ) : (
            <pre className="scrollbar-thin max-h-[50vh] overflow-auto rounded-md border bg-bg-subtle p-3 font-mono text-[11px]">{toShell(ex)}</pre>
          )}
        </div>
      )}
    </Dialog>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-fg-subtle">{label}</p><p className="text-sm font-semibold">{value}</p></div>;
}

function StageNode({ s }: { s: Stage }) {
  const children = s.inputStages ?? (s.inputStage ? [s.inputStage] : []);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`min-w-56 rounded-lg border px-3 py-2 text-xs ${s.stage === "COLLSCAN" ? "border-warn bg-warn-soft" : s.stage === "IXSCAN" ? "border-accent bg-accent-soft" : "bg-panel"}`}>
        <p className="font-semibold">{s.stage}</p>
        {s.indexName && <p className="font-mono text-[11px]">{s.indexName} {s.keyPattern ? toShell(s.keyPattern).replace(/\s+/g, " ") : ""}</p>}
        <div className="mt-1 grid grid-cols-2 gap-x-3 text-[11px] text-fg-muted">
          {s.nReturned !== undefined && <span>returned: {formatNumber(num(s.nReturned))}</span>}
          {s.executionTimeMillisEstimate !== undefined && <span>time: {num(s.executionTimeMillisEstimate)} ms</span>}
          {s.docsExamined !== undefined && <span>docs: {formatNumber(num(s.docsExamined))}</span>}
          {s.keysExamined !== undefined && <span>keys: {formatNumber(num(s.keysExamined))}</span>}
        </div>
      </div>
      {children.length > 0 && (
        <div className="flex gap-4 border-t pt-2">
          {children.map((c, i) => <StageNode key={i} s={c} />)}
        </div>
      )}
    </div>
  );
}

function findIndexes(s: Stage): string[] {
  const out = s.indexName ? [s.indexName] : [];
  for (const c of s.inputStages ?? (s.inputStage ? [s.inputStage] : [])) out.push(...findIndexes(c));
  return out;
}
function hasStage(s: Stage, name: string): boolean {
  return s.stage === name || (s.inputStages ?? (s.inputStage ? [s.inputStage] : [])).some((c) => hasStage(c, name));
}
