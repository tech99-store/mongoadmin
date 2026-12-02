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
  {
    version: 2,
    sql: `
      -- Separate, explicit permission to wipe or drop a database (per grant).
      ALTER TABLE grants ADD COLUMN can_destroy INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;

      -- Wipe / drop requests waiting for (or decided by) an admin.
      CREATE TABLE danger_requests (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_email TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        db TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('wipe','drop')),
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        decided_by TEXT,
        decided_at INTEGER,
        error TEXT
      );
      CREATE INDEX danger_requests_status ON danger_requests(status, created_at DESC);

      -- One-time email codes (hashed), one live code per user + purpose.
      CREATE TABLE otp_codes (
        user_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, purpose)
      );
    `,
  },
  {
    version: 3,
    sql: `ALTER TABLE danger_requests ADD COLUMN coll TEXT;`,
  },
  {
    version: 4,
    sql: `
      -- AI: which models may see each connection. off | local (own/self-hosted models only) | any.
      ALTER TABLE connections ADD COLUMN ai_policy TEXT NOT NULL DEFAULT 'any';
      UPDATE connections SET ai_policy = 'local' WHERE environment = 'production';

      -- Chat model providers (keys encrypted). kind: anthropic | openai (any OpenAI-compatible API).
      CREATE TABLE ai_providers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('anthropic','openai')),
        base_url TEXT NOT NULL,
        model TEXT NOT NULL,
        key_encrypted TEXT,
        local INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      -- Personal access tokens for MCP clients (only the SHA-256 is stored).
      CREATE TABLE ai_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        last_used_at INTEGER
      );
    `,
  },
];
