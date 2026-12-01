import "server-only";
import { clientFor } from "@/server/connections/repo";
import { store } from "@/server/store/sqlite";
import { newId } from "@/server/crypto";
import { badRequest } from "@/server/http/errors";

export type DangerAction = "wipe" | "drop";
export const SYSTEM_DBS = ["admin", "config", "local"];

export function assertDestroyable(db: string) {
  if (SYSTEM_DBS.includes(db)) throw badRequest("System databases (admin, config, local) cannot be wiped or dropped");
}

export function assertCollDestroyable(coll: string) {
  if (coll.startsWith("system.")) throw badRequest("System collections cannot be wiped or dropped");
}

/**
 * Run the action on a database, or on one collection when `coll` is given.
 * Wipe = delete every document but keep collections, indexes and validation.
 */
export async function runDanger(cid: string, dbName: string, action: DangerAction, coll?: string | null) {
  assertDestroyable(dbName);
  const db = (await clientFor(cid)).db(dbName);
  if (coll) {
    assertCollDestroyable(coll);
    if (action === "drop") { await db.dropCollection(coll); return { deleted: null as number | null }; }
    return { deleted: (await db.collection(coll).deleteMany({})).deletedCount as number | null };
  }
  if (action === "drop") {
    await db.dropDatabase();
    return { deleted: null as number | null };
  }
  let deleted = 0;
  const colls = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  for (const c of colls) {
    if (c.name.startsWith("system.")) continue;
    deleted += (await db.collection(c.name).deleteMany({})).deletedCount;
  }
  return { deleted };
}

export interface DangerRequest {
  id: string; user_id: string; user_email: string; connection_id: string; db: string; coll: string | null; action: DangerAction;
  status: "pending" | "approved" | "rejected" | "done" | "failed" | "cancelled";
  created_at: number; decided_by: string | null; decided_at: number | null; error: string | null;
}

export const requests = {
  create(r: { userId: string; userEmail: string; cid: string; db: string; coll: string | null; action: DangerAction }) {
    const s = store();
    const dup = s.prepare("SELECT id FROM danger_requests WHERE user_id = ? AND connection_id = ? AND db = ? AND IFNULL(coll, '') = ? AND action = ? AND status = 'pending'").get(r.userId, r.cid, r.db, r.coll ?? "", r.action) as { id: string } | undefined;
    if (dup) return dup.id;
    const id = newId();
    s.prepare("INSERT INTO danger_requests (id, user_id, user_email, connection_id, db, coll, action, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, r.userId, r.userEmail, r.cid, r.db, r.coll, r.action, Date.now());
    return id;
  },
  get(id: string) {
    return store().prepare("SELECT * FROM danger_requests WHERE id = ?").get(id) as DangerRequest | undefined;
  },
  list(limit = 200) {
    return store().prepare("SELECT * FROM danger_requests ORDER BY (status = 'pending') DESC, created_at DESC LIMIT ?").all(limit) as unknown as DangerRequest[];
  },
  pendingCount() {
    return (store().prepare("SELECT COUNT(*) AS n FROM danger_requests WHERE status = 'pending'").get() as { n: number }).n;
  },
  decide(id: string, status: DangerRequest["status"], by: string, error?: string) {
    store().prepare("UPDATE danger_requests SET status = ?, decided_by = ?, decided_at = ?, error = ? WHERE id = ?").run(status, by, Date.now(), error ?? null, id);
  },
};
