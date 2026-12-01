import { z } from "zod";
import type { Document } from "mongodb";
import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { explainAggregate, explainFind } from "@/server/mongo/analysis";
import { shellValue } from "@/server/mongo/parse";

type P = { cid: string; db: string; coll: string };

const body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("find"),
    filter: z.string().optional(),
    project: z.string().optional(),
    sort: z.string().optional(),
    collation: z.string().optional(),
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(0).optional(),
  }),
  z.object({ kind: z.literal("aggregate"), pipeline: z.string() }),
]);

export const POST = route<P>(async (req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  const b = body.parse(await req.json());
  if (b.kind === "find") return { explain: await explainFind(coll, b) };
  return { explain: await explainAggregate(coll, await shellValue<Document[]>(b.pipeline, "pipeline")) };
});
