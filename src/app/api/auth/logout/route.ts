import { route } from "@/server/http/handler";
import { clearSession, currentUser } from "@/server/auth/session";
import { audit } from "@/server/audit/audit";

export const POST = route(async () => {
  const u = await currentUser();
  await clearSession();
  if (u) await audit({ userId: u.id, userEmail: u.email, action: "logout" });
  return { ok: true };
});
