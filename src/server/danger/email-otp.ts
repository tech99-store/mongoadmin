import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { store } from "@/server/store/sqlite";
import { env } from "@/server/config/env";
import { badRequest } from "@/server/http/errors";

const TTL = 10 * 60_000;
const hash = (code: string) => createHash("sha256").update(`mongoadmin:otp:${env().MONGOADMIN_SECRET}:${code}`).digest("hex");

/** Create a 6-digit code for (user, purpose), replacing any older one, and email it. */
export async function sendEmailOtp(userId: string, email: string, purpose: string, what: string) {
  const e = env();
  if (!e.SMTP_HOST || !e.SMTP_FROM) throw badRequest("Email codes are turned on, but SMTP is not configured on the server (SMTP_HOST, SMTP_FROM).");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  store()
    .prepare("INSERT INTO otp_codes (user_id, purpose, code_hash, expires_at, attempts) VALUES (?, ?, ?, ?, 0) ON CONFLICT(user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0")
    .run(userId, purpose, hash(code), Date.now() + TTL);
  const t = nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: e.SMTP_PORT ?? 587,
    secure: e.SMTP_SECURE === "true",
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
  });
  await t.sendMail({
    from: e.SMTP_FROM,
    to: email,
    subject: `Mongo Admin code: ${code}`,
    text: `Your Mongo Admin code is ${code}\n\nIt confirms: ${what}\nIt expires in 10 minutes. If you did not ask for this, ignore this email and tell your admin.`,
  });
}

/** Check and consume a code. Five wrong tries burn it. */
export function verifyEmailOtp(userId: string, purpose: string, code: string): boolean {
  const db = store();
  const row = db.prepare("SELECT code_hash, expires_at, attempts FROM otp_codes WHERE user_id = ? AND purpose = ?").get(userId, purpose) as { code_hash: string; expires_at: number; attempts: number } | undefined;
  if (!row || row.expires_at < Date.now() || row.attempts >= 5) return false;
  const ok = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(code.replace(/\s/g, ""))));
  if (ok) db.prepare("DELETE FROM otp_codes WHERE user_id = ? AND purpose = ?").run(userId, purpose);
  else db.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?").run(userId, purpose);
  return ok;
}
