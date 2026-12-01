"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Database, Plus, Trash2 } from "lucide-react";
import { useMe, useTree, can } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { formatBytes, formatNumber } from "@/lib/utils";

const SYSTEM = ["admin", "config", "local"];
import { CreateDatabaseDialog } from "@/features/sidebar/create-dialogs";
import { DangerDialog } from "@/features/danger/danger-dialog";

export default function ConnectionPage() {
  const { cid } = useParams<{ cid: string }>();
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === cid);
  const tree = useTree(cid);
  const [create, setCreate] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const isAdmin = can(conn?.role, "admin");
  // User databases first, system ones (admin, config, local) last.
  const dbs = [...(tree.data?.databases ?? [])].sort((a, b) => Number(SYSTEM.includes(a.name)) - Number(SYSTEM.includes(b.name)) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        crumbs={[{ label: conn?.name ?? "…" }, { label: "Databases" }]}
        actions={isAdmin && <Button variant="primary" onClick={() => setCreate(true)}><Plus className="h-3.5 w-3.5" />Create database</Button>}
      />
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        {tree.isLoading && <Spinner />}
        <ErrorBox error={tree.error} />
        {tree.data && (
          <>
            <div className="mb-4 grid grid-cols-3 overflow-hidden rounded-lg border bg-panel sm:w-fit">
              <Stat label="Databases" value={formatNumber(dbs.length)} />
              <Stat label="Collections" value={formatNumber(dbs.reduce((n, d) => n + d.collections.length, 0))} />
              <Stat label="Storage" value={formatBytes(dbs.reduce((n, d) => n + d.sizeOnDisk, 0))} />
            </div>
            <div className="overflow-hidden rounded-lg border bg-panel">
              <div className="grid grid-cols-[minmax(160px,1fr)_110px_110px_90px_36px] items-center border-b bg-bg-subtle px-3 py-2 text-[11px] font-medium text-fg-subtle">
                <span>Database</span><span className="text-right">Collections</span><span className="text-right">Storage</span><span className="text-right">Your role</span><span />
              </div>
              {dbs.map((d) => (
                <div key={d.name} className="group relative grid grid-cols-[minmax(160px,1fr)_110px_110px_90px_36px] items-center border-b px-3 py-2 text-[12.5px] tabular-nums last:border-b-0 hover:bg-bg-subtle">
                  <Link href={`/c/${cid}/${encodeURIComponent(d.name)}`} className="absolute inset-0" aria-label={d.name} />
                  <span className="flex min-w-0 items-center gap-2">
                    <Database className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />
                    <span className="truncate font-medium group-hover:text-accent">{d.name}</span>
                    {SYSTEM.includes(d.name) && <span className="rounded bg-bg-muted px-1 text-[10px] uppercase text-fg-subtle">system</span>}
                  </span>
                  <span className="text-right">{formatNumber(d.collections.length)}</span>
                  <span className="text-right text-fg-muted">{formatBytes(d.sizeOnDisk)}</span>
                  <span className="text-right capitalize text-fg-muted">{d.role}</span>
                  <span className="flex justify-end">
                    {d.canDestroy && (
                      <button onClick={() => setDrop(d.name)} className="relative z-10 rounded p-1 text-fg-subtle opacity-0 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Delete database">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                </div>
              ))}
              {dbs.length === 0 && <p className="px-3 py-8 text-center text-[12.5px] text-fg-muted">No databases yet.</p>}
            </div>
          </>
        )}
      </div>
      <CreateDatabaseDialog open={create} onClose={() => setCreate(false)} cid={cid} />
      {drop && <DangerDialog cid={cid} db={drop} action="drop" onClose={() => setDrop(null)} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-r px-4 py-2.5 last:border-r-0">
      <p className="text-[11px] text-fg-subtle">{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}
