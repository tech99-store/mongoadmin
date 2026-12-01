import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { analyzeSchema } from "@/server/mongo/analysis";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  const sp = req.nextUrl.searchParams;
  return analyzeSchema(coll, sp.get("filter") ?? undefined, Number(sp.get("size") ?? 1000));
});
