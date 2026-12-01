"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Database, Plus, Trash2 } from "lucide-react";
import { useMe, useTree, can } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { formatBytes } from "@/lib/utils";
import { CreateDatabaseDialog } from "@/features/sidebar/create-dialogs";
import { DropDialog } from "@/features/shell/drop-dialog";

export default function ConnectionPage() {
  const { cid } = useParams<{ cid: string }>();
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === cid);
  const tree = useTree(cid);
  const [create, setCreate] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const isAdmin = can(conn?.role, "admin");

  return (
    <>
      <PageHeader
        crumbs={[{ label: conn?.name ?? "…" }, { label: "Databases" }]}
        actions={isAdmin && <Button variant="primary" onClick={() => setCreate(true)}><Plus className="h-3.5 w-3.5" />Create database</Button>}
      />
      <div className="scrollbar-thin flex-1 overflow-auto p-6">
        {tree.isLoading && <Spinner />}
        <ErrorBox error={tree.error} />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {tree.data?.databases.map((d) => (
            <div key={d.name} className="group relative rounded-lg border bg-panel p-4 hover:border-accent">
              <Link href={`/c/${cid}/${encodeURIComponent(d.name)}`} className="absolute inset-0" aria-label={d.name} />
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-fg-muted" />
                <span className="truncate font-semibold">{d.name}</span>
                {can(d.role, "admin") && !["admin", "config", "local"].includes(d.name) && (
                  <button onClick={() => setDrop(d.name)} className="relative z-10 ml-auto rounded p-1 text-fg-subtle opacity-0 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Drop database">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-1 text-[11px]">
                <dt className="text-fg-subtle">Storage size</dt><dd className="text-right">{formatBytes(d.sizeOnDisk)}</dd>
                <dt className="text-fg-subtle">Collections</dt><dd className="text-right">{d.collections.length}</dd>
                <dt className="text-fg-subtle">Your role</dt><dd className="text-right">{d.role}</dd>
              </dl>
            </div>
          ))}
        </div>
      </div>
      <CreateDatabaseDialog open={create} onClose={() => setCreate(false)} cid={cid} />
      {drop && <DropDialog kind="database" name={drop} cid={cid} onClose={() => setDrop(null)} />}
    </>
  );
}
