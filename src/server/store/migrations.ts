export const migrations: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL DEFAULT '',
        password_hash TEXT,
        is_super_admin INTEGER NOT NULL DEFAULT 0,
        is_admin INTEGER NOT NULL DEFAULT 0,
        disabled INTEGER NOT NULL DEFAULT 0,
        totp_secret TEXT,
        failed_logins INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER,
        session_version INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        last_login_at INTEGER
      );

      CREATE TABLE connections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        environment TEXT NOT NULL DEFAULT 'development',
        color TEXT NOT NULL DEFAULT 'green',
        uri_encrypted TEXT NOT NULL,
        host_label TEXT NOT NULL DEFAULT '',
        created_by TEXT,
        created_at INTEGER NOT NULL
      );

      -- Role per user, per connection, per database ('*' = all databases).
      CREATE TABLE grants (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
        db TEXT NOT NULL DEFAULT '*',
        role TEXT NOT NULL CHECK (role IN ('viewer','editor','admin')),
        PRIMARY KEY (user_id, connection_id, db)
      );

      CREATE TABLE audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        user_id TEXT,
        user_email TEXT,
        action TEXT NOT NULL,
        connection_id TEXT,
        db TEXT,
        coll TEXT,
        detail TEXT,
        ip TEXT
      );
      CREATE INDEX audit_log_at ON audit_log(at DESC);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE query_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        connection_id TEXT NOT NULL,
        db TEXT NOT NULL,
        coll TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'find',
        query TEXT NOT NULL,
        favorite_name TEXT,
        at INTEGER NOT NULL
      );
      CREATE INDEX query_history_scope ON query_history(user_id, connection_id, db, coll, at DESC);
    `,
  },
];
