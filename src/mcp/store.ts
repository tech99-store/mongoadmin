import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { store } from "@/server/store/sqlite";
import { decrypt, encrypt, newId } from "@/server/crypto";
import { badRequest, notFound } from "@/server/http/errors";

// ---------------- Connection AI policy ----------------

/** off = no AI · local = only models marked "local" (Ollama / self-hosted) · any = any model and MCP clients. */
export type AiPolicy = "off" | "local" | "any";
export const AI_POLICIES: AiPolicy[] = ["off", "local", "any"];

export function policyOf(connectionId: string): AiPolicy {
  const r = store().prepare("SELECT ai_policy FROM connections WHERE id = ?").get(connectionId) as { ai_policy: AiPolicy } | undefined;
  return r?.ai_policy ?? "off";
}

export function allPolicies(): Record<string, AiPolicy> {
  const rows = store().prepare("SELECT id, ai_policy FROM connections").all() as unknown as { id: string; ai_policy: AiPolicy }[];
  return Object.fromEntries(rows.map((r) => [r.id, r.ai_policy]));
}

export function setPolicy(connectionId: string, policy: AiPolicy) {
  if (!AI_POLICIES.includes(policy)) throw badRequest("Policy must be off, local or any");
  const res = store().prepare("UPDATE connections SET ai_policy = ? WHERE id = ?").run(policy, connectionId);
  if (!res.changes) throw notFound("Connection not found");
}

/**
 * May data from this connection reach this AI?
 * `local` = the model runs on infrastructure you control (null = an external MCP client, never local).
 */
export function aiAllowed(connectionId: string, local: boolean | null) {
  const p = policyOf(connectionId);
  return p === "any" || (p === "local" && local === true);
}

// ---------------- Providers ----------------

export type ProviderKind = "anthropic" | "openai";
interface ProviderRow { id: string; name: string; kind: ProviderKind; base_url: string; model: string; key_encrypted: string | null; local: number; created_at: number }
export interface Provider { id: string; name: string; kind: ProviderKind; baseUrl: string; model: string; hasKey: boolean; local: boolean }

const pub = (r: ProviderRow): Provider => ({ id: r.id, name: r.name, kind: r.kind, baseUrl: r.base_url, model: r.model, hasKey: !!r.key_encrypted, local: !!r.local });

function checkUrl(u: string) {
  try {
    const url = new URL(u);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
  } catch {
    throw badRequest("Base URL must start with http:// or https://");
  }
  return u.replace(/\/+$/, "");
}

export const providers = {
  list(): Provider[] {
    return (store().prepare("SELECT * FROM ai_providers ORDER BY created_at").all() as unknown as ProviderRow[]).map(pub);
  },
  get(id: string): Provider & { key: string | null } {
    const r = store().prepare("SELECT * FROM ai_providers WHERE id = ?").get(id) as ProviderRow | undefined;
    if (!r) throw notFound("AI model not found");
    return { ...pub(r), key: r.key_encrypted ? decrypt(r.key_encrypted) : null };
  },
  create(i: { name: string; kind: ProviderKind; baseUrl: string; model: string; key?: string; local: boolean }) {
    const id = newId(9);
    store()
      .prepare("INSERT INTO ai_providers (id, name, kind, base_url, model, key_encrypted, local, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, i.name, i.kind, checkUrl(i.baseUrl), i.model, i.key ? encrypt(i.key) : null, i.local ? 1 : 0, Date.now());
    return providers.get(id);
  },
  /** `key`: undefined = keep, "" = remove, text = replace. */
  update(id: string, i: { name?: string; kind?: ProviderKind; baseUrl?: string; model?: string; key?: string; local?: boolean }) {
    const cur = providers.get(id);
    const keyEnc = i.key === undefined ? (cur.key ? encrypt(cur.key) : null) : i.key ? encrypt(i.key) : null;
    store()
      .prepare("UPDATE ai_providers SET name = ?, kind = ?, base_url = ?, model = ?, key_encrypted = ?, local = ? WHERE id = ?")
      .run(i.name ?? cur.name, i.kind ?? cur.kind, checkUrl(i.baseUrl ?? cur.baseUrl), i.model ?? cur.model, keyEnc, (i.local ?? cur.local) ? 1 : 0, id);
    return providers.get(id);
  },
  remove(id: string) {
    store().prepare("DELETE FROM ai_providers WHERE id = ?").run(id);
  },
};

// ---------------- Personal access tokens (MCP) ----------------

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export const tokens = {
  list(userId: string) {
    return store().prepare("SELECT id, name, created_at, last_used_at FROM ai_tokens WHERE user_id = ? ORDER BY created_at DESC").all(userId) as unknown as {
      id: string; name: string; created_at: number; last_used_at: number | null;
    }[];
  },
  /** Returns the token text once; only its hash is stored. */
  create(userId: string, name: string) {
    const token = `ma_${randomBytes(24).toString("base64url")}`;
    const id = newId(9);
    store().prepare("INSERT INTO ai_tokens (id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)").run(id, userId, name, hash(token), Date.now());
    return { id, token };
  },
  remove(userId: string, id: string) {
    store().prepare("DELETE FROM ai_tokens WHERE id = ? AND user_id = ?").run(id, userId);
  },
  /** User id for a token, or null. */
  verify(token: string): string | null {
    if (!token.startsWith("ma_")) return null;
    const r = store().prepare("SELECT id, user_id FROM ai_tokens WHERE token_hash = ?").get(hash(token)) as { id: string; user_id: string } | undefined;
    if (!r) return null;
    store().prepare("UPDATE ai_tokens SET last_used_at = ? WHERE id = ?").run(Date.now(), r.id);
    return r.user_id;
  },
};
