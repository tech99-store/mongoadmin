"use client";
import { useEffect, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { toast } from "sonner";
import type { Document } from "bson";
import { api, collPath } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { Input } from "@/components/ui/input";
import { formatNumber, num } from "@/lib/utils";
import { toShell } from "./bson-format";

type Scope = { cid: string; db: string; coll: string };

const SNIPPETS: { label: string; text: string }[] = [
  { label: "ObjectId()", text: "ObjectId()" },
  { label: "ISODate()", text: "ISODate()" },
  { label: "NumberLong()", text: "NumberLong('0')" },
  { label: "NumberDecimal()", text: "NumberDecimal('0.00')" },
  { label: "UUID()", text: "UUID()" },
];

/** Insert one document `{...}` or many `[{...}, {...}]` in shell syntax. */
export function InsertDialog({ scope, initial, onClose, onDone }: { scope: Scope; initial: string; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState(initial);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const view = useRef<EditorView | null>(null);
  const many = text.trim().startsWith("[");

  function insertSnippet(snippet: string) {
    const v = view.current;
    if (!v) return;
    v.dispatch(v.state.replaceSelection(snippet));
    v.focus();
  }

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ insertedCount: unknown }>(`${collPath(scope.cid, scope.db, scope.coll)}/docs`, { body: { text } });
      toast.success(`Inserted ${num(r.insertedCount)} document(s)`);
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
      width="max-w-2xl"
      title={
        <span className="flex items-center gap-2">
          Insert {many ? "documents" : "document"}
          <span className="rounded bg-bg-muted px-1.5 py-0.5 font-mono text-[11px] font-normal text-fg-muted">{scope.db}.{scope.coll}</span>
        </span>
      }
      footer={
        <>
          <span className="mr-auto flex items-center gap-1 text-[11px] text-fg-subtle">
            <kbd className="rounded border bg-bg-subtle px-1 font-sans">⌘</kbd><kbd className="rounded border bg-bg-subtle px-1 font-sans">Enter</kbd> to insert
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={submit}>Insert</Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-0.5 text-[11px] text-fg-muted" title="Type one document { } or an array [{ }, { }] to insert many">Insert type</span>
        {SNIPPETS.map((s) => (
          <button key={s.label} type="button" onClick={() => insertSnippet(s.text)} className="rounded border bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-fg-muted transition-colors hover:border-accent hover:text-accent">
            {s.label}
          </button>
        ))}
      </div>
      <div className="ma-editor overflow-hidden rounded-md border border-border-strong focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
        <CodeEditor value={text} onChange={setText} onRun={submit} minHeight="260px" maxHeight="55vh" onReady={(v) => {
          view.current = v;
          // Start typing inside the empty object (new doc) or just before the closing brace (clone).
          const doc = v.state.doc.toString();
          const blank = doc.match(/^\{\n(\s*)\n\}$/);
          const pos = blank ? 2 + blank[1].length : Math.max(0, doc.lastIndexOf("}") - 1);
          v.dispatch({ selection: { anchor: pos } });
          v.focus();
        }} />
      </div>
      {err != null && <div className="mt-3"><ErrorBox error={err} /></div>}
    </Dialog>
  );
}

/** Bulk update / delete with a required preview of how many documents match. */
export function BulkDialog({ scope, op, filter: initialFilter, onClose, onDone }: { scope: Scope; op: "update" | "delete"; filter: string; onClose: () => void; onDone: () => void }) {
  const [filter, setFilter] = useState(initialFilter || "{}");
  const [update, setUpdate] = useState("{ $set: { } }");
  const [preview, setPreview] = useState<{ matched: number; sample?: Document[] } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState("");
  const base = collPath(scope.cid, scope.db, scope.coll);

  useEffect(() => {
    setPreview(null);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ matched: unknown; sample?: Document[] }>(`${base}/bulk`, { body: { op, filter, update, dryRun: true } });
        setPreview({ matched: num(r.matched), sample: r.sample });
        setErr(null);
      } catch (e) {
        setErr(e);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [filter, update, op, base]);

  const needsConfirm = op === "delete" || (preview?.matched ?? 0) > 1000;
  async function run() {
    setBusy(true);
    try {
      const r = await api<Record<string, unknown>>(`${base}/bulk`, { body: { op, filter, update, dryRun: false } });
      toast.success(op === "delete" ? `Deleted ${num(r.deleted)} document(s)` : `Updated ${num(r.modified)} of ${num(r.matched)} matched`);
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
      width="max-w-2xl"
      title={op === "delete" ? "Delete documents" : "Update documents"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={op === "delete" ? "danger" : "primary"} loading={busy} disabled={!preview || preview.matched === 0 || (needsConfirm && confirm !== String(preview.matched))} onClick={run}>
            {op === "delete" ? `Delete ${preview ? formatNumber(preview.matched) : ""} documents` : `Update ${preview ? formatNumber(preview.matched) : ""} documents`}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <p className="mb-1 text-xs font-medium text-fg-muted">Filter</p>
          <div className="rounded-md border"><CodeEditor value={filter} onChange={setFilter} minHeight="40px" /></div>
        </div>
        {op === "update" && (
          <div>
            <p className="mb-1 text-xs font-medium text-fg-muted">Update (operators like $set, $unset, $inc, or a pipeline)</p>
            <div className="rounded-md border"><CodeEditor value={update} onChange={setUpdate} minHeight="80px" /></div>
          </div>
        )}
        <div className="rounded-md border bg-bg-subtle px-3 py-2 text-xs">
          {preview ? <b>{formatNumber(preview.matched)} document(s) match this filter.</b> : err ? null : <Spinner className="h-3.5 w-3.5" />}
          {preview?.sample?.slice(0, 2).map((d, i) => <pre key={i} className="mt-2 max-h-32 overflow-auto font-mono text-[11px] text-fg-muted">{toShell(d)}</pre>)}
        </div>
        {needsConfirm && preview && preview.matched > 0 && (
          <div className="space-y-1 text-xs">
            <p>Type <b>{preview.matched}</b> to confirm:</p>
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        )}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
