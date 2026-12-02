import "server-only";
import { syncEnvConnection } from "@/server/connections/repo";
import { store } from "@/server/store/sqlite";
import { hashPassword, newId, verifyPassword } from "@/server/crypto";
import { env } from "@/server/config/env";

export type Role = "viewer" | "editor" | "admin";
export const ROLE_RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  is_super_admin: number;
  is_admin: number;
  disabled: number;
  failed_logins: number;
  locked_until: number | null;
  session_version: number;
  totp_secret: string | null;
  totp_enabled: number;
  created_at: number;
  last_login_at: number | null;
}

export interface Grant {
  connection_id: string;
  db: string;
  role: Role;
  /** May wipe or drop the database(s) this grant covers. */
  can_destroy?: boolean;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  totpEnabled: boolean;
}

export function toPublic(u: UserRow): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    isSuperAdmin: !!u.is_super_admin,
    isAdmin: !!u.is_admin || !!u.is_super_admin,
    disabled: !!u.disabled,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
    totpEnabled: !!u.totp_enabled,
  };
}

export const users = {
  byId(id: string) {
    return store().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  },
  byEmail(email: string) {
    return store().prepare("SELECT * FROM users WHERE email = ?").get(email.trim()) as UserRow | undefined;
  },
  list() {
    return store().prepare("SELECT * FROM users ORDER BY is_super_admin DESC, created_at ASC").all() as unknown as UserRow[];
  },
  async create(input: { email: string; name?: string; password: string; isAdmin?: boolean }) {
    const id = newId();
    store()
      .prepare(
        "INSERT INTO users (id, email, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(id, input.email.trim(), input.name ?? "", await hashPassword(input.password), input.isAdmin ? 1 : 0, Date.now());
    return users.byId(id)!;
  },
  async update(id: string, patch: { name?: string; password?: string; isAdmin?: boolean; disabled?: boolean }) {
    const u = users.byId(id);
    if (!u) return undefined;
    const pw = patch.password ? await hashPassword(patch.password) : u.password_hash;
    const bumpSessions = patch.password || patch.disabled === true ? 1 : 0;
    store()
      .prepare(
        "UPDATE users SET name = ?, password_hash = ?, is_admin = ?, disabled = ?, session_version = session_version + ? WHERE id = ?",
      )
      .run(
        patch.name ?? u.name,
        pw,
        patch.isAdmin === undefined ? u.is_admin : patch.isAdmin ? 1 : 0,
        patch.disabled === undefined ? u.disabled : patch.disabled ? 1 : 0,
        bumpSessions,
        id,
      );
    return users.byId(id);
  },
  remove(id: string) {
    store().prepare("DELETE FROM users WHERE id = ? AND is_super_admin = 0").run(id);
  },
  grants(userId: string) {
    return (store().prepare("SELECT connection_id, db, role, can_destroy FROM grants WHERE user_id = ?").all(userId) as unknown as (Omit<Grant, "can_destroy"> & { can_destroy: number })[])
      .map((g) => ({ ...g, can_destroy: !!g.can_destroy }));
  },
  setGrants(userId: string, grants: Grant[]) {
    const db = store();
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM grants WHERE user_id = ?").run(userId);
      const ins = db.prepare("INSERT OR REPLACE INTO grants (user_id, connection_id, db, role, can_destroy) VALUES (?, ?, ?, ?, ?)");
      for (const g of grants) ins.run(userId, g.connection_id, g.db || "*", g.role, g.can_destroy ? 1 : 0);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  },
  setTotp(id: string, secretEncrypted: string | null, enabled: boolean) {
    store().prepare("UPDATE users SET totp_secret = ?, totp_enabled = ? WHERE id = ?").run(secretEncrypted, enabled ? 1 : 0, id);
  },
  recordLogin(id: string, ok: boolean) {
    if (ok) {
      store().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?").run(Date.now(), id);
      return;
    }
    // 5 failures -> 15 minute lock.
    store()
      .prepare(
        `UPDATE users SET failed_logins = failed_logins + 1,
           locked_until = CASE WHEN failed_logins + 1 >= 5 THEN ? ELSE locked_until END WHERE id = ?`,
      )
      .run(Date.now() + 15 * 60_000, id);
  },
};

// Process-wide (not per-module) so every route bundle shares it.
const boot = globalThis as unknown as { __mongoadminBoot?: Promise<void> };

/** Ensure the env super admin exists and its password matches env. Runs once per process. */
export function ensureSuperAdmin(): Promise<void> {
  boot.__mongoadminBoot ??= (async () => {
    const cfg = env();
    const { MONGOADMIN_ADMIN_EMAIL: email, MONGOADMIN_ADMIN_PASSWORD: password } = cfg;
    const db = store();
    syncEnvConnection({ uri: cfg.MONGOADMIN_MONGODB_URL, name: cfg.MONGOADMIN_MONGODB_NAME, environment: cfg.MONGOADMIN_MONGODB_ENV });
    const existing = db.prepare("SELECT * FROM users WHERE is_super_admin = 1").get() as UserRow | undefined;
    if (!existing) {
      db.prepare(
        "INSERT INTO users (id, email, name, password_hash, is_super_admin, is_admin, created_at) VALUES (?, ?, 'Super Admin', ?, 1, 1, ?)",
      ).run(newId(), email, await hashPassword(password), Date.now());
      return;
    }
    // Re-hash only when the env password changed (hashing is deliberately slow).
    const same = await verifyPassword(password, existing.password_hash);
    const hash = same ? existing.password_hash : await hashPassword(password);
    db.prepare(
      "UPDATE users SET email = ?, password_hash = ?, disabled = 0, session_version = session_version + ? WHERE id = ?",
    ).run(email, hash, same ? 0 : 1, existing.id);
  })().catch((e) => {
    boot.__mongoadminBoot = undefined;
    throw e;
  });
  return boot.__mongoadminBoot;
}
