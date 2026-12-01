import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { requests } from "@/server/danger/service";
import { connections } from "@/server/connections/repo";

export const GET = route(async () => {
  await requireAdmin();
  const names = new Map(connections.list().map((c) => [c.id, c.name]));
  return { requests: requests.list().map((r) => ({ ...r, connection_name: names.get(r.connection_id) ?? "Removed connection" })) };
});
