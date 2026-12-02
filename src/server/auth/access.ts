import "server-only";
import { forbidden, unauthorized } from "@/server/http/errors";
import { ROLE_RANK, users, type Role, type UserRow } from "@/server/users/repo";
import { currentUser } from "./session";
import { ensureSuperAdmin } from "@/server/users/repo";

// The user row is loaded fresh for each request, so caching by that object = once per request.
// The tree route checks every database; without this it ran 2 SQLite queries per database.
const grantCache = new WeakMap<UserRow, ReturnType<typeof users.grants>>();
function grantsOf(user: UserRow) {
  let g = grantCache.get(user);
  if (!g) { g = users.grants(user.id); grantCache.set(user, g); }
  return g;
}

export async function requireUser(): Promise<UserRow> {
  await ensureSuperAdmin();
  const u = await currentUser();
  if (!u) throw unauthorized();
  return u;
}

export async function requireAdmin(): Promise<UserRow> {
  const u = await requireUser();
  if (!u.is_admin && !u.is_super_admin) throw forbidden("Admin access required");
  return u;
}

/** Highest role the user has on (connection, db). Admins get 'admin' everywhere. */
export function roleFor(user: UserRow, connectionId: string, db?: string): Role | null {
  if (user.is_super_admin || user.is_admin) return "admin";
  let best: Role | null = null;
  for (const g of grantsOf(user)) {
    if (g.connection_id !== connectionId) continue;
    if (g.db !== "*" && db !== undefined && g.db !== db) continue;
    if (g.db !== "*" && db === undefined) {
      // Connection-level check: any db grant gives at least visibility.
    }
    if (!best || ROLE_RANK[g.role] > ROLE_RANK[best]) best = g.role;
  }
  return best;
}

/** Databases a user may see on a connection ('*' = all). */
export function visibleDbs(user: UserRow, connectionId: string): "*" | Set<string> {
  if (user.is_super_admin || user.is_admin) return "*";
  const set = new Set<string>();
  for (const g of grantsOf(user)) {
    if (g.connection_id !== connectionId) continue;
    if (g.db === "*") return "*";
    set.add(g.db);
  }
  return set;
}

export async function requireRole(connectionId: string, db: string | undefined, min: Role) {
  const user = await requireUser();
  const role = roleFor(user, connectionId, db);
  if (!role) throw forbidden("You don't have access to this database");
  if (ROLE_RANK[role] < ROLE_RANK[min]) throw forbidden(`This needs the '${min}' role (you are '${role}')`);
  return { user, role };
}

/** May this user wipe or drop `db`? App admins always; others only with an explicit grant flag. */
export function canDestroy(user: UserRow, connectionId: string, db: string): boolean {
  if (user.is_super_admin || user.is_admin) return true;
  return grantsOf(user).some((g) => g.connection_id === connectionId && (g.db === "*" || g.db === db) && g.can_destroy);
}
