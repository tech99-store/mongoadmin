import "server-only";
import { MongoClient } from "mongodb";
import { store } from "@/server/store/sqlite";
import { decrypt, encrypt, newId } from "@/server/crypto";
import { badRequest, notFound } from "@/server/http/errors";

export type Environment = "production" | "staging" | "development";

interface ConnectionRow {
  id: string;
  name: string;
  environment: Environment;
  color: string;
  uri_encrypted: string;
  host_label: string;
  created_by: string | null;
  created_at: number;
}

export interface PublicConnection {
  id: string;
  name: string;
  environment: Environment;
  color: string;
  hostLabel: string;
  createdAt: number;
}

const toPublic = (r: ConnectionRow): PublicConnection => ({
  id: r.id,
  name: r.name,
  environment: r.environment,
  color: r.color,
  hostLabel: r.host_label,
  createdAt: r.created_at,
});

/** Host part of a connection string with credentials removed, safe to show in the UI. */
export function hostLabel(uri: string): string {
  const m = uri.match(/^mongodb(\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i);
  if (!m) throw badRequest("Connection string must start with mongodb:// or mongodb+srv://");
  return m[2];
}

export const connections = {
  list(): PublicConnection[] {
    return (store().prepare("SELECT * FROM connections ORDER BY created_at ASC").all() as unknown as ConnectionRow[]).map(toPublic);
  },
  get(id: string): PublicConnection {
    const r = store().prepare("SELECT * FROM connections WHERE id = ?").get(id) as ConnectionRow | undefined;
    if (!r) throw notFound("Connection not found");
    return toPublic(r);
  },
  uri(id: string): string {
    const r = store().prepare("SELECT uri_encrypted FROM connections WHERE id = ?").get(id) as { uri_encrypted: string } | undefined;
    if (!r) throw notFound("Connection not found");
    return decrypt(r.uri_encrypted);
  },
  create(input: { name: string; uri: string; environment: Environment; color: string; createdBy: string }) {
    const id = newId(9);
    store()
      .prepare(
        "INSERT INTO connections (id, name, environment, color, uri_encrypted, host_label, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(id, input.name, input.environment, input.color, encrypt(input.uri), hostLabel(input.uri), input.createdBy, Date.now());
    return connections.get(id);
  },
  update(id: string, patch: { name?: string; uri?: string; environment?: Environment; color?: string }) {
    const cur = connections.get(id);
    const uriEnc = patch.uri ? encrypt(patch.uri) : undefined;
    store()
      .prepare(
        `UPDATE connections SET name = ?, environment = ?, color = ?,
           uri_encrypted = COALESCE(?, uri_encrypted), host_label = COALESCE(?, host_label) WHERE id = ?`,
      )
      .run(
        patch.name ?? cur.name,
        patch.environment ?? cur.environment,
        patch.color ?? cur.color,
        uriEnc ?? null,
        patch.uri ? hostLabel(patch.uri) : null,
        id,
      );
    if (patch.uri) void closeClient(id);
    return connections.get(id);
  },
  remove(id: string) {
    store().prepare("DELETE FROM connections WHERE id = ?").run(id);
    void closeClient(id);
  },
};

// ---- Pooled MongoClient per connection (reused across requests; this is what keeps it fast). ----

const g = globalThis as unknown as { __mongoadminClients?: Map<string, Promise<MongoClient>> };
const clients = (g.__mongoadminClients ??= new Map());

export function clientFor(id: string): Promise<MongoClient> {
  let p = clients.get(id);
  if (!p) {
    const uri = connections.uri(id);
    p = new MongoClient(uri, {
      appName: "MongoAdmin",
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    })
      .connect()
      .catch((e: unknown) => {
        clients.delete(id);
        throw e;
      });
    clients.set(id, p);
  }
  return p;
}

export async function closeClient(id: string) {
  const p = clients.get(id);
  clients.delete(id);
  if (p) await p.then((c: MongoClient) => c.close()).catch(() => undefined);
}

/** Try a connection string without saving it. */
export async function testUri(uri: string) {
  const c = new MongoClient(uri, { serverSelectionTimeoutMS: 6000, connectTimeoutMS: 6000 });
  try {
    await c.connect();
    const info = await c.db("admin").command({ buildInfo: 1 });
    return { ok: true as const, version: String(info.version) };
  } finally {
    await c.close().catch(() => undefined);
  }
}

/** Fixed id of the connection that comes from MONGOADMIN_MONGODB_URL. */
export const ENV_CONNECTION_ID = "env-default";

/**
 * Create or update the connection given by MONGOADMIN_MONGODB_URL so a fresh install shows the
 * database straight away. Admins can rename or recolour it in the UI; the URL always follows env.
 */
export function syncEnvConnection(cfg: { uri?: string; name: string; environment: Environment }) {
  if (!cfg.uri) return;
  const db = store();
  const row = db.prepare("SELECT uri_encrypted FROM connections WHERE id = ?").get(ENV_CONNECTION_ID) as { uri_encrypted: string } | undefined;
  if (!row) {
    db.prepare(
      "INSERT INTO connections (id, name, environment, color, uri_encrypted, host_label, created_by, created_at, ai_policy) VALUES (?, ?, ?, 'none', ?, ?, NULL, ?, ?)",
    ).run(ENV_CONNECTION_ID, cfg.name, cfg.environment, encrypt(cfg.uri), hostLabel(cfg.uri), Date.now(), cfg.environment === "production" ? "local" : "any");
    return;
  }
  if (decrypt(row.uri_encrypted) !== cfg.uri) connections.update(ENV_CONNECTION_ID, { uri: cfg.uri });
}
