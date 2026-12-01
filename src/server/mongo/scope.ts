import "server-only";
import { requireRole } from "@/server/auth/access";
import { clientFor } from "@/server/connections/repo";
import { badRequest } from "@/server/http/errors";
import type { Role } from "@/server/users/repo";

const NAME = /^[^\0$/\\. "]{1,64}$/;

export function assertDbName(db: string) {
  if (!NAME.test(db)) throw badRequest("Invalid database name");
}
export function assertCollName(coll: string) {
  if (!coll || coll.length > 255 || coll.includes("\0") || coll.startsWith("$")) throw badRequest("Invalid collection name");
}

/** Authorise + resolve a database handle in one step. */
export async function dbScope(cid: string, db: string, min: Role) {
  const dbName = decodeURIComponent(db);
  assertDbName(dbName);
  const { user, role } = await requireRole(cid, dbName, min);
  const client = await clientFor(cid);
  return { user, role, client, db: client.db(dbName), dbName };
}

export async function collScope(cid: string, db: string, coll: string, min: Role) {
  const s = await dbScope(cid, db, min);
  const collName = decodeURIComponent(coll);
  assertCollName(collName);
  return { ...s, coll: s.db.collection(collName), collName };
}
