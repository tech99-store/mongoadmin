import { z } from "zod";
import type { Document } from "mongodb";
import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { deleteMany, updateMany } from "@/server/mongo/documents";
import { shellValue } from "@/server/mongo/parse";
import { audit } from "@/server/audit/audit";

type P = { cid: string; db: string; coll: string };

const body = z.object({
  op: z.enum(["update", "delete"]),
  filter: z.string().default("{}"),
  update: z.string().optional(),
  dryRun: z.boolean().default(true),
});

/** Bulk update/delete with a mandatory preview (dryRun) step in the UI. */
export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "editor");
  const b = body.parse(await req.json());
  if (b.op === "update") {
    const update = await shellValue<Document | Document[]>(b.update ?? "{}", "update");
    const res = await updateMany(s.coll, b.filter, update, b.dryRun);
    if (!b.dryRun) await audit({ userId: s.user.id, userEmail: s.user.email, action: "doc.updateMany", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { filter: b.filter, update: b.update, ...res } });
    return res;
  }
  const res = await deleteMany(s.coll, b.filter, b.dryRun);
  if (!b.dryRun) await audit({ userId: s.user.id, userEmail: s.user.email, action: "doc.deleteMany", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { filter: b.filter, ...res } });
  return res;
});
