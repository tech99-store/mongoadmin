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
- ✨ **Ask AI about your data** — a chat that reads with your permissions, and an **MCP server** so Claude, Cursor and VS Code can query your databases. Use your own key, Ollama or a model on your own server, so production data never leaves your servers.
- 📦 **One process, nothing else to install.** Its own data (users, roles, connections, audit log) lives in a small SQLite file next to it.

## Setup

You need **one thing**: a MongoDB URL. Everything else has a safe default.

### 1. On your laptop

```bash
MONGOADMIN_MONGODB_URL="mongodb://localhost:27017" npx @tech99-store/mongoadmin
```

It prints the address and, on the first run, the admin login:

```
  MongoAdmin is running at http://127.0.0.1:3000
  First run — super admin created:
    email:    admin@mongoadmin.local
    password: <random>
```

Open it, sign in, and your database is already there. (Requires **Node.js 22.13+**.)

### 2. On a server — Docker Compose, Coolify, Portainer, Dokploy…

Copy this, set the variables, deploy:

```yaml
services:
  mongoadmin:
    image: node:22-alpine
    command: ["sh", "-c", "exec npx -y \"@tech99-store/mongoadmin@${MONGOADMIN_VERSION:-*}\""]
    environment:
      - MONGOADMIN_VERSION=${MONGOADMIN_VERSION:-*}
      - MONGOADMIN_MONGODB_URL=${MONGOADMIN_MONGODB_URL}
      - MONGOADMIN_ADMIN_EMAIL=${MONGOADMIN_ADMIN_EMAIL}
      - MONGOADMIN_ADMIN_PASSWORD=${MONGOADMIN_ADMIN_PASSWORD}
    volumes:
      - mongoadmin-data:/data
    ports:
      - "3000:3000"
volumes:
  mongoadmin-data:
```

Inside Docker it listens on `0.0.0.0:3000` and keeps its data in `/data` by itself, so no flags are needed.
Put it behind HTTPS (Coolify, Traefik, Caddy, Nginx…).

**Coolify:** New Resource → Docker Compose → paste the file above → fill in the variables on the
*Environment Variables* tab → set a domain on port 3000 → Deploy. For the URL, copy your database's
**Mongo URL (internal)**; Coolify's shared network lets Mongo Admin reach it.

### 3. Environment variables

| Variable | Needed? | Example | What it does |
|---|---|---|---|
| `MONGOADMIN_MONGODB_URL` | **Yes** (to see a DB right away) | `mongodb://user:pass@mongo:27017/?authSource=admin` | Database added on every start. Also read from `MONGODB_URL`, `MONGODB_URI`, `MONGO_URL` or `ME_CONFIG_MONGODB_URL`. If it changes, the same connection is updated. |
| `MONGOADMIN_ADMIN_EMAIL` | Recommended | `admin@company.com` | Super admin login. Default `admin@mongoadmin.local`. |
| `MONGOADMIN_ADMIN_PASSWORD` | Recommended | a long random password | Super admin password (8+ chars). Re-applied on every start, so changing it here resets it. If empty, one is generated and printed on first run. |
| `MONGOADMIN_VERSION` | No | `*` or `0.1.2` | Docker only. `*` = newest release on every redeploy. A number pins that version. |
| `MONGOADMIN_MONGODB_NAME` | No | `Production` | Name of that connection in the sidebar. Default `Default`. |
| `MONGOADMIN_MONGODB_ENV` | No | `production` / `staging` / `development` | Colour label and AI rule. Production keeps AI on "Local models only". Default `production`. |
| `MONGOADMIN_SECRET` | No | 64 random hex chars | Encrypts saved connections. Generated and saved in the data folder if empty. **If you set it, never change it.** |
| `PORT` / `HOST` | No | `3000` / `0.0.0.0` | Default `3000`; host `127.0.0.1` on a laptop, `0.0.0.0` in Docker. |
| `MONGOADMIN_DATA_DIR` | No | `/data` | Where users, connections and the audit log live. Default `./mongoadmin-data`, `/data` in Docker. |
| `MONGOADMIN_SESSION_HOURS` | No | `12` | How long a login lasts. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | | Only for email one-time codes. |

### 4. Upgrade

- **Docker / Coolify:** leave `MONGOADMIN_VERSION=*` and press **Redeploy**, or set it to a version (e.g. `0.1.3`) and redeploy.
- **npx:** `npx @tech99-store/mongoadmin@latest`.

Users, roles, connections and the audit log stay in the data folder / volume.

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
<td><b>Side by side</b> — open more collections next to the one you are on (1 = full width, 2 = halves, 3 = thirds, more scroll). Drag a header to swap panes, drag dividers to resize.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/split-view.jpg" alt="Collections side by side"></td>
<td><b>Users &amp; roles</b> — create users, give roles per connection and database, disable or delete them.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/users-roles.jpg" alt="Users and roles"></td>
</tr>
<tr>
<td><b>Databases at a glance</b> — every database with its collections, document counts, sizes and indexes, loaded in one request even with thousands of collections.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/connection.jpg" alt="Databases overview"></td>
<td><b>Also included</b><br>• Validation rules (JSON Schema) with a pass / fail preview on sample documents<br>• Explain plans (visual tree + raw)<br>• Import JSON / NDJSON / CSV, streamed export to JSON / CSV<br>• Workspace tabs, light &amp; dark mode, accent colours, per-connection colours<br>• Audit log with a detail panel<br>• Wipe / delete protected by permission, one-time code and admin approval</td>
</tr>
</table>

## AI chat and MCP

<table>
<tr>
<td width="50%"><b>Ask AI</b> — press <kbd>⌘I</kbd> and ask in plain words ("top 5 cities by revenue from delivered orders"). The AI runs real queries with <b>your</b> role, shows every step it took, and any change waits for your <b>Confirm</b>. One tab per conversation, each about its own database.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/ai-chat.jpg" alt="Ask AI chat"></td>
<td width="50%"><b>Your models, your rules</b> — Claude, OpenAI, Grok, Gemini, OpenRouter with your own key, <b>Ollama</b>, or any OpenAI-compatible server you host (vLLM, LM Studio, LiteLLM…). Per connection, admins choose <i>Off</i>, <i>Local models only</i> (default for production) or <i>Any AI</i>.<br><br><img src="https://raw.githubusercontent.com/tech99-store/mongoadmin/main/docs/screenshots/ai-settings.jpg" alt="AI models and connection rules"></td>
</tr>
</table>

**MCP server** — create a personal token on the AI page, then connect your AI tool. It gets the same read access you have (never writes):

```bash
claude mcp add --transport http mongo-admin https://your-host/api/mcp \
  --header "Authorization: Bearer ma_…"
```

Ready-made config for Cursor, VS Code and Claude Desktop is on the AI page. The model contract and setup details are in [`src/mcp/README.md`](src/mcp/README.md).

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
- [ ] OAuth sign-in for the MCP server, so Claude.ai and ChatGPT connectors can use it
- [ ] Docker image
- [ ] Field-level editing in the list view
- [ ] Server-side saved queries shared across a team

Ideas and pull requests are welcome — please open an issue first for bigger changes.

## Credits

MongoAdmin started from studying [mongo-express](https://github.com/mongo-express/mongo-express) (MIT) and uses MongoDB's open-source [mongodb-query-parser](https://github.com/mongodb-js/devtools-shared), [mongodb-schema](https://github.com/mongodb-js/mongodb-schema) and [shell-bson-parser](https://github.com/mongodb-js/devtools-shared) (Apache-2.0). See [NOTICE](NOTICE).

MongoAdmin is an independent project and is not affiliated with MongoDB, Inc. "MongoDB" and "Compass" are trademarks of MongoDB, Inc.

## License

[MIT](LICENSE) © 2026 Tech99
