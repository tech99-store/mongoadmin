import "server-only";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { canDestroy, requireUser, roleFor } from "@/server/auth/access";
import { assertCollName, assertDbName } from "@/server/mongo/scope";
import { audit } from "@/server/audit/audit";
import { badRequest, forbidden, HttpError } from "@/server/http/errors";
import { decrypt } from "@/server/crypto";
import { getPolicy } from "./policy";
import { sendEmailOtp, verifyEmailOtp } from "./email-otp";
import { verifyTotp } from "./totp";
import { assertCollDestroyable, assertDestroyable, requests, runDanger } from "./service";

const body = z.object({ action: z.enum(["wipe", "drop"]), confirm: z.string(), code: z.string().optional() });

/**
 * Wipe or drop a database, or one collection when `coll` is given.
 * Steps: permission → typed name → one-time code (if set) → admin approval (if set) → run.
 */
export async function dangerFlow(req: NextRequest, cid: string, rawDb: string, rawColl?: string) {
  const user = await requireUser();
  const db = decodeURIComponent(rawDb);
  const coll = rawColl ? decodeURIComponent(rawColl) : null;
  assertDbName(db);
  assertDestroyable(db);
  if (coll) { assertCollName(coll); assertCollDestroyable(coll); }
  if (!roleFor(user, cid, db) || !canDestroy(user, cid, db)) throw forbidden(`You don't have permission to wipe or delete this ${coll ? "collection" : "database"}`);
  const b = body.parse(await req.json());
  const target = coll ?? db;
  if (b.confirm !== target) throw badRequest(`Type the ${coll ? "collection" : "database"} name to confirm`);

  const policy = getPolicy();
  const where = coll ? `${db}.${coll}` : db;
  const label = b.action === "drop" ? `delete ${coll ? "collection" : "database"} ${where}` : `wipe all data in ${where}`;
  const purpose = `danger:${cid}:${where}:${b.action}`;

  if (policy.otp === "email") {
    if (!b.code) {
      await sendEmailOtp(user.id, user.email, purpose, label);
      return { status: "need_code", method: "email", sentTo: user.email };
    }
    if (!verifyEmailOtp(user.id, purpose, b.code)) throw badRequest("Wrong or expired code");
  } else if (policy.otp === "totp") {
    if (!user.totp_enabled || !user.totp_secret) throw new HttpError(400, "Set up an authenticator app first", "totp_setup");
    if (!b.code) return { status: "need_code", method: "totp" };
    if (!verifyTotp(decrypt(user.totp_secret), b.code)) throw badRequest("Wrong code. Check your authenticator app and try again.");
  }

  const kind = coll ? "collection" : "database";
  if (policy.requireApproval && !user.is_super_admin) {
    const id = requests.create({ userId: user.id, userEmail: user.email, cid, db, coll, action: b.action });
    await audit({ userId: user.id, userEmail: user.email, action: `${kind}.${b.action}.requested`, connectionId: cid, db, coll: coll ?? undefined, detail: { requestId: id } });
    return { status: "pending", requestId: id };
  }

  const r = await runDanger(cid, db, b.action, coll);
  await audit({ userId: user.id, userEmail: user.email, action: `${kind}.${b.action}`, connectionId: cid, db, coll: coll ?? undefined, detail: r });
  return { status: "done", ...r };
}
