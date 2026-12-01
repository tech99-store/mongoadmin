"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

export interface SplitPane { id: string; cid: string; db: string; coll: string }
type ByTab = Record<string, SplitPane[]>;

interface SplitCtx {
  /** Panes of the workspace tab that is open now. */
  panes: SplitPane[];
  open: (p: Omit<SplitPane, "id">) => void;
  close: (id: string) => void;
  closeAll: () => void;
  /** Pane count per tab path (for tab badges). */
  countFor: (path: string) => number;
  /** Drop the panes of a closed tab. */
  forget: (path: string) => void;
}
const Ctx = createContext<SplitCtx>({ panes: [], open: () => {}, close: () => {}, closeAll: () => {}, countFor: () => 0, forget: () => {} });

const KEY = "ma-split-tabs";
const MAX = 6;

/**
 * Side-by-side panes belong to a workspace tab (keyed by the tab's path):
 * each tab keeps its own set, and closing a tab closes its panes. Kept per browser tab (sessionStorage).
 */
export function SplitProvider({ children }: { children: ReactNode }) {
  const tab = usePathname();
  const [byTab, setByTab] = useState<ByTab>({});
  useEffect(() => { try { setByTab(JSON.parse(sessionStorage.getItem(KEY) ?? "{}")); } catch {} }, []);

  const update = useCallback((fn: (cur: ByTab) => ByTab) => setByTab((cur) => {
    const next = fn(cur);
    for (const k of Object.keys(next)) if (!next[k].length) delete next[k];
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
    return next;
  }), []);

  const open = useCallback((p: Omit<SplitPane, "id">) => update((cur) => {
    const list = cur[tab] ?? [];
    if (list.some((x) => x.cid === p.cid && x.db === p.db && x.coll === p.coll)) return cur;
    return { ...cur, [tab]: [...list, { ...p, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }].slice(-MAX) };
  }), [tab, update]);
  const close = useCallback((id: string) => update((cur) => ({ ...cur, [tab]: (cur[tab] ?? []).filter((x) => x.id !== id) })), [tab, update]);
  const closeAll = useCallback(() => update((cur) => ({ ...cur, [tab]: [] })), [tab, update]);
  const forget = useCallback((path: string) => update((cur) => ({ ...cur, [path]: [] })), [update]);
  const countFor = useCallback((path: string) => byTab[path]?.length ?? 0, [byTab]);

  return <Ctx.Provider value={{ panes: byTab[tab] ?? [], open, close, closeAll, countFor, forget }}>{children}</Ctx.Provider>;
}

export const useSplit = () => useContext(Ctx);
