import "server-only";
import { EJSON } from "bson";
import type { Collection, Document } from "mongodb";
import { badRequest } from "@/server/http/errors";
import { filterFrom, projectFrom, sortFrom } from "./parse";

// ---------------- Export (streamed: constant memory for any collection size) ----------------

export function exportStream(coll: Collection, q: { filter?: string; project?: string; sort?: string; limit?: number; format: "json" | "csv"; fields?: string[] }) {
  const cursor = coll.find(filterFrom(q.filter), {
    projection: projectFrom(q.project),
    sort: sortFrom(q.sort),
    limit: q.limit && q.limit > 0 ? q.limit : undefined,
    batchSize: 1000,
    promoteValues: false,
  });
  const enc = new TextEncoder();
  let first = true;
  let header: string[] | null = q.fields?.length ? q.fields : null;
  const buffered: Document[] = [];

  return new ReadableStream<Uint8Array>({
    async start(ctrl) {
      if (q.format === "json") ctrl.enqueue(enc.encode("[\n"));
      else if (!header) {
        // CSV columns = union of fields in the first 200 docs (documents can have different shapes).
        const cols = new Set<string>();
        while (buffered.length < 200) {
          const d = await cursor.next();
          if (!d) break;
          buffered.push(d);
          Object.keys(flatten(EJSON.serialize(d, { relaxed: true }) as Document)).forEach((k) => cols.add(k));
        }
        header = [...cols];
      }
    },
    async pull(ctrl) {
      const doc = buffered.shift() ?? (await cursor.next());
      if (!doc) {
        if (q.format === "json") ctrl.enqueue(enc.encode("\n]\n"));
        ctrl.close();
        await cursor.close();
        return;
      }
      if (q.format === "json") {
        ctrl.enqueue(enc.encode((first ? "" : ",\n") + EJSON.stringify(doc, { relaxed: true })));
      } else {
        const flat = flatten(EJSON.serialize(doc, { relaxed: true }) as Document);
        if (!header) header = Object.keys(flat);
        if (first) ctrl.enqueue(enc.encode(header.map(csvCell).join(",") + "\n"));
        ctrl.enqueue(enc.encode(header.map((h) => csvCell(flat[h])).join(",") + "\n"));
      }
      first = false;
    },
    async cancel() {
      await cursor.close();
    },
  });
}

function flatten(o: Document, prefix = "", out: Record<string, unknown> = {}) {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const isExtJson = v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).some((x) => x.startsWith("$"));
    if (v && typeof v === "object" && !Array.isArray(v) && !isExtJson) flatten(v as Document, key, out);
    else out[key] = isExtJson ? Object.values(v as Document)[0] : v;
  }
  return out;
}

function csvCell(v: unknown): string {
  if (v === undefined || v === null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------------- Import ----------------

const BATCH = 1000;

export async function importText(coll: Collection, text: string, format: "json" | "csv", opts: { stopOnError: boolean }) {
  const docs = format === "json" ? parseJsonDocs(text) : parseCsv(text);
  let inserted = 0;
  const errors: string[] = [];
  for (let i = 0; i < docs.length; i += BATCH) {
    const batch = docs.slice(i, i + BATCH);
    try {
      const r = await coll.insertMany(batch, { ordered: opts.stopOnError });
      inserted += r.insertedCount;
    } catch (e) {
      const err = e as { result?: { insertedCount?: number }; insertedCount?: number; message: string };
      inserted += err.insertedCount ?? err.result?.insertedCount ?? 0;
      errors.push(err.message);
      if (opts.stopOnError) break;
    }
  }
  return { total: docs.length, inserted, errors: errors.slice(0, 20) };
}

/** JSON array, single object, or newline-delimited JSON. Extended JSON ($oid, $date) supported. */
function parseJsonDocs(text: string): Document[] {
  const t = text.trim();
  if (!t) throw badRequest("File is empty");
  try {
    const v = EJSON.parse(t, { relaxed: true });
    return Array.isArray(v) ? v : [v];
  } catch {
    try {
      return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => EJSON.parse(l, { relaxed: true }) as Document);
    } catch (e) {
      throw badRequest(`Not valid JSON / NDJSON: ${(e as Error).message}`);
    }
  }
}

/** RFC 4180 CSV; header row = field names (dot paths become nested); numbers/booleans auto-typed. */
function parseCsv(text: string): Document[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); if (row.some((x) => x !== "")) rows.push(row); }
  if (rows.length < 2) throw badRequest("CSV needs a header row and at least one data row");
  const [head, ...data] = rows;
  return data.map((r) => {
    const doc: Document = {};
    head.forEach((h, i) => setPath(doc, h.trim(), typed(r[i] ?? "")));
    return doc;
  });
}

function typed(s: string): unknown {
  if (s === "") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 16) return Number(s);
  return s;
}

function setPath(doc: Document, path: string, value: unknown) {
  const parts = path.split(".");
  let cur = doc;
  parts.forEach((p, i) => {
    if (i === parts.length - 1) cur[p] = value;
    else cur = cur[p] ??= {};
  });
}
