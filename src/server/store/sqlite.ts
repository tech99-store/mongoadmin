import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { env } from "@/server/config/env";
import { migrations } from "./migrations";

const globalForStore = globalThis as unknown as { __mongoadminStore?: DatabaseSync };

/** Single SQLite handle for app data (users, roles, connections, audit). Lives on the host disk. */
export function store(): DatabaseSync {
  if (globalForStore.__mongoadminStore) return globalForStore.__mongoadminStore;
  const { dataDir } = env();
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, "mongoadmin.sqlite"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  globalForStore.__mongoadminStore = db;
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)");
  const row = db.prepare("SELECT version FROM schema_version LIMIT 1").get() as { version: number } | undefined;
  let current = row?.version ?? 0;
  if (!row) db.prepare("INSERT INTO schema_version (version) VALUES (0)").run();
  for (const m of migrations) {
    if (m.version <= current) continue;
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.prepare("UPDATE schema_version SET version = ?").run(m.version);
      db.exec("COMMIT");
      current = m.version;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

/** Run fn inside a transaction. */
export function tx<T>(fn: (db: DatabaseSync) => T): T {
  const db = store();
  db.exec("BEGIN");
  try {
    const out = fn(db);
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
