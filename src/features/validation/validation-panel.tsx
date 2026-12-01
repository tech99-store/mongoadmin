"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RotateCcw, Save, ShieldCheck, ShieldOff, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "bson";
import { api, collPath } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { Empty, ErrorBox, Spinner } from "@/components/ui/misc";
import { cn, num } from "@/lib/utils";
import { can, type Role } from "@/features/shell/use-me";
import { toShell } from "@/features/documents/bson-format";
import { FoldProvider, JsonView, type FoldCommand } from "@/features/documents/json-view";

const TEMPLATE = `{
  $jsonSchema: {
    bsonType: 'object',
    required: ['name'],
    properties: {
      name: { bsonType: 'string', description: 'must be a string' }
    }
  }
}`;

type Action = "error" | "warn";
type Level = "off" | "moderate" | "strict";
interface Current { validator: Document; validationLevel: Level; validationAction: Action }
interface TestResult { sampled: unknown; passedCount: unknown; failedCount: unknown; passed: Document[]; failed: Document[] }

const ACTION_HINT: Record<Action, string> = { error: "Invalid writes are rejected", warn: "Invalid writes are allowed but logged" };
const LEVEL_HINT: Record<Level, string> = { off: "Rules are not checked", moderate: "Only checks documents that already pass", strict: "Checks every insert and update" };

export function ValidationPanel({ cid, db, coll, role }: { cid: string; db: string; coll: string; role: Role | null }) {
  const base = collPath(cid, db, coll);
  const qc = useQueryClient();
  const cur = useQuery({ queryKey: ["validation", cid, db, coll], queryFn: () => api<Current>(`${base}/validation`) });
  const [text, setText] = useState("");
  const [level, setLevel] = useState<Level>("strict");
  const [action, setAction] = useState<Action>("error");
  const [test, setTest] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"passed" | "failed">("failed");
  const userPicked = useRef(false);
  const pickTab = (t: "passed" | "failed") => { userPicked.current = true; setTab(t); };
  const isAdmin = can(role, "admin");

  const hasRules = !!cur.data && Object.keys(cur.data.validator).length > 0;
  const savedText = useMemo(() => (hasRules && cur.data ? toShell(cur.data.validator) : TEMPLATE), [cur.data, hasRules]);

  function revert() {
    if (!cur.data) return;
    setText(savedText);
    setLevel(cur.data.validationLevel);
    setAction(cur.data.validationAction);
  }
  useEffect(revert, [cur.data, savedText]);

  // With no rules saved yet, the starter template itself is something new to apply.
  const dirty = !!cur.data && (!hasRules || text !== savedText || level !== cur.data.validationLevel || action !== cur.data.validationAction);

  // Live preview against a random sample (debounced).
  useEffect(() => {
    if (!text) return;
    setTesting(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<TestResult>(`${base}/validation`, { body: { validator: text } });
        setTest(r);
        setErr(null);
        // Show failures first (that is what you want to inspect), unless the user picked a tab.
        if (!userPicked.current) setTab(num(r.failedCount) > 0 ? "failed" : "passed");
      } catch (e) {
        setErr(e);
        setTest(null);
      } finally {
        setTesting(false);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [text, base]);

  async function save() {
    setBusy(true);
    try {
      await api(`${base}/validation`, { method: "PUT", body: { validator: text, validationLevel: level, validationAction: action } });
      toast.success("Validation rules applied");
      await qc.invalidateQueries({ queryKey: ["validation", cid, db, coll] });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  if (cur.isLoading) return <div className="p-6"><Spinner /></div>;

  const passedCount = num(test?.passedCount ?? 0);
  const failedCount = num(test?.failedCount ?? 0);
  const sampled = num(test?.sampled ?? 0);
  const active = hasRules && cur.data?.validationLevel !== "off";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="flex h-11 shrink-0 items-center gap-4 border-b px-3">
        <span className={cn("inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium", active ? "bg-accent-soft text-accent" : "bg-bg-muted text-fg-muted")}>
          {active ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          {active ? "Rules active" : hasRules ? "Rules off" : "No rules yet"}
        </span>
        <Seg label="Action" value={action} onChange={setAction} disabled={!isAdmin} hint={ACTION_HINT[action]} options={[["error", "Error"], ["warn", "Warn"]]} />
        <Seg label="Level" value={level} onChange={setLevel} disabled={!isAdmin} hint={LEVEL_HINT[level]} options={[["off", "Off"], ["moderate", "Moderate"], ["strict", "Strict"]]} />
        {isAdmin && (
          <div className="ml-auto flex items-center gap-1.5">
            {dirty && hasRules && <span className="text-[11px] text-warn">Unsaved changes</span>}
            <Button onClick={revert} disabled={!dirty || (!hasRules && text === savedText)}><RotateCcw className="h-3.5 w-3.5" />Revert</Button>
            <Button variant="primary" loading={busy} disabled={!dirty} onClick={save}><Save className="h-3.5 w-3.5" />Apply rules</Button>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Editor */}
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
          <div className="ma-editor ma-editor-fill min-h-0 flex-1 overflow-hidden rounded-md border border-border-strong focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
            <CodeEditor value={text} onChange={setText} readOnly={!isAdmin} className="h-full" />
          </div>
          {err != null && <ErrorBox error={err} />}
          {!isAdmin && <p className="text-[11px] text-fg-subtle">Read-only: changing validation rules needs the admin role.</p>}
        </div>

        {/* Preview */}
        <aside className="flex w-[42%] min-w-[320px] max-w-[560px] flex-col border-l bg-bg-subtle">
          <div className="border-b bg-panel px-3 py-2.5">
            <p className="text-[12px] font-semibold">Preview on sample data</p>
            <p className="mt-0.5 text-[11px] text-fg-muted">
              {testing && !test ? "Checking…" : sampled === 0 ? "This collection has no documents to test." : <>Of <b className="text-fg">{sampled}</b> random documents: <b className="text-accent">{passedCount} pass</b>, <b className={failedCount ? "text-danger" : "text-fg"}>{failedCount} fail</b>{testing && " · updating…"}</>}
            </p>
            {sampled > 0 && (
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-bg-muted">
                <div className="bg-accent" style={{ width: `${(passedCount / sampled) * 100}%` }} />
                <div className="bg-danger" style={{ width: `${(failedCount / sampled) * 100}%` }} />
              </div>
            )}
            <div className="mt-2.5 flex gap-1">
              <TabBtn active={tab === "failed"} onClick={() => pickTab("failed")} icon={<XCircle className="h-3.5 w-3.5 text-danger" />} label="Failed" count={failedCount} />
              <TabBtn active={tab === "passed"} onClick={() => pickTab("passed")} icon={<CheckCircle2 className="h-3.5 w-3.5 text-accent" />} label="Passed" count={passedCount} />
            </div>
          </div>
          <div className="scrollbar-thin flex-1 space-y-2 overflow-auto p-3">
            {!test ? (
              testing ? <Spinner /> : null
            ) : (tab === "passed" ? test.passed : test.failed).length === 0 ? (
              <Empty title={tab === "failed" ? "No sampled document breaks these rules" : "No sampled document passes these rules"} />
            ) : (
              (tab === "passed" ? test.passed : test.failed).map((d, i) => <SampleCard key={i} doc={d} ok={tab === "passed"} />)
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

const COLLAPSED: FoldCommand = { mode: "collapse", n: 1 };

function SampleCard({ doc, ok }: { doc: Document; ok: boolean }) {
  const id = doc._id as { toHexString?: () => string } | undefined;
  const idText = id?.toHexString ? id.toHexString() : String(doc._id ?? "");
  return (
    <div className="overflow-hidden rounded-md border bg-panel">
      <div className="flex items-center gap-1.5 border-b bg-bg-subtle px-2.5 py-1 text-[11px]">
        {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> : <XCircle className="h-3.5 w-3.5 text-danger" />}
        <span className={cn("font-medium", ok ? "text-accent" : "text-danger")}>{ok ? "Passes" : "Fails"}</span>
        <span className="ml-auto truncate font-mono text-fg-subtle" title={idText}>{idText}</span>
      </div>
      {/* Nested values start collapsed so each sample stays short. */}
      <div className="py-1.5 pl-1 pr-2.5">
        <FoldProvider command={COLLAPSED}><JsonView value={doc} bare /></FoldProvider>
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label, count }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; count: number }) {
  return (
    <button onClick={onClick} className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors", active ? "bg-bg-muted font-medium text-fg" : "text-fg-muted hover:bg-bg-muted/60 hover:text-fg")}>
      {icon}{label}<span className="rounded bg-panel px-1 text-[10.5px] tabular-nums text-fg-muted">{count}</span>
    </button>
  );
}

function Seg<T extends string>({ label, value, onChange, options, disabled, hint }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][]; disabled?: boolean; hint: string }) {
  return (
    <div className="flex items-center gap-2" title={hint}>
      <span className="text-[11px] font-medium text-fg-subtle">{label}</span>
      <div className="flex rounded-md bg-bg-muted p-0.5">
        {options.map(([v, l]) => (
          <button
            key={v}
            disabled={disabled}
            onClick={() => onChange(v)}
            className={cn("h-6 rounded px-2.5 text-[12px] transition-colors disabled:cursor-not-allowed", value === v ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
