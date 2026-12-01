import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { getPolicy, policySchema, setPolicy, smtpConfigured } from "@/server/danger/policy";
import { requests } from "@/server/danger/service";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

export const GET = route(async () => {
  await requireAdmin();
  return { policy: getPolicy(), smtp: smtpConfigured(), pending: requests.pendingCount() };
});

export const PUT = route(async (req) => {
  const me = await requireAdmin();
  const p = policySchema.parse(await req.json());
  if (p.otp === "email" && !smtpConfigured()) throw badRequest("Set SMTP_HOST and SMTP_FROM on the server before turning on email codes");
  setPolicy(p);
  await audit({ userId: me.id, userEmail: me.email, action: "security.policy", detail: p });
  return { policy: p };
});
