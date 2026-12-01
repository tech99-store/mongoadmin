import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { toPublic, users } from "@/server/users/repo";
import { audit } from "@/server/audit/audit";
import { badRequest, forbidden, notFound } from "@/server/http/errors";

type P = { uid: string };

const patchBody = z.object({
  name: z.string().trim().max(80).optional(),
  password: z.string().min(10, "Password must be at least 10 characters").optional(),
  isAdmin: z.boolean().optional(),
  disabled: z.boolean().optional(),
  grants: z.array(z.object({ connection_id: z.string(), db: z.string().default("*"), role: z.enum(["viewer", "editor", "admin"]), can_destroy: z.boolean().default(false) })).optional(),
});

export const PATCH = route<P>(async (req, { uid }) => {
  const me = await requireAdmin();
  const target = users.byId(uid);
  if (!target) throw notFound("User not found");
  const b = patchBody.parse(await req.json());
  if (target.is_super_admin) throw forbidden("The super admin is managed through environment variables");
  if ((target.is_admin || b.isAdmin !== undefined) && !me.is_super_admin) throw forbidden("Only the super admin can change admins");
  if (target.id === me.id && b.disabled) throw badRequest("You cannot disable yourself");
  const u = await users.update(uid, b);
  if (b.grants) users.setGrants(uid, b.grants);
  await audit({ userId: me.id, userEmail: me.email, action: "user.update", detail: { email: target.email, ...b, password: b.password ? "(changed)" : undefined } });
  return { user: { ...toPublic(u!), grants: users.grants(uid) } };
});

export const DELETE = route<P>(async (_req, { uid }) => {
  const me = await requireAdmin();
  const target = users.byId(uid);
  if (!target) throw notFound("User not found");
  if (target.is_super_admin) throw forbidden("The super admin cannot be deleted");
  if (target.is_admin && !me.is_super_admin) throw forbidden("Only the super admin can delete admins");
  if (target.id === me.id) throw badRequest("You cannot delete yourself");
  users.remove(uid);
  await audit({ userId: me.id, userEmail: me.email, action: "user.delete", detail: { email: target.email } });
  return { ok: true };
});
