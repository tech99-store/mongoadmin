"use client";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { EJSON, type Document } from "bson";
import { api, collPath } from "@/lib/api";
import { num } from "@/lib/utils";

export interface QueryState {
  filter: string;
  project: string;
  sort: string;
  collation: string;
  skip: number;
  limit: number;
}

export const EMPTY_QUERY: QueryState = { filter: "", project: "", sort: "", collation: "", skip: 0, limit: 20 };

const blank = (t: string) => !t.trim() || t.trim() === "{}";
/** `partial`: positions of documents sent as shortened previews (very large documents). */
type Page = { docs: Document[]; ms: number; partial?: number[] };

export function useDocuments(cid: string, db: string, coll: string, q: QueryState, page: number, exactCount = false) {
  const skip = q.skip + page * q.limit;
  const base = collPath(cid, db, coll);
  const qc = useQueryClient();
  const docs = useQuery({
    queryKey: ["docs", cid, db, coll, q, page],
    queryFn: () => {
      // No filter/sort: continue from the previous page's last _id instead of skipping (fast at any depth).
      const prev = page > 0 && blank(q.filter) && blank(q.sort) ? qc.getQueryData<Page>(["docs", cid, db, coll, q, page - 1]) : undefined;
      const last = prev?.docs.at(-1);
      const after = last && last._id !== undefined ? EJSON.stringify({ id: last._id }, { relaxed: false }) : undefined;
      return api<Page>(`${base}/find`, {
        query: { filter: q.filter, project: q.project, sort: q.sort, collation: q.collation, skip, limit: q.limit, after },
      });
    },
    placeholderData: keepPreviousData, // no flicker when paging
    staleTime: 0,
  });
  // Count runs in parallel and never blocks the page.
  const count = useQuery({
    queryKey: ["count", cid, db, coll, q.filter, exactCount],
    queryFn: async () => {
      const r = await api<{ count: unknown; estimated: boolean; timedOut?: boolean; capped?: boolean }>(`${base}/count`, { query: { filter: q.filter, exact: exactCount ? 1 : undefined } });
      return { count: r.count === null ? null : num(r.count), estimated: r.estimated, timedOut: !!r.timedOut, capped: !!r.capped };
    },
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  return { docs, count, skip };
}

// ---- query history (per collection, browser-local) ----
const key = (cid: string, db: string, coll: string) => `ma-hist:${cid}:${db}:${coll}`;

export interface HistoryItem extends Partial<QueryState> { at: number; fav?: string }

export function loadHistory(cid: string, db: string, coll: string): HistoryItem[] {
  try { return JSON.parse(localStorage.getItem(key(cid, db, coll)) ?? "[]"); } catch { return []; }
}

export function pushHistory(cid: string, db: string, coll: string, q: QueryState) {
  if (!q.filter && !q.project && !q.sort) return;
  const item: HistoryItem = { filter: q.filter, project: q.project, sort: q.sort, collation: q.collation, at: Date.now() };
  const list = loadHistory(cid, db, coll).filter((h) => h.fav || h.filter !== item.filter || h.sort !== item.sort || h.project !== item.project);
  try { localStorage.setItem(key(cid, db, coll), JSON.stringify([item, ...list].slice(0, 50))); } catch {}
}

export function saveFavorite(cid: string, db: string, coll: string, q: QueryState, name: string) {
  const list = loadHistory(cid, db, coll);
  try { localStorage.setItem(key(cid, db, coll), JSON.stringify([{ ...q, at: Date.now(), fav: name }, ...list].slice(0, 80))); } catch {}
}
