import { z } from "zod";
import type { Document, IndexDescription } from "mongodb";
import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { createIndex, dropIndex, hideIndex, listIndexes } from "@/server/mongo/analysis";
import { shellValue } from "@/server/mongo/parse";
import { audit } from "@/server/audit/audit";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (_req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  return { indexes: await listIndexes(coll) };
});

const createBody = z.object({
  keys: z.string().min(2), // shell syntax: { a: 1, b: -1 } or { title: "text" }
  options: z.string().default("{}"), // { unique: true, expireAfterSeconds: 3600, partialFilterExpression: {...}, name: "x" }
});

export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "admin");
  const b = createBody.parse(await req.json());
  const key = await shellValue<Document>(b.keys, "index keys");
  const options = await shellValue<Document>(b.options, "index options");
  const res = await createIndex(s.coll, { ...options, key } as IndexDescription);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "index.create", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { keys: b.keys, options: b.options, name: res.name } });
  return res;
});

const modBody = z.object({ name: z.string().min(1), hidden: z.boolean() });

export const PATCH = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "admin");
  const b = modBody.parse(await req.json());
  await hideIndex(s.db, s.collName, b.name, b.hidden);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: b.hidden ? "index.hide" : "index.unhide", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { name: b.name } });
  return { ok: true };
});

export const DELETE = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "admin");
  const { name } = z.object({ name: z.string().min(1) }).parse(await req.json());
  await dropIndex(s.coll, name);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "index.drop", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { name } });
  return { ok: true };
});
