import type { Document } from "mongodb";
import { EJSON } from "bson";
import { ejsonBody, route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { deleteDoc, findOne, insertDocs, replaceDoc } from "@/server/mongo/documents";
import { shellValue } from "@/server/mongo/parse";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

type P = { cid: string; db: string; coll: string };

/** Docs arrive either as EJSON (`docs`/`doc`) or as shell-syntax text (`text`) from the editor. */
async function docsFrom(b: { docs?: Document[]; text?: string }): Promise<Document[]> {
  if (b.text !== undefined) {
    const v = await shellValue<Document | Document[]>(b.text, "document");
    const arr = Array.isArray(v) ? v : [v];
    if (arr.some((d) => !d || typeof d !== "object" || Array.isArray(d))) throw badRequest("Each document must be an object { ... }");
    return arr;
  }
  return b.docs ?? [];
}

/** One full document. Query: ?id=<EJSON of the _id> */
export const GET = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "viewer");
  const raw = req.nextUrl.searchParams.get("id");
  if (!raw) throw badRequest("id is required");
  let id: unknown;
  try { id = (EJSON.parse(raw, { relaxed: false }) as { id: unknown }).id; } catch { throw badRequest("Invalid id"); }
  return findOne(s.coll, id);
});

/** Insert one or many documents. Body: { docs: [...] } (EJSON) or { text } (shell syntax, object or array). */
export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "editor");
  const docs = await docsFrom(await ejsonBody<{ docs?: Document[]; text?: string }>(req));
  const res = await insertDocs(s.coll, docs);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "doc.insert", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { count: res.insertedCount } });
  return res;
});

/** Replace a document. Body: { _id, doc } (EJSON) or { _id, text } (shell syntax). */
export const PUT = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "editor");
  const b = await ejsonBody<{ _id: unknown; doc?: Document; text?: string }>(req);
  const doc = b.text !== undefined ? (await docsFrom({ text: b.text }))[0] : b.doc;
  if (!doc || typeof doc !== "object") throw badRequest("doc is required");
  if (doc._id !== undefined && String(doc._id) !== String(b._id)) throw badRequest("_id cannot be changed. Clone the document instead.");
  const res = await replaceDoc(s.coll, b._id, doc);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "doc.update", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { _id: String(b._id) } });
  return res;
});

/** Delete a document. Body (EJSON): { _id } */
export const DELETE = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "editor");
  const { _id } = await ejsonBody<{ _id: unknown }>(req);
  const res = await deleteDoc(s.coll, _id);
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "doc.delete", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { _id: String(_id) } });
  return res;
});
