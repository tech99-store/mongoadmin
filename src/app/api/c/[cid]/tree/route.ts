import { route } from "@/server/http/handler";
import { canDestroy, requireUser, roleFor, visibleDbs } from "@/server/auth/access";
import { clientFor, connections } from "@/server/connections/repo";
import { listTree } from "@/server/mongo/browse";
import { forbidden } from "@/server/http/errors";

export const GET = route<{ cid: string }>(async (_req, { cid }) => {
  const user = await requireUser();
  if (!roleFor(user, cid)) throw forbidden();
  const conn = connections.get(cid);
  const client = await clientFor(cid);
  const databases = await listTree(client, visibleDbs(user, cid));
  return {
    connection: conn,
    databases: databases.map((d) => ({ ...d, role: roleFor(user, cid, d.name), canDestroy: !["admin", "config", "local"].includes(d.name) && canDestroy(user, cid, d.name) })),
  };
});
