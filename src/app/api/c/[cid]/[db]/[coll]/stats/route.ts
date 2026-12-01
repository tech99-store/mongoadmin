import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { collStats } from "@/server/mongo/analysis";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (_req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  return collStats(coll);
});
