"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Input } from "@/components/ui/input";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

interface Entry { id: number; at: number; user_email: string | null; action: string; connection_id: string | null; db: string | null; coll: string | null; detail: string | null; ip: string }

export default function AuditPage() {
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ entries: Entry[] }>("/api/admin/audit"), refetchInterval: 10_000 });
  const [filter, setFilter] = useState("");
  const f = filter.toLowerCase();
  const rows = (q.data?.entries ?? []).filter((e) => !f || [e.user_email, e.action, e.db, e.coll, e.detail].some((x) => x?.toLowerCase().includes(f)));
  return (
    <>
      <PageHeader crumbs={[{ label: "Admin" }, { label: "Audit log" }]} actions={<Input className="h-7 w-64 text-xs" placeholder="Filter by user, action, database…" value={filter} onChange={(e) => setFilter(e.target.value)} />} />
      <div className="scrollbar-thin flex-1 overflow-auto p-6">
        {q.isLoading && <Spinner />}
        <ErrorBox error={q.error} />
        <table className="w-full overflow-hidden rounded-lg border text-xs">
          <thead className="bg-bg-muted text-left text-[11px] text-fg-muted"><tr>{["Time", "User", "Action", "Where", "Details", "IP"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-t bg-panel align-top">
                <td className="whitespace-nowrap px-3 py-2 text-fg-muted">{new Date(Number(e.at)).toLocaleString()}</td>
                <td className="px-3 py-2">{e.user_email ?? "—"}</td>
                <td className={cn("px-3 py-2 font-mono", /drop|delete|failed|kill/.test(e.action) && "text-danger")}>{e.action}</td>
                <td className="px-3 py-2 font-mono text-[11px]">{[e.db, e.coll].filter(Boolean).join(".") || "—"}</td>
                <td className="max-w-md break-all px-3 py-2 font-mono text-[11px] text-fg-muted">{e.detail}</td>
                <td className="px-3 py-2 text-fg-subtle">{e.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
