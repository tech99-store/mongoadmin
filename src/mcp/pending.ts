import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "@/server/audit/audit";
import { notFound } from "@/server/http/errors";
import type { UserRow } from "@/server/users/repo";

/**
 * Changes proposed by the chat model wait here until the user clicks Confirm (10 minutes).
 * Process memory on purpose: a restart simply drops unconfirmed proposals.
 */
interface Pending {
  userId: string;
  kind: "insert" | "update" | "delete";
  summary: string;
  connection_id: string;
  database: string;
  collection: string;
  exec: () => Promise<unknown>;
  expires: number;
}

const g = globalThis as unknown as { __maPending?: Map<string, Pending> };
const pending = (g.__maPending ??= new Map());
const TTL = 10 * 60_000;

export function propose(user: UserRow, p: Omit<Pending, "userId" | "expires"> & Record<string, unknown>) {
  for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
  const id = randomUUID();
  pending.set(id, { userId: user.id, kind: p.kind, summary: p.summary, connection_id: p.connection_id, database: p.database, collection: p.collection, exec: p.exec, expires: Date.now() + TTL });
  return { status: "waiting_for_user_confirmation", confirmationId: id, summary: p.summary, note: "Nothing has changed yet. Tell the user to press Confirm in the chat." };
}

export function peek(id: string) {
  const p = pending.get(id);
  return p && p.expires > Date.now() ? { summary: p.summary, kind: p.kind } : null;
}

/** Run (confirm) or drop (cancel) a proposal. Only the user it was proposed to can do this. */
export async function decide(user: UserRow, id: string, run: boolean) {
  const p = pending.get(id);
  if (!p || p.userId !== user.id || p.expires < Date.now()) throw notFound("This change expired or was already handled");
  pending.delete(id);
  if (!run) return { cancelled: true };
  const result = await p.exec();
  await audit({ userId: user.id, userEmail: user.email, action: `ai.chat.${p.kind}.confirmed`, connectionId: p.connection_id, db: p.database, coll: p.collection, detail: { summary: p.summary, result } });
  return { done: true, summary: p.summary, result };
}
