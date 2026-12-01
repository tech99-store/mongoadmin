import "server-only";
import { z } from "zod";
import { store } from "@/server/store/sqlite";
import { env } from "@/server/config/env";

/**
 * Safety policy for wiping / dropping databases, set by admins.
 * Typing the database name is always required; these add extra steps.
 */
export const policySchema = z.object({
  /** Requests from anyone except the super admin wait for an admin to approve them. */
  requireApproval: z.boolean().default(false),
  /** One-time code the requester must enter: none, emailed code, or authenticator app. */
  otp: z.enum(["none", "email", "totp"]).default("none"),
});
export type DangerPolicy = z.infer<typeof policySchema>;

const KEY = "danger_policy";

export function getPolicy(): DangerPolicy {
  const row = store().prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as { value: string } | undefined;
  try { return policySchema.parse(row ? JSON.parse(row.value) : {}); } catch { return policySchema.parse({}); }
}

export function setPolicy(p: DangerPolicy) {
  store().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, JSON.stringify(p));
}

export function smtpConfigured() {
  const e = env();
  return !!(e.SMTP_HOST && e.SMTP_FROM);
}
