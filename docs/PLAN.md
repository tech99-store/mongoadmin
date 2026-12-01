# MongoAdmin — Build Plan

A self-hosted, web-based MongoDB admin with a Compass-like workflow, real user roles,
and a single install (`npx mongoadmin`). One Next.js app = UI + backend (API routes).
Core MongoDB logic is ported from mongo-express (MIT, kept in `reference/`, never shipped).

## Decisions (agreed)

| Topic | Decision |
|---|---|
| Stack | Next.js 15 (App Router) + TypeScript, Tailwind + shadcn/ui, Monaco editor |
| Backend | Next.js route handlers + server actions, official `mongodb` driver |
| Deploy unit | One app. Published as npm package; `npx mongoadmin` starts it |
| App data | Built-in SQLite file on the host (`node:sqlite`, no native build), path `MONGOADMIN_DATA_DIR` (default `./data`) |
| Super admin | From env: `MONGOADMIN_ADMIN_EMAIL`, `MONGOADMIN_ADMIN_PASSWORD`. Always full access, cannot be deleted |
| Admins | Super admin can grant `admin` role (manages users, connections, auth settings) |
| Connections | Many, added in UI. Connection strings encrypted at rest (AES-256-GCM, key `MONGOADMIN_SECRET`) — users never see them |
| Roles | Per connection + database: `viewer` / `editor` / `admin`. Enforced on every API call server-side |
| Login | Email + password (argon2). Per connection/env policy set by admin: password only, password + OTP, or Google |
| OTP | Admin picks: email code (SMTP configured in UI) or authenticator app (TOTP), or both |
| Google | Optional; admin enters OAuth client id/secret in settings; allowed email/domain list |
| Branding | Own name/logo/colours. Compass-like layout and workflow, not Compass assets |
| Repo | New git repo at `MongoAdmin/`, credit mongo-express in LICENSE/NOTICE |

## Compass feature parity (v1)

Sidebar: connections → databases → collections, search, create/drop db & collection.

Per collection tabs:
1. **Documents** — list / JSON / table views, filter + project + sort + collation + limit/skip,
   query history & favourites, insert / edit (JSON + field editor) / clone / delete, bulk update/delete with preview.
2. **Aggregations** — stage-by-stage builder with live preview per stage, text mode, save pipelines, export to code.
3. **Schema** — sampled analysis: fields, types, % presence, value distribution, nested docs/arrays.
4. **Explain plan** — visual tree + raw output for queries and aggregations.
5. **Indexes** — list with size/usage, create (incl. compound, unique, TTL, partial, text), drop, hide.
6. **Validation** — view/edit JSON Schema rules, level & action, test against sample docs.
7. **Import / Export** — JSON & CSV, field selection, progress.

Global:
- **Shell** — browser mongosh-like console (sandboxed server-side eval with role checks; read-only for viewers).
- **Performance** — live server stats: ops/sec, connections, network, memory, slow ops (currentOp), kill op (admin).
- **Database / collection stats.**
- Dark & light mode, keyboard shortcuts.

Admin area: users, roles per connection/database, connections, login policy (password / OTP / Google), SMTP, audit log viewer.

## Security rules
- Every API route: session check → role check for that connection/db → action. UI hiding is not security.
- Viewers: no write commands anywhere, including shell and aggregation `$out`/`$merge`.
- Audit log for logins, edits, deletes, drops, imports, shell commands, role changes.
- Rate-limit login; lockout after failed attempts; secure cookies; CSRF protection on mutations.
- Typed confirmation for drop database/collection and bulk delete.

## Project layout
```
MongoAdmin/
  src/app/            # pages (UI) + api/ route handlers
  src/components/     # shadcn-based UI
  src/server/         # auth, roles, sqlite store, crypto, audit
  src/server/mongo/   # ported core logic: query parse, BSON <-> EJSON, schema, import/export
  bin/mongoadmin.js   # npx entry: starts the built standalone server
  docs/
  reference/          # mongo-express clone (gitignored, not shipped)
```

## Phases
1. Foundation — SQLite store, super admin bootstrap, login (password), sessions, users/roles/connections admin, encrypted connections, audit log, app shell + sidebar.
2. Documents tab — full query bar, 3 views, CRUD, bulk ops, history.
3. Schema, Indexes, Stats, Explain.
4. Aggregations builder, Validation, Import/Export.
5. Shell + Performance.
6. OTP (email + TOTP), Google sign-in, per-env login policy.
7. Packaging (`npx mongoadmin`), docs, tests, security review.

Testing: local MongoDB in Docker (`mongo-admin-local`, 127.0.0.1:27017, db `sampledb`) before any server deploy.
