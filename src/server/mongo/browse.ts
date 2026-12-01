import "server-only";
import type { MongoClient } from "mongodb";

export interface CollectionInfo {
  name: string;
  type: "collection" | "view" | "timeseries";
  readonly: boolean;
}
export interface DatabaseInfo {
  name: string;
  sizeOnDisk: number;
  empty: boolean;
  collections: CollectionInfo[];
}

const SYSTEM_DBS = new Set(["admin", "config", "local"]);

/** Databases + collections, filtered to what the caller may see. One round trip per db, in parallel. */
export async function listTree(client: MongoClient, visible: "*" | Set<string>): Promise<DatabaseInfo[]> {
  let dbs: { name: string; sizeOnDisk?: number; empty?: boolean }[];
  try {
    const res = await client.db("admin").admin().listDatabases({ nameOnly: false });
    dbs = res.databases;
  } catch {
    // Users without listDatabases privilege: fall back to explicitly granted dbs.
    dbs = visible === "*" ? [] : [...visible].map((name) => ({ name }));
  }
  const filtered = dbs.filter((d) => visible === "*" || visible.has(d.name));
  const withColls = await Promise.all(
    filtered.map(async (d) => {
      const colls = await client
        .db(d.name)
        .listCollections({}, { nameOnly: false, authorizedCollections: true })
        .toArray()
        .catch(() => []);
      return {
        name: d.name,
        sizeOnDisk: d.sizeOnDisk ?? 0,
        empty: d.empty ?? false,
        collections: colls
          .filter((c) => !c.name.startsWith("system.") || SYSTEM_DBS.has(d.name))
          .map((c) => ({
            name: c.name,
            type: (c.type as CollectionInfo["type"]) ?? "collection",
            readonly: !!(c.info as { readOnly?: boolean } | undefined)?.readOnly,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    }),
  );
  return withColls.sort((a, b) => Number(SYSTEM_DBS.has(a.name)) - Number(SYSTEM_DBS.has(b.name)) || a.name.localeCompare(b.name));
}
