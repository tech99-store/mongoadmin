<div align="center">

# MongoAdmin

**A self-hosted MongoDB admin you can share with your team — Compass-style UI, real users and roles, one command to run.**

[![npm](https://img.shields.io/npm/v/@tech99-store/mongoadmin?color=0f766e)](https://www.npmjs.com/package/@tech99-store/mongoadmin)
[![license](https://img.shields.io/badge/license-MIT-0f766e)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A5%2022.13-0f766e)](https://nodejs.org)

```bash
npx @tech99-store/mongoadmin
```

![MongoAdmin — documents view](https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/documents.jpg)

</div>

---

## Why MongoAdmin?

Compass is great on your own laptop. But when a team needs to look at a **staging or production** database you usually end up sharing the connection string — and with it, full access for everyone.

MongoAdmin runs **once on your server** and everyone uses it in the browser:

- 🔐 **Nobody sees the connection string.** It is stored encrypted on your server.
- 👥 **Real user accounts and roles** — `viewer`, `editor`, `admin` — per connection and per database.
- 🧾 **Audit log** of every login, edit, delete, drop, import and shell command.
- 🧭 **Compass-style UI** — documents, aggregations, schema, indexes, validation, explain plans, shell, performance.
- ⚡ **Fast on big collections** — paged queries, virtualised lists, counts that never block the page (tested on 500,000 documents: a page loads in ~5 ms).
- 📦 **One process, nothing else to install.** Its own data (users, roles, connections, audit log) lives in a small SQLite file next to it.

## Quick start

Requires **Node.js 22.13 or newer** and a MongoDB you can reach.

```bash
npx @tech99-store/mongoadmin
```

On the first run it creates a super admin and prints the login:

```
  MongoAdmin 0.1.0 is running at http://127.0.0.1:3000
  Data directory: /your/folder/mongoadmin-data

  First run — super admin created:
    email:    admin@mongoadmin.local
    password: <random>
```

Open the URL, sign in, add a connection (`mongodb://…` or `mongodb+srv://…`), and you are in.

### Run it on a server

```bash
MONGOADMIN_ADMIN_EMAIL=you@company.com \
MONGOADMIN_ADMIN_PASSWORD='a-long-password' \
MONGOADMIN_SECRET="$(openssl rand -hex 32)" \
npx @tech99-store/mongoadmin --host 0.0.0.0 --port 3000 --data-dir /var/lib/mongoadmin
```

Put it behind HTTPS (Nginx, Caddy, Traefik, Coolify…). Session cookies are `Secure` when not running on localhost.

> **Keep `MONGOADMIN_SECRET` stable.** It encrypts saved connection strings and signs sessions. If you change it, saved connections can no longer be decrypted.

## Configuration

| Option | Env variable | Default | What it does |
|---|---|---|---|
| `--port`, `-p` | `PORT` | `3000` | Port to listen on |
| `--host` | `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` on a server |
| `--data-dir`, `-d` | `MONGOADMIN_DATA_DIR` | `./mongoadmin-data` | Where users, roles, connections and the audit log are stored |
| | `MONGOADMIN_ADMIN_EMAIL` | generated | Super admin email |
| | `MONGOADMIN_ADMIN_PASSWORD` | generated | Super admin password (min 8 chars). Re-applied on every start |
| | `MONGOADMIN_SECRET` | generated | 32+ random characters. Encrypts saved connections and signs sessions |
| | `MONGOADMIN_SESSION_HOURS` | `12` | How long a login lasts |
| | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | — | Optional. Only needed for email one-time codes |

If the admin email, password or secret are not set, they are generated on first run and saved (owner-only permissions) in `<data-dir>/bootstrap.json`.

## Roles

| Role | Can do |
|---|---|
| **viewer** | Browse and query data, schema, indexes, explain plans, read-only shell commands |
| **editor** | Everything a viewer can, plus insert / edit / delete documents, bulk update / delete, import, `$out` / `$merge` |
| **admin** | Everything, plus indexes, validation rules, create / drop collections and databases, kill operations |

- Roles are given **per connection and per database** (`*` = all databases).
- The **super admin** comes from the environment and can create other **admins**, who manage users and connections.
- Every permission is checked on the **server** for every request — hiding a button is never the only protection.

## Features

<table>
<tr>
<td width="50%"><b>Documents</b> — list, JSON and table views, Compass-style query bar (filter, project, sort, collation, skip, limit), query history and favourites, inline edit that keeps BSON types, clone, delete, bulk update / delete with a preview.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/table-view.jpg" alt="Table view with detail panel"></td>
<td width="50%"><b>Aggregations</b> — stage builder with a live preview after every stage, text mode, saved pipelines, export to mongosh code, explain.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/aggregations.jpg" alt="Aggregation pipeline builder"></td>
</tr>
<tr>
<td><b>Schema</b> — field types, how often each field appears, value samples and histograms, from a random sample so it is fast on any size.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/schema.jpg" alt="Schema analysis"></td>
<td><b>Indexes</b> — sizes, usage counts ("Never used" highlights drop candidates), create (compound, unique, TTL, partial, text, collation), hide and drop.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/indexes.jpg" alt="Indexes"></td>
</tr>
<tr>
<td><b>Shell</b> — mongosh-style console. Commands are parsed (never <code>eval</code>'d) and checked against your role.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/shell.jpg" alt="Shell"></td>
<td><b>Performance</b> — live operations / connections / network / memory charts and active operations you can kill.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/performance.jpg" alt="Performance"></td>
</tr>
<tr>
<td><b>Users &amp; roles</b> — create users, give roles per connection and database, disable or delete them.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/users-roles.jpg" alt="Users and roles"></td>
<td><b>Also included</b><br>• Validation rules (JSON Schema) with a pass / fail preview on sample documents<br>• Explain plans (visual tree + raw)<br>• Import JSON / NDJSON / CSV, streamed export to JSON / CSV<br>• Workspace tabs, light &amp; dark mode, per-connection colours<br>• Audit log</td>
</tr>
</table>

## Security

- Connection strings are encrypted at rest with **AES-256-GCM**; passwords are hashed with **scrypt**.
- Sessions are signed, `HttpOnly` cookies; changing a password or disabling a user signs them out.
- Login lockout after 5 failed attempts (15 minutes).
- Mutating requests from other origins are rejected.
- **Wipe data / Delete database** need their own per-user permission and typed confirmation. Admins can also require a one-time code (email or authenticator app) and/or admin approval (Admin → Security).
- `drop collection` / `drop index` and large bulk deletes need typed confirmation.
- The shell has **no arbitrary code execution** — only known MongoDB methods, each mapped to a role.
- Found a security issue? Please open a private [security advisory](https://github.com/tech99-store/mongoadmin/security/advisories/new) instead of a public issue.

## Develop

```bash
git clone https://github.com/tech99-store/mongoadmin.git
cd mongoadmin
npm install
cp .env.example .env.local     # set an admin email/password and a 32+ char secret
npm run dev                     # http://localhost:3000
```

Stack: Next.js 15 (App Router) + TypeScript, Tailwind CSS, TanStack Query & Virtual, CodeMirror, the official MongoDB Node.js driver, and Node's built-in SQLite.

```
src/
  app/            pages and API route handlers
  features/       UI by feature (documents, aggregations, schema, indexes, …)
  components/     shared UI
  server/         auth, roles, encrypted store, audit log, MongoDB services
bin/mongoadmin.mjs  the `npx` launcher
```

## Roadmap

- [ ] One-time codes (email or authenticator app) and Google sign-in, configurable per environment
- [ ] Docker image
- [ ] Field-level editing in the list view
- [ ] Server-side saved queries shared across a team

Ideas and pull requests are welcome — please open an issue first for bigger changes.

## Credits

MongoAdmin started from studying [mongo-express](https://github.com/mongo-express/mongo-express) (MIT) and uses MongoDB's open-source [mongodb-query-parser](https://github.com/mongodb-js/devtools-shared), [mongodb-schema](https://github.com/mongodb-js/mongodb-schema) and [shell-bson-parser](https://github.com/mongodb-js/devtools-shared) (Apache-2.0). See [NOTICE](NOTICE).

MongoAdmin is an independent project and is not affiliated with MongoDB, Inc. "MongoDB" and "Compass" are trademarks of MongoDB, Inc.

## License

[MIT](LICENSE) © 2026 Tech99
