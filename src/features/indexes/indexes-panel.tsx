"use client";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Lock, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "bson";
import { api, collPath } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { Dialog } from "@/components/ui/dialog";
import { Badge, ErrorBox, Spinner } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/input";
import { cn, formatBytes, formatNumber, num } from "@/lib/utils";
import { can, type Role } from "@/features/shell/use-me";
import { toShell } from "@/features/documents/bson-format";

interface Ix extends Document { name: string; key: Document; size: unknown; usage: { ops: unknown; since?: Date } | null; unique?: boolean; sparse?: boolean; hidden?: boolean; expireAfterSeconds?: unknown; partialFilterExpression?: Document; textIndexVersion?: unknown; "2dsphereIndexVersion"?: unknown }

export function IndexesPanel({ cid, db, coll, role }: { cid: string; db: string; coll: string; role: Role | null }) {
  const base = collPath(cid, db, coll);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["indexes", cid, db, coll], queryFn: () => api<{ indexes: Ix[] }>(`${base}/indexes`) });
  const [create, setCreate] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const isAdmin = can(role, "admin");
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["indexes", cid, db, coll] }); void qc.invalidateQueries({ queryKey: ["collstats", cid, db, coll] }); };

  async function toggleHidden(ix: Ix) {
    try {
      await api(`${base}/indexes`, { method: "PATCH", body: { name: ix.name, hidden: !ix.hidden } });
      toast.success(ix.hidden ? "Index unhidden" : "Index hidden");
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const list = q.data?.indexes ?? [];
  const totalSize = list.reduce((sum, ix) => sum + (ix.size === null ? 0 : num(ix.size)), 0);
  const maxOps = Math.max(1, ...list.map((ix) => (ix.usage ? num(ix.usage.ops) : 0)));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b px-3">
        {isAdmin && <Button variant="primary" onClick={() => setCreate(true)}><Plus className="h-3.5 w-3.5" />Create index</Button>}
        {q.data && (
          <span className="text-[12px] text-fg-muted">
            <b className="text-fg">{list.length}</b> {list.length === 1 ? "index" : "indexes"} · <b className="text-fg">{formatBytes(totalSize)}</b> total
          </span>
        )}
        <Button size="icon" variant="ghost" className="ml-auto" onClick={refresh} title="Refresh"><RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} /></Button>
      </div>
      <div className="scrollbar-thin flex-1 overflow-auto bg-panel">
        {q.isLoading && <div className="p-4"><Spinner /></div>}
        {q.error != null && <div className="p-4"><ErrorBox error={q.error} /></div>}
        {q.data && (
          <table className="w-full border-separate border-spacing-0 text-[12px]">
            <thead className="sticky top-0 z-10 bg-bg-subtle">
              <tr className="text-left text-[11px] text-fg-muted">
                <th className="h-8 border-b px-4 font-semibold">Index</th>
                <th className="h-8 w-[110px] border-b px-3 font-semibold">Type</th>
                <th className="h-8 w-[90px] border-b px-3 font-semibold">Size</th>
                <th className="h-8 w-[170px] border-b px-3 font-semibold">Usage</th>
                <th className="h-8 w-[200px] border-b px-3 font-semibold">Properties</th>
                <th className="h-8 w-[84px] border-b px-3" />
              </tr>
            </thead>
            <tbody>
              {list.map((ix) => {
                const ops = ix.usage ? num(ix.usage.ops) : null;
                return (
                  <tr key={ix.name} className={cn("group hover:bg-bg-subtle", ix.hidden && "opacity-60")}>
                    <td className="h-9 border-b px-4">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 font-mono text-[12px] font-semibold">{ix.name}</span>
                        <span className="flex min-w-0 flex-wrap gap-1">
                          {Object.entries(ix.key).map(([field, dir]) => <KeyChip key={field} field={field} dir={dir} />)}
                        </span>
                      </div>
                    </td>
                    <td className="border-b px-3"><TypeBadge type={indexType(ix)} /></td>
                    <td className="border-b px-3 tabular-nums">{formatBytes(ix.size === null ? null : num(ix.size))}</td>
                    <td className="border-b px-3">
                      {ops === null ? (
                        <span className="text-fg-subtle">—</span>
                      ) : ops === 0 ? (
                        <span className="inline-flex h-[18px] items-center rounded bg-warn-soft px-1.5 text-[10.5px] font-medium text-warn" title="No queries have used this index since the server started">Never used</span>
                      ) : (
                        <div className="flex items-center gap-2" title={ix.usage?.since ? `Counted since ${new Date(ix.usage.since).toLocaleString()}` : undefined}>
                          <span className="w-16 shrink-0 tabular-nums">{formatNumber(ops)} ops</span>
                          <div className="h-1 w-16 overflow-hidden rounded-full bg-bg-muted"><div className="h-full rounded-full bg-accent/80" style={{ width: `${Math.max(4, (ops / maxOps) * 100)}%` }} /></div>
                        </div>
                      )}
                    </td>
                    <td className="border-b px-3">
                      <div className="flex flex-wrap gap-1">
                        {ix.unique && <Badge tone="accent">unique</Badge>}
                        {ix.sparse && <Badge>sparse</Badge>}
                        {ix.expireAfterSeconds !== undefined && <Badge tone="warn">TTL {num(ix.expireAfterSeconds)}s</Badge>}
                        {ix.partialFilterExpression && <span title={toShell(ix.partialFilterExpression).replace(/\s+/g, " ")}><Badge>partial</Badge></span>}
                        {ix.hidden && <Badge tone="warn">hidden</Badge>}
                        {!ix.unique && !ix.sparse && ix.expireAfterSeconds === undefined && !ix.partialFilterExpression && !ix.hidden && <span className="text-fg-subtle">—</span>}
                      </div>
                    </td>
                    <td className="border-b px-3 text-right">
                      {ix.name === "_id_" ? (
                        <span title="The _id index is required and cannot be dropped" className="inline-flex text-fg-subtle"><Lock className="h-3.5 w-3.5" /></span>
                      ) : isAdmin ? (
                        <div className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          <Button size="icon-xs" variant="ghost" title={ix.hidden ? "Unhide" : "Hide (test dropping safely)"} onClick={() => toggleHidden(ix)}>{ix.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</Button>
                          <Button size="icon-xs" variant="ghost" title="Drop index" onClick={() => setDrop(ix.name)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {create && <CreateIndexDialog base={base} onClose={() => setCreate(false)} onDone={refresh} />}
      {drop && <DropIndexDialog base={base} name={drop} onClose={() => setDrop(null)} onDone={refresh} />}
    </div>
  );
}

function KeyChip({ field, dir }: { field: string; dir: unknown }) {
  const d = typeof dir === "object" && dir !== null && "valueOf" in dir ? (dir as { valueOf(): unknown }).valueOf() : dir;
  const label = d === 1 ? "↑" : d === -1 ? "↓" : String(d);
  return (
    <span className="inline-flex h-[18px] items-center gap-1 rounded bg-bg-muted px-1.5 font-mono text-[11px]" title={`${field}: ${String(d)}`}>
      <span className="text-fg">{field}</span>
      <span className={cn("text-[10.5px]", d === 1 || d === -1 ? "text-accent" : "text-fg-muted")}>{label}</span>
    </span>
  );
}

const TYPE_TONE: Record<string, string> = {
  Regular: "bg-bg-muted text-fg-muted", Compound: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  Text: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300", Geospatial: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  Hashed: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", Wildcard: "bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300",
};

function TypeBadge({ type }: { type: string }) {
  return <span className={cn("inline-flex h-[18px] items-center rounded px-1.5 text-[10.5px] font-medium", TYPE_TONE[type] ?? TYPE_TONE.Regular)}>{type}</span>;
}

function indexType(ix: Ix) {
  const vals = Object.values(ix.key).map(String);
  if (vals.includes("text")) return "Text";
  if (vals.includes("2dsphere")) return "Geospatial";
  if (vals.includes("hashed")) return "Hashed";
  if (Object.keys(ix.key).some((k) => k.includes("$**"))) return "Wildcard";
  return Object.keys(ix.key).length > 1 ? "Compound" : "Regular";
}

type KeyType = "1" | "-1" | "text" | "2dsphere" | "hashed";
const KEY_TYPES: { v: KeyType; label: string }[] = [
  { v: "1", label: "Ascending ↑" },
  { v: "-1", label: "Descending ↓" },
  { v: "text", label: "Text" },
  { v: "2dsphere", label: "2dsphere (geo)" },
  { v: "hashed", label: "Hashed" },
];

/** Compass-style builder: one row per field, options as toggles. Sends shell syntax to the API. */
function CreateIndexDialog({ base, onClose, onDone }: { base: string; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<{ field: string; type: KeyType }[]>([{ field: "", type: "1" }]);
  const [name, setName] = useState("");
  const [opt, setOpt] = useState({ unique: false, sparse: false, hidden: false, ttl: false, partial: false, collation: false, name: false });
  const [ttl, setTtl] = useState("3600");
  const [partial, setPartial] = useState("{ status: 'active' }");
  const [collation, setCollation] = useState("{ locale: 'en', strength: 2 }");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // Field-name suggestions from a small sample of real documents.
  const sample = useQuery({
    queryKey: ["index-field-suggest", base],
    queryFn: () => api<{ docs: Document[] }>(`${base}/find`, { query: { limit: 50 } }),
    staleTime: 60_000,
  });
  const suggestions = useMemo(() => {
    const set = new Set<string>();
    const walk = (d: Document, prefix = "") => {
      for (const [k, v] of Object.entries(d)) {
        const path = prefix ? `${prefix}.${k}` : k;
        set.add(path);
        if (v && typeof v === "object" && !Array.isArray(v) && !("_bsontype" in (v as object)) && !(v instanceof Date) && prefix.split(".").length < 3) walk(v as Document, path);
      }
    };
    for (const d of sample.data?.docs ?? []) walk(d);
    return [...set].sort();
  }, [sample.data]);

  const keyText = `{ ${rows.filter((r) => r.field.trim()).map((r) => `${/^[A-Za-z_$][\w$.]*$/.test(r.field.trim()) && !r.field.includes(".") ? r.field.trim() : JSON.stringify(r.field.trim())}: ${r.type === "1" || r.type === "-1" ? r.type : `'${r.type}'`}`).join(", ")} }`;
  const allNamed = rows.every((r) => r.field.trim());
  const ttlInvalid = opt.ttl && rows.length > 1;
  const canSubmit = allNamed && !ttlInvalid && (!opt.ttl || /^\d+$/.test(ttl));
  const setRow = (i: number, patch: Partial<{ field: string; type: KeyType }>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const toggle = (k: keyof typeof opt) => setOpt((o) => ({ ...o, [k]: !o[k] }));

  async function submit() {
    const opts: string[] = [];
    if (opt.name && name.trim()) opts.push(`name: ${JSON.stringify(name.trim())}`);
    if (opt.unique) opts.push("unique: true");
    if (opt.sparse) opts.push("sparse: true");
    if (opt.hidden) opts.push("hidden: true");
    if (opt.ttl) opts.push(`expireAfterSeconds: ${Number(ttl)}`);
    if (opt.partial && partial.trim()) opts.push(`partialFilterExpression: ${partial}`);
    if (opt.collation && collation.trim()) opts.push(`collation: ${collation}`);
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ name: string }>(`${base}/indexes`, { body: { keys: keyText, options: `{ ${opts.join(", ")} }` } });
      toast.success(`Index ${r.name} created`);
      onDone();
      onClose();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Create index"
      width="max-w-xl"
      footer={
        <>
          <code className="mr-auto max-w-[60%] truncate rounded bg-bg-muted px-2 py-1 font-mono text-[11px] text-fg-muted" title={keyText}>{keyText}</code>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!canSubmit} onClick={submit}>Create index</Button>
        </>
      }
    >
      <div className="space-y-4 text-[12.5px]">
        <section>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Index fields</p>
          <datalist id="ma-index-fields">{suggestions.map((f) => <option key={f} value={f} />)}</datalist>
          <div className="space-y-1.5">
            {rows.map((r, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Input list="ma-index-fields" placeholder="field name, e.g. email or profile.city" value={r.field} onChange={(e) => setRow(i, { field: e.target.value })} autoFocus={i === 0} className="flex-1 font-mono text-[12px]" />
                <Select value={r.type} onChange={(e) => setRow(i, { type: e.target.value as KeyType })} className="w-40">
                  {KEY_TYPES.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
                </Select>
                <Button size="icon" variant="ghost" title="Remove field" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
          </div>
          <Button variant="ghost" className="mt-1.5 text-accent" onClick={() => setRows((r) => [...r, { field: "", type: "1" }])}><Plus className="h-3.5 w-3.5" />Add field</Button>
        </section>

        <section>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Options</p>
          <div className="divide-y rounded-md border">
            <OptRow on={opt.unique} onToggle={() => toggle("unique")} title="Unique" hint="Reject documents with a duplicate value" />
            <OptRow on={opt.sparse} onToggle={() => toggle("sparse")} title="Sparse" hint="Only index documents that have the field" />
            <OptRow on={opt.hidden} onToggle={() => toggle("hidden")} title="Create hidden" hint="Build it now, let queries use it later" />
            <OptRow on={opt.ttl} onToggle={() => toggle("ttl")} title="TTL (auto-delete)" hint="Delete documents N seconds after the date in this field">
              <div className="flex items-center gap-2">
                <Input value={ttl} onChange={(e) => setTtl(e.target.value.replace(/\D/g, ""))} className="w-32 tabular-nums" inputMode="numeric" />
                <span className="text-fg-muted">seconds</span>
                {ttlInvalid && <span className="text-[11px] text-danger">TTL works on a single date field only</span>}
              </div>
            </OptRow>
            <OptRow on={opt.partial} onToggle={() => toggle("partial")} title="Partial filter" hint="Only index documents matching a filter">
              <div className="ma-editor overflow-hidden rounded-md border border-border-strong"><CodeEditor value={partial} onChange={setPartial} oneLine /></div>
            </OptRow>
            <OptRow on={opt.collation} onToggle={() => toggle("collation")} title="Collation" hint="Language rules, e.g. case-insensitive matching">
              <div className="ma-editor overflow-hidden rounded-md border border-border-strong"><CodeEditor value={collation} onChange={setCollation} oneLine /></div>
            </OptRow>
            <OptRow on={opt.name} onToggle={() => toggle("name")} title="Custom name" hint="Otherwise named automatically, e.g. email_1">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="my_index" className="font-mono text-[12px]" />
            </OptRow>
          </div>
        </section>
        {err != null && <ErrorBox error={err} />}
      </div>
    </Dialog>
  );
}

function OptRow({ on, onToggle, title, hint, children }: { on: boolean; onToggle: () => void; title: string; hint: string; children?: React.ReactNode }) {
  return (
    <div className="px-3 py-2">
      <label className="flex cursor-pointer items-center gap-3">
        <span className={cn("relative h-4 w-7 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-border-strong")}>
          <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all", on ? "left-3.5" : "left-0.5")} />
          <input type="checkbox" checked={on} onChange={onToggle} className="sr-only" />
        </span>
        <span className="font-medium">{title}</span>
        <span className="truncate text-[11.5px] text-fg-subtle">{hint}</span>
      </label>
      {on && children && <div className="mt-2 pl-10">{children}</div>}
    </div>
  );
}

function DropIndexDialog({ base, name, onClose, onDone }: { base: string; name: string; onClose: () => void; onDone: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  async function submit() {
    setBusy(true);
    try {
      await api(`${base}/indexes`, { method: "DELETE", body: { name } });
      toast.success(`Index ${name} dropped`);
      onDone();
      onClose();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Drop index" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={confirm !== name} onClick={submit}>Drop index</Button></>}>
      <div className="space-y-2 text-xs">
        <p>Queries that use <b className="font-mono">{name}</b> may become slow. Tip: hide the index first to test.</p>
        <p>Type <b className="font-mono">{name}</b> to confirm:</p>
        <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus />
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
