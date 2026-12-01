import "server-only";
import type { Collection, Document } from "mongodb";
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
}

const MAX_LIMIT = 1000;

/** One page of documents. Count is a separate call so the page never waits on a slow count. */
export async function findPage(coll: Collection, q: FindInput) {
  const limit = Math.min(Math.max(q.limit ?? 20, 1), MAX_LIMIT);
  const skip = Math.max(q.skip ?? 0, 0);
  const started = performance.now();
  const docs = await coll
    .find(filterFrom(q.filter), {
      projection: projectFrom(q.project),
      sort: sortFrom(q.sort),
      collation: collationFrom(q.collation) as import("mongodb").CollationOptions | undefined,
      skip,
      limit,
      maxTimeMS: q.maxTimeMS ?? 60_000,
      promoteValues: false,
    })
    .toArray();
  return { docs, skip, limit, ms: Math.round(performance.now() - started) };
}

/** Fast count: metadata estimate when there is no filter, bounded countDocuments otherwise. */
export async function countDocs(coll: Collection, filterText?: string) {
  const filter = filterFrom(filterText);
  if (Object.keys(filter).length === 0) {
    return { count: await coll.estimatedDocumentCount({ maxTimeMS: 5000 }), estimated: true };
  }
  try {
    return { count: await coll.countDocuments(filter, { maxTimeMS: 5000 }), estimated: false };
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
