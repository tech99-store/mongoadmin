import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { connections } from "@/server/connections/repo";
import { connectionInput } from "@/server/connections/schema";
import { audit } from "@/server/audit/audit";

export const GET = route(async () => {
  await requireAdmin();
  return { connections: connections.list() };
});

export const POST = route(async (req) => {
  const admin = await requireAdmin();
  const input = connectionInput.parse(await req.json());
  const conn = connections.create({ ...input, createdBy: admin.id });
  await audit({ userId: admin.id, userEmail: admin.email, action: "connection.create", connectionId: conn.id, detail: { name: conn.name, host: conn.hostLabel } });
  return { connection: conn };
});
