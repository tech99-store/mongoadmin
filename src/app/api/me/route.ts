import { route } from "@/server/http/handler";
import { requireUser, roleFor } from "@/server/auth/access";
import { toPublic } from "@/server/users/repo";
import { connections } from "@/server/connections/repo";

/** Current user + the connections they can reach, with their role on each. */
export const GET = route(async () => {
  const user = await requireUser();
  const conns = connections
    .list()
    .map((c) => ({ ...c, role: roleFor(user, c.id) }))
    .filter((c) => c.role !== null);
  return { user: toPublic(user), connections: conns };
});
