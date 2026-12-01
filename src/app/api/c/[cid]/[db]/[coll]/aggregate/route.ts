import { z } from "zod";
import type { Document } from "mongodb";
import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { hasWriteStage, runAggregate } from "@/server/mongo/analysis";
import { shellValue } from "@/server/mongo/parse";
import { requireRole } from "@/server/auth/access";
import { audit } from "@/server/audit/audit";

type P = { cid: string; db: string; coll: string };

const body = z.object({
  pipeline: z.string().min(2),
  uptoStage: z.number().int().min(0).optional(),
  previewLimit: z.number().int().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
});

export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "viewer");
  const b = body.parse(await req.json());
  const pipeline = await shellValue<Document[]>(b.pipeline, "pipeline");
  const fullRunWithWrites = b.uptoStage === undefined && Array.isArray(pipeline) && hasWriteStage(pipeline);
  if (fullRunWithWrites) await requireRole(p.cid, s.dbName, "editor"); // $out/$merge write data
  const res = await runAggregate(s.coll, pipeline, b);
  if (fullRunWithWrites) {
    await audit({ userId: s.user.id, userEmail: s.user.email, action: "aggregate.write", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { pipeline: b.pipeline } });
  }
  return res;
});
