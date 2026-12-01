import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireRole } from "@/server/auth/access";
import { clientFor } from "@/server/connections/repo";
import { audit } from "@/server/audit/audit";

type P = { cid: string };

/** Live performance snapshot (Compass "Performance" tab). Poll every ~1s; client computes rates. */
export const GET = route<P>(async (req, p) => {
  await requireRole(p.cid, undefined, "viewer");
  const client = await clientFor(p.cid);
  const admin = client.db("admin");
  const withOps = req.nextUrl.searchParams.get("ops") === "1";
  const [status, ops, hello] = await Promise.all([
    // Note: excluding `metrics` also removes `mem` (verified on MongoDB 7), so metrics stays in.
    admin.command({ serverStatus: 1, repl: 0, locks: 0, wiredTiger: 0 }),
    withOps
      ? admin
          .aggregate([
            { $currentOp: { allUsers: true, idleConnections: false } },
            { $match: { active: true, op: { $ne: "none" } } },
            // Hide this panel's own monitoring commands (Compass does the same).
            { $match: { "command.hello": { $exists: false }, "command.serverStatus": { $exists: false }, "command.pipeline.0.$currentOp": { $exists: false } } },
            { $sort: { secs_running: -1 } },
            { $limit: 50 },
          ])
          .toArray()
          .catch(() => [])
      : Promise.resolve([]),
    admin.command({ hello: 1 }),
  ]);
  return {
    at: Date.now(),
    host: status.host,
    version: status.version,
    uptime: status.uptime,
    opcounters: status.opcounters,
    connections: status.connections,
    network: status.network ? { bytesIn: status.network.bytesIn, bytesOut: status.network.bytesOut } : null,
    mem: status.mem,
    globalLock: status.globalLock ? { activeClients: status.globalLock.activeClients, currentQueue: status.globalLock.currentQueue } : null,
    topology: { setName: hello.setName ?? null, isWritablePrimary: hello.isWritablePrimary ?? hello.ismaster, hosts: hello.hosts ?? [] },
    ops: ops.map((o) => ({ opid: o.opid, op: o.op, ns: o.ns, secs: o.secs_running ?? 0, desc: o.desc, client: o.client, command: o.command })),
  };
});

/** Kill an operation (admin). */
export const DELETE = route<P>(async (req, p) => {
  const { user } = await requireRole(p.cid, undefined, "admin");
  const { opid } = z.object({ opid: z.union([z.number(), z.string()]) }).parse(await req.json());
  const client = await clientFor(p.cid);
  await client.db("admin").command({ killOp: 1, op: opid });
  await audit({ userId: user.id, userEmail: user.email, action: "op.kill", connectionId: p.cid, detail: { opid } });
  return { ok: true };
});
