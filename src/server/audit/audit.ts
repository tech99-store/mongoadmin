import "server-only";
import { headers } from "next/headers";
import { store } from "@/server/store/sqlite";

export interface AuditEntry {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  connectionId?: string;
  db?: string;
  coll?: string;
  detail?: unknown;
}

/** Append-only audit trail. Never throws into the caller. */
export async function audit(e: AuditEntry) {
  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "";
    const detail = e.detail === undefined ? null : JSON.stringify(e.detail).slice(0, 4000);
    store()
      .prepare(
        "INSERT INTO audit_log (at, user_id, user_email, action, connection_id, db, coll, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(Date.now(), e.userId ?? null, e.userEmail ?? null, e.action, e.connectionId ?? null, e.db ?? null, e.coll ?? null, detail, ip);
  } catch (err) {
    console.error("[audit] failed", err);
  }
}

export function listAudit(limit = 200, before?: number) {
  return store()
    .prepare("SELECT * FROM audit_log WHERE (? IS NULL OR id < ?) ORDER BY id DESC LIMIT ?")
    .all(before ?? null, before ?? null, limit);
}
