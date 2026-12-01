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
import { DropDialog } from "@/features/shell/drop-dialog";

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
      <div className="scrollbar-thin flex-1 overflow-auto p-6">
        {stats.data && (
          <div className="mb-5 flex flex-wrap gap-6 text-xs">
            <Stat label="Collections" value={formatNumber(stats.data.collections)} />
            <Stat label="Views" value={formatNumber(stats.data.views)} />
            <Stat label="Documents" value={formatNumber(stats.data.objects)} />
            <Stat label="Data size" value={formatBytes(stats.data.dataSize)} />
            <Stat label="Storage size" value={formatBytes(stats.data.storageSize)} />
            <Stat label="Indexes" value={formatNumber(stats.data.indexes)} />
            <Stat label="Index size" value={formatBytes(stats.data.indexSize)} />
          </div>
        )}
        {tree.isLoading && <Spinner />}
        <ErrorBox error={tree.error || stats.error} />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {info?.collections.map((c) => (
            <div key={c.name} className="group relative rounded-lg border bg-panel p-4 hover:border-accent">
              <Link href={`/c/${p.cid}/${enc(db)}/${enc(c.name)}`} className="absolute inset-0" aria-label={c.name} />
              <div className="flex items-center gap-2">
                {c.type === "view" ? <Eye className="h-4 w-4 text-fg-muted" /> : <Table2 className="h-4 w-4 text-fg-muted" />}
                <span className="truncate font-semibold">{c.name}</span>
                {c.type !== "collection" && <span className="text-[10px] uppercase text-fg-subtle">{c.type}</span>}
                {isAdmin && (
                  <button onClick={() => setDrop(c.name)} className="relative z-10 ml-auto rounded p-1 text-fg-subtle opacity-0 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Drop collection">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <CollMini cid={p.cid} db={db} coll={c.name} isView={c.type === "view"} />
            </div>
          ))}
        </div>
      </div>
      <CreateCollectionDialog open={create} onClose={() => setCreate(false)} cid={p.cid} db={db} />
      {drop && <DropDialog kind="collection" name={drop} cid={p.cid} db={db} onClose={() => setDrop(null)} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-fg-subtle">{label}</p>
      <p className="text-sm font-semibold">{value}</p>
    </div>
  );
}

function CollMini({ cid, db, coll, isView }: { cid: string; db: string; coll: string; isView: boolean }) {
  const s = useQuery({
    queryKey: ["collstats", cid, db, coll],
    queryFn: () => api<Record<string, number>>(`/api/c/${cid}/${enc(db)}/${enc(coll)}/stats`),
    enabled: !isView,
    staleTime: 60_000,
  });
  if (isView) return <p className="mt-3 text-[11px] text-fg-subtle">Read-only view</p>;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-1 text-[11px]">
      <dt className="text-fg-subtle">Documents</dt><dd className="text-right">{s.data ? formatNumber(s.data.count) : "…"}</dd>
      <dt className="text-fg-subtle">Avg size</dt><dd className="text-right">{s.data ? formatBytes(s.data.avgObjSize) : "…"}</dd>
      <dt className="text-fg-subtle">Storage</dt><dd className="text-right">{s.data ? formatBytes(s.data.storageSize) : "…"}</dd>
      <dt className="text-fg-subtle">Indexes</dt><dd className="text-right">{s.data ? `${s.data.nindexes} · ${formatBytes(s.data.totalIndexSize)}` : "…"}</dd>
    </dl>
  );
}
