import { z } from "zod";
import { route } from "@/server/http/handler";
import { HttpError } from "@/server/http/errors";
import { ensureSuperAdmin, toPublic, users } from "@/server/users/repo";
import { verifyPassword } from "@/server/crypto";
import { createSession } from "@/server/auth/session";
import { audit } from "@/server/audit/audit";

const body = z.object({ email: z.email(), password: z.string().min(1) });

export const POST = route(async (req) => {
  await ensureSuperAdmin();
  const { email, password } = body.parse(await req.json());
  const user = users.byEmail(email);
  const invalid = new HttpError(401, "Email or password is incorrect", "invalid_credentials");

  if (!user || user.disabled) {
    await verifyPassword(password, "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86)); // equalise timing
    await audit({ userEmail: email, action: "login.failed" });
    throw invalid;
  }
  if (user.locked_until && user.locked_until > Date.now()) {
    throw new HttpError(429, "Too many failed attempts. Try again in a few minutes.", "locked");
  }
  const ok = await verifyPassword(password, user.password_hash);
  users.recordLogin(user.id, ok);
  if (!ok) {
    await audit({ userId: user.id, userEmail: user.email, action: "login.failed" });
    throw invalid;
  }
  await createSession(user);
  await audit({ userId: user.id, userEmail: user.email, action: "login" });
  return { user: toPublic(user) };
});
