"use client";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Braces, Copy, ListTree, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Input } from "@/components/ui/input";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { DocumentTree } from "@/features/documents/document-tree";
import { JsonView } from "@/features/documents/json-view";

interface Entry { id: number; at: number; user_email: string | null; action: string; connection_id: string | null; db: string | null; coll: string | null; detail: string | null; ip: string }

const PANEL_MIN = 360;
const isDanger = (a: string) => /drop|delete|failed|kill|wipe|revoke/.test(a);

export default function AuditPage() {
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ entries: Entry[] }>("/api/admin/audit"), refetchInterval: 10_000 });
  const [filter, setFilter] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const f = filter.toLowerCase();
  const rows = (q.data?.entries ?? []).filter((e) => !f || [e.user_email, e.action, e.db, e.coll, e.detail].some((x) => x?.toLowerCase().includes(f)));
  const open = rows.find((e) => Number(e.id) === sel) ?? null;

  return (
    <>
      <PageHeader crumbs={[{ label: "Admin" }, { label: "Audit log" }]} actions={<Input className="h-7 w-64 text-xs" placeholder="Filter by user, action, database…" value={filter} onChange={(e) => setFilter(e.target.value)} />} />
      <div className="flex min-h-0 flex-1">
        <div className="scrollbar-thin min-w-0 flex-1 overflow-auto p-6">
          {q.isLoading && <Spinner />}
          <ErrorBox error={q.error} />
          <table className="w-full overflow-hidden rounded-lg border text-xs">
            <thead className="bg-bg-muted text-left text-[11px] text-fg-muted"><tr>{["Time", "User", "Action", "Where", "Details", "IP"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((e) => {
                const on = Number(e.id) === sel;
                return (
                  <tr key={e.id} onClick={() => setSel(on ? null : Number(e.id))} className={cn("cursor-pointer border-t", on ? "bg-accent-soft shadow-[inset_3px_0_0_var(--accent)]" : "bg-panel hover:bg-bg-subtle")}>
                    <td className="whitespace-nowrap px-3 py-2 text-fg-muted">{new Date(Number(e.at)).toLocaleString()}</td>
                    <td className="whitespace-nowrap px-3 py-2">{e.user_email ?? "—"}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2 font-mono", isDanger(e.action) && "text-danger")}>{e.action}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">{[e.db, e.coll].filter(Boolean).join(".") || "—"}</td>
                    <td className="w-[40%] max-w-0 truncate px-3 py-2 font-mono text-[11px] text-fg-muted">{e.detail ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-fg-subtle">{e.ip}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {open && <DetailPanel e={open} onClose={() => setSel(null)} />}
      </div>
    </>
  );
}

/** Right side panel for one entry (same look as the table view's cell panel). Drag the left edge to resize. */
function DetailPanel({ e, onClose }: { e: Entry; onClose: () => void }) {
  const [w, setW] = useState(() => { try { return Math.max(PANEL_MIN, Number(localStorage.getItem("ma-audit-w")) || 440); } catch { return 440; } });
  const [mode, setModeState] = useState<"tree" | "raw">(() => { try { return localStorage.getItem("ma-panel-mode") === "raw" ? "raw" : "tree"; } catch { return "tree"; } });
  const setMode = (m: "tree" | "raw") => { setModeState(m); try { localStorage.setItem("ma-panel-mode", m); } catch {} };
  let detail: unknown = e.detail;
  try { detail = e.detail ? JSON.parse(e.detail) : null; } catch {}
  const isObj = !!detail && typeof detail === "object";

  function startResize(ev: React.PointerEvent) {
    ev.preventDefault();
    const aside = (ev.currentTarget as HTMLElement).parentElement!;
    const startX = ev.clientX, startW = aside.offsetWidth, max = window.innerWidth * 0.7;
    let next = startW, frame = 0;
    const move = (m: PointerEvent) => {
      next = Math.round(Math.min(max, Math.max(PANEL_MIN, startW + startX - m.clientX)));
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; aside.style.width = `${next}px`; });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      document.body.style.cursor = ""; document.body.style.userSelect = "";
      setW(next); try { localStorage.setItem("ma-audit-w", String(next)); } catch {}
    };
    document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  const fields: [string, string][] = [
    ["Time", new Date(Number(e.at)).toLocaleString()],
    ["User", e.user_email ?? "—"],
    ["Action", e.action],
    ["Where", [e.db, e.coll].filter(Boolean).join(".") || "—"],
    ["Connection", e.connection_id ?? "—"],
    ["IP", e.ip || "—"],
  ];

  return (
    <aside style={{ width: w }} className="relative flex max-w-[70vw] shrink-0 flex-col border-l bg-panel">
      <span role="separator" aria-orientation="vertical" title="Drag to resize · double-click to reset" onPointerDown={startResize}
        onDoubleClick={() => { setW(PANEL_MIN); try { localStorage.setItem("ma-audit-w", String(PANEL_MIN)); } catch {} }}
        className="absolute -left-[5px] top-0 z-20 h-full w-[10px] cursor-col-resize after:absolute after:left-[4px] after:top-0 after:h-full after:w-[2px] after:bg-transparent hover:after:bg-accent" />
      <div className="flex h-10 shrink-0 items-center gap-1 border-b bg-bg-subtle px-3">
        <span className="min-w-0 flex-1 truncate text-[12px]"><span className="text-fg-subtle">Audit › </span><b className={cn("font-mono", isDanger(e.action) && "text-danger")}>{e.action}</b></span>
        {isObj && (
          <div className="flex items-center rounded-md bg-bg-muted p-0.5">
            {([["tree", "Tree view", <ListTree key="t" className="h-3.5 w-3.5" />], ["raw", "Raw JSON", <Braces key="r" className="h-3.5 w-3.5" />]] as const).map(([m, label, icon]) => (
              <button key={m} title={label} aria-label={label} onClick={() => setMode(m)} className={cn("flex h-6 w-6 items-center justify-center rounded transition-colors", mode === m ? "bg-panel text-fg shadow-sm" : "text-fg-subtle hover:text-fg")}>{icon}</button>
            ))}
          </div>
        )}
        <button title="Copy details" onClick={() => { void navigator.clipboard.writeText(isObj ? JSON.stringify(detail, null, 2) : String(e.detail ?? "")); toast.success("Copied"); }} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><Copy className="h-3.5 w-3.5" /></button>
        <button title="Close" onClick={onClose} className="flex h-6 w-6 items-center justify-center rounded text-fg-muted hover:bg-bg-muted hover:text-fg"><X className="h-3.5 w-3.5" /></button>
      </div>
      <div className="scrollbar-thin flex-1 overflow-auto">
        <dl className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-1.5 border-b px-3 py-3 text-[12px]">
          {fields.map(([k, v]) => (<Fragment key={k}><dt className="text-fg-subtle">{k}</dt><dd className="min-w-0 break-all font-mono text-[11.5px]">{v}</dd></Fragment>))}
        </dl>
        <div className="p-3">
          <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Details</p>
          {!isObj ? (
            <p className="whitespace-pre-wrap break-all font-mono text-[12px] text-fg-muted">{e.detail ?? "No details"}</p>
          ) : mode === "tree" ? (
            <DocumentTree value={detail as Record<string, unknown>} expandAll />
          ) : (
            <JsonView value={detail} />
          )}
        </div>
      </div>
    </aside>
  );
}
