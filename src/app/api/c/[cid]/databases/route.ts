import { z } from "zod";
import { route } from "@/server/http/handler";
import { assertCollName, assertDbName, dbScope } from "@/server/mongo/scope";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

type P = { cid: string };

/** Create database = create its first collection (MongoDB has no empty databases). */
export const POST = route<P>(async (req, p) => {
  const b = z.object({ db: z.string().min(1), collection: z.string().min(1) }).parse(await req.json());
  assertDbName(b.db);
  assertCollName(b.collection);
  const s = await dbScope(p.cid, b.db, "admin");
  await s.db.createCollection(b.collection);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "database.create", connectionId: p.cid, db: b.db, coll: b.collection });
  return { ok: true };
});

/** Dropping a database goes through POST ./[db]/danger (permission, code and approval checks). */
export const DELETE = route<P>(async () => {
  throw badRequest("Use the database menu → Delete database");
});
