"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge, ErrorBox, Spinner } from "@/components/ui/misc";
import { useMe } from "@/features/shell/use-me";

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
            <div className="space-y-1.5">
              {grants.map((g, i) => (
                <div key={i} className="flex gap-2">
                  <Select className="flex-1" value={g.connection_id} onChange={(e) => setG(i, { connection_id: e.target.value })}>
                    {conns.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.environment})</option>)}
                  </Select>
                  <Input className="w-40" value={g.db} onChange={(e) => setG(i, { db: e.target.value || "*" })} placeholder="* = all databases" />
                  <Select className="w-28" value={g.role} onChange={(e) => setG(i, { role: e.target.value as Role })}>
                    <option value="viewer">viewer</option><option value="editor">editor</option><option value="admin">admin</option>
                  </Select>
                  <label className="flex shrink-0 items-center gap-1 text-[11px] text-fg-muted" title="Can wipe all data or delete this database (with the safety checks set under Security)">
                    <input type="checkbox" checked={!!g.can_destroy} onChange={(e) => setG(i, { can_destroy: e.target.checked })} />Wipe / delete
                  </label>
                  <Button size="icon" variant="ghost" onClick={() => setGrants((x) => x.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
              <Button disabled={conns.length === 0} onClick={() => setGrants((g) => [...g, { connection_id: conns[0].id, db: "*", role: "viewer", can_destroy: false }])}><Plus className="h-3.5 w-3.5" />Add access</Button>
            </div>
          </div>
        )}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
