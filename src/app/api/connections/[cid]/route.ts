import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { connections } from "@/server/connections/repo";
import { audit } from "@/server/audit/audit";
import { connectionInput } from "@/server/connections/schema";

export const PATCH = route<{ cid: string }>(async (req, { cid }) => {
  const admin = await requireAdmin();
  const patch = connectionInput.partial().parse(await req.json());
  const conn = connections.update(cid, patch);
  await audit({ userId: admin.id, userEmail: admin.email, action: "connection.update", connectionId: cid, detail: { name: conn.name, uriChanged: !!patch.uri } });
  return { connection: conn };
});

export const DELETE = route<{ cid: string }>(async (_req, { cid }) => {
  const admin = await requireAdmin();
  const conn = connections.get(cid);
  connections.remove(cid);
  await audit({ userId: admin.id, userEmail: admin.email, action: "connection.delete", connectionId: cid, detail: { name: conn.name } });
  return { ok: true };
});
