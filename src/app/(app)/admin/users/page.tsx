"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Badge, ErrorBox, Spinner } from "@/components/ui/misc";
import { useMe } from "@/features/shell/use-me";
import { cn } from "@/lib/utils";
import { Picker } from "@/components/ui/picker";

/** Columns of the access editor: connection · database · role · wipe/delete · remove. */
const ROW = "grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_186px_76px_28px] items-center gap-2 px-3";

type Role = "viewer" | "editor" | "admin";
interface Grant { connection_id: string; db: string; role: Role; can_destroy?: boolean }
interface User { id: string; email: string; name: string; isSuperAdmin: boolean; isAdmin: boolean; disabled: boolean; lastLoginAt: unknown; grants: Grant[] }
interface Conn { id: string; name: string; environment: string }

export default function UsersAdmin() {
  const qc = useQueryClient();
  const me = useMe();
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => api<{ users: User[] }>("/api/admin/users") });
  const conns = useQuery({ queryKey: ["admin-conns"], queryFn: () => api<{ connections: Conn[] }>("/api/connections") });
  const [edit, setEdit] = useState<User | "new" | null>(null);
  const [del, setDel] = useState<User | null>(null);
  const connName = (id: string) => conns.data?.connections.find((c) => c.id === id)?.name ?? id;
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-users"] });

  return (
    <>
      <PageHeader crumbs={[{ label: "Admin" }, { label: "Users & roles" }]} actions={<Button variant="primary" onClick={() => setEdit("new")}><Plus className="h-3.5 w-3.5" />New user</Button>} />
      <div className="scrollbar-thin flex-1 overflow-auto p-6">
        <p className="mb-4 max-w-3xl text-xs text-fg-muted">
          <b>viewer</b> can read data · <b>editor</b> can also insert, edit and delete documents · <b>admin</b> can also manage indexes, validation, collections and databases. Roles are set per connection and per database (<code>*</code> = all databases).
        </p>
        {users.isLoading && <Spinner />}
        <ErrorBox error={users.error} />
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-xs">
            <thead className="bg-bg-muted text-left text-[11px] text-fg-muted"><tr>{["User", "Type", "Access", "Last login", ""].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {users.data?.users.map((u) => (
                <tr key={u.id} className="border-t bg-panel">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <UserRound className="h-4 w-4 text-fg-muted" />
                      <div><p className="font-medium">{u.name || u.email}</p>{u.name && <p className="text-[11px] text-fg-muted">{u.email}</p>}</div>
                      {u.disabled && <Badge tone="danger">disabled</Badge>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{u.isSuperAdmin ? <Badge tone="danger">super admin</Badge> : u.isAdmin ? <Badge tone="warn">admin</Badge> : <Badge>member</Badge>}</td>
                  <td className="px-3 py-2.5">
                    {u.isAdmin ? <span className="text-fg-muted">Everything</span> : u.grants.length === 0 ? <span className="text-fg-subtle">No access</span> : (
                      <div className="flex flex-wrap gap-1">{u.grants.map((g, i) => <span key={i} className="rounded bg-bg-muted px-1.5 py-0.5 text-[11px]">{connName(g.connection_id)} / {g.db} · <b>{g.role}</b>{g.can_destroy && <span className="text-danger"> · wipe/delete</span>}</span>)}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-fg-muted">{u.lastLoginAt ? new Date(Number(u.lastLoginAt)).toLocaleString() : "Never"}</td>
                  <td className="px-3 py-2.5 text-right">
                    {!u.isSuperAdmin && (u.isAdmin ? me.data?.user.isSuperAdmin : true) && (
                      <div className="flex justify-end gap-0.5">
                        <Button size="icon-xs" variant="ghost" title="Edit" onClick={() => setEdit(u)}><Pencil className="h-3.5 w-3.5" /></Button>
                        {u.id !== me.data?.user.id && <Button size="icon-xs" variant="ghost" title="Delete" onClick={() => setDel(u)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {edit && <UserDialog user={edit === "new" ? null : edit} conns={conns.data?.connections ?? []} canMakeAdmin={!!me.data?.user.isSuperAdmin} onClose={() => setEdit(null)} onDone={refresh} />}
      {del && (
        <Dialog open onClose={() => setDel(null)} title="Delete user" footer={<><Button onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" onClick={async () => { try { await api(`/api/admin/users/${del.id}`, { method: "DELETE" }); toast.success("User deleted"); setDel(null); void refresh(); } catch (e) { toast.error((e as Error).message); } }}>Delete</Button></>}>
          <p className="text-xs">Delete <b>{del.email}</b>? They will be signed out and lose all access.</p>
        </Dialog>
      )}
    </>
  );
}

function UserDialog({ user, conns, canMakeAdmin, onClose, onDone }: { user: User | null; conns: Conn[]; canMakeAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(user?.email ?? "");
  const [name, setName] = useState(user?.name ?? "");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(user?.isAdmin ?? false);
  const [disabled, setDisabled] = useState(user?.disabled ?? false);
  const [grants, setGrants] = useState<Grant[]>(user?.grants ?? []);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setErr(null);
    try {
      if (user) await api(`/api/admin/users/${user.id}`, { method: "PATCH", body: { name, isAdmin: canMakeAdmin ? isAdmin : undefined, disabled, grants, ...(password ? { password } : {}) } });
      else await api("/api/admin/users", { body: { email, name, password, isAdmin, grants } });
      toast.success("User saved");
      onDone();
      onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  const setG = (i: number, patch: Partial<Grant>) => setGrants((g) => g.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Dialog open onClose={onClose} width="max-w-2xl" title={user ? `Edit ${user.email}` : "New user"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!email || (!user && password.length < 10)} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!user} /></Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        </div>
        <Field label={user ? "New password (optional)" : "Password"} hint="At least 10 characters. Share it with the user privately; changing it signs them out.">
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex gap-4 text-xs">
          {canMakeAdmin && <label className="flex items-center gap-1.5"><input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />Admin (full access + can manage users & connections)</label>}
          {user && <label className="flex items-center gap-1.5"><input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />Disabled</label>}
        </div>
        {!isAdmin && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-fg-muted">Access</p>
            <div className="overflow-hidden rounded-md border">
              <div className={cn(ROW, "border-b bg-bg-subtle py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle")}>
                <span>Connection</span><span>Database</span><span>Role</span><span className="text-center" title="May wipe all data or delete databases / collections">Wipe / delete</span><span />
              </div>
              {grants.map((g, i) => (
                <div key={i} className={cn(ROW, "border-b py-1.5 last:border-b-0")}>
                  <Picker
                    value={g.connection_id}
                    onChange={(v) => setG(i, { connection_id: v })}
                    options={conns.map((c) => ({
                      value: c.id,
                      label: c.name,
                      hint: c.environment,
                      icon: <span className={cn("h-2 w-2 shrink-0 rounded-full", c.environment === "production" ? "bg-danger" : c.environment === "staging" ? "bg-amber-500" : "bg-accent")} />,
                    }))}
                  />
                  <Input className="h-8 min-w-0 font-mono text-xs" value={g.db} onChange={(e) => setG(i, { db: e.target.value || "*" })} placeholder="* = all" />
                  <div role="radiogroup" aria-label="Role" className="grid h-8 grid-cols-3 gap-0.5 rounded-md bg-bg-muted p-0.5">
                    {(["viewer", "editor", "admin"] as const).map((r) => (
                      <button
                        key={r}
                        role="radio"
                        aria-checked={g.role === r}
                        onClick={() => setG(i, { role: r })}
                        className={cn("rounded text-[11.5px] capitalize transition-colors", g.role === r ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <label className="flex h-8 cursor-pointer items-center justify-center" title="May wipe all data or delete databases / collections (with the checks set under Security)">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--danger)]" checked={!!g.can_destroy} onChange={(e) => setG(i, { can_destroy: e.target.checked })} />
                  </label>
                  <button onClick={() => setGrants((x) => x.filter((_, j) => j !== i))} className="flex h-8 w-7 items-center justify-center rounded text-fg-subtle hover:bg-danger-soft hover:text-danger" aria-label="Remove access"><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {grants.length === 0 && <p className="px-3 py-3 text-[12px] text-fg-subtle">No access yet. This user can sign in but sees no connections.</p>}
              <button
                disabled={conns.length === 0}
                onClick={() => setGrants((g) => [...g, { connection_id: conns[0].id, db: "*", role: "viewer", can_destroy: false }])}
                className="flex w-full items-center gap-1.5 border-t px-3 py-2 text-[12px] font-medium text-accent hover:bg-accent-soft disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />Add access
              </button>
            </div>
          </div>
        )}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
