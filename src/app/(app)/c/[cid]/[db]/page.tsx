"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Plus, Table2, Trash2 } from "lucide-react";
import { api, enc } from "@/lib/api";
import { useMe, useTree, can } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { formatBytes, formatNumber } from "@/lib/utils";
import { CreateCollectionDialog } from "@/features/sidebar/create-dialogs";
import { DangerDialog } from "@/features/danger/danger-dialog";

export default function DatabasePage() {
  const p = useParams<{ cid: string; db: string }>();
  const db = decodeURIComponent(p.db);
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === p.cid);
  const tree = useTree(p.cid);
  const info = tree.data?.databases.find((d) => d.name === db);
  const stats = useQuery({ queryKey: ["dbstats", p.cid, db], queryFn: () => api<Record<string, number>>(`/api/c/${p.cid}/${enc(db)}/stats`) });
  const [create, setCreate] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const isAdmin = can(info?.role, "admin");

  return (
    <>
      <PageHeader
        crumbs={[{ label: conn?.name ?? "…", href: `/c/${p.cid}` }, { label: db }]}
        actions={isAdmin && <Button variant="primary" onClick={() => setCreate(true)}><Plus className="h-3.5 w-3.5" />Create collection</Button>}
      />
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        {stats.data && (
          <div className="mb-4 grid grid-cols-2 overflow-hidden rounded-lg border bg-panel sm:grid-cols-4 lg:grid-cols-7">
            <Stat label="Collections" value={formatNumber(stats.data.collections)} />
            <Stat label="Views" value={formatNumber(stats.data.views)} />
            <Stat label="Documents" value={formatNumber(stats.data.objects)} />
            <Stat label="Data size" value={formatBytes(stats.data.dataSize)} />
            <Stat label="Storage" value={formatBytes(stats.data.storageSize)} />
            <Stat label="Indexes" value={formatNumber(stats.data.indexes)} />
            <Stat label="Index size" value={formatBytes(stats.data.indexSize)} />
          </div>
        )}
        {tree.isLoading && <Spinner />}
        <ErrorBox error={tree.error || stats.error} />
        {info && (
          <div className="overflow-hidden rounded-lg border bg-panel">
            <div className="grid grid-cols-[minmax(160px,1fr)_repeat(5,110px)_36px] items-center border-b bg-bg-subtle px-3 py-2 text-[11px] font-medium text-fg-subtle">
              <span>Collection</span><span className="text-right">Documents</span><span className="text-right">Avg size</span><span className="text-right">Storage</span><span className="text-right">Indexes</span><span className="text-right">Index size</span><span />
            </div>
            {info.collections.map((c) => (
              <CollRow key={c.name} cid={p.cid} db={db} name={c.name} type={c.type} canDrop={!!info.canDestroy && !c.name.startsWith("system.")} onDrop={() => setDrop(c.name)} />
            ))}
            {info.collections.length === 0 && <p className="px-3 py-8 text-center text-[12.5px] text-fg-muted">No collections yet.</p>}
          </div>
        )}
      </div>
      <CreateCollectionDialog open={create} onClose={() => setCreate(false)} cid={p.cid} db={db} />
      {drop && <DangerDialog cid={p.cid} db={db} coll={drop} action="drop" onClose={() => setDrop(null)} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-r px-3.5 py-2.5 last:border-r-0 lg:border-b-0">
      <p className="text-[11px] text-fg-subtle">{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function CollRow({ cid, db, name, type, canDrop, onDrop }: { cid: string; db: string; name: string; type: string; canDrop: boolean; onDrop: () => void }) {
  const isView = type === "view";
  const s = useQuery({
    queryKey: ["collstats", cid, db, name],
    queryFn: () => api<Record<string, number>>(`/api/c/${cid}/${enc(db)}/${enc(name)}/stats`),
    enabled: !isView,
    staleTime: 60_000,
  });
  const v = (f: (d: Record<string, number>) => string) => (isView ? "—" : s.data ? f(s.data) : "…");
  return (
    <div className="group relative grid grid-cols-[minmax(160px,1fr)_repeat(5,110px)_36px] items-center border-b px-3 py-2 text-[12.5px] tabular-nums last:border-b-0 hover:bg-bg-subtle">
      <Link href={`/c/${cid}/${enc(db)}/${enc(name)}`} className="absolute inset-0" aria-label={name} />
      <span className="flex min-w-0 items-center gap-2">
        {isView ? <Eye className="h-3.5 w-3.5 shrink-0 text-fg-subtle" /> : <Table2 className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />}
        <span className="truncate font-medium group-hover:text-accent">{name}</span>
        {type !== "collection" && <span className="rounded bg-bg-muted px-1 text-[10px] uppercase text-fg-subtle">{type}</span>}
      </span>
      <span className="text-right">{v((d) => formatNumber(d.count))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.avgObjSize))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.storageSize))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatNumber(d.nindexes))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.totalIndexSize))}</span>
      <span className="flex justify-end">
        {canDrop && (
          <button onClick={onDrop} className="relative z-10 rounded p-1 text-fg-subtle opacity-0 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Drop collection">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </span>
    </div>
  );
}
