"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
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

const KEY = "ma-split-tabs";
const MAX = 6;

/**
 * Side-by-side panes belong to a workspace tab (keyed by the tab's path):
 * each tab keeps its own set, and closing a tab closes its panes. Kept per browser tab (sessionStorage).
 */
export function SplitProvider({ children }: { children: ReactNode }) {
  const tab = usePathname();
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
    const list = cur[tab] ?? [];
    if (list.some((x) => x.cid === p.cid && x.db === p.db && x.coll === p.coll)) return cur;
    return { ...cur, [tab]: [...list, { ...p, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }].slice(-MAX) };
  }), [tab, update]);
  const close = useCallback((id: string) => update((cur) => ({ ...cur, [tab]: (cur[tab] ?? []).filter((x) => x.id !== id) })), [tab, update]);
  const closeAll = useCallback(() => { update((cur) => ({ ...cur, [tab]: [] })); setMain(tab, 0); }, [tab, update, setMain]);
  const forget = useCallback((path: string) => { update((cur) => ({ ...cur, [path]: [] })); setMain(path, 0); }, [update, setMain]);
  const reorder = useCallback((order: string[]) => {
    update((cur) => {
      const byId = new Map((cur[tab] ?? []).map((x) => [x.id, x]));
      return { ...cur, [tab]: order.filter((id) => id !== "main").map((id) => byId.get(id)!).filter(Boolean) };
    });
    setMain(tab, Math.max(0, order.indexOf("main")));
  }, [tab, update, setMain]);
  const countFor = useCallback((path: string) => byTab[path]?.length ?? 0, [byTab]);

  const panes = byTab[tab] ?? [];
  const mainAt = Math.min(mainAtBy[tab] ?? 0, panes.length);
  return <Ctx.Provider value={{ panes, open, close, closeAll, countFor, forget, mainAt, reorder }}>{children}</Ctx.Provider>;
}

export const useSplit = () => useContext(Ctx);
