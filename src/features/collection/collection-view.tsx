"use client";
import type { ReactNode } from "react";
import { useSplit } from "@/features/split/split-store";
import { useQuery } from "@tanstack/react-query";
import { api, collPath, enc } from "@/lib/api";
import { useMe, useTree } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Badge } from "@/components/ui/misc";
import { cn, formatBytes, formatNumber, num } from "@/lib/utils";
import { DocumentsPanel } from "@/features/documents/documents-panel";
import { AggregationsPanel } from "@/features/aggregations/aggregations-panel";
import { SchemaPanel } from "@/features/schema/schema-panel";
import { IndexesPanel } from "@/features/indexes/indexes-panel";
import { ValidationPanel } from "@/features/validation/validation-panel";

const TABS = [
  { id: "documents", label: "Documents" },
  { id: "aggregations", label: "Aggregations" },
  { id: "schema", label: "Schema" },
  { id: "indexes", label: "Indexes" },
  { id: "validation", label: "Validation" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export type CollectionTab = Tab;
export const parseTab = (v: string | null): Tab => (TABS.find((t) => t.id === v)?.id ?? "documents") as Tab;

/**
 * One collection: header with stats, tabs and the active panel.
 * Used full-size on the collection page and compact in split panes (`headerExtra` adds pane buttons).
 */
export function CollectionView({ cid, db, coll, tab, onTab, compact: compactProp, headerExtra }: { cid: string; db: string; coll: string; tab: Tab; onTab: (t: Tab) => void; compact?: boolean; headerExtra?: ReactNode }) {
  const p = { cid };
  // The main page also goes compact while collections are open side by side.
  const splitOpen = useSplit().panes.length > 0;
  const compact = compactProp || splitOpen;
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === p.cid);
  const tree = useTree(p.cid);
  const dbInfo = tree.data?.databases.find((d) => d.name === db);
  const collInfo = dbInfo?.collections.find((c) => c.name === coll);
  const isView = collInfo?.type === "view";
  const role = dbInfo?.role ?? null;
  const stats = useQuery({
    queryKey: ["collstats", p.cid, db, coll],
    queryFn: () => api<Record<string, unknown>>(`${collPath(p.cid, db, coll)}/stats`),
    enabled: !!collInfo && !isView,
    staleTime: 30_000,
  });

  const setTab = onTab;
  const visibleTabs = TABS.filter((t) => !(isView && (t.id === "indexes" || t.id === "validation")));

  return (
    <>
      <PageHeader
        crumbs={[{ label: conn?.name ?? "…", href: `/c/${p.cid}` }, { label: db, href: `/c/${p.cid}/${enc(db)}` }, { label: coll }]}
        actions={
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-fg-muted">
            {isView && <Badge>View</Badge>}
            {role && <Badge tone={role === "viewer" ? "neutral" : "accent"}>{role}</Badge>}
            {stats.data && !compact && (
              <>
                <Chip label="Documents" value={formatNumber(num(stats.data.count))} />
                <Chip label="Storage" value={formatBytes(num(stats.data.storageSize))} />
                <Chip label="Indexes" value={`${num(stats.data.nindexes)} · ${formatBytes(num(stats.data.totalIndexSize))}`} />
              </>
            )}
            {compact && stats.data && <span className="tabular-nums">{formatNumber(num(stats.data.count))} docs</span>}
            {headerExtra}
          </div>
        }
      />
      <div className="scrollbar-thin flex h-9 shrink-0 items-end gap-0.5 overflow-x-auto border-b px-3">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn("-mb-px h-9 shrink-0 border-b-2 px-2.5 text-[12.5px] transition-colors", tab === t.id ? "border-accent font-semibold text-fg" : "border-transparent text-fg-muted hover:text-fg")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "documents" && <DocumentsPanel key={`${db}.${coll}`} cid={p.cid} db={db} coll={coll} role={role} readonly={isView} />}
      {tab === "aggregations" && <AggregationsPanel key={`${db}.${coll}`} cid={p.cid} db={db} coll={coll} role={role} />}
      {tab === "schema" && <SchemaPanel key={`${db}.${coll}`} cid={p.cid} db={db} coll={coll} />}
      {tab === "indexes" && <IndexesPanel key={`${db}.${coll}`} cid={p.cid} db={db} coll={coll} role={role} />}
      {tab === "validation" && <ValidationPanel key={`${db}.${coll}`} cid={p.cid} db={db} coll={coll} role={role} />}
    </>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border bg-bg-subtle px-2">
      <span className="text-fg-subtle">{label}</span>
      <b className="font-semibold text-fg">{value}</b>
    </span>
  );
}
