"use client";
import type React from "react";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CONNECTION_COLORS, colorOf } from "@/features/sidebar/connection-colors";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Server, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge, ErrorBox, Spinner } from "@/components/ui/misc";

interface Conn { id: string; name: string; environment: "production" | "staging" | "development"; color: string; hostLabel: string }

export default function ConnectionsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-conns"], queryFn: () => api<{ connections: Conn[] }>("/api/connections") });
  const [edit, setEdit] = useState<Conn | "new" | null>(null);
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // Open once from ?new=1, then drop the param so a refresh does not reopen the dialog.
  useEffect(() => { if (sp.get("new") === "1") { setEdit("new"); router.replace(pathname); } }, [sp, router, pathname]);
  const [del, setDel] = useState<Conn | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["admin-conns"] }); void qc.invalidateQueries({ queryKey: ["me"] }); };

  return (
    <>
      <PageHeader crumbs={[{ label: "Admin" }, { label: "Connections" }]} actions={<Button variant="primary" onClick={() => setEdit("new")}><Plus className="h-3.5 w-3.5" />New connection</Button>} />
      <div className="scrollbar-thin flex-1 overflow-auto p-6">
        <p className="mb-4 max-w-2xl text-xs text-fg-muted">Connection strings are encrypted on this server. Users never see them — they only see the connections you grant them on the Users page.</p>
        {q.isLoading && <Spinner />}
        <ErrorBox error={q.error} />
        <div className="space-y-2">
          {q.data?.connections.map((c) => (
            <div key={c.id} className="flex items-center gap-3 overflow-hidden rounded-lg border bg-panel px-4 py-3" style={colorOf(c.color).rowStyle}>
              <Server className="h-4 w-4 text-fg-muted" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.name}</p>
                <p className="font-mono text-[11px] text-fg-muted">{c.hostLabel}</p>
              </div>
              <Badge tone={c.environment === "production" ? "danger" : c.environment === "staging" ? "warn" : "accent"}>{c.environment}</Badge>
              <Button size="icon" variant="ghost" title="Edit" onClick={() => setEdit(c)}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" title="Remove" onClick={() => setDel(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          {q.data?.connections.length === 0 && <p className="text-xs text-fg-muted">No connections yet.</p>}
        </div>
      </div>
      {edit && <ConnDialog conn={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={refresh} />}
      {del && (
        <Dialog open onClose={() => setDel(null)} title="Remove connection" footer={<><Button onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" onClick={async () => { await api(`/api/connections/${del.id}`, { method: "DELETE" }); toast.success("Connection removed"); setDel(null); refresh(); }}>Remove</Button></>}>
          <p className="text-xs">Remove <b>{del.name}</b> from MongoAdmin? This only removes the saved connection and its user grants. <b>No data in the database is touched.</b></p>
        </Dialog>
      )}
    </>
  );
}

function ConnDialog({ conn, onClose, onDone }: { conn: Conn | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(conn?.name ?? "");
  const [uri, setUri] = useState("");
  const [env, setEnv] = useState<Conn["environment"]>(conn?.environment ?? "development");
  const [color, setColor] = useState(conn?.color ?? "none");
  const [err, setErr] = useState<unknown>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  async function test() {
    setTesting(true); setErr(null); setTestMsg(null);
    try {
      const r = await api<{ version: string }>("/api/connections/test", { body: { uri } });
      setTestMsg(`Connected · MongoDB ${r.version}`);
    } catch (e) { setErr(e); } finally { setTesting(false); }
  }
  async function save() {
    setBusy(true); setErr(null);
    try {
      if (conn) await api(`/api/connections/${conn.id}`, { method: "PATCH", body: { name, environment: env, color, ...(uri ? { uri } : {}) } });
      else await api("/api/connections", { body: { name, uri, environment: env, color } });
      toast.success("Connection saved");
      onDone();
      onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={conn ? `Edit ${conn.name}` : "New connection"} footer={<><Button onClick={onClose}>Cancel</Button><Button disabled={!uri} loading={testing} onClick={test}>Test</Button><Button variant="primary" loading={busy} disabled={!name || (!conn && !uri)} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Production" autoFocus autoComplete="off" data-1p-ignore data-lpignore="true" /></Field>
        <Field label="Connection string" hint={conn ? "Leave empty to keep the current one." : "mongodb:// or mongodb+srv:// — stored encrypted."}>
          <Input type="text" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} value={uri} onChange={(e) => setUri(e.target.value)} placeholder="mongodb+srv://user:password@cluster/…" className="font-mono text-xs" />
        </Field>
        <Field label="Environment" hint="Production is shown in red everywhere, so nobody confuses it with staging.">
          <Select value={env} onChange={(e) => setEnv(e.target.value as Conn["environment"])}>
            <option value="development">Development</option><option value="staging">Staging</option><option value="production">Production</option>
          </Select>
        </Field>
        <Field label="Colour" hint="Tints this connection in the sidebar so people can tell it apart at a glance.">
          <div className="flex flex-wrap gap-2.5 py-1">
            {Object.entries(CONNECTION_COLORS).map(([k, v]) => (
              <button
                key={k}
                type="button"
                title={v.label}
                aria-label={v.label}
                aria-pressed={color === k}
                onClick={() => setColor(k)}
                style={v.hex ? { backgroundColor: v.hex } : undefined}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110",
                  !v.hex && "border border-dashed border-border-strong bg-panel",
                  color === k && "ring-2 ring-fg/80 ring-offset-2 ring-offset-panel",
                )}
              >
                {color === k && <Check className={cn("h-3.5 w-3.5", v.hex ? "text-white" : "text-fg-muted")} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </Field>
        {testMsg &&<p className="rounded-md bg-accent-soft px-3 py-2 text-xs text-accent">{testMsg}</p>}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
