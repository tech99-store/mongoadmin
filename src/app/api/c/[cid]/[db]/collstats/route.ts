import { route } from "@/server/http/handler";
import { dbScope } from "@/server/mongo/scope";
import { allCollStats } from "@/server/mongo/analysis";

type P = { cid: string; db: string };

/** Stats of all collections in one request (the database page used to send one request per collection). */
export const GET = route<P>(async (_req, p) => {
  const s = await dbScope(p.cid, p.db, "viewer");
  return allCollStats(s.db);
});
