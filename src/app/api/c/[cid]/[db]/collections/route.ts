import { z } from "zod";
import type { Document } from "mongodb";
import { route } from "@/server/http/handler";
import { assertCollName, dbScope } from "@/server/mongo/scope";
import { shellValue } from "@/server/mongo/parse";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

type P = { cid: string; db: string };

const createBody = z.object({
  name: z.string().min(1),
  capped: z.object({ size: z.number().int().positive(), max: z.number().int().positive().optional() }).optional(),
  timeseries: z.object({ timeField: z.string().min(1), metaField: z.string().optional(), granularity: z.enum(["seconds", "minutes", "hours"]).optional() }).optional(),
  clusteredIndex: z.boolean().optional(),
  view: z.object({ viewOn: z.string().min(1), pipeline: z.string() }).optional(),
  expireAfterSeconds: z.number().int().positive().optional(),
});

/** Create a collection (also used to create a new database: Mongo creates the db with its first collection). */
export const POST = route<P>(async (req, p) => {
  const s = await dbScope(p.cid, p.db, "admin");
  const b = createBody.parse(await req.json());
  assertCollName(b.name);
  const opts: Document = {};
  if (b.capped) Object.assign(opts, { capped: true, size: b.capped.size, max: b.capped.max });
  if (b.timeseries) opts.timeseries = b.timeseries;
  if (b.clusteredIndex) opts.clusteredIndex = { key: { _id: 1 }, unique: true };
  if (b.expireAfterSeconds) opts.expireAfterSeconds = b.expireAfterSeconds;
  if (b.view) Object.assign(opts, { viewOn: b.view.viewOn, pipeline: await shellValue<Document[]>(b.view.pipeline, "view pipeline") });
  await s.db.createCollection(b.name, opts);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "collection.create", connectionId: p.cid, db: s.dbName, coll: b.name, detail: b });
  return { ok: true };
});

const dropBody = z.object({ name: z.string().min(1), confirm: z.string() });

/** Drop a collection. Requires typing the name to confirm. */
export const DELETE = route<P>(async (req, p) => {
  const s = await dbScope(p.cid, p.db, "admin");
  const b = dropBody.parse(await req.json());
  if (b.confirm !== b.name) throw badRequest("Type the collection name to confirm");
  await s.db.dropCollection(b.name);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "collection.drop", connectionId: p.cid, db: s.dbName, coll: b.name });
  return { ok: true };
});

/** Rename a collection. */
export const PATCH = route<P>(async (req, p) => {
  const s = await dbScope(p.cid, p.db, "admin");
  const b = z.object({ from: z.string().min(1), to: z.string().min(1) }).parse(await req.json());
  assertCollName(b.to);
  await s.db.renameCollection(b.from, b.to);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "collection.rename", connectionId: p.cid, db: s.dbName, coll: b.from, detail: b });
  return { ok: true };
});
