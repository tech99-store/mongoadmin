import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { toPublic, users } from "@/server/users/repo";
import { audit } from "@/server/audit/audit";
import { HttpError, forbidden } from "@/server/http/errors";

export const GET = route(async () => {
  await requireAdmin();
  return { users: users.list().map((u) => ({ ...toPublic(u), grants: users.grants(u.id) })) };
});

const createBody = z.object({
  email: z.email(),
  name: z.string().trim().max(80).default(""),
  password: z.string().min(10, "Password must be at least 10 characters"),
  isAdmin: z.boolean().default(false),
  grants: z.array(z.object({ connection_id: z.string(), db: z.string().default("*"), role: z.enum(["viewer", "editor", "admin"]), can_destroy: z.boolean().default(false) })).default([]),
});

export const POST = route(async (req) => {
  const me = await requireAdmin();
  const b = createBody.parse(await req.json());
  if (b.isAdmin && !me.is_super_admin) throw forbidden("Only the super admin can create admins");
  if (users.byEmail(b.email)) throw new HttpError(409, "A user with this email already exists", "exists");
  const u = await users.create(b);
  users.setGrants(u.id, b.grants);
  await audit({ userId: me.id, userEmail: me.email, action: "user.create", detail: { email: u.email, isAdmin: b.isAdmin, grants: b.grants } });
  return { user: { ...toPublic(u), grants: users.grants(u.id) } };
});
