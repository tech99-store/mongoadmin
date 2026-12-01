"use client";
import { useState } from "react";
import { toast } from "sonner";
import { EJSON } from "bson";
import { api, collPath } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { ErrorBox } from "@/components/ui/misc";
import { formatNumber, num } from "@/lib/utils";

type Scope = { cid: string; db: string; coll: string };

/** Export current query (or whole collection) as JSON or CSV. Streamed by the server. */
export function ExportDialog({ scope, query, total, onClose }: { scope: Scope; query: { filter: string; project: string; sort: string }; total: number | null; onClose: () => void }) {
  const [useQuery, setUseQuery] = useState(!!(query.filter || query.project || query.sort));
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [fields, setFields] = useState("");
  const [limit, setLimit] = useState("");
  function start() {
    const url = new URL(`${collPath(scope.cid, scope.db, scope.coll)}/export`, window.location.origin);
    url.searchParams.set("format", format);
    if (useQuery) {
      if (query.filter) url.searchParams.set("filter", query.filter);
      if (query.project) url.searchParams.set("project", query.project);
      if (query.sort) url.searchParams.set("sort", query.sort);
    }
    if (fields && format === "csv") url.searchParams.set("fields", fields);
    if (limit) url.searchParams.set("limit", limit);
    const a = document.createElement("a");
    a.href = url.toString();
    a.click();
    toast.success("Export started — your browser is downloading the file");
    onClose();
  }
  return (
    <Dialog open onClose={onClose} title={`Export ${scope.coll}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={start}>Export</Button></>}>
      <div className="space-y-3 text-xs">
        <label className="flex items-center gap-2"><input type="radio" checked={useQuery} onChange={() => setUseQuery(true)} disabled={!(query.filter || query.project || query.sort)} />Export the current query result</label>
        <label className="flex items-center gap-2"><input type="radio" checked={!useQuery} onChange={() => setUseQuery(false)} />Export the full collection{total !== null ? ` (${formatNumber(total)} documents)` : ""}</label>
        <Field label="File type">
          <Select value={format} onChange={(e) => setFormat(e.target.value as "json" | "csv")}>
            <option value="json">JSON (Extended JSON — keeps types)</option>
            <option value="csv">CSV</option>
          </Select>
        </Field>
        {format === "csv" && <Field label="Fields (optional, comma separated)" hint="Empty = all fields found in the data. Nested fields use dots, e.g. profile.city"><Input value={fields} onChange={(e) => setFields(e.target.value)} placeholder="name,email,profile.city" /></Field>}
        <Field label="Max documents (optional)"><Input value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} placeholder="All" /></Field>
      </div>
    </Dialog>
  );
}

/** Import JSON / NDJSON / CSV into the collection. */
export function ImportDialog({ scope, onClose, onDone }: { scope: Scope; onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [stop, setStop] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<{ total: number; inserted: number; errors: string[] } | null>(null);
  async function submit() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("format", file.name.toLowerCase().endsWith(".csv") ? "csv" : "json");
      fd.set("stopOnError", String(stop));
      const res = await fetch(`${collPath(scope.cid, scope.db, scope.coll)}/import`, { method: "POST", body: fd, credentials: "same-origin" });
      const data = EJSON.parse(await res.text(), { relaxed: false }) as { error?: string; total: unknown; inserted: unknown; errors?: string[] };
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      const r = { total: num(data.total), inserted: num(data.inserted), errors: data.errors ?? [] };
      setResult(r);
      toast.success(`Imported ${formatNumber(r.inserted)} of ${formatNumber(r.total)} documents`);
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Import into ${scope.coll}`} footer={<><Button onClick={onClose}>{result ? "Done" : "Cancel"}</Button>{!result && <Button variant="primary" loading={busy} disabled={!file} onClick={submit}>Import</Button>}</>}>
      <div className="space-y-3 text-xs">
        <Field label="File" hint="JSON array, newline-delimited JSON, or CSV with a header row. Max 200 MB.">
          <input type="file" accept=".json,.ndjson,.jsonl,.csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
        </Field>
        <label className="flex items-center gap-2"><input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />Stop on first error</label>
        {result && (
          <div className="rounded-md border bg-bg-subtle p-3">
            <p className="font-medium">Inserted {formatNumber(result.inserted)} of {formatNumber(result.total)} documents.</p>
            {result.errors.map((e, i) => <p key={i} className="mt-1 text-danger">{e}</p>)}
          </div>
        )}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
