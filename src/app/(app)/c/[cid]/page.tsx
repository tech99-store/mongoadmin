"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Database, Eye, Plus, Table2, Trash2 } from "lucide-react";
import { enc } from "@/lib/api";
import { useMe, useTree, useDbCollStats, can } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { cn, formatBytes, formatNumber } from "@/lib/utils";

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
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (name: string) => setOpen((o) => { const n = new Set(o); if (n.has(name)) n.delete(name); else n.add(name); return n; });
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
                <span className="flex items-center gap-2">Database
                  <button onClick={() => setOpen(open.size ? new Set() : new Set(dbs.map((d) => d.name)))} className="rounded px-1 text-[10.5px] font-normal text-accent hover:bg-accent-soft">{open.size ? "Collapse all" : "Expand all"}</button>
                </span><span className="text-right">Collections</span><span className="text-right">Storage</span><span className="text-right">Your role</span><span />
              </div>
              {dbs.map((d) => {
                const isOpen = open.has(d.name);
                return (
                  <div key={d.name} className="border-b last:border-b-0">
                    <div className="group grid grid-cols-[minmax(160px,1fr)_110px_110px_90px_36px] items-center px-3 py-2 text-[12.5px] tabular-nums hover:bg-bg-subtle">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <button onClick={() => toggle(d.name)} aria-label={isOpen ? "Collapse" : "Expand"} aria-expanded={isOpen} className="-ml-1 rounded p-0.5 text-fg-subtle hover:bg-bg-muted hover:text-fg">
                          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform duration-150", isOpen && "rotate-90")} />
                        </button>
                        <Database className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />
                        <Link href={`/c/${cid}/${enc(d.name)}`} className="truncate font-medium hover:text-accent hover:underline">{d.name}</Link>
                        {SYSTEM.includes(d.name) && <span className="rounded bg-bg-muted px-1 text-[10px] uppercase text-fg-subtle">system</span>}
                      </span>
                      <span className="text-right">{formatNumber(d.collections.length)}</span>
                      <span className="text-right text-fg-muted">{formatBytes(d.sizeOnDisk)}</span>
                      <span className="text-right capitalize text-fg-muted">{d.role}</span>
                      <span className="flex justify-end">
                        {d.canDestroy && (
                          <button onClick={() => setDrop(d.name)} className="rounded p-1 text-fg-subtle opacity-0 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Delete database">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </div>
                    {isOpen && (
                      <div className="pb-3 pl-[34px] pr-3">
                        <div className="overflow-hidden rounded-md border-l-2 border-l-accent/40 bg-panel shadow-[0_0_0_1px_var(--border)]">
                          <div className="grid grid-cols-[minmax(140px,1fr)_repeat(5,92px)] gap-x-2 border-b bg-bg-subtle px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-fg-subtle">
                            <span>Collection</span><span className="text-right">Docs</span><span className="text-right">Avg size</span><span className="text-right">Storage</span><span className="text-right">Indexes</span><span className="text-right">Index size</span>
                          </div>
                          <DbColls cid={cid} db={d.name} collections={d.collections} />
                          {d.collections.length === 0 && <p className="px-3 py-2.5 text-[11.5px] text-fg-subtle">No collections</p>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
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

/** Collections of an expanded database row; all their stats come from one request. */
function DbColls({ cid, db, collections }: { cid: string; db: string; collections: { name: string; type: string }[] }) {
  const all = useDbCollStats(cid, db);
  const [limit, setLimit] = useState(200);
  return <>{collections.slice(0, limit).map((c) => <CollLine key={c.name} cid={cid} db={db} name={c.name} type={c.type} s={all.data?.[c.name] as unknown as Record<string, number> | undefined} loading={all.isLoading} />)}
    {collections.length > limit && <button onClick={() => setLimit((n) => n + 400)} className="px-3 py-1.5 text-[11.5px] text-accent hover:underline">Show {Math.min(400, collections.length - limit)} more of {collections.length - limit}</button>}
  </>;
}

function CollLine({ cid, db, name, type, s, loading }: { cid: string; db: string; name: string; type: string; s?: Record<string, number>; loading: boolean }) {
  const isView = type === "view";
  const v = (f: (d: Record<string, number>) => string) => (isView ? "—" : s ? f(s) : loading ? "…" : "—");
  return (
    <Link href={`/c/${cid}/${enc(db)}/${enc(name)}`} className="group grid grid-cols-[minmax(140px,1fr)_repeat(5,92px)] items-center gap-x-2 border-b px-3 py-1.5 text-[12px] tabular-nums last:border-b-0 hover:bg-accent-soft/60">
      <span className="flex min-w-0 items-center gap-1.5">
        {isView ? <Eye className="h-3.5 w-3.5 shrink-0 text-fg-subtle" /> : <Table2 className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />}
        <span className="truncate font-medium group-hover:text-accent">{name}</span>
      </span>
      <span className="text-right">{v((d) => formatNumber(d.count))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.avgObjSize))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.storageSize))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatNumber(d.nindexes))}</span>
      <span className="text-right text-fg-muted">{v((d) => formatBytes(d.totalIndexSize))}</span>
    </Link>
  );
}
