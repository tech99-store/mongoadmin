import { z } from "zod";
import QRCode from "qrcode";
import { route } from "@/server/http/handler";
import { requireUser } from "@/server/auth/access";
import { users } from "@/server/users/repo";
import { decrypt, encrypt } from "@/server/crypto";
import { newTotpSecret, otpauthUrl, verifyTotp } from "@/server/danger/totp";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

export const GET = route(async () => {
  const u = await requireUser();
  return { enabled: !!u.totp_enabled };
});

/** Two steps: `setup` returns a QR for a new secret; `verify` turns it on once a code matches. */
export const POST = route(async (req) => {
  const u = await requireUser();
  const b = z.discriminatedUnion("step", [z.object({ step: z.literal("setup") }), z.object({ step: z.literal("verify"), code: z.string() })]).parse(await req.json());
  if (u.totp_enabled) throw badRequest("Authenticator is already set up. Ask an admin to reset it.");
  if (b.step === "setup") {
    const secret = newTotpSecret();
    users.setTotp(u.id, encrypt(secret), false);
    const url = otpauthUrl(secret, u.email);
    return { secret, qr: await QRCode.toDataURL(url, { margin: 1, width: 200 }) };
  }
  if (!u.totp_secret || !verifyTotp(decrypt(u.totp_secret), b.code)) throw badRequest("Wrong code. Check the time on your phone and try again.");
  users.setTotp(u.id, u.totp_secret, true);
  await audit({ userId: u.id, userEmail: u.email, action: "user.totp.enabled" });
  return { enabled: true };
});
