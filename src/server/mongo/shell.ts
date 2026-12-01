import "server-only";
import type { Db, Document } from "mongodb";
import { badRequest, forbidden } from "@/server/http/errors";
import { ROLE_RANK, type Role } from "@/server/users/repo";
import { shellValue } from "./parse";

/**
 * mongosh-style console WITHOUT arbitrary code execution.
 * Supported: `db.<coll>.<method>(args...)`, `db.<method>(args...)`, `show collections|dbs`, `use <db>`.
 * Args are parsed by the sandboxed shell-bson parser; every method is mapped to a role.
 */
const COLL_METHODS: Record<string, Role> = {
  find: "viewer", findOne: "viewer", countDocuments: "viewer", estimatedDocumentCount: "viewer",
  distinct: "viewer", aggregate: "viewer", getIndexes: "viewer", stats: "viewer",
  insertOne: "editor", insertMany: "editor", updateOne: "editor", updateMany: "editor",
  replaceOne: "editor", deleteOne: "editor", deleteMany: "editor",
  findOneAndUpdate: "editor", findOneAndReplace: "editor", findOneAndDelete: "editor", bulkWrite: "editor",
  createIndex: "admin", dropIndex: "admin", drop: "admin", renameCollection: "admin",
};
const DB_METHODS: Record<string, Role> = {
  getCollectionNames: "viewer", stats: "viewer", serverStatus: "viewer", version: "viewer",
  createCollection: "admin", dropDatabase: "admin", runCommand: "admin",
};

export interface ShellResult {
  db: string;
  output: unknown;
  ms: number;
}

export async function runShell(getDb: (name: string) => Db, currentDb: string, input: string, role: Role, roleForDb: (db: string) => Role | null): Promise<ShellResult> {
  const line = input.trim().replace(/;$/, "");
  const started = performance.now();
  const done = (db: string, output: unknown) => ({ db, output, ms: Math.round(performance.now() - started) });

  const use = line.match(/^use\s+([^\s;]+)$/);
  if (use) {
    if (!roleForDb(use[1])) throw forbidden(`No access to database '${use[1]}'`);
    return done(use[1], `switched to db ${use[1]}`);
  }
  if (/^show\s+(collections|tables)$/.test(line)) {
    const cs = await getDb(currentDb).listCollections({}, { nameOnly: true }).toArray();
    return done(currentDb, cs.map((c) => c.name).sort());
  }
  if (/^show\s+(dbs|databases)$/.test(line)) {
    const r = await getDb("admin").admin().listDatabases();
    return done(currentDb, r.databases.filter((d) => roleForDb(d.name)).map((d) => ({ name: d.name, sizeOnDisk: d.sizeOnDisk })));
  }

  const db = getDb(currentDb);
  const calls = splitCalls(line);
  // db.<method>(...)
  const dbCall = calls && calls.target.length === 0 && calls.calls.length === 1 ? ["", calls.calls[0].name, calls.calls[0].args] : null;
  // db.<coll>.<method>(...)[.chain(...)]  or  db.getCollection('x').<method>(...)
  let m: [string, string, string, string] | null = null;
  if (calls && calls.calls.length >= 1) {
    let collName = calls.target.join(".");
    let rest = calls.calls;
    if (!collName && rest[0].name === "getCollection" && rest.length >= 2) {
      collName = String(await shellValue(rest[0].args, "collection name"));
      rest = rest.slice(1);
    }
    if (collName) {
      const chain = rest.slice(1).map((c) => `.${c.name}(${c.args})`).join("");
      m = [collName, rest[0].name, rest[0].args, chain];
    }
  }

  if (m) {
    const [collName, method, argText, chain] = m;
    const need = COLL_METHODS[method];
    if (!need) throw badRequest(`Unsupported method '${method}'. Supported: ${Object.keys(COLL_METHODS).join(", ")}`);
    if (ROLE_RANK[role] < ROLE_RANK[need]) throw forbidden(`'${method}' needs the '${need}' role`);
    const args = argText.trim() ? await shellValue<unknown[]>(`[${argText}]`, "arguments") : [];
    const coll = db.collection(collName);
    const mods = await parseChain(chain ?? "");
    let out: unknown;
    switch (method) {
      case "find": {
        let c = coll.find((args[0] as Document) ?? {}, { projection: args[1] as Document, promoteValues: false });
        if (mods.sort) c = c.sort(mods.sort as Document);
        c = c.skip(Number(mods.skip ?? 0)).limit(Math.min(Number(mods.limit ?? 20), 1000));
        out = mods.count ? await coll.countDocuments((args[0] as Document) ?? {}) : await c.toArray();
        break;
      }
      case "aggregate": {
        const pipe = (args[0] as Document[]) ?? [];
        if (pipe.some((s) => "$out" in s || "$merge" in s) && ROLE_RANK[role] < ROLE_RANK.editor) throw forbidden("$out/$merge need the 'editor' role");
        out = await coll.aggregate(pipe, { allowDiskUse: true, maxTimeMS: 60_000, promoteValues: false }).limit(1000).toArray();
        break;
      }
      case "getIndexes": out = await coll.indexes(); break;
      case "stats": out = (await coll.aggregate([{ $collStats: { storageStats: {} } }]).toArray())[0]; break;
      case "drop": throw forbidden("Use the collection ⋯ menu → Delete collection. It needs its own permission and safety checks.");
      case "renameCollection": out = await coll.rename(String(args[0])); break;
      default: {
        const fn = (coll as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method];
        out = await fn.apply(coll, args);
      }
    }
    return done(currentDb, out);
  }

  if (dbCall) {
    const [, method, argText] = dbCall;
    const need = DB_METHODS[method];
    if (!need) throw badRequest(`Unsupported db method '${method}'. Supported: ${Object.keys(DB_METHODS).join(", ")}`);
    if (ROLE_RANK[role] < ROLE_RANK[need]) throw forbidden(`'${method}' needs the '${need}' role`);
    const args = argText.trim() ? await shellValue<unknown[]>(`[${argText}]`, "arguments") : [];
    let out: unknown;
    switch (method) {
      case "getCollectionNames": out = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort(); break;
      case "stats": out = await db.command({ dbStats: 1 }); break;
      case "serverStatus": out = await db.admin().serverStatus(); break;
      case "version": out = (await db.admin().buildInfo()).version; break;
      case "createCollection": out = (await db.createCollection(String(args[0]), args[1] as Document)).collectionName; break;
      // Dropping a database goes through the database menu (separate permission + safety checks).
      case "dropDatabase": throw forbidden("Use the database ⋯ menu → Delete database. It needs its own permission and safety checks.");
      case "runCommand":
        if (args[0] && typeof args[0] === "object" && ("dropDatabase" in (args[0] as object) || "drop" in (args[0] as object))) throw forbidden("Use the ⋯ menu in the sidebar to delete databases or collections.");
        out = await db.command(args[0] as Document);
        break;
    }
    return done(currentDb, out);
  }

  throw badRequest("Not understood. Try: db.users.find({ age: { $gt: 18 } }).limit(5)  ·  show collections  ·  use mydb");
}

/**
 * Split `db.a.b.method(args).chain(args)` into target path ['a','b'] and calls, respecting
 * nested brackets and string literals. Returns null if it is not a `db.` expression.
 */
export function splitCalls(line: string): { target: string[]; calls: { name: string; args: string }[] } | null {
  if (!line.startsWith("db.")) return null;
  let i = 3;
  const target: string[] = [];
  const calls: { name: string; args: string }[] = [];
  while (i < line.length) {
    const id = line.slice(i).match(/^[A-Za-z_$][\w$-]*/);
    if (!id) return null;
    i += id[0].length;
    if (line[i] === "(") {
      const start = i + 1;
      let depth = 0;
      let quote: string | null = null;
      for (; i < line.length; i++) {
        const c = line[i];
        if (quote) {
          if (c === "\\") i++;
          else if (c === quote) quote = null;
        } else if (c === '"' || c === "'" || c === "`") quote = c;
        else if (c === "(" || c === "[" || c === "{") depth++;
        else if (c === ")" || c === "]" || c === "}") {
          depth--;
          if (depth === 0) break;
        }
      }
      if (depth !== 0) return null;
      calls.push({ name: id[0], args: line.slice(start, i).trim() });
      i++; // past ')'
    } else if (calls.length === 0) {
      target.push(id[0]);
    } else return null;
    if (i >= line.length) break;
    if (line[i] !== ".") return null;
    i++;
  }
  return calls.length ? { target, calls } : null;
}

/** .sort({...}).limit(n).skip(n).count() after find(). Parsed by the sandboxed parser, never eval. */
async function parseChain(chain: string) {
  const out: Record<string, unknown> = {};
  const parsed = chain ? splitCalls(`db.x${chain}`) : null;
  for (const { name, args: arg } of parsed?.calls ?? []) {
    if (name === "limit" || name === "skip") out[name] = Number(arg);
    else if (name === "sort") out.sort = await shellValue<Document>(arg || "{}", "sort");
    else if (name === "count" || name === "itcount") out.count = true;
    else if (name === "pretty" || name === "toArray") continue;
    else throw badRequest(`Unsupported cursor method .${name}()`);
  }
  return out;
}
