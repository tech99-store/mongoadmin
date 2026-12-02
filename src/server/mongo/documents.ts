import "server-only";
import { BSON, type Collection, type Document } from "mongodb";
import { badRequest, notFound } from "@/server/http/errors";
import { collationFrom, filterFrom, projectFrom, sortFrom } from "./parse";

export interface FindInput {
  filter?: string;
  project?: string;
  sort?: string;
  collation?: string;
  skip?: number;
  limit?: number;
  maxTimeMS?: number;
  /** Keyset paging: return documents with _id greater than this (only used with the default _id sort). */
  after?: unknown;
}

const MAX_LIMIT = 1000;

/** Documents bigger than this are sent as a shortened preview; the full one loads on demand. */
const PREVIEW_BYTES = 16 * 1024;
const PREVIEW_ITEMS = 50;
const PREVIEW_CHARS = 1000;

function shorten(v: unknown): unknown {
  if (typeof v === "string") return v.length > PREVIEW_CHARS ? `${v.slice(0, PREVIEW_CHARS)}… (${v.length - PREVIEW_CHARS} more characters)` : v;
  if (Array.isArray(v)) {
    const head = v.slice(0, PREVIEW_ITEMS).map(shorten);
    return v.length > PREVIEW_ITEMS ? [...head, `… ${v.length - PREVIEW_ITEMS} more items`] : head;
  }
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Document = {};
    for (const [k, x] of Object.entries(v)) out[k] = shorten(x);
    return out;
  }
  return v; // BSON values (ObjectId, Date, Long, ...) stay as they are
}

/** Replace very large documents by previews; returns which positions were shortened. */
function previews(docs: Document[]) {
  const partial: number[] = [];
  const out = docs.map((d, i) => {
    if (BSON.calculateObjectSize(d) <= PREVIEW_BYTES) return d;
    partial.push(i);
    return shorten(d) as Document;
  });
  return { docs: out, partial };
}

/** One full document by _id (used when a shortened preview is opened, edited or copied). */
export async function findOne(coll: Collection, id: unknown) {
  const doc = await coll.findOne({ _id: id } as Document, { promoteValues: false });
  if (!doc) throw notFound("Document no longer exists");
  return { doc };
}

/** One page of documents. Count is a separate call so the page never waits on a slow count. */
export async function findPage(coll: Collection, q: FindInput) {
  const limit = Math.min(Math.max(q.limit ?? 20, 1), MAX_LIMIT);
  const userSort = sortFrom(q.sort);
  const filter = filterFrom(q.filter);
  // No filter and no sort: order by _id (the _id index). Then "next page" is a cheap `_id > last`
  // lookup instead of a skip, which gets slower the deeper you page (1M docs: 189 ms vs 1 ms).
  // With a filter we keep MongoDB's own plan, so a forced _id sort never makes it pick a worse index.
  const plain = !userSort && Object.keys(filter).length === 0;
  const keyset = plain && q.after !== undefined;
  const skip = keyset ? 0 : Math.max(q.skip ?? 0, 0);
  if (keyset) filter._id = { $gt: q.after };
  const started = performance.now();
  const docs = await coll
    .find(filter as Document, {
      projection: projectFrom(q.project),
      sort: plain ? { _id: 1 } : userSort,
      collation: collationFrom(q.collation) as import("mongodb").CollationOptions | undefined,
      skip,
      limit,
      maxTimeMS: q.maxTimeMS ?? 60_000,
      promoteValues: false,
    })
    .toArray();
  const ms = Math.round(performance.now() - started);
  return { ...previews(docs), skip, limit, ms, keyset };
}

/** Above this many matches a filtered count stops and reports "10,000+" (exact count on request). */
export const COUNT_CAP = 10_000;

/** Fast count: metadata estimate when there is no filter; otherwise counting stops at COUNT_CAP
 *  (1M docs: 4–10 ms instead of 210–275 ms). `exact` counts everything, with a longer time limit. */
export async function countDocs(coll: Collection, filterText?: string, exact = false) {
  const filter = filterFrom(filterText);
  if (Object.keys(filter).length === 0) {
    return { count: await coll.estimatedDocumentCount({ maxTimeMS: 5000 }), estimated: true };
  }
  try {
    if (exact) return { count: await coll.countDocuments(filter, { maxTimeMS: 60_000 }), estimated: false };
    const n = await coll.countDocuments(filter, { maxTimeMS: 5000, limit: COUNT_CAP + 1 });
    return n > COUNT_CAP ? { count: COUNT_CAP, estimated: false, capped: true } : { count: n, estimated: false };
  } catch (e) {
    if ((e as { codeName?: string }).codeName === "MaxTimeMSExpired") return { count: null, estimated: false, timedOut: true };
    throw e;
  }
}

export async function insertDocs(coll: Collection, docs: Document[]) {
  if (!Array.isArray(docs) || docs.length === 0) throw badRequest("Nothing to insert");
  const res = await coll.insertMany(docs, { ordered: true });
  return { insertedCount: res.insertedCount, insertedIds: Object.values(res.insertedIds) };
}

export async function replaceDoc(coll: Collection, id: unknown, doc: Document) {
  if (id === undefined) throw badRequest("Document _id is required");
  const { _id: _ignored, ...rest } = doc;
  const res = await coll.replaceOne({ _id: id } as Document, rest);
  if (res.matchedCount === 0) throw notFound("Document no longer exists (it may have been deleted)");
  return { modifiedCount: res.modifiedCount };
}

export async function deleteDoc(coll: Collection, id: unknown) {
  const res = await coll.deleteOne({ _id: id } as Document);
  if (res.deletedCount === 0) throw notFound("Document no longer exists");
  return { deletedCount: 1 };
}

export async function updateMany(coll: Collection, filterText: string, update: Document | Document[], dryRun: boolean) {
  const filter = filterFrom(filterText);
  if (dryRun) {
    const [count, sample] = await Promise.all([
      coll.countDocuments(filter, { maxTimeMS: 15_000 }),
      coll.find(filter, { limit: 3, promoteValues: false }).toArray(),
    ]);
    return { matched: count, sample };
  }
  const res = await coll.updateMany(filter, update);
  return { matched: res.matchedCount, modified: res.modifiedCount };
}

export async function deleteMany(coll: Collection, filterText: string, dryRun: boolean) {
  const filter = filterFrom(filterText);
  if (dryRun) return { matched: await coll.countDocuments(filter, { maxTimeMS: 15_000 }) };
  const res = await coll.deleteMany(filter);
  return { deleted: res.deletedCount };
}
