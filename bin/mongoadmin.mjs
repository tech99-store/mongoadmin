#!/usr/bin/env node
/**
 * MongoAdmin launcher: `npx @tech99-store/mongoadmin [--port 3000] [--host 0.0.0.0] [--data-dir ./mongoadmin-data]`
 *
 * Runs the prebuilt Next.js app in production mode. On first run without
 * MONGOADMIN_ADMIN_EMAIL / MONGOADMIN_ADMIN_PASSWORD / MONGOADMIN_SECRET, it generates
 * them, saves them (mode 0600) in the data directory and prints the admin login once.
 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8"));

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`MongoAdmin needs Node.js 22.13 or newer (you have ${process.versions.node}).`);
  process.exit(1);
}

const { values: args } = parseArgs({
  options: {
    port: { type: "string", short: "p" },
    host: { type: "string" },
    "data-dir": { type: "string", short: "d" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" },
  },
});

if (args.version) {
  console.log(pkg.version);
  process.exit(0);
}
if (args.help) {
  console.log(`MongoAdmin ${pkg.version} — self-hosted MongoDB admin with roles

Usage: npx ${pkg.name} [options]

Options:
  -p, --port <n>        Port (default 3000, or $PORT)
      --host <addr>     Bind address (default 127.0.0.1, 0.0.0.0 inside Docker, or $HOST)
  -d, --data-dir <dir>  Where users, roles, connections and audit log are stored
                        (default ./mongoadmin-data, /data inside Docker, or $MONGOADMIN_DATA_DIR)
  -v, --version         Print version
  -h, --help            Show this help

Environment (all optional):
  MONGOADMIN_MONGODB_URL     Database shown right after sign-in (also reads MONGODB_URL,
                             MONGODB_URI, MONGO_URL, ME_CONFIG_MONGODB_URL)
  MONGOADMIN_ADMIN_EMAIL     Super admin email
  MONGOADMIN_ADMIN_PASSWORD  Super admin password (min 8 chars)
  MONGOADMIN_SECRET          32+ random chars; encrypts saved connections. Keep it stable.
  If these are not set, they are generated on first run and saved in the data dir.`);
  process.exit(0);
}

// Inside Docker / Podman: listen on all interfaces and keep data in /data, so no flags are needed.
const inContainer = fs.existsSync("/.dockerenv") || fs.existsSync("/run/.containerenv");
const port = Number(args.port ?? process.env.PORT ?? 3000);
const host = args.host ?? process.env.HOST ?? (inContainer ? "0.0.0.0" : "127.0.0.1");
const dataDir = path.resolve(args["data-dir"] ?? process.env.MONGOADMIN_DATA_DIR ?? (inContainer ? "/data" : "./mongoadmin-data"));

// Common names for the database URL also work (same idea as mongo-express's ME_CONFIG_MONGODB_URL).
process.env.MONGOADMIN_MONGODB_URL ||= process.env.MONGODB_URL || process.env.MONGODB_URI || process.env.MONGO_URL || process.env.ME_CONFIG_MONGODB_URL || "";
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

// ---- First-run bootstrap: generate missing secrets and persist them privately. ----
const bootFile = path.join(dataDir, "bootstrap.json");
let boot = {};
try { boot = JSON.parse(fs.readFileSync(bootFile, "utf8")); } catch {}
let generatedPassword = null;
if (!process.env.MONGOADMIN_SECRET && !boot.secret) boot.secret = randomBytes(32).toString("hex");
if (!process.env.MONGOADMIN_ADMIN_EMAIL && !boot.email) boot.email = "admin@mongoadmin.local";
if (!process.env.MONGOADMIN_ADMIN_PASSWORD && !boot.password) {
  boot.password = randomBytes(12).toString("base64url");
  generatedPassword = boot.password;
}
fs.writeFileSync(bootFile, JSON.stringify(boot, null, 2), { mode: 0o600 });

process.env.MONGOADMIN_SECRET ??= boot.secret;
process.env.MONGOADMIN_ADMIN_EMAIL ??= boot.email;
process.env.MONGOADMIN_ADMIN_PASSWORD ??= boot.password;
process.env.MONGOADMIN_DATA_DIR = dataDir;

// Fail fast with a readable message instead of a 500 on the first request.
const problems = [];
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.MONGOADMIN_ADMIN_EMAIL)) problems.push(`MONGOADMIN_ADMIN_EMAIL "${process.env.MONGOADMIN_ADMIN_EMAIL}" is not a valid email (example: admin@example.com)`);
if (process.env.MONGOADMIN_ADMIN_PASSWORD.length < 8) problems.push("MONGOADMIN_ADMIN_PASSWORD must be at least 8 characters");
if (process.env.MONGOADMIN_SECRET.length < 32) problems.push("MONGOADMIN_SECRET must be at least 32 characters");
if (problems.length) {
  console.error("MongoAdmin cannot start:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
process.env.NODE_ENV = "production";
// Plain-HTTP localhost use: allow the session cookie without HTTPS unless told otherwise.
if (host === "127.0.0.1" || host === "localhost") process.env.MONGOADMIN_INSECURE_COOKIE ??= "1";

const { default: next } = await import("next");
const app = next({ dev: false, dir: pkgRoot, hostname: host, port });
const handle = app.getRequestHandler();
await app.prepare();

createServer((req, res) => handle(req, res)).listen(port, host, () => {
  const url = `http://${host === "0.0.0.0" ? "localhost" : host}:${port}`;
  console.log(`\n  MongoAdmin ${pkg.version} is running at ${url}`);
  console.log(`  Data directory: ${dataDir}`);
  if (generatedPassword) {
    console.log(`\n  First run — super admin created:`);
    console.log(`    email:    ${process.env.MONGOADMIN_ADMIN_EMAIL}`);
    console.log(`    password: ${generatedPassword}`);
    console.log(`  (also saved in ${bootFile} — change it by setting MONGOADMIN_ADMIN_PASSWORD)\n`);
  }
});
