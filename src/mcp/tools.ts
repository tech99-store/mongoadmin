import "server-only";
import { z } from "zod";
import { EJSON } from "bson";
import type { Document } from "mongodb";
import { roleFor, visibleDbs } from "@/server/auth/access";
import { clientFor, connections } from "@/server/connections/repo";
import { listTree } from "@/server/mongo/browse";
import { analyzeSchema, collStats, explainFind, hasWriteStage, listIndexes } from "@/server/mongo/analysis";
import { filterFrom, projectFrom, shellValue, sortFrom } from "@/server/mongo/parse";
import { assertCollName, assertDbName } from "@/server/mongo/scope";
import { audit } from "@/server/audit/audit";
import { ROLE_RANK, type Role, type UserRow } from "@/server/users/repo";
import { badRequest, forbidden } from "@/server/http/errors";
import { aiAllowed } from "./store";
import { propose } from "./pending";

/**
 * One tool set for both entry points:
 *  - MCP clients (Claude, ChatGPT, Cursor, VS Code): `via: "mcp"`, read-only, only connections with AI policy "any".
 *  - In-app chat: `via: "chat"`, `local` says whether the model runs on infrastructure you control.
 * Every call runs with the user's own roles and is written to the audit log.
 */
export interface ToolCtx {
  user: UserRow;
  via: "mcp" | "chat";
  /** Chat only: the chosen model is local/self-hosted. MCP clients are never local. */
  local: boolean | null;
}

const MAX_DOCS = 50;
const MAX_OUT = 24_000;

const conn = z.string().describe("Connection id (from list_connections)");
const dbArg = z.string().describe("Database name");
const collArg = z.string().describe("Collection name");
const filterArg = z.string().optional().describe("MongoDB filter in shell syntax, e.g. { age: { $gt: 18 }, _id: ObjectId('…') }");

export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  description: string;
  shape: S;
  /** Changes data: only in the chat, only for editors, and only after the user confirms. */
  write?: boolean;
  run: (ctx: ToolCtx, args: z.infer<z.ZodObject<S>>) => Promise<unknown>;
}
const tool = <S extends z.ZodRawShape>(t: ToolDef<S>) => t as unknown as ToolDef;

/** Role check + AI policy check, then a database handle. */
async function scope(ctx: ToolCtx, cid: string, db: string, min: Role) {
  if (!aiAllowed(cid, ctx.local)) {
    throw forbidden(ctx.via === "mcp"
      ? "This connection is not shared with external AI tools (admin setting)."
      : "The chosen AI model is not allowed on this connection. Use a local/self-hosted model or ask an admin.");
  }
  assertDbName(db);
  const role = roleFor(ctx.user, cid, db);
  if (!role) throw forbidden("You don't have access to this database");
  if (ROLE_RANK[role] < ROLE_RANK[min]) throw forbidden(`This needs the '${min}' role (you are '${role}')`);
  const client = await clientFor(cid);
  return client.db(db);
}
async function collOf(ctx: ToolCtx, a: { connection_id: string; database: string; collection: string }, min: Role = "viewer") {
  assertCollName(a.collection);
  return (await scope(ctx, a.connection_id, a.database, min)).collection(a.collection);
}

/** Shell-text pipeline; a cut-off string gets an error the model can act on. */
async function pipelineText(t: string) {
  try {
    return await shellValue<Document[]>(t, "pipeline");
  } catch {
    throw badRequest(`The pipeline text is incomplete or invalid (${t.length} characters received). Send the whole pipeline as a JSON array of stages.`);
  }
}

export const TOOLS: ToolDef[] = [
  tool({
    name: "list_connections",
    description: "List the MongoDB connections you can use. Start here to get a connection_id.",
    shape: {},
    async run(ctx) {
      return connections
        .list()
        .filter((c) => roleFor(ctx.user, c.id) && aiAllowed(c.id, ctx.local))
        .map((c) => ({ connection_id: c.id, name: c.name, environment: c.environment, role: roleFor(ctx.user, c.id) }));
    },
  }),
  tool({
    name: "list_databases",
    description: "List databases and their collections on a connection.",
    shape: { connection_id: conn },
    async run(ctx, a) {
      if (!aiAllowed(a.connection_id, ctx.local)) throw forbidden("AI is not allowed on this connection");
      if (!roleFor(ctx.user, a.connection_id)) throw forbidden("No access to this connection");
      const tree = await listTree(await clientFor(a.connection_id), visibleDbs(ctx.user, a.connection_id));
      return tree.map((d) => ({
        database: d.name,
        sizeBytes: d.sizeOnDisk,
        collections: d.collections.slice(0, 300).map((c) => (c.type === "collection" ? c.name : `${c.name} (${c.type})`)),
        ...(d.collections.length > 300 ? { moreCollections: d.collections.length - 300 } : {}),
      }));
    },
  }),
  tool({
    name: "collection_schema",
    description: "Field names, their types and how often they appear, from a random sample. Use before writing filters.",
    shape: { connection_id: conn, database: dbArg, collection: collArg, sample: z.number().int().min(10).max(1000).optional().describe("Documents to sample (default 200)") },
    async run(ctx, a) {
      const { schema } = await analyzeSchema(await collOf(ctx, a), undefined, a.sample ?? 200);
      const s = schema as { count: number; fields: { path: string[]; probability: number; types: { name: string; probability: number }[] }[] };
      const flat: { field: string; types: string; presentIn: string }[] = [];
      const walk = (fields: typeof s.fields) => {
        for (const f of fields) {
          flat.push({ field: f.path.join("."), types: f.types.map((t) => `${t.name} ${Math.round(t.probability * 100)}%`).join(", "), presentIn: `${Math.round(f.probability * 100)}%` });
          for (const t of f.types as unknown as { fields?: typeof s.fields }[]) if (t.fields && flat.length < 200) walk(t.fields);
        }
      };
      walk(s.fields);
      return { sampled: s.count, fields: flat.slice(0, 200) };
    },
  }),
  tool({
    name: "find",
    description: `Find documents. Returns at most ${MAX_DOCS}. Prefer count or aggregate for totals and summaries.`,
    shape: {
      connection_id: conn, database: dbArg, collection: collArg, filter: filterArg,
      projection: z.string().optional().describe("e.g. { name: 1, email: 1 }"),
      sort: z.string().optional().describe("e.g. { createdAt: -1 }"),
      limit: z.number().int().min(1).max(MAX_DOCS).optional().describe(`Default 10, max ${MAX_DOCS}`),
      skip: z.number().int().min(0).optional(),
    },
    async run(ctx, a) {
      const c = await collOf(ctx, a);
      return c.find(filterFrom(a.filter), { projection: projectFrom(a.projection), sort: sortFrom(a.sort), limit: a.limit ?? 10, skip: a.skip, maxTimeMS: 30_000 }).toArray();
    },
  }),
  tool({
    name: "count",
    description: "Count documents matching a filter (stops at 1,000,000).",
    shape: { connection_id: conn, database: dbArg, collection: collArg, filter: filterArg },
    async run(ctx, a) {
      const c = await collOf(ctx, a);
      const f = filterFrom(a.filter);
      if (!Object.keys(f).length) return { count: await c.estimatedDocumentCount(), estimated: true };
      const n = await c.countDocuments(f, { limit: 1_000_001, maxTimeMS: 30_000 });
      return n > 1_000_000 ? { count: 1_000_000, moreThan: true } : { count: n };
    },
  }),
  tool({
    name: "aggregate",
    description: `Run a read-only aggregation pipeline (no $out / $merge). At most ${MAX_DOCS} results. Good for group-by, totals and joins.`,
    shape: {
      connection_id: conn, database: dbArg, collection: collArg,
      pipeline: z.union([z.array(z.record(z.string(), z.unknown())), z.string()])
        .describe("Pipeline as a JSON array of stages (preferred), e.g. [{\"$group\": {\"_id\": \"$city\", \"n\": {\"$sum\": 1}}}], or the same as a shell-syntax string"),
    },
    async run(ctx, a) {
      const c = await collOf(ctx, a);
      const p = typeof a.pipeline === "string" ? await pipelineText(a.pipeline) : (EJSON.deserialize(a.pipeline as unknown as Document) as unknown as Document[]);
      if (!Array.isArray(p)) throw badRequest("Pipeline must be an array");
      if (hasWriteStage(p)) throw forbidden("$out and $merge are not allowed here");
      return c.aggregate([...p, { $limit: MAX_DOCS }], { maxTimeMS: 60_000, allowDiskUse: true }).toArray();
    },
  }),
  tool({
    name: "list_indexes",
    description: "Indexes of a collection, with size and how often each is used.",
    shape: { connection_id: conn, database: dbArg, collection: collArg },
    async run(ctx, a) { return listIndexes(await collOf(ctx, a)); },
  }),
  tool({
    name: "collection_stats",
    description: "Document count, average document size, storage and index sizes.",
    shape: { connection_id: conn, database: dbArg, collection: collArg },
    async run(ctx, a) { return collStats(await collOf(ctx, a)); },
  }),
  tool({
    name: "explain_find",
    description: "Query plan for a find: which index is used, documents examined vs returned, time. Use to explain slow queries.",
    shape: { connection_id: conn, database: dbArg, collection: collArg, filter: filterArg, sort: z.string().optional() },
    async run(ctx, a) {
      const e = (await explainFind(await collOf(ctx, a), { filter: a.filter, sort: a.sort, limit: 20 })) as Document;
      const st = e.executionStats ?? {};
      return { winningPlan: e.queryPlanner?.winningPlan, nReturned: st.nReturned, totalKeysExamined: st.totalKeysExamined, totalDocsExamined: st.totalDocsExamined, executionTimeMillis: st.executionTimeMillis };
    },
  }),
  // ----- writes: chat only, editor role, run only after the user clicks Confirm -----
  tool({
    name: "insert_documents",
    write: true,
    description: "Propose inserting documents. Nothing is written until the user confirms in the app.",
    shape: { connection_id: conn, database: dbArg, collection: collArg, documents: z.string().describe("A document or array of documents in shell syntax") },
    async run(ctx, a) {
      const c = await collOf(ctx, a, "editor");
      const v = await shellValue<Document | Document[]>(a.documents, "documents");
      const docs = Array.isArray(v) ? v : [v];
      return propose(ctx.user, { ...a, kind: "insert", summary: `Insert ${docs.length} document(s) into ${a.database}.${a.collection}`, exec: async () => ({ inserted: (await c.insertMany(docs)).insertedCount }) });
    },
  }),
  tool({
    name: "update_many",
    write: true,
    description: "Propose updating all documents that match a filter. Nothing changes until the user confirms in the app.",
    shape: { connection_id: conn, database: dbArg, collection: collArg, filter: z.string().describe("Which documents"), update: z.string().describe("e.g. { $set: { status: 'active' } }") },
    async run(ctx, a) {
      const c = await collOf(ctx, a, "editor");
      const f = filterFrom(a.filter);
      const u = await shellValue<Document>(a.update, "update");
      const n = await c.countDocuments(f, { maxTimeMS: 15_000 });
      return propose(ctx.user, { ...a, kind: "update", summary: `Update ${n} document(s) in ${a.database}.${a.collection}`, exec: async () => { const r = await c.updateMany(f, u); return { matched: r.matchedCount, modified: r.modifiedCount }; } });
    },
  }),
  tool({
    name: "delete_many",
    write: true,
    description: "Propose deleting all documents that match a filter. Nothing is deleted until the user confirms in the app.",
    shape: { connection_id: conn, database: dbArg, collection: collArg, filter: z.string().describe("Which documents (an empty filter is refused)") },
    async run(ctx, a) {
      const c = await collOf(ctx, a, "editor");
      const f = filterFrom(a.filter);
      if (!Object.keys(f).length) throw badRequest("Refusing to delete every document. Use a filter.");
      const n = await c.countDocuments(f, { maxTimeMS: 15_000 });
      return propose(ctx.user, { ...a, kind: "delete", summary: `Delete ${n} document(s) from ${a.database}.${a.collection}`, exec: async () => ({ deleted: (await c.deleteMany(f)).deletedCount }) });
    },
  }),
];

/** Tools for an entry point: MCP never gets write tools. */
export const toolsFor = (via: ToolCtx["via"]) => TOOLS.filter((t) => via === "chat" || !t.write);

/** Run a tool by name with validated input. Returns compact text (EJSON), never throws. */
export async function runTool(ctx: ToolCtx, name: string, input: unknown): Promise<{ ok: boolean; text: string; value?: unknown }> {
  const t = toolsFor(ctx.via).find((x) => x.name === name);
  if (!t) return { ok: false, text: `Unknown tool: ${name}` };
  const parsed = z.object(t.shape).safeParse(input ?? {});
  if (!parsed.success) return { ok: false, text: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
  const a = parsed.data as { connection_id?: string; database?: string; collection?: string };
  try {
    const out = await t.run(ctx, parsed.data);
    await audit({ userId: ctx.user.id, userEmail: ctx.user.email, action: `ai.${ctx.via}.${name}`, connectionId: a.connection_id, db: a.database, coll: a.collection, detail: input });
    const text = EJSON.stringify(out, { relaxed: true });
    return { ok: true, value: out, text: text.length > MAX_OUT ? `${text.slice(0, MAX_OUT)}… (output cut; use a narrower query or projection)` : text };
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : String(e) };
  }
}

/** JSON Schema of a tool's input (for chat model APIs). */
export const inputSchema = (t: ToolDef) => {
  const { $schema: _s, ...rest } = z.toJSONSchema(z.object(t.shape)) as Record<string, unknown>;
  return rest;
};
