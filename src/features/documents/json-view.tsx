"use client";
import { createContext, memo, useContext, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { kindOf, toShell } from "./bson-format";
import { ShellHighlight } from "./shell-highlight";

/**
 * Expand/collapse command broadcast to every node below it. `n` increments on each command,
 * so pressing "Collapse all" twice still re-applies after the user opened nodes by hand.
 */
export interface FoldCommand { mode: "expand" | "collapse"; n: number }
const FoldCtx = createContext<FoldCommand>({ mode: "expand", n: 0 });

export const useFoldCommand = () => useContext(FoldCtx);

export function FoldProvider({ command, children }: { command: FoldCommand; children: React.ReactNode }) {
  return <FoldCtx.Provider value={command}>{children}</FoldCtx.Provider>;
}

/** Entries rendered per level before a "show more" button (keeps huge arrays from freezing the page). */
const PAGE = 100;

const keyText = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

/** Collapsible mongosh-style JSON for one document. Leaves are highlighted with the same palette as the list view. */
/** `collapseRoot`: let "Collapse all" fold the top level too (used in the side panel). */
export const JsonView = memo(function JsonView({ value, collapseRoot = false, bare = false }: { value: unknown; collapseRoot?: boolean; bare?: boolean }) {
  // `bare`: list the top-level fields directly, without the outer { } and its indent (compact cards).
  if (bare && value && typeof value === "object" && !Array.isArray(value) && kindOf(value) === "Object") {
    const entries = Object.entries(value as object);
    return (
      <div className="font-mono text-[12px] leading-[18px] text-fg">
        {entries.map(([k, v], i) => <Node key={k} name={k} value={v} depth={1} last={i === entries.length - 1} />)}
      </div>
    );
  }
  return (
    <div className="font-mono text-[12px] leading-[18px] text-fg">
      <Node value={value} depth={0} last keepOpen={!collapseRoot} />
    </div>
  );
});

function Node({ name, value, depth, last, keepOpen = false }: { name?: string; value: unknown; depth: number; last: boolean; keepOpen?: boolean }) {
  const cmd = useContext(FoldCtx);
  const kind = kindOf(value);
  const container = kind === "Object" || kind === "Array";
  const [open, setOpen] = useState(cmd.mode === "expand" || keepOpen);
  const [shown, setShown] = useState(PAGE);
  // Apply expand/collapse-all commands (root always stays open so the document is visible).
  useEffect(() => { setOpen(cmd.mode === "expand" || keepOpen); }, [cmd, keepOpen]);

  const comma = last ? "" : <span className="text-fg-subtle">,</span>;
  const label = name !== undefined && (
    <>
      <span className="t-key font-semibold">{keyText(name)}</span>
      <span className="text-fg-subtle">: </span>
    </>
  );

  if (!container) {
    return (
      <div className="pl-4">
        {label}
        <ShellHighlight text={toShell(value)} />
        {comma}
      </div>
    );
  }

  const isArr = kind === "Array";
  const entries: [string | undefined, unknown][] = isArr ? (value as unknown[]).map((v) => [undefined, v]) : Object.entries(value as object);
  const [o, c] = isArr ? ["[", "]"] : ["{", "}"];
  const count = entries.length;
  const toggle = (
    <button
      onClick={() => setOpen((x) => !x)}
      aria-label={open ? "Collapse" : "Expand"}
      className="absolute left-0 top-[2px] flex h-3.5 w-3.5 items-center justify-center rounded text-fg-subtle hover:bg-bg-muted hover:text-fg"
    >
      <ChevronRight className={cn("h-3 w-3 transition-transform duration-100", open && "rotate-90")} />
    </button>
  );

  if (count === 0) {
    return <div className="pl-4">{label}<span className="text-fg-subtle">{o}{c}</span>{comma}</div>;
  }

  if (!open) {
    return (
      <div className="relative pl-4">
        {toggle}
        {label}
        <button onClick={() => setOpen(true)} className="rounded px-0.5 text-fg-subtle hover:bg-bg-muted hover:text-fg">
          {o} … {c}
        </button>
        <span className="ml-1.5 font-sans text-[10.5px] text-fg-subtle">{count} {isArr ? (count === 1 ? "item" : "items") : count === 1 ? "field" : "fields"}</span>
        {comma}
      </div>
    );
  }

  return (
    <div className="relative pl-4">
      {toggle}
      {label}
      <span className="text-fg-subtle">{o}</span>
      <div className="border-l border-transparent hover:border-border">
        {entries.slice(0, shown).map(([k, v], i) => <Node key={k ?? i} name={k} value={v} depth={depth + 1} last={i === count - 1} />)}
        {count > shown && (
          <button onClick={() => setShown((n) => n + PAGE * 10)} className="pl-4 font-sans text-[11px] text-accent hover:underline">
            Show {Math.min(PAGE * 10, count - shown)} more of {count - shown}
          </button>
        )}
      </div>
      <span className="text-fg-subtle">{c}</span>
      {comma}
    </div>
  );
}
