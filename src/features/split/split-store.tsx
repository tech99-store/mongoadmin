"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

export interface SplitPane { id: string; cid: string; db: string; coll: string }
type ByTab = Record<string, SplitPane[]>;
/** Where the tab's own page sits among its panes (0 = first). */
type MainAt = Record<string, number>;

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
  /** Position of the main page among the panes of this tab. */
  mainAt: number;
  /** New order for this tab: pane ids plus "main" for the tab's own page. */
  reorder: (order: string[]) => void;
}
const Ctx = createContext<SplitCtx>({ panes: [], open: () => {}, close: () => {}, closeAll: () => {}, countFor: () => 0, forget: () => {}, mainAt: 0, reorder: () => {} });

/** Stable actions only: components that just open panes (sidebar rows) never re-render on pane changes. */
type Actions = Pick<SplitCtx, "open" | "close" | "closeAll" | "forget" | "reorder">;
const ActionsCtx = createContext<Actions>({ open: () => {}, close: () => {}, closeAll: () => {}, forget: () => {}, reorder: () => {} });

const KEY = "ma-split-tabs";
const MAX = 6;

/**
 * Side-by-side panes belong to a workspace tab (keyed by the tab's path):
 * each tab keeps its own set, and closing a tab closes its panes. Kept per browser tab (sessionStorage).
 */
export function SplitProvider({ children }: { children: ReactNode }) {
  const tab = usePathname();
  // Actions read the current tab from a ref, so their identity never changes.
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [byTab, setByTab] = useState<ByTab>({});
  const [mainAtBy, setMainAtBy] = useState<MainAt>({});
  useEffect(() => {
    try { setByTab(JSON.parse(sessionStorage.getItem(KEY) ?? "{}")); } catch {}
    try { setMainAtBy(JSON.parse(sessionStorage.getItem(`${KEY}-main`) ?? "{}")); } catch {}
  }, []);
  const setMain = useCallback((path: string, i: number) => setMainAtBy((cur) => {
    const next = { ...cur, [path]: i };
    if (!i) delete next[path];
    try { sessionStorage.setItem(`${KEY}-main`, JSON.stringify(next)); } catch {}
    return next;
  }), []);

  const update = useCallback((fn: (cur: ByTab) => ByTab) => setByTab((cur) => {
    const next = fn(cur);
    for (const k of Object.keys(next)) if (!next[k].length) delete next[k];
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
    return next;
  }), []);

  const open = useCallback((p: Omit<SplitPane, "id">) => update((cur) => {
    const tab = tabRef.current;
    const list = cur[tab] ?? [];
    if (list.some((x) => x.cid === p.cid && x.db === p.db && x.coll === p.coll)) return cur;
    return { ...cur, [tab]: [...list, { ...p, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }].slice(-MAX) };
  }), [update]);
  const close = useCallback((id: string) => update((cur) => ({ ...cur, [tabRef.current]: (cur[tabRef.current] ?? []).filter((x) => x.id !== id) })), [update]);
  const closeAll = useCallback(() => { const tab = tabRef.current; update((cur) => ({ ...cur, [tab]: [] })); setMain(tab, 0); }, [update, setMain]);
  const forget = useCallback((path: string) => { update((cur) => ({ ...cur, [path]: [] })); setMain(path, 0); }, [update, setMain]);
  const reorder = useCallback((order: string[]) => {
    const tab = tabRef.current;
    update((cur) => {
      const byId = new Map((cur[tab] ?? []).map((x) => [x.id, x]));
      return { ...cur, [tab]: order.filter((id) => id !== "main").map((id) => byId.get(id)!).filter(Boolean) };
    });
    setMain(tab, Math.max(0, order.indexOf("main")));
  }, [update, setMain]);
  const countFor = useCallback((path: string) => byTab[path]?.length ?? 0, [byTab]);

  const panes = useMemo(() => byTab[tab] ?? [], [byTab, tab]);
  const mainAt = Math.min(mainAtBy[tab] ?? 0, panes.length);
  const actions = useMemo(() => ({ open, close, closeAll, forget, reorder }), [open, close, closeAll, forget, reorder]);
  const value = useMemo(() => ({ panes, countFor, mainAt, ...actions }), [panes, countFor, mainAt, actions]);
  return <ActionsCtx.Provider value={actions}><Ctx.Provider value={value}>{children}</Ctx.Provider></ActionsCtx.Provider>;
}

export const useSplit = () => useContext(Ctx);
export const useSplitActions = () => useContext(ActionsCtx);
/** True while this tab has panes open side by side (re-renders only when that flips). */
export function useSplitOpen() { return useContext(Ctx).panes.length > 0; }
