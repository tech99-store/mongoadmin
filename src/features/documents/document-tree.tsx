"use client";
import { memo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { isContainer, kindOf, preview, TYPE_CLASS } from "./bson-format";

const INITIAL_FIELDS = 25;

/** Read-only expandable field tree (Compass list view). Collapsed nested values render nothing until opened. */
export const DocumentTree = memo(function DocumentTree({ value, depth = 0, expandAll = false }: { value: Record<string, unknown> | unknown[]; depth?: number; expandAll?: boolean }) {
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value);
  const [limit, setLimit] = useState(INITIAL_FIELDS);
  const visible = entries.slice(0, limit);
  return (
    <div className={cn("font-mono text-[12px] leading-[19px]", depth > 0 && "ml-[18px] border-l pl-1.5")}>
      {visible.map(([k, v]) => <Field key={k} name={k} value={v} depth={depth} isIndex={Array.isArray(value)} expandAll={expandAll} />)}
      {entries.length > visible.length && (
        <button onClick={() => setLimit((n) => n + 500)} className="text-[11px] text-accent hover:underline">Show {Math.min(500, entries.length - visible.length)} more of {entries.length - visible.length}</button>
      )}
    </div>
  );
});

function Field({ name, value, depth, isIndex, expandAll }: { name: string; value: unknown; depth: number; isIndex: boolean; expandAll: boolean }) {
  const [open, setOpen] = useState(expandAll && depth < 3);
  const kind = kindOf(value);
  const container = isContainer(value);
  return (
    <div>
      <div className="group/field flex min-w-0 items-start gap-1 rounded px-0.5 hover:bg-bg-muted/70">
        {container ? (
          <button onClick={() => setOpen((o) => !o)} className="mt-[2.5px] text-fg-subtle hover:text-fg">
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}
        <span className={cn("shrink-0", isIndex ? "text-fg-subtle" : "t-key font-semibold")}>{name}</span>
        <span className="shrink-0 text-fg-subtle">:</span>
        <span className={cn("min-w-0 break-all", TYPE_CLASS[kind] ?? "text-fg-muted")} title={kind}>
          {container ? <button onClick={() => setOpen((o) => !o)} className="text-fg-muted hover:text-fg">{preview(value)}</button> : preview(value)}
        </span>
        <span className="ml-1 hidden shrink-0 text-[10px] text-fg-subtle group-hover/field:inline">{kind}</span>
      </div>
      {container && open && <DocumentTree value={value as Record<string, unknown>} depth={depth + 1} expandAll={expandAll} />}
    </div>
  );
}
