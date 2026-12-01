"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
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

export default function CollectionPage() {
  const p = useParams<{ cid: string; db: string; coll: string }>();
  const db = decodeURIComponent(p.db);
  const coll = decodeURIComponent(p.coll);
  const sp = useSearchParams();
  const router = useRouter();
  const tab = (TABS.find((t) => t.id === sp.get("tab"))?.id ?? "documents") as Tab;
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

  const setTab = (t: Tab) => router.replace(`/c/${p.cid}/${enc(db)}/${enc(coll)}${t === "documents" ? "" : `?tab=${t}`}`, { scroll: false });
  const visibleTabs = TABS.filter((t) => !(isView && (t.id === "indexes" || t.id === "validation")));

  return (
    <>
      <PageHeader
        crumbs={[{ label: conn?.name ?? "…", href: `/c/${p.cid}` }, { label: db, href: `/c/${p.cid}/${enc(db)}` }, { label: coll }]}
        actions={
          <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
            {isView && <Badge>View</Badge>}
            {role && <Badge tone={role === "viewer" ? "neutral" : "accent"}>{role}</Badge>}
            {stats.data && (
              <>
                <Chip label="Documents" value={formatNumber(num(stats.data.count))} />
                <Chip label="Storage" value={formatBytes(num(stats.data.storageSize))} />
                <Chip label="Indexes" value={`${num(stats.data.nindexes)} · ${formatBytes(num(stats.data.totalIndexSize))}`} />
              </>
            )}
          </div>
        }
      />
      <div className="flex h-9 shrink-0 items-end gap-0.5 border-b px-3">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn("-mb-px h-9 border-b-2 px-2.5 text-[12.5px] transition-colors", tab === t.id ? "border-accent font-semibold text-fg" : "border-transparent text-fg-muted hover:text-fg")}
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
    <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-bg-subtle px-2">
      <span className="text-fg-subtle">{label}</span>
      <b className="font-semibold text-fg">{value}</b>
    </span>
  );
}
