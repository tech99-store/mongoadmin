"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type Role = "viewer" | "editor" | "admin";
export const RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };
export const can = (role: Role | null | undefined, min: Role) => !!role && RANK[role] >= RANK[min];

export interface Me {
  user: { id: string; email: string; name: string; isSuperAdmin: boolean; isAdmin: boolean };
  connections: { id: string; name: string; environment: "production" | "staging" | "development"; color: string; hostLabel: string; role: Role }[];
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/me"), staleTime: 60_000 });
}

export interface TreeDb {
  name: string;
  sizeOnDisk: number;
  empty: boolean;
  /** May wipe or delete this database (permission from an admin). */
  canDestroy?: boolean;
  role: Role | null;
  collections: { name: string; type: "collection" | "view" | "timeseries"; readonly: boolean }[];
}

export function useTree(cid: string | undefined) {
  return useQuery({
    queryKey: ["tree", cid],
    queryFn: () => api<{ databases: TreeDb[] }>(`/api/c/${cid}/tree`),
    enabled: !!cid,
    staleTime: 30_000,
  });
}

/** Role on a db, from the cached tree. */
export function useDbRole(cid: string, db: string): Role | null {
  const tree = useTree(cid);
  return tree.data?.databases.find((d) => d.name === db)?.role ?? null;
}

export interface CollStat { count: number; avgObjSize: number; storageSize: number; nindexes: number; totalIndexSize: number }

/** Stats of every collection in a database, one request. */
export function useDbCollStats(cid: string, db: string, enabled = true) {
  return useQuery({
    queryKey: ["collstats", cid, db, "*all"],
    queryFn: () => api<Record<string, CollStat>>(`/api/c/${cid}/${encodeURIComponent(db)}/collstats`),
    enabled,
    staleTime: 60_000,
  });
}
