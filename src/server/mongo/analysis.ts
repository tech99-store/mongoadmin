import "server-only";
import type { Collection, Db, Document, IndexDescription } from "mongodb";
import { parseSchema } from "mongodb-schema";
import { badRequest } from "@/server/http/errors";
import { collationFrom, filterFrom, projectFrom, sortFrom } from "./parse";

// ---------- Schema (same engine Compass uses: mongodb-schema over a $sample) ----------

export async function analyzeSchema(coll: Collection, filterText: string | undefined, size = 1000) {
  const n = Math.min(Math.max(size, 10), 10_000);
  const filter = filterFrom(filterText);
  const pipeline: Document[] = Object.keys(filter).length ? [{ $match: filter }, { $sample: { size: n } }] : [{ $sample: { size: n } }];
  const started = performance.now();
  const cursor = coll.aggregate(pipeline, { maxTimeMS: 60_000, allowDiskUse: true, promoteValues: true });
  const schema = await parseSchema(cursor, { storeValues: true, semanticTypes: false });
  return { schema: trimSchema(schema), sampled: n, ms: Math.round(performance.now() - started) };
}

/** Keep at most 50 sample values per type so the payload stays small. */
function trimSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(trimSchema);
  if (s && typeof s === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) o[k] = k === "values" && Array.isArray(v) ? v.slice(0, 50) : trimSchema(v);
    return o;
  }
  return s;
}

// ---------- Indexes ----------

export async function listIndexes(coll: Collection) {
  const [indexes, stats, usage] = await Promise.all([
    coll.listIndexes().toArray(),
    coll.aggregate([{ $collStats: { storageStats: {} } }]).toArray().catch(() => []),
    coll.aggregate([{ $indexStats: {} }]).toArray().catch(() => []),
  ]);
  const sizes = (stats[0]?.storageStats?.indexSizes ?? {}) as Record<string, number>;
  const ops = new Map(usage.map((u) => [u.name as string, { ops: Number(u.accesses?.ops ?? 0), since: u.accesses?.since }]));
  return indexes.map((ix) => ({ ...ix, size: sizes[ix.name] ?? null, usage: ops.get(ix.name) ?? null }));
}

export async function createIndex(coll: Collection, spec: IndexDescription) {
  if (!spec.key || Object.keys(spec.key).length === 0) throw badRequest("Index needs at least one field");
  const name = await coll.createIndex(spec.key as Document, { ...spec, key: undefined } as Document);
  return { name };
}

export async function dropIndex(coll: Collection, name: string) {
  if (name === "_id_") throw badRequest("The _id index cannot be dropped");
  await coll.dropIndex(name);
  return { ok: true };
}

export async function hideIndex(db: Db, collName: string, name: string, hidden: boolean) {
  await db.command({ collMod: collName, index: { name, hidden } });
  return { ok: true };
}

// ---------- Stats ----------

export async function collStats(coll: Collection) {
  const [s] = await coll.aggregate([{ $collStats: { storageStats: { scale: 1 }, count: {} } }]).toArray();
  const st = (s?.storageStats ?? {}) as Document;
  return {
    count: st.count ?? s?.count ?? 0,
    size: st.size ?? 0,
    avgObjSize: st.avgObjSize ?? 0,
    storageSize: st.storageSize ?? 0,
    totalIndexSize: st.totalIndexSize ?? 0,
    nindexes: st.nindexes ?? 0,
    capped: !!st.capped,
    freeStorageSize: st.freeStorageSize ?? 0,
  };
}

/** Stats for every collection of a database in one call (bounded parallelism, views skipped). */
export async function allCollStats(db: Db) {
  const colls = (await db.listCollections({}, { nameOnly: false, authorizedCollections: true }).toArray()).filter((c) => c.type !== "view");
  const out: Record<string, Awaited<ReturnType<typeof collStats>>> = {};
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(16, colls.length) }, async () => {
      while (i < colls.length) {
        const name = colls[i++].name;
        out[name] = await collStats(db.collection(name)).catch(() => ({ count: 0, size: 0, avgObjSize: 0, storageSize: 0, totalIndexSize: 0, nindexes: 0, capped: false, freeStorageSize: 0 }));
      }
    }),
  );
  return out;
}

export async function dbStats(db: Db) {
  const s = await db.command({ dbStats: 1, scale: 1 });
  return {
    collections: s.collections,
    views: s.views,
    objects: s.objects,
    dataSize: s.dataSize,
    storageSize: s.storageSize,
    indexes: s.indexes,
    indexSize: s.indexSize,
    avgObjSize: s.avgObjSize,
  };
}

// ---------- Explain ----------

export async function explainFind(coll: Collection, q: { filter?: string; project?: string; sort?: string; collation?: string; skip?: number; limit?: number }) {
  return coll
    .find(filterFrom(q.filter), {
      projection: projectFrom(q.project),
      sort: sortFrom(q.sort),
      collation: collationFrom(q.collation) as import("mongodb").CollationOptions | undefined,
      skip: q.skip,
      limit: q.limit,
    })
    .explain("executionStats");
}

export async function explainAggregate(coll: Collection, pipeline: Document[]) {
  return coll.aggregate(stripWrites(pipeline)).explain("executionStats");
}

// ---------- Aggregation ----------

const WRITE_STAGES = ["$out", "$merge"];

export function hasWriteStage(pipeline: Document[]) {
  return pipeline.some((st) => WRITE_STAGES.some((w) => w in st));
}
function stripWrites(pipeline: Document[]) {
  return pipeline.filter((st) => !WRITE_STAGES.some((w) => w in st));
}

/**
 * Run a pipeline. For previews (`uptoStage`), only stages [0..uptoStage] run, with a sample
 * limit appended, and $out/$merge removed — exactly how Compass previews stages.
 */
export async function runAggregate(coll: Collection, pipeline: Document[], opts: { uptoStage?: number; previewLimit?: number; limit?: number }) {
  if (!Array.isArray(pipeline)) throw badRequest("Pipeline must be an array of stages");
  const started = performance.now();
  if (opts.uptoStage !== undefined) {
    const sub = stripWrites(pipeline.slice(0, opts.uptoStage + 1));
    const docs = await coll
      .aggregate([...sub, { $limit: opts.previewLimit ?? 10 }], { maxTimeMS: 30_000, allowDiskUse: true, promoteValues: false })
      .toArray();
    return { docs, ms: Math.round(performance.now() - started) };
  }
  const writes = hasWriteStage(pipeline);
  const p = writes ? pipeline : [...pipeline, { $limit: Math.min(opts.limit ?? 100, 1000) }];
  const docs = await coll.aggregate(p, { maxTimeMS: 120_000, allowDiskUse: true, promoteValues: false }).toArray();
  return { docs, ms: Math.round(performance.now() - started), wrote: writes };
}

// ---------- Validation ----------

export async function getValidation(db: Db, collName: string) {
  const [info] = await db.listCollections({ name: collName }).toArray();
  const o = (info as { options?: Document } | undefined)?.options ?? {};
  return {
    validator: o.validator ?? {},
    validationLevel: o.validationLevel ?? "strict",
    validationAction: o.validationAction ?? "error",
  };
}

export async function setValidation(db: Db, collName: string, v: { validator: Document; validationLevel: string; validationAction: string }) {
  await db.command({ collMod: collName, validator: v.validator, validationLevel: v.validationLevel, validationAction: v.validationAction });
  return { ok: true };
}

/** Which of a sample of docs pass/fail a validator (without changing anything). */
export async function testValidation(coll: Collection, validator: Document, sample = 20) {
  const docs = await coll.aggregate([{ $sample: { size: sample } }], { promoteValues: false }).toArray();
  if (!docs.length) return { sampled: 0, passedCount: 0, failedCount: 0, passed: [], failed: [] };
  const ids = docs.map((d) => d._id);
  const passingIds = new Set(
    (await coll.find({ $and: [{ _id: { $in: ids } }, validator] }, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)),
  );
  const passed = docs.filter((d) => passingIds.has(String(d._id)));
  const failed = docs.filter((d) => !passingIds.has(String(d._id)));
  return {
    sampled: docs.length,
    passedCount: passed.length,
    failedCount: failed.length,
    passed: passed.slice(0, 10),
    failed: failed.slice(0, 10),
  };
}
